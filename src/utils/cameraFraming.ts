import { zoomIdentity, type ZoomTransform } from 'd3-zoom';
import type { TripRecord, TripStopover } from '../domain/types';
import type { ViewableMapRect } from './viewableMap';

export interface ViewportRect {
  width: number;
  height: number;
}

export interface MapBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface PanelLayoutState {
  sidePanelOpen: boolean;
  leftDrawerOpen?: boolean;
  /** Right-side Settings drawer open on desktop (>= 640px). */
  rightDrawerOpen?: boolean;
  /** Live rendered height (+ bottom margin) of the mobile bottom-sheet panel in px. */
  mobileBottomOccupied?: number;
}

export interface FlatFocusOptions {
  mapWidth: number;
  mapHeight: number;
  viewport: ViewportRect;
  sidePanelOpen: boolean;
  leftDrawerOpen?: boolean;
  rightDrawerOpen?: boolean;
  mobileBottomOccupied?: number;
  targetBox: MapBox;
  /** Fraction of available viewport width/height the target box should fill (default 0.64). */
  fillRatio?: number;
  minScale?: number;
  maxScale?: number;
}

export interface AvailableScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

const LEFT_DRAWER_MAX_WIDTH = 390;
const LEFT_DRAWER_MARGIN_START = 20;
const RIGHT_DRAWER_MAX_WIDTH = 390;
const RIGHT_DRAWER_MARGIN_END = 20;
const RIGHT_PANELS_GAP = 16;
const SIDE_PANEL_MAX_WIDTH = 410;
const SIDE_PANEL_MARGIN_END = 20;
const SIDE_PANEL_GAP = 20;
const SIDE_PANEL_BREAKPOINT = 640;

function computeDesktopRightOccupied(
  viewportWidth: number,
  sidePanelOpen: boolean,
  rightDrawerOpen: boolean,
): number {
  const settingsOccupied = rightDrawerOpen
    ? Math.min(RIGHT_DRAWER_MAX_WIDTH, viewportWidth - 32) + RIGHT_DRAWER_MARGIN_END
    : 0;
  if (!sidePanelOpen) return settingsOccupied;

  const sidePanelWidth = Math.min(SIDE_PANEL_MAX_WIDTH, viewportWidth - 32);
  if (!rightDrawerOpen) {
    return sidePanelWidth + SIDE_PANEL_MARGIN_END;
  }

  // When both Settings and Side Panel are open on desktop, Side Panel shifts left of Settings
  const desiredRightEdge = settingsOccupied + RIGHT_PANELS_GAP;
  const maxRightEdge = Math.max(SIDE_PANEL_MARGIN_END, viewportWidth - sidePanelWidth - 16);
  const targetRightEdge = Math.min(desiredRightEdge, maxRightEdge);
  return Math.min(viewportWidth, targetRightEdge + sidePanelWidth);
}

/**
 * Computes the available viewport rectangle in screen pixels (relative to the SVG element),
 * accounting for any open left drawer (All Trips), right Settings drawer, right Side Panel
 * on desktop (including when shifted beside Settings), mobile bottom-sheet Side Panel below
 * 640px, and top HUD clearance.
 */
export function getAvailableScreenRect(
  viewport: ViewportRect,
  panels: boolean | PanelLayoutState,
): AvailableScreenRect {
  const sidePanelOpen = typeof panels === 'boolean' ? panels : panels.sidePanelOpen;
  const leftDrawerOpen = typeof panels === 'boolean' ? false : Boolean(panels.leftDrawerOpen);
  const rightDrawerOpen = typeof panels === 'boolean' ? false : Boolean(panels.rightDrawerOpen);
  const mobileBottomOccupied =
    typeof panels === 'boolean' ? 0 : Math.max(0, panels.mobileBottomOccupied ?? 0);

  const top = 74;

  if (viewport.width < SIDE_PANEL_BREAKPOINT) {
    const left = 16;
    const right = Math.max(left + 120, viewport.width - 16);
    const occupiedBottom = sidePanelOpen
      ? mobileBottomOccupied > 0
        ? mobileBottomOccupied + 16
        : viewport.height * 0.46
      : 28;
    const bottom = Math.max(top + 100, viewport.height - occupiedBottom);
    const width = Math.max(120, right - left);
    const height = Math.max(100, bottom - top);
    return {
      left,
      top,
      right,
      bottom,
      width,
      height,
      centerX: left + width / 2,
      centerY: top + height / 2,
    };
  }

  const leftOccupied = leftDrawerOpen
    ? Math.min(LEFT_DRAWER_MAX_WIDTH, viewport.width - 32) + LEFT_DRAWER_MARGIN_START
    : 0;
  const hasRightPanel = sidePanelOpen || rightDrawerOpen;
  const rightOccupied = computeDesktopRightOccupied(
    viewport.width,
    sidePanelOpen,
    rightDrawerOpen,
  );

  const left = leftDrawerOpen ? leftOccupied + SIDE_PANEL_GAP : 24;
  const right = hasRightPanel ? viewport.width - rightOccupied - SIDE_PANEL_GAP : viewport.width - 24;
  const bottom = Math.max(top + 120, viewport.height - 28);

  const rawWidth = right - left;
  const trueMidX = (leftOccupied + (viewport.width - rightOccupied)) / 2;
  const centerX =
    rawWidth >= 120
      ? (left + right) / 2
      : Math.max(80, Math.min(viewport.width - 80, trueMidX));
  const width = Math.max(120, rawWidth);
  const height = Math.max(120, bottom - top);

  return {
    left: rawWidth >= 120 ? left : centerX - width / 2,
    top,
    right: rawWidth >= 120 ? right : centerX + width / 2,
    bottom,
    width,
    height,
    centerX,
    centerY: top + height / 2,
  };
}

/**
 * Computes a d3-zoom transform that smoothly centers `targetBox` inside the available
 * horizontal/vertical screen region and zooms it to fill `fillRatio` of that region.
 */
export function computeFlatFocusTransform({
  mapWidth,
  mapHeight,
  viewport,
  sidePanelOpen,
  leftDrawerOpen = false,
  rightDrawerOpen = false,
  mobileBottomOccupied = 0,
  targetBox,
  fillRatio = 0.64,
  minScale = 1,
  maxScale = 9,
}: FlatFocusOptions): ZoomTransform {
  const safeW = viewport.width > 0 ? viewport.width : mapWidth;
  const safeH = viewport.height > 0 ? viewport.height : mapHeight;

  const fitScale = Math.min(safeW / mapWidth, safeH / mapHeight);
  const offsetX = (safeW - mapWidth * fitScale) / 2;
  const offsetY = (safeH - mapHeight * fitScale) / 2;

  const avail = getAvailableScreenRect(
    { width: safeW, height: safeH },
    { sidePanelOpen, leftDrawerOpen, rightDrawerOpen, mobileBottomOccupied },
  );

  // Convert available screen rectangle & its center into SVG viewBox coordinates
  const availSvgW = avail.width / fitScale;
  const availSvgH = avail.height / fitScale;
  const targetSvgX = (avail.centerX - offsetX) / fitScale;
  const targetSvgY = (avail.centerY - offsetY) / fitScale;

  const boxW = Math.max(targetBox.maxX - targetBox.minX, 14);
  const boxH = Math.max(targetBox.maxY - targetBox.minY, 14);
  const boxCenterX = (targetBox.minX + targetBox.maxX) / 2;
  const boxCenterY = (targetBox.minY + targetBox.maxY) / 2;

  const scaleForWidth = (availSvgW * fillRatio) / boxW;
  const scaleForHeight = (availSvgH * fillRatio) / boxH;
  const desiredK = Math.max(minScale, Math.min(maxScale, Math.min(scaleForWidth, scaleForHeight)));

  return zoomIdentity
    .translate(targetSvgX - boxCenterX * desiredK, targetSvgY - boxCenterY * desiredK)
    .scale(desiredK);
}

/**
 * Projects a map-space point through a given ZoomTransform into screen coordinates.
 */
export function mapPointToScreenWithTransform(
  mapX: number,
  mapY: number,
  transform: ZoomTransform,
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
): { x: number; y: number } {
  const fitScale = Math.min(viewport.width / mapWidth, viewport.height / mapHeight);
  const offsetX = (viewport.width - mapWidth * fitScale) / 2;
  const offsetY = (viewport.height - mapHeight * fitScale) / 2;
  const tx = mapX * transform.k + transform.x;
  const ty = mapY * transform.k + transform.y;
  return {
    x: offsetX + tx * fitScale,
    y: offsetY + ty * fitScale,
  };
}

export interface GlobeFocusTarget {
  rotation: [number, number];
  scale: number;
}

export interface GlobeFocusOptions {
  /** Fraction of `baseScale` the target angular radius should fill (default 0.58). */
  fillRatio?: number;
  /** Optional fixed geographic center [lon, lat] (e.g. a single country's true centroid). */
  anchorCenter?: [number, number];
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Computes the effective orthographic base radius (in SVG viewBox units) for globe focus framing.
 * On desktop, keeps `defaultBaseScale`; on small-width screens (< 640px), converts the available
 * screen box into SVG units so selected countries and trip itineraries zoom tightly to fill the
 * mobile viewport instead of shrinking by the narrow `fitScale`.
 */
export function computeGlobeFocusBaseScale(
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
  panels: PanelLayoutState,
  defaultBaseScale: number,
): number {
  if (viewport.width <= 0 || viewport.height <= 0 || viewport.width >= SIDE_PANEL_BREAKPOINT) {
    return defaultBaseScale;
  }
  const fitScale = Math.min(viewport.width / mapWidth, viewport.height / mapHeight);
  if (fitScale <= 0) return defaultBaseScale;

  const avail = getAvailableScreenRect(viewport, panels);
  const availRadiusSvg = Math.min(avail.width, avail.height) / (2 * fitScale);
  return Math.max(defaultBaseScale, availRadiusSvg);
}

/**
 * Computes the spherical centroid (via 3D unit-vector mean, antimeridian-safe) and an
 * appropriate orthographic zoom scale so a set of geographic points (e.g. multi-country
 * stopovers) fits comfortably on the visible hemisphere of the 3D globe.
 */
export function computeGlobeFocusForPoints(
  points: Array<[number, number]>,
  baseScale: number,
  minScale: number,
  maxScale: number,
  fallbackArea = 1000,
  options?: GlobeFocusOptions,
): GlobeFocusTarget {
  if (points.length === 0) {
    return { rotation: [-12, -16], scale: baseScale };
  }

  let cx: number;
  let cy: number;
  let cz: number;

  if (options?.anchorCenter) {
    const lonRad = options.anchorCenter[0] * DEG_TO_RAD;
    const latRad = options.anchorCenter[1] * DEG_TO_RAD;
    const cosLat = Math.cos(latRad);
    cx = cosLat * Math.cos(lonRad);
    cy = cosLat * Math.sin(lonRad);
    cz = Math.sin(latRad);
  } else {
    // Average 3D unit vectors so routes crossing the antimeridian average cleanly
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const [lon, lat] of points) {
      const lonRad = lon * DEG_TO_RAD;
      const latRad = lat * DEG_TO_RAD;
      const cosLat = Math.cos(latRad);
      sx += cosLat * Math.cos(lonRad);
      sy += cosLat * Math.sin(lonRad);
      sz += Math.sin(latRad);
    }

    const norm = Math.hypot(sx, sy, sz) || 1;
    cx = sx / norm;
    cy = sy / norm;
    cz = sz / norm;
  }

  const centerLon = Math.atan2(cy, cx) * RAD_TO_DEG;
  const centerLat = Math.asin(Math.max(-1, Math.min(1, cz))) * RAD_TO_DEG;
  const clampedLat = Math.max(-72, Math.min(72, centerLat));
  const normLon = (((( -centerLon + 180) % 360) + 360) % 360) - 180;

  if (points.length === 1) {
    // Estimate angular radius from country projected area on flat map
    const targetScale =
      fallbackArea < 120
        ? 640
        : fallbackArea < 500
          ? 520
          : fallbackArea < 2000
            ? 420
            : fallbackArea < 6000
              ? 350
              : 300;
    return {
      rotation: [normLon, -clampedLat],
      scale: Math.max(minScale, Math.min(maxScale, targetScale)),
    };
  }

  // Maximum angular distance from centroid to any point (radians)
  let maxAngle = 0;
  for (const [lon, lat] of points) {
    const lonRad = lon * DEG_TO_RAD;
    const latRad = lat * DEG_TO_RAD;
    const cosLat = Math.cos(latRad);
    const px = cosLat * Math.cos(lonRad);
    const py = cosLat * Math.sin(lonRad);
    const pz = Math.sin(latRad);
    const dot = Math.max(-1, Math.min(1, cx * px + cy * py + cz * pz));
    const angle = Math.acos(dot);
    if (angle > maxAngle) maxAngle = angle;
  }

  // Projected radius on an orthographic sphere of scale S is S * sin(maxAngle).
  // Aim for the framed radius to occupy `fillRatio` (default ~58%) of `baseScale`.
  const fillRatio = options?.fillRatio ?? 0.58;
  const sinAngle = Math.sin(Math.min(maxAngle, Math.PI / 2.2));
  const desiredScale =
    sinAngle > 0.02 ? (baseScale * fillRatio) / sinAngle : maxScale * 0.65;

  return {
    rotation: [normLon, -clampedLat],
    scale: Math.max(minScale, Math.min(maxScale, desiredScale)),
  };
}

export interface GlobePanelState {
  sidePanelVisible: boolean;
  allTripsOpen?: boolean;
  settingsOpen?: boolean;
  /** Live rendered height (+ bottom margin) of the mobile bottom-sheet panel in px. */
  mobileBottomOccupied?: number;
}

/**
 * Computes the SVG viewBox translation offset to move the whole 3D globe into the
 * unobstructed area when panels are open:
 * - Desktop (>= 640px): centers horizontally between any open left "All Trips" drawer
 *   and right Settings drawer / Side Panel (including when shifted beside Settings).
 * - Mobile (< 640px): dynamically centers the globe in the space available above the bottom panel.
 */
export function computeGlobePanelOffset(
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
  panels: boolean | GlobePanelState,
): { x: number; y: number } {
  const sidePanelVisible = typeof panels === 'boolean' ? panels : panels.sidePanelVisible;
  const allTripsOpen = typeof panels === 'boolean' ? false : Boolean(panels.allTripsOpen);
  const settingsOpen = typeof panels === 'boolean' ? false : Boolean(panels.settingsOpen);
  const mobileBottomOccupied =
    typeof panels === 'boolean' ? 0 : Math.max(0, panels.mobileBottomOccupied ?? 0);

  if (
    (!sidePanelVisible && !allTripsOpen && !settingsOpen) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return { x: 0, y: 0 };
  }

  const fitScale = Math.min(viewport.width / mapWidth, viewport.height / mapHeight);
  if (fitScale <= 0) return { x: 0, y: 0 };

  if (viewport.width >= SIDE_PANEL_BREAKPOINT) {
    const leftOccupied = allTripsOpen
      ? Math.min(LEFT_DRAWER_MAX_WIDTH, viewport.width - 32) + LEFT_DRAWER_MARGIN_START
      : 0;
    const rightOccupied = computeDesktopRightOccupied(
      viewport.width,
      sidePanelVisible,
      settingsOpen,
    );

    const availLeft = leftOccupied;
    const availRight = Math.max(availLeft, viewport.width - rightOccupied);
    const availCenterX = (availLeft + availRight) / 2;
    const screenShiftX = availCenterX - viewport.width / 2;
    return { x: screenShiftX / fitScale, y: 0 };
  }

  if (sidePanelVisible) {
    // Narrow/mobile viewport: center the globe dynamically in the space between top HUD and panel top
    const top = 74;
    const occupiedBottom =
      mobileBottomOccupied > 0 ? mobileBottomOccupied + 16 : viewport.height * 0.46;
    const availBottom = Math.max(top + 100, viewport.height - occupiedBottom);
    const availCenterY = (top + availBottom) / 2;
    const screenShiftY = availCenterY - viewport.height / 2;
    return { x: 0, y: screenShiftY / fitScale };
  }

  return { x: 0, y: 0 };
}

interface EffectiveViewableBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  isHorizontallyConstrained: boolean;
  isVerticallyConstrained: boolean;
}

function getEffectiveViewableBox(
  viewport: ViewportRect,
  viewable?: ViewableMapRect,
): EffectiveViewableBox {
  const safeW = viewport.width;
  const safeH = viewport.height;

  if (!viewable || viewable.width <= 0 || viewable.height <= 0) {
    return {
      left: 0,
      top: 0,
      right: safeW,
      bottom: safeH,
      width: safeW,
      height: safeH,
      centerX: safeW / 2,
      centerY: safeH / 2,
      isHorizontallyConstrained: false,
      isVerticallyConstrained: false,
    };
  }

  const isHorizontallyConstrained = viewable.width < safeW - 1;
  const isVerticallyConstrained = viewable.bottom < safeH - 1 || viewable.top > 1;
  const hasBottomPanel = viewable.bottom < safeH - 1;

  const left = Math.max(0, Math.min(safeW, viewable.left));
  const right = Math.max(left, Math.min(safeW, viewable.right));
  const top = hasBottomPanel
    ? Math.max(viewable.top, Math.min(60, Math.max(0, viewable.bottom - 100)))
    : Math.max(0, Math.min(safeH, viewable.top));
  const bottom = Math.max(top, Math.min(safeH, viewable.bottom));

  const width = Math.max(80, right - left);
  const height = Math.max(80, bottom - top);

  return {
    left,
    top,
    right,
    bottom,
    width,
    height,
    centerX: (left + right) / 2,
    centerY: (top + bottom) / 2,
    isHorizontallyConstrained,
    isVerticallyConstrained,
  };
}

/**
 * Converts the center of the viewable map (or full viewport if omitted) into SVG viewBox coordinates.
 */
export function getViewableCenterInSvg(
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
  viewable?: ViewableMapRect,
): { x: number; y: number } {
  const safeW = viewport.width > 0 ? viewport.width : mapWidth;
  const safeH = viewport.height > 0 ? viewport.height : mapHeight;
  const fitScale = Math.min(safeW / mapWidth, safeH / mapHeight);
  if (fitScale <= 0) return { x: mapWidth / 2, y: mapHeight / 2 };

  const offsetX = (safeW - mapWidth * fitScale) / 2;
  const offsetY = (safeH - mapHeight * fitScale) / 2;
  const box = getEffectiveViewableBox({ width: safeW, height: safeH }, viewable);

  return {
    x: (box.centerX - offsetX) / fitScale,
    y: (box.centerY - offsetY) / fitScale,
  };
}

/**
 * Returns the minimum Flat 2D zoom scale that allows the full world to fit inside the viewable map
 * when horizontal panels narrow the screen, defaulting to 1 when unconstrained.
 */
export function computeFlatMinZoom(
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
  viewable?: ViewableMapRect,
): number {
  const safeW = viewport.width > 0 ? viewport.width : mapWidth;
  const safeH = viewport.height > 0 ? viewport.height : mapHeight;
  const fitScale = Math.min(safeW / mapWidth, safeH / mapHeight);
  if (fitScale <= 0) return 1;

  const box = getEffectiveViewableBox({ width: safeW, height: safeH }, viewable);
  if (!box.isHorizontallyConstrained) return 1;

  const rawKForWidth = (box.width * 0.94) / (mapWidth * fitScale);
  return Math.min(1, Math.max(0.3, rawKForWidth));
}

/**
 * Computes the starting / reset Flat 2D zoom transform dynamically from the viewable map
 * dimensions so the map fills most of the viewable height north-to-south pole
 * (`targetHeightFill`, default ~86%) and fits horizontally inside any narrowed viewable strip.
 */
export function computeDefaultFlatTransform(
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
  contentVerticalSpan?: { minY: number; maxY: number },
  maxScale = 40,
  targetHeightFill = 0.86,
  viewable?: ViewableMapRect,
): ZoomTransform {
  const safeW = viewport.width > 0 ? viewport.width : mapWidth;
  const safeH = viewport.height > 0 ? viewport.height : mapHeight;
  const fitScale = Math.min(safeW / mapWidth, safeH / mapHeight);
  const box = getEffectiveViewableBox({ width: safeW, height: safeH }, viewable);
  const targetSvg = getViewableCenterInSvg(
    mapWidth,
    mapHeight,
    { width: safeW, height: safeH },
    viewable,
  );

  const minY = contentVerticalSpan ? contentVerticalSpan.minY : 28;
  const maxY = contentVerticalSpan ? contentVerticalSpan.maxY : mapHeight - 28;
  const contentHeight = Math.max(100, maxY - minY);
  const contentCenterY = (minY + maxY) / 2;
  // Slightly bias horizontal center toward Europe/Africa/Atlantic for balanced framing on narrow screens
  const contentCenterX = mapWidth * 0.51;

  const renderedHeightAtK1 = contentHeight * fitScale;
  const rawKForHeight = renderedHeightAtK1 > 0 ? (box.height * targetHeightFill) / renderedHeightAtK1 : 1;

  let k: number;
  if (box.isHorizontallyConstrained && fitScale > 0) {
    const rawKForWidth = (box.width * 0.94) / (mapWidth * fitScale);
    const minAllowed = Math.min(1, Math.max(0.3, rawKForWidth));
    k = Math.max(minAllowed, Math.min(maxScale, Math.min(rawKForHeight, rawKForWidth)));
  } else {
    k = Math.max(1, Math.min(maxScale, rawKForHeight));
  }

  return zoomIdentity
    .translate(targetSvg.x - contentCenterX * k, targetSvg.y - contentCenterY * k)
    .scale(k);
}

/**
 * Computes a Flat 2D zoom transform that zooms in or out around the center of the viewable map,
 * smoothly recentering the map in the viewable rect when reaching minimum zoom.
 */
export function computeFlatZoomAroundViewableCenter(options: {
  current: ZoomTransform;
  factor: number;
  mapWidth: number;
  mapHeight: number;
  viewport: ViewportRect;
  viewable?: ViewableMapRect;
  minScale: number;
  maxScale: number;
}): ZoomTransform {
  const { current, factor, mapWidth, mapHeight, viewport, viewable, minScale, maxScale } = options;
  const center = getViewableCenterInSvg(mapWidth, mapHeight, viewport, viewable);
  const nextK = Math.max(minScale, Math.min(maxScale, current.k * factor));

  if (factor < 1 && nextK <= minScale * 1.02) {
    return zoomIdentity
      .translate(center.x - (mapWidth / 2) * minScale, center.y - (mapHeight / 2) * minScale)
      .scale(minScale);
  }

  return zoomIdentity
    .translate(
      center.x - ((center.x - current.x) / current.k) * nextK,
      center.y - ((center.y - current.y) / current.k) * nextK,
    )
    .scale(nextK);
}

/**
 * Computes a Flat 2D zoom transform centering a target map point inside the viewable map
 * (used for double-click centering).
 */
export function computeFlatCenterOnPoint(options: {
  mapX: number;
  mapY: number;
  currentScale: number;
  minFocusScale?: number;
  maxScale?: number;
  mapWidth: number;
  mapHeight: number;
  viewport: ViewportRect;
  viewable?: ViewableMapRect;
}): ZoomTransform {
  const {
    mapX,
    mapY,
    currentScale,
    minFocusScale = 2.0,
    maxScale = 40,
    mapWidth,
    mapHeight,
    viewport,
    viewable,
  } = options;
  const center = getViewableCenterInSvg(mapWidth, mapHeight, viewport, viewable);
  const nextK = Math.min(maxScale, Math.max(currentScale, minFocusScale));

  return zoomIdentity
    .translate(center.x - mapX * nextK, center.y - mapY * nextK)
    .scale(nextK);
}

/**
 * Expands d3-zoom's `translateExtent` on any edge covered by docked panels so users can
 * pan far-edge regions (e.g., Alaska, Japan, New Zealand, Antarctica) cleanly into the viewable map.
 */
export function computeFlatTranslateExtent(
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
  viewable?: ViewableMapRect,
): [[number, number], [number, number]] {
  const baseMinX = -mapWidth * 0.45;
  const baseMinY = -mapHeight * 0.35;
  const baseMaxX = mapWidth * 1.45;
  const baseMaxY = mapHeight * 1.35;

  if (!viewable || viewport.width <= 0 || viewport.height <= 0) {
    return [
      [baseMinX, baseMinY],
      [baseMaxX, baseMaxY],
    ];
  }

  const fitScale = Math.min(viewport.width / mapWidth, viewport.height / mapHeight);
  if (fitScale <= 0) {
    return [
      [baseMinX, baseMinY],
      [baseMaxX, baseMaxY],
    ];
  }

  const leftPadSvg = Math.max(0, viewable.left) / fitScale;
  const rightPadSvg = Math.max(0, viewport.width - viewable.right) / fitScale;
  const topPadSvg = Math.max(0, viewable.top) / fitScale;
  const bottomPadSvg = Math.max(0, viewport.height - viewable.bottom) / fitScale;

  return [
    [baseMinX - leftPadSvg, baseMinY - topPadSvg],
    [baseMaxX + rightPadSvg, baseMaxY + bottomPadSvg],
  ];
}

/**
 * Computes the starting / reset 3D Globe scale dynamically from the viewable map dimensions
 * so the globe diameter fills most of the viewable area north-to-south (and fits horizontally
 * when side panels or drawers narrow the viewable width).
 */
export function computeDefaultGlobeScale(
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
  minScale: number,
  maxScale: number,
  targetHeightFill = 0.84,
  viewable?: ViewableMapRect,
): number {
  const safeW = viewport.width > 0 ? viewport.width : mapWidth;
  const safeH = viewport.height > 0 ? viewport.height : mapHeight;
  const fitScale = Math.min(safeW / mapWidth, safeH / mapHeight);
  if (fitScale <= 0) return minScale;

  const box = getEffectiveViewableBox({ width: safeW, height: safeH }, viewable);
  const fitDiameter = box.isHorizontallyConstrained
    ? Math.min(box.height * targetHeightFill, box.width * 0.84)
    : box.height * targetHeightFill;

  // Rendered pole-to-pole diameter = 2 * globeScale * fitScale
  const desiredScale = fitDiameter / (2 * fitScale);
  return Math.max(minScale, Math.min(maxScale, desiredScale));
}

/**
 * Dynamically adapts the 3D globe zoom scale on small-width devices (< 640px) whenever
 * the available height above the bottom-sheet Side Panel changes (e.g. collapsing,
 * expanding, or closing the panel), scaling proportionally to the newly available height.
 */
export function computeGlobeScaleForHeightChange(
  currentScale: number,
  viewport: ViewportRect,
  prevPanels: PanelLayoutState,
  nextPanels: PanelLayoutState,
  minScale: number,
  maxScale: number,
): number | null {
  if (viewport.width <= 0 || viewport.height <= 0 || viewport.width >= SIDE_PANEL_BREAKPOINT) {
    return null;
  }

  const prevAvail = getAvailableScreenRect(viewport, prevPanels);
  const nextAvail = getAvailableScreenRect(viewport, nextPanels);
  if (prevAvail.height <= 0 || nextAvail.height <= 0) return null;

  if (Math.abs(nextAvail.height - prevAvail.height) < 12) {
    return null;
  }

  const ratio = nextAvail.height / prevAvail.height;
  const target = Math.max(minScale, Math.min(maxScale, currentScale * ratio));
  return Math.abs(target - currentScale) >= 1 ? target : null;
}

export interface GlobeZoomToCursorOptions {
  /** Current d3-geo orthographic rotation [rLon, rLat] in degrees. */
  currentRotation: [number, number];
  /** Current orthographic globe scale in SVG viewBox units. */
  currentScale: number;
  /** Target orthographic globe scale after applying zoom factor. */
  nextScale: number;
  /** Cursor offset from the rendered globe center in SVG viewBox units. */
  cursorOffsetSvg: { dx: number; dy: number };
  /** Maximum absolute latitude rotation in degrees (default 75). */
  maxAbsLat?: number;
}

/**
 * Computes the next 3D orthographic globe rotation [rLon, rLat] (north-up, roll = 0)
 * so the exact geographic point under the mouse cursor (or pinch midpoint) stays pinned
 * to the same screen pixel when zooming from `currentScale` to `nextScale` (zoom-to-cursor).
 */
export function computeGlobeZoomToCursorRotation({
  currentRotation,
  currentScale,
  nextScale,
  cursorOffsetSvg,
  maxAbsLat = 75,
}: GlobeZoomToCursorOptions): [number, number] {
  if (
    currentScale <= 0 ||
    nextScale <= 0 ||
    Math.abs(nextScale - currentScale) < 1e-4
  ) {
    return currentRotation;
  }

  const u1 = cursorOffsetSvg.dx / currentScale;
  const v1 = cursorOffsetSvg.dy / currentScale;
  const r1Sq = u1 * u1 + v1 * v1;
  // Cursor is outside (or right on the rim of) the visible hemisphere: zoom around center
  if (r1Sq >= 0.995 * 0.995) {
    return currentRotation;
  }

  const u2 = cursorOffsetSvg.dx / nextScale;
  const v2 = cursorOffsetSvg.dy / nextScale;
  const r2Sq = u2 * u2 + v2 * v2;
  // Zooming out shrunk the sphere inside the cursor radius: zoom around center smoothly
  if (r2Sq >= 0.985 * 0.985) {
    return currentRotation;
  }

  // Inverse orthographic projection at currentRotation to find geographic point (lonP, latP)
  const lon0 = -currentRotation[0] * DEG_TO_RAD;
  const phi0 = -currentRotation[1] * DEG_TO_RAD;
  const sinPhi0 = Math.sin(phi0);
  const cosPhi0 = Math.cos(phi0);

  const y1 = -v1; // North-up math y (SVG y points downward)
  const z1 = Math.sqrt(Math.max(0, 1 - r1Sq));

  const sinPhiP = Math.max(-1, Math.min(1, y1 * cosPhi0 + z1 * sinPhi0));
  const phiP = Math.asin(sinPhiP);
  const cosPhiP = Math.cos(phiP);
  if (cosPhiP < 1e-4 || Math.abs(u2) >= cosPhiP * 0.999) {
    return currentRotation;
  }

  const deltaLon1 = Math.atan2(u1, z1 * cosPhi0 - y1 * sinPhi0);
  const lonP = lon0 + deltaLon1;

  // Solve forward orthographic equations for new view center (newLon0, newPhi0) so (lonP, phiP) lands at (u2, v2)
  const asinVal = Math.asin(Math.max(-1, Math.min(1, u2 / cosPhiP)));
  const deltaLon2 =
    Math.cos(deltaLon1) >= 0
      ? asinVal
      : asinVal >= 0
        ? Math.PI - asinVal
        : -Math.PI - asinVal;
  const newLon0 = lonP - deltaLon2;

  const A = sinPhiP;
  const B = cosPhiP * Math.cos(deltaLon2);
  const y2 = -v2;
  const z2 = Math.sqrt(Math.max(0, 1 - r2Sq));

  const nextSinPhi0 = z2 * A - y2 * B;
  const nextCosPhi0 = y2 * A + z2 * B;
  const newPhi0 = Math.atan2(nextSinPhi0, nextCosPhi0);

  const rawRLon = -newLon0 * RAD_TO_DEG;
  const normRLon = ((((rawRLon + 180) % 360) + 360) % 360) - 180;
  const clampedRLat = Math.max(-maxAbsLat, Math.min(maxAbsLat, -newPhi0 * RAD_TO_DEG));

  if (!Number.isFinite(normRLon) || !Number.isFinite(clampedRLat)) {
    return currentRotation;
  }
  return [normRLon, clampedRLat];
}

/**
 * Collects all country codes and stopovers belonging to any trip related to `seedCountryCodes`
 * (either via `trip.countryCodes` or `trip.stopovers[].countryCode`). Used consistently for
 * both camera framing and Anchored Popover avoidance bounds.
 */
export function collectRelatedTripCountries(
  seedCountryCodes: readonly string[],
  trips: readonly TripRecord[],
): {
  countryCodes: string[];
  stopovers: TripStopover[];
} {
  const seedSet = new Set(seedCountryCodes);
  const relatedCodes = new Set<string>(seedCountryCodes);
  const stopovers: TripStopover[] = [];

  for (const trip of trips) {
    const stops = trip.stopovers ?? [];
    const touches =
      trip.countryCodes.some((c) => seedSet.has(c)) ||
      stops.some((s) => seedSet.has(s.countryCode));
    if (!touches) continue;

    for (const c of trip.countryCodes) {
      relatedCodes.add(c);
    }
    for (const stop of stops) {
      stopovers.push(stop);
      relatedCodes.add(stop.countryCode);
    }
  }

  return {
    countryCodes: Array.from(relatedCodes),
    stopovers,
  };
}

export interface StopoverMarkerMetrics {
  dotRadius: number;
  dotStroke: number;
  labelFontSize: number;
  labelOffsetX: number;
  labelOffsetY: number;
}

/**
 * Computes SVG viewBox-space dimensions for stopover city dots and labels so they
 * stay crisp and readable across both desktop and narrow mobile viewports.
 *
 * Because the map `<svg>` scales its `viewBox` uniformly by `fitScale = min(vw/mapW, vh/mapH)`,
 * small-width screens have `fitScale < 1` (e.g. ~0.325 on a 390px phone). Compensating for
 * `fitScale < 1` prevents labels and markers from shrinking to tiny CSS pixel sizes while
 * keeping desktop (`fitScale >= 1`) sizing unchanged.
 */
export function computeStopoverMarkerMetrics(
  effectiveZoomK: number,
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
): StopoverMarkerMetrics {
  const safeZoomK = effectiveZoomK > 0 ? effectiveZoomK : 1;
  const safeW = viewport.width > 0 ? viewport.width : mapWidth;
  const safeH = viewport.height > 0 ? viewport.height : mapHeight;
  const rawFitScale =
    mapWidth > 0 && mapHeight > 0 ? Math.min(safeW / mapWidth, safeH / mapHeight) : 1;
  const effectiveFitScale = rawFitScale > 0 ? Math.max(0.15, Math.min(1, rawFitScale)) : 1;

  const invScale = 1 / (safeZoomK * effectiveFitScale);
  const zoomSteps = Math.log2(Math.max(1, safeZoomK * Math.sqrt(effectiveFitScale)));

  const screenDotRadius = Math.min(6.4, 4.2 + 0.5 * zoomSteps);
  const screenLabelSize = Math.min(22, 11 + 2.4 * zoomSteps);

  return {
    dotRadius: screenDotRadius * invScale,
    dotStroke: screenDotRadius * 0.36 * invScale,
    labelFontSize: screenLabelSize * invScale,
    labelOffsetX: (screenDotRadius + 3.8) * invScale,
    labelOffsetY: screenLabelSize * 0.34 * invScale,
  };
}

/**
 * Computes 3D globe drag rotation sensitivity (in degrees per CSS pixel of pointer movement).
 *
 * Because the map `<svg>` scales its `viewBox` uniformly by `fitScale = min(vw/mapW, vh/mapH)`,
 * `globeScale` is expressed in SVG viewBox units while pointer deltas (`dx`, `dy`) are in CSS
 * pixels. On small-width screens where `fitScale < 1` (e.g. ~0.325 on a 390px phone),
 * `globeScale` is much larger to render the same CSS-pixel globe radius; compensating for
 * `fitScale < 1` keeps finger browsing responsive (~1.55x of 1:1 surface tracking) across
 * narrow viewports and zoom levels while keeping desktop (`fitScale >= 1`) sensitivity unchanged.
 */
export function computeGlobeDragSensitivity(
  globeScale: number,
  baseGlobeScale: number,
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
): number {
  const safeScale = globeScale > 0 ? globeScale : baseGlobeScale;
  const safeW = viewport.width > 0 ? viewport.width : mapWidth;
  const safeH = viewport.height > 0 ? viewport.height : mapHeight;
  const rawFitScale =
    mapWidth > 0 && mapHeight > 0 ? Math.min(safeW / mapWidth, safeH / mapHeight) : 1;
  const effectiveFitScale = rawFitScale > 0 ? Math.max(0.15, Math.min(1, rawFitScale)) : 1;

  return (0.32 * baseGlobeScale) / (safeScale * effectiveFitScale);
}
