import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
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
    mapPickMode,
    activeRoutes,
    selectCountry,
    toggleCountryInMultiSelect,
    startMultiSelect,
    updateAnchorBounds,
    requestDismissPopover,
    dismissPanelOnMapMove,
  } = useAtlas();

  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const transformRef = useRef<ZoomTransform>(DEFAULT_TRANSFORM);
  const zoomStartTransformRef = useRef<ZoomTransform>(DEFAULT_TRANSFORM);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const svgPointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const didPanDuringGestureRef = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const animationFrameRef = useRef<number | null>(null);

  const dismissOnMoveRef = useRef(dismissPanelOnMapMove);
  dismissOnMoveRef.current = dismissPanelOnMapMove;

  const [transform, setTransform] = useState<ZoomTransform>(DEFAULT_TRANSFORM);
  const [isPanning, setIsPanning] = useState(false);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [hoverPill, setHoverPill] = useState<HoverPillState | null>(null);

  // Highlight both selected countries AND any destinations currently picked inside an open form
  const effectiveSelectedCodes = useMemo(() => {
    const set = new Set(selectedCountryCodes);
    if (mapPickMode?.type === 'destination') {
      for (const code of mapPickMode.selectedCodes) set.add(code);
    }
    return set;
  }, [mapPickMode, selectedCountryCodes]);

  const effectiveSelectedCountries = useMemo(
    () =>
      Array.from(effectiveSelectedCodes)
        .map((code) => worldMap.byCode.get(code))
        .filter((c): c is ProjectedCountry => Boolean(c)),
    [effectiveSelectedCodes, worldMap],
  );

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

  const projectScreenPointToMap = useCallback(
    (clientX: number, clientY: number): [number, number] | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const scaleX = rect.width / worldMap.width;
      const scaleY = rect.height / worldMap.height;
      const fitScale = Math.min(scaleX, scaleY);
      const offsetX = (rect.width - worldMap.width * fitScale) / 2;
      const offsetY = (rect.height - worldMap.height * fitScale) / 2;

      const svgX = (clientX - rect.left - offsetX) / fitScale;
      const svgY = (clientY - rect.top - offsetY) / fitScale;

      const t = transformRef.current;
      return [(svgX - t.x) / t.k, (svgY - t.y) / t.k];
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

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const behavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 14])
      .filter((event: Event & { button?: number; ctrlKey?: boolean; metaKey?: boolean; view?: Window | null }) => {
        if (event.type === 'wheel') return true;
        if (!event.view) return false;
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
          didPanDuringGestureRef.current = false;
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
            if (event.sourceEvent.type !== 'wheel') {
              didPanDuringGestureRef.current = true;
            }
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

  const handleSvgPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    svgPointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    didPanDuringGestureRef.current = false;
  };

  const handleSvgClick = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (didPanDuringGestureRef.current) {
      didPanDuringGestureRef.current = false;
      return;
    }
    const down = svgPointerDownPosRef.current;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) {
      return;
    }
    // Country paths call stopPropagation(), so clicks reaching the SVG are on empty ocean/background
    requestDismissPopover();
  };

  const handlePointerDown = (
    e: ReactPointerEvent<SVGPathElement>,
    country: ProjectedCountry,
  ) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    longPressTriggeredRef.current = false;
    cancelLongPress();

    if (e.button === 0 && !e.metaKey && !e.ctrlKey && !mapPickMode) {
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

    // Form "+ Add destination" map-pick mode: clicking adds/toggles country in the current trip
    if (mapPickMode?.type === 'destination') {
      mapPickMode.onToggle(country.code);
      return;
    }

    // Form custom stopover map-pick mode: clicking drops the stopover dot at exact lon/lat
    if (mapPickMode?.type === 'stopover') {
      const mapPt = projectScreenPointToMap(e.clientX, e.clientY);
      const lonLat = mapPt ? worldMap.invertPoint(mapPt[0], mapPt[1]) : null;
      if (lonLat) {
        mapPickMode.onPickLocation({
          lon: lonLat[0],
          lat: lonLat[1],
          countryCode: country.code,
        });
      }
      return;
    }

    if (e.metaKey || e.ctrlKey) {
      toggleCountryInMultiSelect(country.code);
      return;
    }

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
    const clampedX = Math.min(window.innerWidth - 210, Math.max(12, e.clientX + pillOffsetX));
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

  // Pre-project active stopover routes into Equal Earth map coordinates
  const projectedRoutes = useMemo(() => {
    return activeRoutes.map((route) => {
      const points = route.stopovers
        .map((stop) => {
          const pt = worldMap.projectPoint(stop.lon, stop.lat);
          return pt ? { stop, x: pt[0], y: pt[1] } : null;
        })
        .filter((p): p is { stop: (typeof route.stopovers)[number]; x: number; y: number } =>
          Boolean(p),
        );

      const pathD =
        points.length >= 2
          ? points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')
          : '';

      return { ...route, points, pathD };
    });
  }, [activeRoutes, worldMap]);

  const invK = 1 / transform.k;
  const dotRadius = 4.2 * invK;
  const dotStroke = 1.6 * invK;
  const labelFontSize = 10.5 * invK;
  const labelOffsetX = 7 * invK;
  const labelOffsetY = 3.5 * invK;

  return (
    <div className="map-stage">
      <svg
        ref={svgRef}
        className={`map-svg ${isPanning ? 'is-panning' : ''} ${
          mapPickMode ? 'is-picking' : ''
        }`}
        viewBox={`0 0 ${worldMap.width} ${worldMap.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Interactive flat 2D world atlas of visited countries"
        onPointerDown={handleSvgPointerDown}
        onClick={handleSvgClick}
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
              const isSelected = effectiveSelectedCodes.has(country.code);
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
            {effectiveSelectedCountries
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

          {/* Stopover routes layer — rendered crisply above selected/elevated countries */}
          {projectedRoutes.length > 0 && (
            <g className="map-routes-layer" aria-label="Trip stopover routes">
              {projectedRoutes.map((route) => (
                <g
                  key={route.id}
                  className="trip-route-group"
                  data-route-id={route.id}
                  data-route-color={route.color}
                >
                  {route.pathD && (
                    <>
                      <path
                        d={route.pathD}
                        className="trip-route-casing"
                        fill="none"
                        stroke="#FCFBF7"
                        strokeWidth={4.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                      <path
                        d={route.pathD}
                        className="trip-route-line"
                        fill="none"
                        stroke={route.color}
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={route.isDraft ? '5 4' : undefined}
                        vectorEffect="non-scaling-stroke"
                      />
                    </>
                  )}

                  {route.points.map(({ stop, x, y }) => (
                    <g key={stop.id} className="trip-route-stop" data-stopover-name={stop.name}>
                      <circle
                        cx={x}
                        cy={y}
                        r={dotRadius}
                        fill={route.color}
                        stroke="#FCFBF7"
                        strokeWidth={dotStroke}
                      />
                      <text
                        x={x + labelOffsetX}
                        y={y + labelOffsetY}
                        fontSize={labelFontSize}
                        className="trip-route-label"
                      >
                        {stop.name}
                      </text>
                    </g>
                  ))}
                </g>
              ))}
            </g>
          )}
        </g>
      </svg>

      {mapPickMode && (
        <div className="map-pick-banner" role="status" aria-live="polite">
          {mapPickMode.type === 'destination'
            ? 'Click any country on the map to add or remove it from this trip'
            : `Click on the map to place "${mapPickMode.pendingName}"`}
        </div>
      )}

      {hoverPill && !isPanning && (
        <div
          className="map-hover-pill"
          style={{ left: `${hoverPill.x}px`, top: `${hoverPill.y}px` }}
          aria-hidden="true"
        >
          {visitedCodes.has(hoverPill.country.code) && <span className="map-hover-pill-dot" />}
          <span>{hoverPill.country.name}</span>
          {mapPickMode?.type === 'destination' ? (
            <span className="map-hover-pill-meta">
              · {mapPickMode.selectedCodes.includes(hoverPill.country.code) ? 'In trip' : 'Click to add'}
            </span>
          ) : (
            visitedCodes.has(hoverPill.country.code) && (
              <span className="map-hover-pill-meta">
                · {tripsByCountry.get(hoverPill.country.code)?.length ?? 1}{' '}
                {(tripsByCountry.get(hoverPill.country.code)?.length ?? 1) === 1 ? 'trip' : 'trips'}
              </span>
            )
          )}
        </div>
      )}
    </div>
  );
});
