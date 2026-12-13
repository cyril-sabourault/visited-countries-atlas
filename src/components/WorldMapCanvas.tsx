import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { ProjectedCountry } from '../map/worldData';
import { useAtlas } from '../state/AtlasContext';
import type { AnchorBounds } from '../utils/popoverPosition';

export interface WorldMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
}

interface HoverPillState {
  country: ProjectedCountry;
  x: number;
  y: number;
}

const LONG_PRESS_MS = 450;
const DEFAULT_TRANSFORM = zoomIdentity.translate(-238, -76).scale(1.3);

export const WorldMapCanvas = forwardRef<WorldMapHandle>(function WorldMapCanvas(_props, ref) {
  const {
    worldMap,
    visitedCodes,
    tripsByCountry,
    selectedCountryCodes,
    selectedCountries,
    panelOpen,
    multiSelectActive,
    focusRequest,
    selectCountry,
    toggleCountryInMultiSelect,
    startMultiSelect,
    updateAnchorBounds,
    dismissPanelOnMapMove,
  } = useAtlas();

  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const transformRef = useRef<ZoomTransform>(DEFAULT_TRANSFORM);
  const zoomStartTransformRef = useRef<ZoomTransform>(DEFAULT_TRANSFORM);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const animationFrameRef = useRef<number | null>(null);

  // Keep latest callback ref so d3-zoom listener never stales without re-binding zoom
  const dismissOnMoveRef = useRef(dismissPanelOnMapMove);
  dismissOnMoveRef.current = dismissPanelOnMapMove;

  const [transform, setTransform] = useState<ZoomTransform>(DEFAULT_TRANSFORM);
  const [isPanning, setIsPanning] = useState(false);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [hoverPill, setHoverPill] = useState<HoverPillState | null>(null);

  const selectedCodeSet = new Set(selectedCountryCodes);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const cancelTransformAnimation = useCallback(() => {
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelLongPress();
      cancelTransformAnimation();
    };
  }, [cancelLongPress, cancelTransformAnimation]);

  const projectMapPointToScreen = useCallback(
    (mapX: number, mapY: number): { x: number; y: number } | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const scaleX = rect.width / worldMap.width;
      const scaleY = rect.height / worldMap.height;
      const fitScale = Math.min(scaleX, scaleY);
      const offsetX = (rect.width - worldMap.width * fitScale) / 2;
      const offsetY = (rect.height - worldMap.height * fitScale) / 2;

      const t = transformRef.current;
      const tx = mapX * t.k + t.x;
      const ty = mapY * t.k + t.y;

      return {
        x: rect.left + offsetX + tx * fitScale,
        y: rect.top + offsetY + ty * fitScale,
      };
    },
    [worldMap.height, worldMap.width],
  );

  const computeScreenBoundsForCountries = useCallback(
    (countries: ProjectedCountry[]): AnchorBounds | null => {
      if (countries.length === 0) return null;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const c of countries) {
        const [[bx0, by0], [bx1, by1]] =
          c.bounds[1][0] - c.bounds[0][0] > worldMap.width * 0.65 ? c.primaryBounds : c.bounds;
        if (bx0 < minX) minX = bx0;
        if (by0 < minY) minY = by0;
        if (bx1 > maxX) maxX = bx1;
        if (by1 > maxY) maxY = by1;
      }

      const topLeft = projectMapPointToScreen(minX, minY);
      const bottomRight = projectMapPointToScreen(maxX, maxY);
      if (!topLeft || !bottomRight) return null;

      return {
        left: topLeft.x,
        top: topLeft.y,
        right: bottomRight.x,
        bottom: bottomRight.y,
        cx: (topLeft.x + bottomRight.x) / 2,
        cy: (topLeft.y + bottomRight.y) / 2,
      };
    },
    [projectMapPointToScreen, worldMap.width],
  );

  // Sync popover anchor bounding box whenever selection, zoom transform, or viewport changes
  useEffect(() => {
    if (!panelOpen || selectedCountries.length === 0) return;

    const sync = () => {
      const bounds = computeScreenBoundsForCountries(selectedCountries);
      if (bounds) updateAnchorBounds(bounds);
    };

    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [computeScreenBoundsForCountries, panelOpen, selectedCountries, transform, updateAnchorBounds]);

  // Attach d3-zoom for smooth wheel/pinch zoom & pan
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const behavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 14])
      .filter((event: Event & { button?: number; ctrlKey?: boolean; metaKey?: boolean; view?: Window | null }) => {
        if (event.type === 'wheel') return true;
        if (!event.view) return false;
        // Let Cmd/Ctrl+Click pass through directly to multi-select without starting a drag
        if (event.metaKey || event.ctrlKey) return false;
        return !event.button;
      })
      .translateExtent([
        [-worldMap.width * 0.25, -worldMap.height * 0.25],
        [worldMap.width * 1.25, worldMap.height * 1.25],
      ])
      .on('start', (event) => {
        if (event.sourceEvent) {
          cancelTransformAnimation();
          zoomStartTransformRef.current = transformRef.current;
          setIsPanning(true);
          setHoverPill(null);
        }
      })
      .on('zoom', (event) => {
        const next: ZoomTransform = event.transform;
        transformRef.current = next;
        setTransform(next);

        if (event.sourceEvent) {
          const start = zoomStartTransformRef.current;
          const moved =
            Math.abs(next.x - start.x) > 3 ||
            Math.abs(next.y - start.y) > 3 ||
            Math.abs(next.k - start.k) > 0.005;
          if (moved) {
            cancelLongPress();
            dismissOnMoveRef.current();
          }
        }
      })
      .on('end', () => {
        setIsPanning(false);
      });

    zoomBehaviorRef.current = behavior;
    const selection = select(svgEl);
    selection.call(behavior);
    selection.call(behavior.transform, transformRef.current);
    selection.on('dblclick.zoom', null);

    return () => {
      selection.on('.zoom', null);
    };
  }, [cancelLongPress, cancelTransformAnimation, worldMap.height, worldMap.width]);

  const applyTransform = useCallback(
    (next: ZoomTransform, animate = false) => {
      const svgEl = svgRef.current;
      const behavior = zoomBehaviorRef.current;
      if (!svgEl || !behavior) return;

      cancelTransformAnimation();

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (!animate || prefersReduced || typeof window.requestAnimationFrame !== 'function') {
        transformRef.current = next;
        setTransform(next);
        select(svgEl).call(behavior.transform, next);
        return;
      }

      const start = transformRef.current;
      const duration = 300;
      const startTime = performance.now();

      const step = (now: number) => {
        const elapsed = now - startTime;
        const rawT = Math.min(1, elapsed / duration);
        // Ease-out cubic
        const ease = 1 - Math.pow(1 - rawT, 3);
        const cur = zoomIdentity
          .translate(start.x + (next.x - start.x) * ease, start.y + (next.y - start.y) * ease)
          .scale(start.k + (next.k - start.k) * ease);

        transformRef.current = cur;
        setTransform(cur);
        select(svgEl).call(behavior.transform, cur);

        if (rawT < 1) {
          animationFrameRef.current = window.requestAnimationFrame(step);
        } else {
          animationFrameRef.current = null;
        }
      };

      animationFrameRef.current = window.requestAnimationFrame(step);
    },
    [cancelTransformAnimation],
  );

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => {
        const t = transformRef.current;
        const nextK = Math.min(14, t.k * 1.55);
        const cx = worldMap.width / 2;
        const cy = worldMap.height / 2;
        const next = zoomIdentity
          .translate(cx - ((cx - t.x) / t.k) * nextK, cy - ((cy - t.y) / t.k) * nextK)
          .scale(nextK);
        applyTransform(next, true);
      },
      zoomOut: () => {
        const t = transformRef.current;
        const nextK = Math.max(1, t.k / 1.55);
        if (nextK <= 1.02) {
          applyTransform(zoomIdentity, true);
          return;
        }
        const cx = worldMap.width / 2;
        const cy = worldMap.height / 2;
        const next = zoomIdentity
          .translate(cx - ((cx - t.x) / t.k) * nextK, cy - ((cy - t.y) / t.k) * nextK)
          .scale(nextK);
        applyTransform(next, true);
      },
      resetView: () => {
        applyTransform(DEFAULT_TRANSFORM, true);
      },
    }),
    [applyTransform, worldMap.height, worldMap.width],
  );

  // Smoothly focus/zoom onto selected country(ies) for Search or All Trips
  useEffect(() => {
    if (!focusRequest || focusRequest.countryCodes.length === 0) return;

    const items = focusRequest.countryCodes
      .map((code) => worldMap.byCode.get(code))
      .filter((c): c is ProjectedCountry => Boolean(c));
    if (items.length === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const item of items) {
      const [[x0, y0], [x1, y1]] =
        item.bounds[1][0] - item.bounds[0][0] > worldMap.width * 0.65
          ? item.primaryBounds
          : item.bounds;
      if (x0 < minX) minX = x0;
      if (y0 < minY) minY = y0;
      if (x1 > maxX) maxX = x1;
      if (y1 > maxY) maxY = y1;
    }

    const bw = Math.max(maxX - minX, 16);
    const bh = Math.max(maxY - minY, 16);
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    const desiredK = Math.min(
      8.5,
      Math.max(2.0, 0.36 / Math.max(bw / worldMap.width, bh / worldMap.height)),
    );
    const targetX = worldMap.width * 0.45;
    const targetY = worldMap.height * 0.5;
    const next = zoomIdentity
      .translate(targetX - centerX * desiredK, targetY - centerY * desiredK)
      .scale(desiredK);
    applyTransform(next, true);
  }, [applyTransform, focusRequest, worldMap]);

  const handlePointerDown = (
    e: ReactPointerEvent<SVGPathElement>,
    country: ProjectedCountry,
  ) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    longPressTriggeredRef.current = false;
    cancelLongPress();

    // Long-press (~450ms) enables visual multi-select without needing a keyboard
    if (e.button === 0 && !e.metaKey && !e.ctrlKey) {
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTriggeredRef.current = true;
        longPressTimerRef.current = null;
        startMultiSelect(country.code);
      }, LONG_PRESS_MS);
    }
  };

  const handlePointerUpOrCancel = () => {
    cancelLongPress();
  };

  const handleCountryClick = (
    e: ReactMouseEvent<SVGPathElement>,
    country: ProjectedCountry,
  ) => {
    cancelLongPress();

    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      e.stopPropagation();
      return;
    }

    const down = pointerDownPosRef.current;
    if (down) {
      const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (dist > 6) return;
    }

    e.stopPropagation();

    // Cmd (macOS) / Ctrl (Windows/Linux) + click toggles multi-country trip selection
    if (e.metaKey || e.ctrlKey) {
      toggleCountryInMultiSelect(country.code);
      return;
    }

    // If visual multi-select mode is active (from long-press or Cmd/Ctrl), plain click toggles too
    if (multiSelectActive && !panelOpen) {
      toggleCountryInMultiSelect(country.code);
      return;
    }

    const bounds = computeScreenBoundsForCountries([country]) ?? {
      left: e.clientX - 10,
      top: e.clientY - 10,
      right: e.clientX + 10,
      bottom: e.clientY + 10,
      cx: e.clientX,
      cy: e.clientY,
    };
    selectCountry(country.code, bounds, false);
  };

  const handleCountryHoverMove = (
    e: ReactPointerEvent<SVGPathElement>,
    country: ProjectedCountry,
  ) => {
    const down = pointerDownPosRef.current;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) {
      cancelLongPress();
    }

    if (e.pointerType === 'touch' || isPanning) return;
    setHoveredCode(country.code);
    const pillOffsetX = 14;
    const pillOffsetY = -36;
    const clampedX = Math.min(window.innerWidth - 190, Math.max(12, e.clientX + pillOffsetX));
    const clampedY = Math.max(12, e.clientY + pillOffsetY);
    setHoverPill({ country, x: clampedX, y: clampedY });
  };

  const handleCountryLeave = (code: string) => {
    cancelLongPress();
    setHoveredCode((prev) => (prev === code ? null : prev));
    setHoverPill((prev) => (prev?.country.code === code ? null : prev));
  };

  const hoveredCountry = hoveredCode ? worldMap.byCode.get(hoveredCode) ?? null : null;

  const getLiftTransform = (country: ProjectedCountry): string => {
    const [cx, cy] = country.centroid;
    const liftY = -2.4 / Math.sqrt(transform.k);
    const scaleBoost = country.area > 8000 ? 1.008 : country.area > 1200 ? 1.015 : 1.028;
    return `translate(${cx} ${cy + liftY}) scale(${scaleBoost}) translate(${-cx} ${-cy})`;
  };

  return (
    <div className="map-stage">
      <svg
        ref={svgRef}
        className={`map-svg ${isPanning ? 'is-panning' : ''}`}
        viewBox={`0 0 ${worldMap.width} ${worldMap.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Interactive flat 2D world atlas of visited countries"
      >
        <defs>
          <filter id="country-lift-shadow" x="-18%" y="-18%" width="136%" height="145%">
            <feDropShadow
              dx="0"
              dy="3.5"
              stdDeviation="3.2"
              floodColor="#1D2420"
              floodOpacity="0.22"
            />
          </filter>
          <filter id="country-selected-shadow" x="-15%" y="-15%" width="130%" height="135%">
            <feDropShadow
              dx="0"
              dy="2"
              stdDeviation="2.2"
              floodColor="#1D2420"
              floodOpacity="0.16"
            />
          </filter>
        </defs>

        <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}>
          {worldMap.spherePathD && (
            <path className="map-sphere" d={worldMap.spherePathD} aria-hidden="true" />
          )}

          {/* Base countries layer */}
          <g className="map-countries">
            {worldMap.countries.map((country) => {
              const isVisited = visitedCodes.has(country.code);
              const isSelected = selectedCodeSet.has(country.code);
              const className = [
                'country-path',
                isVisited ? 'is-visited' : '',
                isSelected ? 'is-selected' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <path
                  key={country.code}
                  d={country.pathD}
                  className={className}
                  data-country-code={country.code}
                  data-visited={isVisited ? 'true' : 'false'}
                  data-selected={isSelected ? 'true' : 'false'}
                  aria-label={`${country.name}${isVisited ? ', visited' : ''}`}
                  onPointerDown={(e) => handlePointerDown(e, country)}
                  onPointerUp={handlePointerUpOrCancel}
                  onPointerCancel={handlePointerUpOrCancel}
                  onPointerMove={(e) => handleCountryHoverMove(e, country)}
                  onPointerLeave={() => handleCountryLeave(country.code)}
                  onClick={(e) => handleCountryClick(e, country)}
                />
              );
            })}
          </g>

          {/* Elevated top layer so selected & hovered countries lift cleanly above neighbors */}
          <g className="map-elevated-layer" aria-hidden="true">
            {selectedCountries
              .filter((c) => c.code !== hoveredCountry?.code)
              .map((c) => (
                <path
                  key={c.code}
                  d={c.pathD}
                  className={`country-elevated is-selected-only ${
                    visitedCodes.has(c.code) ? 'is-visited' : ''
                  }`}
                />
              ))}

            {hoveredCountry && (
              <g
                className="country-elevated-motion"
                transform={getLiftTransform(hoveredCountry)}
              >
                <path
                  d={hoveredCountry.pathD}
                  className={`country-elevated is-hovered ${
                    visitedCodes.has(hoveredCountry.code) ? 'is-visited' : ''
                  }`}
                />
              </g>
            )}
          </g>
        </g>
      </svg>

      {hoverPill && !isPanning && (
        <div
          className="map-hover-pill"
          style={{ left: `${hoverPill.x}px`, top: `${hoverPill.y}px` }}
          aria-hidden="true"
        >
          {visitedCodes.has(hoverPill.country.code) && <span className="map-hover-pill-dot" />}
          <span>{hoverPill.country.name}</span>
          {visitedCodes.has(hoverPill.country.code) && (
            <span className="map-hover-pill-meta">
              · {tripsByCountry.get(hoverPill.country.code)?.length ?? 1}{' '}
              {(tripsByCountry.get(hoverPill.country.code)?.length ?? 1) === 1 ? 'trip' : 'trips'}
            </span>
          )}
        </div>
      )}
    </div>
  );
});
