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

export interface FlatFocusOptions {
  mapWidth: number;
  mapHeight: number;
  viewport: ViewportRect;
  sidePanelOpen: boolean;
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

const SIDE_PANEL_MAX_WIDTH = 410;
const SIDE_PANEL_MARGIN_END = 20;
const SIDE_PANEL_GAP = 20;
const SIDE_PANEL_BREAKPOINT = 640;

/**
 * Computes the available viewport rectangle in screen pixels (relative to the SVG element),
 * accounting for the right-hand Side Panel on desktop when open and top HUD clearance.
 */
export function getAvailableScreenRect(
  viewport: ViewportRect,
  sidePanelOpen: boolean,
): AvailableScreenRect {
  const left = 24;
  const top = 74;
  const bottom = Math.max(top + 120, viewport.height - 28);

  let right = Math.max(left + 160, viewport.width - 24);
  if (sidePanelOpen && viewport.width >= SIDE_PANEL_BREAKPOINT) {
    const panelWidth = Math.min(SIDE_PANEL_MAX_WIDTH, viewport.width - 32);
    const panelOccupied = panelWidth + SIDE_PANEL_MARGIN_END + SIDE_PANEL_GAP;
    right = Math.max(left + 160, viewport.width - panelOccupied);
  }

  const width = Math.max(120, right - left);
  const height = Math.max(120, bottom - top);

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

/**
 * Computes a d3-zoom transform that smoothly centers `targetBox` inside the available
 * horizontal/vertical screen region and zooms it to fill `fillRatio` of that region.
 */
export function computeFlatFocusTransform({
  mapWidth,
  mapHeight,
  viewport,
  sidePanelOpen,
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

  const avail = getAvailableScreenRect({ width: safeW, height: safeH }, sidePanelOpen);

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

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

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
): GlobeFocusTarget {
  if (points.length === 0) {
    return { rotation: [-12, -16], scale: baseScale };
  }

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
  const cx = sx / norm;
  const cy = sy / norm;
  const cz = sz / norm;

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
  // Aim for the itinerary radius to occupy ~58% of the base globe radius.
  const sinAngle = Math.sin(Math.min(maxAngle, Math.PI / 2.2));
  const desiredScale =
    sinAngle > 0.02 ? (baseScale * 0.58) / sinAngle : maxScale * 0.65;

  return {
    rotation: [normLon, -clampedLat],
    scale: Math.max(minScale, Math.min(maxScale, desiredScale)),
  };
}
