import { zoomIdentity, type ZoomTransform } from 'd3-zoom';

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
  /** Live rendered height (+ bottom margin) of the mobile bottom-sheet panel in px. */
  mobileBottomOccupied?: number;
}

export interface FlatFocusOptions {
  mapWidth: number;
  mapHeight: number;
  viewport: ViewportRect;
  sidePanelOpen: boolean;
  leftDrawerOpen?: boolean;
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
const SIDE_PANEL_MAX_WIDTH = 410;
const SIDE_PANEL_MARGIN_END = 20;
const SIDE_PANEL_GAP = 20;
const SIDE_PANEL_BREAKPOINT = 640;

/**
 * Computes the available viewport rectangle in screen pixels (relative to the SVG element),
 * accounting for any open left drawer (All Trips / Settings), right Side Panel on desktop,
 * mobile bottom-sheet Side Panel below 640px, and top HUD clearance.
 */
export function getAvailableScreenRect(
  viewport: ViewportRect,
  panels: boolean | PanelLayoutState,
): AvailableScreenRect {
  const sidePanelOpen = typeof panels === 'boolean' ? panels : panels.sidePanelOpen;
  const leftDrawerOpen = typeof panels === 'boolean' ? false : Boolean(panels.leftDrawerOpen);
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
  const rightOccupied = sidePanelOpen
    ? Math.min(SIDE_PANEL_MAX_WIDTH, viewport.width - 32) + SIDE_PANEL_MARGIN_END
    : 0;

  const left = leftDrawerOpen ? leftOccupied + SIDE_PANEL_GAP : 24;
  const right = sidePanelOpen ? viewport.width - rightOccupied - SIDE_PANEL_GAP : viewport.width - 24;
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
    { sidePanelOpen, leftDrawerOpen, mobileBottomOccupied },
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
  /** Live rendered height (+ bottom margin) of the mobile bottom-sheet panel in px. */
  mobileBottomOccupied?: number;
}

/**
 * Computes the SVG viewBox translation offset to move the whole 3D globe into the
 * unobstructed area when panels are open:
 * - Desktop (>= 640px): centers horizontally between any open left "All Trips" / Settings drawer
 *   and right Side Panel.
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
  const mobileBottomOccupied =
    typeof panels === 'boolean' ? 0 : Math.max(0, panels.mobileBottomOccupied ?? 0);

  if ((!sidePanelVisible && !allTripsOpen) || viewport.width <= 0 || viewport.height <= 0) {
    return { x: 0, y: 0 };
  }

  const fitScale = Math.min(viewport.width / mapWidth, viewport.height / mapHeight);
  if (fitScale <= 0) return { x: 0, y: 0 };

  if (viewport.width >= SIDE_PANEL_BREAKPOINT) {
    const leftOccupied = allTripsOpen
      ? Math.min(LEFT_DRAWER_MAX_WIDTH, viewport.width - 32) + LEFT_DRAWER_MARGIN_START
      : 0;
    const rightOccupied = sidePanelVisible
      ? Math.min(SIDE_PANEL_MAX_WIDTH, viewport.width - 32) + SIDE_PANEL_MARGIN_END
      : 0;

    const availLeft = leftOccupied;
    const availRight = viewport.width - rightOccupied;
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

/**
 * Computes the starting / reset Flat 2D zoom transform dynamically from the viewport
 * dimensions so the map fills most of the viewport height north-to-south pole
 * (`targetHeightFill`, default ~86%), even when narrow screens crop west-to-east.
 */
export function computeDefaultFlatTransform(
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
  contentVerticalSpan?: { minY: number; maxY: number },
  maxScale = 40,
  targetHeightFill = 0.86,
): ZoomTransform {
  const safeW = viewport.width > 0 ? viewport.width : mapWidth;
  const safeH = viewport.height > 0 ? viewport.height : mapHeight;
  const fitScale = Math.min(safeW / mapWidth, safeH / mapHeight);

  const minY = contentVerticalSpan ? contentVerticalSpan.minY : 28;
  const maxY = contentVerticalSpan ? contentVerticalSpan.maxY : mapHeight - 28;
  const contentHeight = Math.max(100, maxY - minY);
  const contentCenterY = (minY + maxY) / 2;
  // Slightly bias horizontal center toward Europe/Africa/Atlantic for balanced framing on narrow screens
  const contentCenterX = mapWidth * 0.51;

  const renderedHeightAtK1 = contentHeight * fitScale;
  const rawK = renderedHeightAtK1 > 0 ? (safeH * targetHeightFill) / renderedHeightAtK1 : 1;
  const k = Math.max(1, Math.min(maxScale, rawK));

  return zoomIdentity
    .translate(mapWidth / 2 - contentCenterX * k, mapHeight / 2 - contentCenterY * k)
    .scale(k);
}

/**
 * Computes the starting / reset 3D Globe scale dynamically from the viewport dimensions
 * so the globe diameter fills most of the viewport height north-to-south pole
 * (`targetHeightFill`, default ~84%), regardless of screen aspect ratio.
 */
export function computeDefaultGlobeScale(
  mapWidth: number,
  mapHeight: number,
  viewport: ViewportRect,
  minScale: number,
  maxScale: number,
  targetHeightFill = 0.84,
): number {
  const safeW = viewport.width > 0 ? viewport.width : mapWidth;
  const safeH = viewport.height > 0 ? viewport.height : mapHeight;
  const fitScale = Math.min(safeW / mapWidth, safeH / mapHeight);
  if (fitScale <= 0) return minScale;

  // Rendered pole-to-pole diameter = 2 * globeScale * fitScale
  const desiredScale = (safeH * targetHeightFill) / (2 * fitScale);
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
