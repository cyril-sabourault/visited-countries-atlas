import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { TripStopover } from '../domain/types';
import {
  BASE_GLOBE_SCALE,
  computeGlobeCountriesProjectedBounds,
  projectGlobeWorldMap,
  type ProjectedCountry,
} from '../map/worldData';
import { useAtlas } from '../state/AtlasContext';
import { useDockedMapPanels } from '../state/MapPanelsContext';
import {
  collectRelatedTripCountries,
  computeDefaultFlatTransform,
  computeDefaultGlobeScale,
  computeFlatCenterOnPoint,
  computeFlatFocusTransform,
  computeFlatMinZoom,
  computeFlatTranslateExtent,
  computeFlatZoomAroundViewableCenter,
  computeGlobeDragSensitivity,
  computeGlobeFocusBaseScale,
  computeGlobeFocusForPoints,
  computeGlobePanelOffset,
  computeGlobeScaleForHeightChange,
  computeGlobeZoomToCursorRotation,
  computeStopoverMarkerMetrics,
  getAvailableScreenRect,
  type MapBox,
} from '../utils/cameraFraming';
import type { AnchorBounds } from '../utils/popoverPosition';
import { computeViewableMapRect } from '../utils/viewableMap';
import { useIsSmallViewport, useViewportSize } from '../utils/viewport';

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
const FOCUS_ANIMATION_MS = 900;
const RESET_ANIMATION_MS = 850;
const MAX_FLAT_ZOOM = 40;
const MAX_FLAT_FOCUS_ZOOM = 18;
const DEFAULT_GLOBE_ROTATION: [number, number] = [-12, -24];
const MIN_GLOBE_SCALE = 150;
const MAX_GLOBE_SCALE = 7600;

function getWindowViewport(fallbackWidth: number, fallbackHeight: number) {
  if (typeof window === 'undefined') {
    return { width: fallbackWidth, height: fallbackHeight };
  }
  return {
    width: window.innerWidth > 0 ? window.innerWidth : fallbackWidth,
    height: window.innerHeight > 0 ? window.innerHeight : fallbackHeight,
  };
}

function clampLatitude(lat: number): number {
  return Math.max(-75, Math.min(75, lat));
}

function normalizeLongitude(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export const WorldMapCanvas = forwardRef<WorldMapHandle>(function WorldMapCanvas(_props, ref) {
  const {
    worldMap,
    trips,
    preferences,
    visitedCodes,
    tripsByCountry,
    selectedCountryCodes,
    selectedCountries,
    panelOpen,
    mobilePanelHeight,
    allTripsOpen,
    settingsOpen,
    multiSelectActive,
    focusRequest,
    mapPickMode,
    activeRoutes,
    selectCountry,
    toggleCountryInMultiSelect,
    startMultiSelect,
    updateAnchorBounds,
    requestDismissPopover,
  } = useAtlas();

  const isGlobe = preferences.mapProjection === 'globe';
  const isSmallViewport = useIsSmallViewport();
  const viewportSize = useViewportSize();
  const dockedPanels = useDockedMapPanels();
  const dockedPanelsRef = useRef(dockedPanels);
  dockedPanelsRef.current = dockedPanels;

  const viewableMap = useMemo(
    () => computeViewableMapRect(viewportSize, dockedPanels),
    [dockedPanels, viewportSize],
  );
  const viewableMapRef = useRef(viewableMap);
  viewableMapRef.current = viewableMap;

  const effectivePanelMode = isSmallViewport ? 'side-panel' : preferences.panelMode;

  const getLiveViewportAndViewable = useCallback(() => {
    const rect = svgRef.current?.getBoundingClientRect();
    const viewport =
      rect && rect.width > 0 && rect.height > 0
        ? { width: rect.width, height: rect.height }
        : getWindowViewport(worldMap.width, worldMap.height);
    const viewable = computeViewableMapRect(viewport, dockedPanelsRef.current);
    return { viewport, viewable };
  }, [worldMap.height, worldMap.width]);

  const poleVerticalSpan = useMemo(() => {
    const north = worldMap.projectPoint(0, 89.9);
    const south = worldMap.projectPoint(0, -89.9);
    if (north && south && Math.abs(south[1] - north[1]) > 100) {
      return {
        minY: Math.min(north[1], south[1]),
        maxY: Math.max(north[1], south[1]),
      };
    }
    return { minY: 28, maxY: worldMap.height - 28 };
  }, [worldMap]);

  const computeInitialFlatTransform = useCallback(() => {
    const { viewport, viewable } = getLiveViewportAndViewable();
    return computeDefaultFlatTransform(
      worldMap.width,
      worldMap.height,
      viewport,
      poleVerticalSpan,
      MAX_FLAT_ZOOM,
      0.86,
      viewable,
    );
  }, [getLiveViewportAndViewable, poleVerticalSpan, worldMap.height, worldMap.width]);

  const computeInitialGlobeScale = useCallback(() => {
    const { viewport, viewable } = getLiveViewportAndViewable();
    return computeDefaultGlobeScale(
      worldMap.width,
      worldMap.height,
      viewport,
      MIN_GLOBE_SCALE,
      MAX_GLOBE_SCALE,
      0.84,
      viewable,
    );
  }, [getLiveViewportAndViewable, worldMap.height, worldMap.width]);

  const initialFlatTransformRef = useRef<ZoomTransform | null>(null);
  if (initialFlatTransformRef.current === null) {
    initialFlatTransformRef.current = computeDefaultFlatTransform(
      worldMap.width,
      worldMap.height,
      getWindowViewport(worldMap.width, worldMap.height),
      poleVerticalSpan,
      MAX_FLAT_ZOOM,
    );
  }
  const initialGlobeScaleRef = useRef<number | null>(null);
  if (initialGlobeScaleRef.current === null) {
    initialGlobeScaleRef.current = computeDefaultGlobeScale(
      worldMap.width,
      worldMap.height,
      getWindowViewport(worldMap.width, worldMap.height),
      MIN_GLOBE_SCALE,
      MAX_GLOBE_SCALE,
    );
  }

  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const transformRef = useRef<ZoomTransform>(initialFlatTransformRef.current);
  const flatTransformTargetRef = useRef<ZoomTransform | null>(null);
  const zoomStartTransformRef = useRef<ZoomTransform>(initialFlatTransformRef.current);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const svgPointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const didPanDuringGestureRef = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const animationFrameRef = useRef<number | null>(null);
  const lastFlatPanelLayoutRef = useRef<{
    sidePanelOpen: boolean;
    leftDrawerOpen: boolean;
    rightDrawerOpen: boolean;
    mobileBottomOccupied: number;
  }>({
    sidePanelOpen: false,
    leftDrawerOpen: false,
    rightDrawerOpen: false,
    mobileBottomOccupied: 0,
  });

  // Flat 2D pan/zoom state
  const [transform, setTransform] = useState<ZoomTransform>(() => initialFlatTransformRef.current!);
  const [isPanning, setIsPanning] = useState(false);
  const [isAnimatingFlat, setIsAnimatingFlat] = useState(false);

  // 3D Globe rotation, scale & panel-avoidance offset state
  const [globeRotation, setGlobeRotation] = useState<[number, number]>(DEFAULT_GLOBE_ROTATION);
  const [globeScale, setGlobeScale] = useState<number>(() => initialGlobeScaleRef.current!);
  const [globeOffset, setGlobeOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSpinning, setIsSpinning] = useState(false);
  const [isWheelZooming, setIsWheelZooming] = useState(false);
  const [isAnimatingGlobe, setIsAnimatingGlobe] = useState(false);
  const [isGlobeZoomAnimating, setIsGlobeZoomAnimating] = useState(false);
  const wheelEndTimerRef = useRef<number | null>(null);
  const globeRotationRef = useRef<[number, number]>(DEFAULT_GLOBE_ROTATION);
  const globeScaleRef = useRef<number>(initialGlobeScaleRef.current);
  const globeScaleTargetRef = useRef<number | null>(null);
  const globeScaleAnimActiveRef = useRef(false);
  const lastHandledFocusSeqRef = useRef<number>(0);
  const globeOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const globeOffsetFrameRef = useRef<number | null>(null);
  const lastGlobePanelLayoutRef = useRef<{
    sidePanelOpen: boolean;
    leftDrawerOpen: boolean;
    rightDrawerOpen: boolean;
    mobileBottomOccupied: number;
    wasSmallViewport: boolean;
    wasGlobe: boolean;
    selectionKey: string;
  }>({
    sidePanelOpen: false,
    leftDrawerOpen: false,
    rightDrawerOpen: false,
    mobileBottomOccupied: 0,
    wasSmallViewport: false,
    wasGlobe: false,
    selectionKey: '',
  });

  const globeDragSessionRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const activeGlobePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const globePinchSessionRef = useRef<{
    startDist: number;
    startScale: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);
  const globePendingFrameRef = useRef<number | null>(null);
  const globeZoomPendingFrameRef = useRef<number | null>(null);

  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [hoverPill, setHoverPill] = useState<HoverPillState | null>(null);

  // Active projected map: Flat Equal Earth (cached) OR Orthographic 3D Globe at fixed BASE_GLOBE_SCALE.
  // Scaling an orthographic projection is mathematically identical to scaling the SVG <g> around the center,
  // so zooming the 3D globe runs purely on the GPU with ZERO d3-geo re-projection per frame!
  const activeMap = useMemo(() => {
    if (!isGlobe) return worldMap;
    return projectGlobeWorldMap(
      true,
      globeRotation,
      BASE_GLOBE_SCALE,
      isSpinning || isWheelZooming || isAnimatingGlobe,
    );
  }, [
    globeRotation,
    isAnimatingGlobe,
    isGlobe,
    isSpinning,
    isWheelZooming,
    worldMap,
  ]);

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
        .map((code) => activeMap.byCode.get(code))
        .filter((c): c is ProjectedCountry => Boolean(c)),
    [activeMap, effectiveSelectedCodes],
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
    flatTransformTargetRef.current = null;
    globeScaleTargetRef.current = null;
    globeScaleAnimActiveRef.current = false;
    setIsAnimatingFlat(false);
    setIsAnimatingGlobe(false);
    setIsGlobeZoomAnimating(false);
  }, []);

  useEffect(() => {
    return () => {
      cancelLongPress();
      cancelTransformAnimation();
      if (globePendingFrameRef.current !== null) {
        window.cancelAnimationFrame(globePendingFrameRef.current);
      }
      if (globeZoomPendingFrameRef.current !== null) {
        window.cancelAnimationFrame(globeZoomPendingFrameRef.current);
      }
      if (globeOffsetFrameRef.current !== null) {
        window.cancelAnimationFrame(globeOffsetFrameRef.current);
      }
      if (wheelEndTimerRef.current !== null) {
        window.clearTimeout(wheelEndTimerRef.current);
      }
    };
  }, [cancelLongPress, cancelTransformAnimation]);

  // Smoothly shift the 3D globe into the open space between panels (left All Trips drawer / right Settings drawer / right Side Panel / mobile bottom sheet)
  // and dynamically adapt globe zoom on small-width screens when the bottom panel collapses, expands, or closes.
  const isSidePanelVisible =
    panelOpen && selectedCountries.length > 0 && effectivePanelMode === 'side-panel';
  const isLeftDrawerOpen = allTripsOpen;
  const isRightDrawerOpen = settingsOpen;
  const activeMobileBottomOccupied = isSmallViewport && isSidePanelVisible ? mobilePanelHeight : 0;
  const selectionKey = selectedCountryCodes.join(',');

  useEffect(() => {
    const cancelOffsetAnim = () => {
      if (globeOffsetFrameRef.current !== null) {
        window.cancelAnimationFrame(globeOffsetFrameRef.current);
        globeOffsetFrameRef.current = null;
      }
      globeScaleAnimActiveRef.current = false;
    };

    const getViewport = () => {
      const rect = svgRef.current?.getBoundingClientRect();
      return {
        width: rect && rect.width > 0 ? rect.width : window.innerWidth || activeMap.width,
        height: rect && rect.height > 0 ? rect.height : window.innerHeight || activeMap.height,
      };
    };

    const computeTarget = () => {
      if (!isGlobe || (!isSidePanelVisible && !isLeftDrawerOpen && !isRightDrawerOpen)) {
        return { x: 0, y: 0 };
      }
      return computeGlobePanelOffset(activeMap.width, activeMap.height, getViewport(), {
        sidePanelVisible: isSidePanelVisible,
        allTripsOpen: isLeftDrawerOpen,
        settingsOpen: isRightDrawerOpen,
        mobileBottomOccupied: activeMobileBottomOccupied,
      });
    };

    const prevLayout = lastGlobePanelLayoutRef.current;
    const nextLayout = {
      sidePanelOpen: isSidePanelVisible,
      leftDrawerOpen: isLeftDrawerOpen,
      rightDrawerOpen: isRightDrawerOpen,
      mobileBottomOccupied: activeMobileBottomOccupied,
      wasSmallViewport: isSmallViewport,
      wasGlobe: isGlobe,
      selectionKey,
    };
    lastGlobePanelLayoutRef.current = nextLayout;

    let targetScale: number | null = null;
    if (
      isGlobe &&
      prevLayout.wasGlobe &&
      isSmallViewport &&
      prevLayout.wasSmallViewport &&
      prevLayout.sidePanelOpen &&
      (!nextLayout.sidePanelOpen || prevLayout.selectionKey === nextLayout.selectionKey)
    ) {
      const baseScale = globeScaleTargetRef.current ?? globeScaleRef.current;
      targetScale = computeGlobeScaleForHeightChange(
        baseScale,
        getViewport(),
        prevLayout,
        nextLayout,
        MIN_GLOBE_SCALE,
        MAX_GLOBE_SCALE,
      );
      if (targetScale !== null && animationFrameRef.current !== null) {
        // Focus rotation is still in flight — seamlessly redirect its scale target without canceling rotation
        globeScaleTargetRef.current = targetScale;
        targetScale = null;
      }
    }

    const animateOffsetTo = (
      target: { x: number; y: number },
      nextScale: number | null,
      animate: boolean,
    ) => {
      cancelOffsetAnim();
      const start = globeOffsetRef.current;
      const startScale = globeScaleRef.current;
      const hasOffsetDelta =
        Math.abs(target.x - start.x) >= 0.5 || Math.abs(target.y - start.y) >= 0.5;
      const hasScaleDelta = nextScale !== null && Math.abs(nextScale - startScale) >= 0.5;

      if (!hasOffsetDelta && !hasScaleDelta) {
        globeOffsetRef.current = target;
        setGlobeOffset(target);
        return;
      }

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (!animate || prefersReduced || typeof window.requestAnimationFrame !== 'function') {
        globeOffsetRef.current = target;
        setGlobeOffset(target);
        if (hasScaleDelta && nextScale !== null) {
          globeScaleRef.current = nextScale;
          setGlobeScale(nextScale);
        }
        return;
      }

      const duration = 680;
      let startTime: number | null = null;
      globeScaleAnimActiveRef.current = hasScaleDelta;

      const step = (now: number) => {
        if (startTime === null) startTime = now;
        const rawT = Math.max(0, Math.min(1, (now - startTime) / duration));
        const ease = 1 - Math.pow(1 - rawT, 3);
        if (hasOffsetDelta) {
          const cur = {
            x: start.x + (target.x - start.x) * ease,
            y: start.y + (target.y - start.y) * ease,
          };
          globeOffsetRef.current = cur;
          setGlobeOffset(cur);
        }
        if (hasScaleDelta && nextScale !== null && globeScaleAnimActiveRef.current) {
          const curScale = startScale + (nextScale - startScale) * ease;
          globeScaleRef.current = curScale;
          setGlobeScale(curScale);
        }

        if (rawT < 1) {
          globeOffsetFrameRef.current = window.requestAnimationFrame(step);
        } else {
          globeOffsetFrameRef.current = null;
          globeScaleAnimActiveRef.current = false;
        }
      };

      globeOffsetFrameRef.current = window.requestAnimationFrame(step);
    };

    animateOffsetTo(computeTarget(), targetScale, isGlobe);

    const onResize = () => {
      animateOffsetTo(computeTarget(), null, false);
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelOffsetAnim();
      window.removeEventListener('resize', onResize);
    };
  }, [
    activeMap.height,
    activeMap.width,
    activeMobileBottomOccupied,
    isGlobe,
    isLeftDrawerOpen,
    isRightDrawerOpen,
    isSidePanelVisible,
    isSmallViewport,
    selectionKey,
  ]);

  // Clear hover pill cleanly when switching projections
  useEffect(() => {
    setHoveredCode(null);
    setHoverPill(null);
    setIsPanning(false);
    setIsSpinning(false);
    setIsWheelZooming(false);
    if (wheelEndTimerRef.current !== null) {
      window.clearTimeout(wheelEndTimerRef.current);
      wheelEndTimerRef.current = null;
    }
    globeDragSessionRef.current = null;
    globePinchSessionRef.current = null;
    activeGlobePointersRef.current.clear();
  }, [isGlobe]);

  const projectMapPointToScreen = useCallback(
    (
      mapX: number,
      mapY: number,
      transformOverride?: ZoomTransform,
    ): { x: number; y: number } | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      const hasRect = rect.width > 0 && rect.height > 0;
      const rectLeft = hasRect ? rect.left : 0;
      const rectTop = hasRect ? rect.top : 0;
      const fallback = hasRect ? null : getWindowViewport(activeMap.width, activeMap.height);
      const rectWidth = hasRect ? rect.width : fallback!.width;
      const rectHeight = hasRect ? rect.height : fallback!.height;
      if (rectWidth === 0 || rectHeight === 0) return null;

      const scaleX = rectWidth / activeMap.width;
      const scaleY = rectHeight / activeMap.height;
      const fitScale = Math.min(scaleX, scaleY);
      const offsetX = (rectWidth - activeMap.width * fitScale) / 2;
      const offsetY = (rectHeight - activeMap.height * fitScale) / 2;

      const getCurrentTransform = () => {
        if (transformOverride && !isGlobe) return transformOverride;
        if (!isGlobe) return transformRef.current;
        const k = globeScaleRef.current / BASE_GLOBE_SCALE;
        const off = globeOffsetRef.current;
        return zoomIdentity
          .translate(
            (activeMap.width / 2) * (1 - k) + off.x,
            (activeMap.height / 2) * (1 - k) + off.y,
          )
          .scale(k);
      };

      const t = getCurrentTransform();
      const tx = mapX * t.k + t.x;
      const ty = mapY * t.k + t.y;

      return {
        x: rectLeft + offsetX + tx * fitScale,
        y: rectTop + offsetY + ty * fitScale,
      };
    },
    [activeMap.height, activeMap.width, isGlobe],
  );

  const projectScreenPointToMap = useCallback(
    (clientX: number, clientY: number): [number, number] | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const scaleX = rect.width / activeMap.width;
      const scaleY = rect.height / activeMap.height;
      const fitScale = Math.min(scaleX, scaleY);
      const offsetX = (rect.width - activeMap.width * fitScale) / 2;
      const offsetY = (rect.height - activeMap.height * fitScale) / 2;

      const svgX = (clientX - rect.left - offsetX) / fitScale;
      const svgY = (clientY - rect.top - offsetY) / fitScale;

      if (isGlobe) {
        const k = globeScaleRef.current / BASE_GLOBE_SCALE;
        const off = globeOffsetRef.current;
        const tx = (activeMap.width / 2) * (1 - k) + off.x;
        const ty = (activeMap.height / 2) * (1 - k) + off.y;
        return [(svgX - tx) / k, (svgY - ty) / k];
      }
      const t = transformRef.current;
      return [(svgX - t.x) / t.k, (svgY - t.y) / t.k];
    },
    [activeMap.height, activeMap.width, isGlobe],
  );

  const computeScreenBoundsForCountries = useCallback(
    (
      countries: ProjectedCountry[],
      transformOverride?: ZoomTransform,
      stopovers?: readonly TripStopover[],
    ): AnchorBounds | null => {
      if (countries.length === 0 && (!stopovers || stopovers.length === 0)) return null;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const c of countries) {
        const metrics = activeMap.getCountryMetrics(c.code);
        if (!metrics) continue;
        const [[bx0, by0], [bx1, by1]] =
          !isGlobe && metrics.bounds[1][0] - metrics.bounds[0][0] > activeMap.width * 0.65
            ? metrics.primaryBounds
            : metrics.bounds;
        if (bx0 < minX) minX = bx0;
        if (by0 < minY) minY = by0;
        if (bx1 > maxX) maxX = bx1;
        if (by1 > maxY) maxY = by1;
      }

      if (stopovers) {
        for (const stop of stopovers) {
          const pt = activeMap.projectPoint(stop.lon, stop.lat);
          if (!pt) continue;
          if (pt[0] < minX) minX = pt[0];
          if (pt[1] < minY) minY = pt[1];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] > maxY) maxY = pt[1];
        }
      }

      if (!Number.isFinite(minX)) return null;

      const topLeft = projectMapPointToScreen(minX, minY, transformOverride);
      const bottomRight = projectMapPointToScreen(maxX, maxY, transformOverride);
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
    [activeMap, isGlobe, projectMapPointToScreen],
  );

  const computeAnticipatedGlobeAnchorBounds = useCallback(
    (
      countryCodes: string[],
      targetRotation: [number, number],
      targetScale: number,
      viewport: { width: number; height: number },
      targetOffset: { x: number; y: number },
      stopovers?: readonly TripStopover[],
    ): AnchorBounds | null => {
      const extraPoints = stopovers?.map((s): [number, number] => [s.lon, s.lat]);
      const svgBounds = computeGlobeCountriesProjectedBounds(
        countryCodes,
        targetRotation,
        BASE_GLOBE_SCALE,
        extraPoints,
      );
      if (!svgBounds) return null;

      const rect = svgRef.current?.getBoundingClientRect();
      const rectLeft = rect && rect.width > 0 ? rect.left : 0;
      const rectTop = rect && rect.height > 0 ? rect.top : 0;
      const rectWidth = rect && rect.width > 0 ? rect.width : viewport.width;
      const rectHeight = rect && rect.height > 0 ? rect.height : viewport.height;
      if (rectWidth <= 0 || rectHeight <= 0) return null;

      const fitScale = Math.min(rectWidth / worldMap.width, rectHeight / worldMap.height);
      if (fitScale <= 0) return null;
      const offsetX = (rectWidth - worldMap.width * fitScale) / 2;
      const offsetY = (rectHeight - worldMap.height * fitScale) / 2;

      const k = targetScale / BASE_GLOBE_SCALE;
      const tx = (worldMap.width / 2) * (1 - k) + targetOffset.x;
      const ty = (worldMap.height / 2) * (1 - k) + targetOffset.y;

      const [[bx0, by0], [bx1, by1]] = svgBounds;
      const left = rectLeft + offsetX + (bx0 * k + tx) * fitScale;
      const top = rectTop + offsetY + (by0 * k + ty) * fitScale;
      const right = rectLeft + offsetX + (bx1 * k + tx) * fitScale;
      const bottom = rectTop + offsetY + (by1 * k + ty) * fitScale;

      return {
        left,
        top,
        right,
        bottom,
        cx: (left + right) / 2,
        cy: (top + bottom) / 2,
      };
    },
    [worldMap.height, worldMap.width],
  );

  // Sync popover anchor bounding box whenever selection, trips, view, or viewport settles.
  // Includes all countries and stopovers from every trip related to the selected country(ies).
  useEffect(() => {
    // Guard with live camera refs as well as React state: when a focusRequest is handled inside
    // useLayoutEffect (e.g. picking from Search or All Trips), React can flush this passive effect
    // from the pre-animation commit before the animation state flags re-render.
    const hasPendingCameraUpdate =
      animationFrameRef.current !== null ||
      (isGlobe
        ? globeRotationRef.current[0] !== globeRotation[0] ||
          globeRotationRef.current[1] !== globeRotation[1] ||
          globeScaleRef.current !== globeScale
        : transformRef.current.x !== transform.x ||
          transformRef.current.y !== transform.y ||
          transformRef.current.k !== transform.k);

    if (
      !panelOpen ||
      selectedCountries.length === 0 ||
      isSpinning ||
      isWheelZooming ||
      isAnimatingGlobe ||
      isGlobeZoomAnimating ||
      isAnimatingFlat ||
      hasPendingCameraUpdate
    ) {
      return;
    }

    const { countryCodes: relatedCodes, stopovers: relatedStopovers } =
      collectRelatedTripCountries(selectedCountryCodes, trips);
    const visibleAnchorCountries = relatedCodes
      .map((code) => activeMap.byCode.get(code))
      .filter((c): c is ProjectedCountry => Boolean(c));
    if (visibleAnchorCountries.length === 0) return;

    const sync = () => {
      if (animationFrameRef.current !== null) return;
      const bounds = computeScreenBoundsForCountries(
        visibleAnchorCountries,
        undefined,
        relatedStopovers,
      );
      if (bounds) updateAnchorBounds(bounds);
    };

    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [
    activeMap,
    computeScreenBoundsForCountries,
    globeRotation,
    globeScale,
    isAnimatingFlat,
    isAnimatingGlobe,
    isGlobe,
    isGlobeZoomAnimating,
    isSpinning,
    isWheelZooming,
    panelOpen,
    selectedCountries,
    selectedCountryCodes,
    transform,
    trips,
    updateAnchorBounds,
  ]);

  // Flat 2D mode: attach d3-zoom for smooth wheel/pinch zoom & pan
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || isGlobe) return;

    const behavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, MAX_FLAT_ZOOM])
      .filter((event: Event & { button?: number; ctrlKey?: boolean; metaKey?: boolean; view?: Window | null }) => {
        if (event.type === 'wheel') return true;
        if (!event.view) return false;
        if (event.metaKey || event.ctrlKey) return false;
        return !event.button;
      })
      .translateExtent([
        [-worldMap.width * 0.45, -worldMap.height * 0.35],
        [worldMap.width * 1.45, worldMap.height * 1.35],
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
  }, [cancelLongPress, cancelTransformAnimation, isGlobe, worldMap.height, worldMap.width]);

  // Keep Flat 2D pan bounds (translateExtent) and minimum zoom (scaleExtent) synced to the viewable map
  useEffect(() => {
    const behavior = zoomBehaviorRef.current;
    if (!behavior || isGlobe) return;
    const { viewport, viewable } = getLiveViewportAndViewable();
    const minScale = computeFlatMinZoom(worldMap.width, worldMap.height, viewport, viewable);
    const extent = computeFlatTranslateExtent(worldMap.width, worldMap.height, viewport, viewable);
    behavior.scaleExtent([minScale, MAX_FLAT_ZOOM]);
    behavior.translateExtent(extent);
  }, [getLiveViewportAndViewable, isGlobe, viewableMap, viewportSize, worldMap.height, worldMap.width]);

  // 3D Globe mode: wheel zoom-to-cursor + drag-to-spin + pinch-to-midpoint listeners
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !isGlobe) return;

    const getGlobeViewport = (): { width: number; height: number } => {
      const rect = svgEl.getBoundingClientRect();
      const hasRect = rect.width > 0 && rect.height > 0;
      return {
        width: hasRect ? rect.width : window.innerWidth || worldMap.width,
        height: hasRect ? rect.height : window.innerHeight || worldMap.height,
      };
    };

    const getGlobeCursorOffsetSvg = (clientX: number, clientY: number): { dx: number; dy: number } | null => {
      const rect = svgEl.getBoundingClientRect();
      const hasRect = rect.width > 0 && rect.height > 0;
      const rectLeft = hasRect ? rect.left : 0;
      const rectTop = hasRect ? rect.top : 0;
      const rectW = hasRect ? rect.width : window.innerWidth || worldMap.width;
      const rectH = hasRect ? rect.height : window.innerHeight || worldMap.height;
      if (rectW <= 0 || rectH <= 0) return null;

      const fitScale = Math.min(rectW / worldMap.width, rectH / worldMap.height);
      if (fitScale <= 0) return null;
      const offsetX = (rectW - worldMap.width * fitScale) / 2;
      const offsetY = (rectH - worldMap.height * fitScale) / 2;

      const svgX = (clientX - rectLeft - offsetX) / fitScale;
      const svgY = (clientY - rectTop - offsetY) / fitScale;
      const off = globeOffsetRef.current;

      return {
        dx: svgX - (worldMap.width / 2 + off.x),
        dy: svgY - (worldMap.height / 2 + off.y),
      };
    };

    let wheelRotDirty = false;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelTransformAnimation();
      const factor = Math.exp(-e.deltaY * 0.0018);
      const prevScale = globeScaleRef.current;
      const nextScale = Math.max(
        MIN_GLOBE_SCALE,
        Math.min(MAX_GLOBE_SCALE, prevScale * factor),
      );
      if (Math.abs(nextScale - prevScale) < 1e-4) return;

      const cursorOffsetSvg = getGlobeCursorOffsetSvg(e.clientX, e.clientY);
      let rotationChanged = false;
      if (cursorOffsetSvg) {
        const prevRot = globeRotationRef.current;
        const nextRot = computeGlobeZoomToCursorRotation({
          currentRotation: prevRot,
          currentScale: prevScale,
          nextScale,
          cursorOffsetSvg,
        });
        if (nextRot[0] !== prevRot[0] || nextRot[1] !== prevRot[1]) {
          globeRotationRef.current = nextRot;
          rotationChanged = true;
          wheelRotDirty = true;
        }
      }

      globeScaleRef.current = nextScale;

      if (rotationChanged) {
        setIsWheelZooming(true);
        setHoverPill(null);
        if (wheelEndTimerRef.current !== null) {
          window.clearTimeout(wheelEndTimerRef.current);
        }
        wheelEndTimerRef.current = window.setTimeout(() => {
          wheelEndTimerRef.current = null;
          setIsWheelZooming(false);
        }, 140);
      }

      if (globeZoomPendingFrameRef.current === null) {
        globeZoomPendingFrameRef.current = window.requestAnimationFrame(() => {
          globeZoomPendingFrameRef.current = null;
          setGlobeScale(globeScaleRef.current);
          if (wheelRotDirty) {
            wheelRotDirty = false;
            setGlobeRotation([...globeRotationRef.current]);
          }
        });
      }
    };

    const onWindowPointerMove = (e: PointerEvent) => {
      const activePointers = activeGlobePointersRef.current;
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Multi-touch pinch-to-zoom anchored at midpoint (with gentle midpoint drag spin)
      const pinch = globePinchSessionRef.current;
      if (pinch && activePointers.size >= 2) {
        const [p1, p2] = Array.from(activePointers.values());
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const dx = midX - pinch.lastMidX;
        const dy = midY - pinch.lastMidY;
        pinch.lastMidX = midX;
        pinch.lastMidY = midY;

        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (dist > 4) {
          const prevScale = globeScaleRef.current;
          const nextScale = Math.max(
            MIN_GLOBE_SCALE,
            Math.min(MAX_GLOBE_SCALE, pinch.startScale * (dist / pinch.startDist)),
          );
          const cursorOffsetSvg = getGlobeCursorOffsetSvg(midX, midY);
          if (cursorOffsetSvg) {
            const prevRot = globeRotationRef.current;
            const nextRot = computeGlobeZoomToCursorRotation({
              currentRotation: prevRot,
              currentScale: prevScale,
              nextScale,
              cursorOffsetSvg,
            });
            if (nextRot[0] !== prevRot[0] || nextRot[1] !== prevRot[1]) {
              globeRotationRef.current = nextRot;
              wheelRotDirty = true;
            }
          }
          globeScaleRef.current = nextScale;
          if (globeZoomPendingFrameRef.current === null) {
            globeZoomPendingFrameRef.current = window.requestAnimationFrame(() => {
              globeZoomPendingFrameRef.current = null;
              setGlobeScale(globeScaleRef.current);
              if (wheelRotDirty) {
                wheelRotDirty = false;
                setGlobeRotation([...globeRotationRef.current]);
              }
            });
          }
        }

        if (Math.hypot(dx, dy) > 0.25) {
          const sensitivity = computeGlobeDragSensitivity(
            globeScaleRef.current,
            BASE_GLOBE_SCALE,
            worldMap.width,
            worldMap.height,
            getGlobeViewport(),
          );
          const [curLon, curLat] = globeRotationRef.current;
          globeRotationRef.current = [
            normalizeLongitude(curLon + dx * sensitivity),
            clampLatitude(curLat - dy * sensitivity),
          ];
          if (globePendingFrameRef.current === null) {
            globePendingFrameRef.current = window.requestAnimationFrame(() => {
              globePendingFrameRef.current = null;
              setGlobeRotation([...globeRotationRef.current]);
            });
          }
        }
        return;
      }

      const session = globeDragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      const dx = e.clientX - session.lastX;
      const dy = e.clientY - session.lastY;
      session.lastX = e.clientX;
      session.lastY = e.clientY;

      if (!session.moved) {
        if (Math.hypot(e.clientX - session.startX, e.clientY - session.startY) < 4) return;
        session.moved = true;
        didPanDuringGestureRef.current = true;
        cancelLongPress();
        setIsSpinning(true);
        setHoverPill(null);
      }

      const sensitivity = computeGlobeDragSensitivity(
        globeScaleRef.current,
        BASE_GLOBE_SCALE,
        worldMap.width,
        worldMap.height,
        getGlobeViewport(),
      );
      const [curLon, curLat] = globeRotationRef.current;
      const nextRot: [number, number] = [
        normalizeLongitude(curLon + dx * sensitivity),
        clampLatitude(curLat - dy * sensitivity),
      ];
      globeRotationRef.current = nextRot;

      if (globePendingFrameRef.current === null) {
        globePendingFrameRef.current = window.requestAnimationFrame(() => {
          globePendingFrameRef.current = null;
          setGlobeRotation([...globeRotationRef.current]);
        });
      }
    };

    const endSpin = (e: PointerEvent) => {
      const activePointers = activeGlobePointersRef.current;
      activePointers.delete(e.pointerId);

      if (globePinchSessionRef.current) {
        if (activePointers.size >= 2) {
          // Re-anchor pinch to the remaining two fingers cleanly
          const [p1, p2] = Array.from(activePointers.values());
          globePinchSessionRef.current = {
            startDist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
            startScale: globeScaleRef.current,
            lastMidX: (p1.x + p2.x) / 2,
            lastMidY: (p1.y + p2.y) / 2,
          };
          return;
        }

        globePinchSessionRef.current = null;
        if (activePointers.size === 1) {
          // Seamless handoff to the remaining single finger without jumping or triggering a click
          const [remainingId, pos] = Array.from(activePointers.entries())[0];
          globeDragSessionRef.current = {
            pointerId: remainingId,
            lastX: pos.x,
            lastY: pos.y,
            startX: pos.x,
            startY: pos.y,
            moved: true,
          };
          return;
        }

        globeDragSessionRef.current = null;
        setIsSpinning(false);
        return;
      }

      const session = globeDragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;
      globeDragSessionRef.current = null;
      setIsSpinning(false);
    };

    const onGlobePointerDown = (e: PointerEvent) => {
      if (!(e.pointerType === 'touch' || (e.button === 0 && !e.metaKey && !e.ctrlKey))) return;
      cancelTransformAnimation();
      const activePointers = activeGlobePointersRef.current;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size >= 2) {
        // Transition cleanly into two-finger pinch-to-zoom
        cancelLongPress();
        didPanDuringGestureRef.current = true;
        globeDragSessionRef.current = null;
        const [p1, p2] = Array.from(activePointers.values());
        globePinchSessionRef.current = {
          startDist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
          startScale: globeScaleRef.current,
          lastMidX: (p1.x + p2.x) / 2,
          lastMidY: (p1.y + p2.y) / 2,
        };
        setIsSpinning(true);
        setHoverPill(null);
        return;
      }

      didPanDuringGestureRef.current = false;
      globeDragSessionRef.current = {
        pointerId: e.pointerId,
        lastX: e.clientX,
        lastY: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
    };

    const preventGesture = (e: Event) => {
      e.preventDefault();
    };

    svgEl.addEventListener('wheel', onWheel, { passive: false });
    svgEl.addEventListener('pointerdown', onGlobePointerDown);
    svgEl.addEventListener('gesturestart', preventGesture);
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', endSpin);
    window.addEventListener('pointercancel', endSpin);

    return () => {
      svgEl.removeEventListener('wheel', onWheel);
      svgEl.removeEventListener('pointerdown', onGlobePointerDown);
      svgEl.removeEventListener('gesturestart', preventGesture);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', endSpin);
      window.removeEventListener('pointercancel', endSpin);
    };
  }, [cancelLongPress, cancelTransformAnimation, isGlobe, worldMap.height, worldMap.width]);

  const applyTransform = useCallback(
    (next: ZoomTransform, animate = false, duration = 480) => {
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
      flatTransformTargetRef.current = next;
      let startTime: number | null = null;
      setIsAnimatingFlat(true);

      const step = (now: number) => {
        if (startTime === null) startTime = now;
        const rawT = Math.max(0, Math.min(1, (now - startTime) / duration));
        const ease = 1 - Math.pow(1 - rawT, 3);
        const activeTarget = flatTransformTargetRef.current ?? next;
        const cur = zoomIdentity
          .translate(
            start.x + (activeTarget.x - start.x) * ease,
            start.y + (activeTarget.y - start.y) * ease,
          )
          .scale(start.k + (activeTarget.k - start.k) * ease);

        transformRef.current = cur;
        setTransform(cur);
        select(svgEl).call(behavior.transform, cur);

        if (rawT < 1) {
          animationFrameRef.current = window.requestAnimationFrame(step);
        } else {
          animationFrameRef.current = null;
          flatTransformTargetRef.current = null;
          setIsAnimatingFlat(false);
        }
      };

      animationFrameRef.current = window.requestAnimationFrame(step);
    },
    [cancelTransformAnimation],
  );

  const animateGlobeTo = useCallback(
    (targetRotation: [number, number], targetScale: number, duration = 560) => {
      cancelTransformAnimation();

      const [startLon, startLat] = globeRotationRef.current;
      const startScale = globeScaleRef.current;
      const deltaLon = (((targetRotation[0] - startLon + 540) % 360) + 360) % 360 - 180;
      const deltaLat = targetRotation[1] - startLat;
      const isRotating = Math.abs(deltaLon) > 0.01 || Math.abs(deltaLat) > 0.01;
      const isZooming = Math.abs(targetScale - startScale) > 0.5;

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (
        prefersReduced ||
        typeof window.requestAnimationFrame !== 'function' ||
        (!isRotating && !isZooming)
      ) {
        globeRotationRef.current = targetRotation;
        globeScaleRef.current = targetScale;
        setGlobeRotation(targetRotation);
        setGlobeScale(targetScale);
        return;
      }

      globeScaleTargetRef.current = targetScale;

      let startTime: number | null = null;
      if (isRotating) {
        setIsAnimatingGlobe(true);
      }
      if (isZooming) {
        setIsGlobeZoomAnimating(true);
      }

      const step = (now: number) => {
        if (startTime === null) startTime = now;
        const rawT = Math.max(0, Math.min(1, (now - startTime) / duration));
        const ease = 1 - Math.pow(1 - rawT, 3);
        if (isRotating) {
          const nextRot: [number, number] = [
            normalizeLongitude(startLon + deltaLon * ease),
            clampLatitude(startLat + deltaLat * ease),
          ];
          globeRotationRef.current = nextRot;
          setGlobeRotation(nextRot);
        }
        const activeTargetScale = globeScaleTargetRef.current ?? targetScale;
        const nextScale = startScale + (activeTargetScale - startScale) * ease;
        globeScaleRef.current = nextScale;
        setGlobeScale(nextScale);

        if (rawT < 1) {
          animationFrameRef.current = window.requestAnimationFrame(step);
        } else {
          animationFrameRef.current = null;
          globeScaleTargetRef.current = null;
          if (isRotating) {
            setIsAnimatingGlobe(false);
          }
          if (isZooming) {
            setIsGlobeZoomAnimating(false);
          }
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
        if (isGlobe) {
          const nextScale = Math.min(MAX_GLOBE_SCALE, globeScaleRef.current * 1.45);
          animateGlobeTo(globeRotationRef.current, nextScale);
          return;
        }
        const { viewport, viewable } = getLiveViewportAndViewable();
        const minScale = computeFlatMinZoom(worldMap.width, worldMap.height, viewport, viewable);
        const next = computeFlatZoomAroundViewableCenter({
          current: transformRef.current,
          factor: 1.55,
          mapWidth: worldMap.width,
          mapHeight: worldMap.height,
          viewport,
          viewable,
          minScale,
          maxScale: MAX_FLAT_ZOOM,
        });
        applyTransform(next, true);
      },
      zoomOut: () => {
        if (isGlobe) {
          const nextScale = Math.max(MIN_GLOBE_SCALE, globeScaleRef.current / 1.45);
          animateGlobeTo(globeRotationRef.current, nextScale);
          return;
        }
        const { viewport, viewable } = getLiveViewportAndViewable();
        const minScale = computeFlatMinZoom(worldMap.width, worldMap.height, viewport, viewable);
        const next = computeFlatZoomAroundViewableCenter({
          current: transformRef.current,
          factor: 1 / 1.55,
          mapWidth: worldMap.width,
          mapHeight: worldMap.height,
          viewport,
          viewable,
          minScale,
          maxScale: MAX_FLAT_ZOOM,
        });
        applyTransform(next, true);
      },
      resetView: () => {
        if (isGlobe) {
          animateGlobeTo(DEFAULT_GLOBE_ROTATION, computeInitialGlobeScale(), RESET_ANIMATION_MS);
          return;
        }
        applyTransform(computeInitialFlatTransform(), true, RESET_ANIMATION_MS);
      },
    }),
    [
      animateGlobeTo,
      applyTransform,
      computeInitialFlatTransform,
      computeInitialGlobeScale,
      getLiveViewportAndViewable,
      isGlobe,
      worldMap.height,
      worldMap.width,
    ],
  );

  // Smoothly center & zoom on selected country(ies) plus all countries/stopovers from related trips,
  // returning anticipated popover anchor bounds covering the same full set of related countries.
  const focusSelection = useCallback(
    (
      countryCodes: string[],
      duration = FOCUS_ANIMATION_MS,
    ): { flatTransform: ZoomTransform | null; anchorBounds: AnchorBounds | null } => {
      const { countryCodes: relatedCountryCodes, stopovers: matchingStopovers } =
        collectRelatedTripCountries(countryCodes, trips);

      const frameItems = relatedCountryCodes
        .map((code) => worldMap.byCode.get(code))
        .filter((c): c is ProjectedCountry => Boolean(c));
      if (frameItems.length === 0) return { flatTransform: null, anchorBounds: null };
      const frameCodes = frameItems.map((item) => item.code);

      const rect = svgRef.current?.getBoundingClientRect();
      const viewport = {
        width: rect && rect.width > 0 ? rect.width : window.innerWidth || worldMap.width,
        height: rect && rect.height > 0 ? rect.height : window.innerHeight || worldMap.height,
      };
      const sidePanelOpen = effectivePanelMode === 'side-panel';
      const leftDrawerOpen = isLeftDrawerOpen;
      const rightDrawerOpen = isRightDrawerOpen;
      const isSameSelection = isSidePanelVisible && countryCodes.join(',') === selectionKey;
      const mobileBottomOccupied = isSmallViewport && isSameSelection ? mobilePanelHeight : 0;

      if (isGlobe) {
        const points: Array<[number, number]> = [];
        const includeBoundsCorners = frameItems.length > 1 || isSmallViewport;
        if (!includeBoundsCorners) {
          points.push(frameItems[0].geoCentroid);
        } else {
          for (const item of frameItems) {
            points.push(item.geoCentroid);
            const [[x0, y0], [x1, y1]] =
              item.bounds[1][0] - item.bounds[0][0] > worldMap.width * 0.65
                ? item.primaryBounds
                : item.bounds;
            for (const [bx, by] of [
              [x0, y0],
              [x1, y0],
              [x0, y1],
              [x1, y1],
            ]) {
              const lonLat = worldMap.invertPoint(bx, by);
              if (lonLat) points.push(lonLat);
            }
          }
          for (const stop of matchingStopovers) {
            points.push([stop.lon, stop.lat]);
          }
        }
        const effectiveBaseScale = computeGlobeFocusBaseScale(
          worldMap.width,
          worldMap.height,
          viewport,
          { sidePanelOpen, leftDrawerOpen, rightDrawerOpen, mobileBottomOccupied },
          BASE_GLOBE_SCALE,
        );
        const fallbackArea = frameItems.length === 1 ? frameItems[0].area : 2500;
        const globeFillRatio = isSmallViewport ? (frameItems.length > 1 ? 0.64 : 0.6) : 0.58;
        const target = computeGlobeFocusForPoints(
          points,
          effectiveBaseScale,
          MIN_GLOBE_SCALE,
          MAX_GLOBE_SCALE,
          fallbackArea,
          {
            fillRatio: globeFillRatio,
            anchorCenter: frameItems.length === 1 ? frameItems[0].geoCentroid : undefined,
          },
        );
        const targetOffset =
          sidePanelOpen || leftDrawerOpen || rightDrawerOpen
            ? computeGlobePanelOffset(worldMap.width, worldMap.height, viewport, {
                sidePanelVisible: sidePanelOpen,
                allTripsOpen: leftDrawerOpen,
                settingsOpen: rightDrawerOpen,
                mobileBottomOccupied,
              })
            : { x: 0, y: 0 };
        const anticipatedBounds = computeAnticipatedGlobeAnchorBounds(
          frameCodes,
          target.rotation,
          target.scale,
          viewport,
          targetOffset,
          matchingStopovers,
        );
        animateGlobeTo(target.rotation, target.scale, duration);
        return { flatTransform: null, anchorBounds: anticipatedBounds };
      }

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const item of frameItems) {
        const [[x0, y0], [x1, y1]] =
          item.bounds[1][0] - item.bounds[0][0] > worldMap.width * 0.65
            ? item.primaryBounds
            : item.bounds;
        if (x0 < minX) minX = x0;
        if (y0 < minY) minY = y0;
        if (x1 > maxX) maxX = x1;
        if (y1 > maxY) maxY = y1;
      }

      // Ensure any stopover point sitting just outside primaryBounds is also included
      for (const stop of matchingStopovers) {
        const pt = worldMap.projectPoint(stop.lon, stop.lat);
        if (!pt) continue;
        if (pt[0] < minX) minX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] > maxY) maxY = pt[1];
      }

      const targetBox: MapBox = { minX, minY, maxX, maxY };
      const fillRatio = isSmallViewport
        ? frameItems.length > 1
          ? 0.82
          : 0.8
        : frameItems.length > 1
          ? 0.66
          : 0.64;

      const next = computeFlatFocusTransform({
        mapWidth: worldMap.width,
        mapHeight: worldMap.height,
        viewport,
        sidePanelOpen,
        leftDrawerOpen,
        rightDrawerOpen,
        mobileBottomOccupied,
        targetBox,
        fillRatio,
        minScale: 1,
        maxScale: isSmallViewport ? MAX_FLAT_ZOOM : MAX_FLAT_FOCUS_ZOOM,
      });

      lastFlatPanelLayoutRef.current = {
        sidePanelOpen,
        leftDrawerOpen,
        rightDrawerOpen,
        mobileBottomOccupied,
      };
      applyTransform(next, true, duration);
      const flatAnchorBounds = computeScreenBoundsForCountries(
        frameItems,
        next,
        matchingStopovers,
      );
      return { flatTransform: next, anchorBounds: flatAnchorBounds };
    },
    [
      animateGlobeTo,
      applyTransform,
      computeAnticipatedGlobeAnchorBounds,
      computeScreenBoundsForCountries,
      effectivePanelMode,
      isGlobe,
      isLeftDrawerOpen,
      isRightDrawerOpen,
      isSidePanelVisible,
      isSmallViewport,
      mobilePanelHeight,
      selectionKey,
      trips,
      worldMap,
    ],
  );

  // Smoothly glide the Flat 2D map into the new available center whenever panels open, close,
  // or dynamically change height on small-width screens (e.g. collapsing/expanding the sheet)
  useEffect(() => {
    const nextLayout = {
      sidePanelOpen: isSidePanelVisible,
      leftDrawerOpen: isLeftDrawerOpen,
      rightDrawerOpen: isRightDrawerOpen,
      mobileBottomOccupied: activeMobileBottomOccupied,
    };
    const prevLayout = lastFlatPanelLayoutRef.current;
    lastFlatPanelLayoutRef.current = nextLayout;

    if (
      isGlobe ||
      (prevLayout.sidePanelOpen === nextLayout.sidePanelOpen &&
        prevLayout.leftDrawerOpen === nextLayout.leftDrawerOpen &&
        prevLayout.rightDrawerOpen === nextLayout.rightDrawerOpen &&
        prevLayout.mobileBottomOccupied === nextLayout.mobileBottomOccupied)
    ) {
      return;
    }

    const rect = svgRef.current?.getBoundingClientRect();
    const viewport = {
      width: rect && rect.width > 0 ? rect.width : window.innerWidth || worldMap.width,
      height: rect && rect.height > 0 ? rect.height : window.innerHeight || worldMap.height,
    };
    const fitScale = Math.min(viewport.width / worldMap.width, viewport.height / worldMap.height);
    if (fitScale <= 0) return;

    const prevAvail = getAvailableScreenRect(viewport, prevLayout);
    const nextAvail = getAvailableScreenRect(viewport, nextLayout);
    const deltaSvgX = (nextAvail.centerX - prevAvail.centerX) / fitScale;
    const deltaSvgY = (nextAvail.centerY - prevAvail.centerY) / fitScale;

    if (Math.abs(deltaSvgX) < 1.5 && Math.abs(deltaSvgY) < 1.5) return;

    if (animationFrameRef.current !== null && flatTransformTargetRef.current !== null) {
      // A focus/zoom animation is already in flight — shift its destination cleanly
      // without canceling the zoom (e.g. when mobile bottom-sheet height measures on mount).
      const target = flatTransformTargetRef.current;
      flatTransformTargetRef.current = zoomIdentity
        .translate(target.x + deltaSvgX, target.y + deltaSvgY)
        .scale(target.k);
      return;
    }

    const cur = transformRef.current;
    const { viewable } = getLiveViewportAndViewable();
    const nextMinScale = computeFlatMinZoom(worldMap.width, worldMap.height, viewport, viewable);
    if (cur.k < nextMinScale - 0.01) {
      applyTransform(computeInitialFlatTransform(), true, 680);
      return;
    }
    const shifted = zoomIdentity
      .translate(cur.x + deltaSvgX, cur.y + deltaSvgY)
      .scale(cur.k);
    applyTransform(shifted, true, 680);
  }, [
    activeMobileBottomOccupied,
    applyTransform,
    computeInitialFlatTransform,
    getLiveViewportAndViewable,
    isGlobe,
    isLeftDrawerOpen,
    isRightDrawerOpen,
    isSidePanelVisible,
    worldMap.height,
    worldMap.width,
  ]);

  // Focus/spin to country(ies) triggered by Search, "All Trips", or companion country pills.
  // Runs in useLayoutEffect so anticipated anchor bounds (including all related trip countries)
  // are committed before first paint.
  useLayoutEffect(() => {
    if (!focusRequest || focusRequest.countryCodes.length === 0) return;
    if (focusRequest.seq === lastHandledFocusSeqRef.current) return;
    lastHandledFocusSeqRef.current = focusRequest.seq;

    const { anchorBounds } = focusSelection(focusRequest.countryCodes, FOCUS_ANIMATION_MS);
    if (anchorBounds) {
      updateAnchorBounds(anchorBounds);
    }
  }, [focusRequest, focusSelection, updateAnchorBounds]);

  const handleSvgPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    svgPointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    if (!isGlobe) {
      didPanDuringGestureRef.current = false;
    }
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

    if (didPanDuringGestureRef.current) {
      didPanDuringGestureRef.current = false;
      e.stopPropagation();
      return;
    }

    e.stopPropagation();

    if (mapPickMode?.type === 'destination') {
      mapPickMode.onToggle(country.code);
      return;
    }

    if (mapPickMode?.type === 'stopover') {
      const mapPt = projectScreenPointToMap(e.clientX, e.clientY);
      const lonLat = mapPt ? activeMap.invertPoint(mapPt[0], mapPt[1]) : null;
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

    const { flatTransform, anchorBounds } = focusSelection([country.code], FOCUS_ANIMATION_MS);
    const bounds =
      anchorBounds ??
      computeScreenBoundsForCountries([country], flatTransform ?? undefined) ?? {
        left: e.clientX - 10,
        top: e.clientY - 10,
        right: e.clientX + 10,
        bottom: e.clientY + 10,
        cx: e.clientX,
        cy: e.clientY,
      };
    selectCountry(country.code, bounds, false);
  };

  const handleCountryDoubleClick = (
    e: ReactMouseEvent<SVGPathElement>,
    country: ProjectedCountry,
  ) => {
    if (e.metaKey || e.ctrlKey || mapPickMode) return;
    e.stopPropagation();
    cancelLongPress();

    const { viewport, viewable } = getLiveViewportAndViewable();

    if (isGlobe) {
      const [lon, lat] = country.geoCentroid;
      const viewableBase = computeDefaultGlobeScale(
        worldMap.width,
        worldMap.height,
        viewport,
        MIN_GLOBE_SCALE,
        MAX_GLOBE_SCALE,
        0.84,
        viewable,
      );
      const minDoubleClickScale = Math.min(
        MAX_GLOBE_SCALE,
        Math.max(
          country.area < 250 ? 480 : 340,
          viewableBase * (country.area < 250 ? 1.85 : 1.35),
        ),
      );
      const targetScale = Math.max(globeScaleRef.current, minDoubleClickScale);
      animateGlobeTo([normalizeLongitude(-lon), clampLatitude(-lat)], targetScale);
      return;
    }

    const metrics = worldMap.getCountryMetrics(country.code);
    if (!metrics) return;
    const [[x0, y0], [x1, y1]] =
      metrics.bounds[1][0] - metrics.bounds[0][0] > worldMap.width * 0.65
        ? metrics.primaryBounds
        : metrics.bounds;
    const centerX = (x0 + x1) / 2;
    const centerY = (y0 + y1) / 2;

    // Keep current zoom if already zoomed in; otherwise zoom gently to at least 2.0x and
    // center cleanly inside the viewable map.
    const next = computeFlatCenterOnPoint({
      mapX: centerX,
      mapY: centerY,
      currentScale: transformRef.current.k,
      minFocusScale: 2.0,
      maxScale: MAX_FLAT_ZOOM,
      mapWidth: worldMap.width,
      mapHeight: worldMap.height,
      viewport,
      viewable,
    });
    applyTransform(next, true);
  };

  const handleCountryHoverMove = (
    e: ReactPointerEvent<SVGPathElement>,
    country: ProjectedCountry,
  ) => {
    const down = pointerDownPosRef.current;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) {
      cancelLongPress();
    }

    if (e.pointerType === 'touch' || isPanning || isSpinning) return;
    setHoveredCode(country.code);
    const pillOffsetX = 14;
    const pillOffsetY = -36;
    const viewable = viewableMapRef.current;
    const pillWidthEstimate = 200;
    const pillHeightEstimate = 36;
    const minX = viewable.left + 12;
    const maxX = Math.max(minX, viewable.right - pillWidthEstimate - 12);
    const minY = Math.max(12, viewable.top + 12);
    const maxY = Math.max(minY, viewable.bottom - pillHeightEstimate - 12);
    const clampedX = Math.min(maxX, Math.max(minX, e.clientX + pillOffsetX));
    const clampedY = Math.min(maxY, Math.max(minY, e.clientY + pillOffsetY));
    setHoverPill({ country, x: clampedX, y: clampedY });
  };

  const handleCountryLeave = (code: string) => {
    cancelLongPress();
    setHoveredCode((prev) => (prev === code ? null : prev));
    setHoverPill((prev) => (prev?.country.code === code ? null : prev));
  };

  const hoveredCountry = hoveredCode ? activeMap.byCode.get(hoveredCode) ?? null : null;

  const globeZoom = globeScale / BASE_GLOBE_SCALE;
  const globeZoomTransform = zoomIdentity
    .translate(
      (activeMap.width / 2) * (1 - globeZoom) + globeOffset.x,
      (activeMap.height / 2) * (1 - globeZoom) + globeOffset.y,
    )
    .scale(globeZoom);
  const activeTransform = isGlobe ? globeZoomTransform : transform;
  const effectiveZoomK = activeTransform.k;

  const getLiftTransform = (country: ProjectedCountry): string => {
    const metrics = activeMap.getCountryMetrics(country.code);
    if (!metrics) return '';
    const [cx, cy] = metrics.centroid;
    const liftY = -2.4 / Math.sqrt(effectiveZoomK);
    const scaleBoost = metrics.area > 8000 ? 1.008 : metrics.area > 1200 ? 1.015 : 1.028;
    return `translate(${cx} ${cy + liftY}) scale(${scaleBoost}) translate(${-cx} ${-cy})`;
  };

  // Pre-project active stopover routes (curved geodesic arcs on 3D globe, straight lines on flat map)
  const projectedRoutes = useMemo(() => {
    return activeRoutes.map((route) => {
      const points = route.stopovers
        .map((stop) => {
          const pt = activeMap.projectPoint(stop.lon, stop.lat);
          return pt ? { stop, x: pt[0], y: pt[1] } : null;
        })
        .filter((p): p is { stop: (typeof route.stopovers)[number]; x: number; y: number } =>
          Boolean(p),
        );

      const pathD = activeMap.projectRoutePath(route.stopovers);
      return { ...route, points, pathD };
    });
  }, [activeMap, activeRoutes]);

  const { dotRadius, dotStroke, labelFontSize, labelOffsetX, labelOffsetY } =
    computeStopoverMarkerMetrics(effectiveZoomK, activeMap.width, activeMap.height, viewportSize);

  const isInteracting = isPanning || isSpinning;

  return (
    <div className={`map-stage ${isGlobe ? 'is-globe' : 'is-flat'}`} data-projection={preferences.mapProjection}>
      <svg
        ref={svgRef}
        className={`map-svg ${isInteracting ? 'is-panning' : ''} ${
          mapPickMode ? 'is-picking' : ''
        }`}
        viewBox={`0 0 ${activeMap.width} ${activeMap.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={
          isGlobe
            ? 'Interactive 3D globe world atlas of visited countries'
            : 'Interactive flat 2D world atlas of visited countries'
        }
        onPointerDown={handleSvgPointerDown}
        onClick={handleSvgClick}
      >
        <defs>
          <radialGradient id="globe-ocean-gradient" cx="38%" cy="30%" r="70%">
            <stop offset="0%" stopColor="var(--color-globe-highlight)" />
            <stop offset="68%" stopColor="var(--color-globe-mid)" />
            <stop offset="100%" stopColor="var(--color-globe-edge)" />
          </radialGradient>
          <radialGradient id="globe-shadow-gradient" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--color-shadow-flood)" stopOpacity="0.22" />
            <stop offset="65%" stopColor="var(--color-shadow-flood)" stopOpacity="0.08" />
            <stop offset="100%" stopColor="var(--color-shadow-flood)" stopOpacity="0" />
          </radialGradient>
          <filter id="country-lift-shadow" x="-18%" y="-18%" width="136%" height="145%">
            <feDropShadow
              dx="0"
              dy="3.5"
              stdDeviation="3.2"
              floodColor="var(--color-shadow-flood)"
              floodOpacity="0.28"
            />
          </filter>
          <filter id="country-selected-shadow" x="-15%" y="-15%" width="130%" height="135%">
            <feDropShadow
              dx="0"
              dy="2"
              stdDeviation="2.2"
              floodColor="var(--color-shadow-flood)"
              floodOpacity="0.22"
            />
          </filter>
        </defs>

        <g transform={`translate(${activeTransform.x}, ${activeTransform.y}) scale(${activeTransform.k})`}>
          {isGlobe && (
            <ellipse
              cx={activeMap.width / 2}
              cy={activeMap.height / 2 + BASE_GLOBE_SCALE + 18}
              rx={BASE_GLOBE_SCALE * 0.84}
              ry={22}
              fill="url(#globe-shadow-gradient)"
              aria-hidden="true"
            />
          )}

          {activeMap.spherePathD && (
            <path
              className={isGlobe ? 'map-globe-sphere' : 'map-sphere'}
              d={activeMap.spherePathD}
              aria-hidden="true"
            />
          )}

          {isGlobe && activeMap.graticulePathD && (
            <path className="map-graticule" d={activeMap.graticulePathD} aria-hidden="true" />
          )}

          {/* Base countries layer */}
          <g className="map-countries">
            {activeMap.countries.map((country) => {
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
                  onDoubleClick={(e) => handleCountryDoubleClick(e, country)}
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

            {hoveredCountry && !isInteracting && (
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

          {/* Stopover routes layer */}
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
                        stroke="var(--color-route-casing)"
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
                        stroke="var(--color-route-casing)"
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
        <div
          className="map-pick-banner"
          role="status"
          aria-live="polite"
          style={
            viewableMap.width >= 200 &&
            (viewableMap.left > 0 || viewableMap.right < viewportSize.width)
              ? {
                  left: `${Math.round((viewableMap.left + viewableMap.right) / 2)}px`,
                  maxWidth: `${Math.round(viewableMap.width - 24)}px`,
                }
              : undefined
          }
        >
          {mapPickMode.type === 'destination'
            ? 'Click any country on the map to add or remove it from this trip'
            : `Click on the map to place "${mapPickMode.pendingName}"`}
        </div>
      )}

      {hoverPill && !isInteracting && !isWheelZooming && (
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
