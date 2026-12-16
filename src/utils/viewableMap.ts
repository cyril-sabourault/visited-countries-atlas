import type { ViewportSize } from './viewport';

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type PanelDock = 'left' | 'right' | 'bottom' | 'floating';

export interface MapPanelOverlay {
  id: string;
  dock: PanelDock;
  rect: ScreenRect;
}

export interface ViewableMapRect extends ScreenRect {
  width: number;
  height: number;
}

export interface HudSize {
  width: number;
  height: number;
}

export interface HudBottomRightPosition {
  /** Desired distance from the inline-end (right in LTR) edge of the viewport, in px. */
  right: number;
  /** Desired distance from the bottom edge of the viewport, in px. */
  bottom: number;
  /** Whether the HUD was shifted away from its default viewport corner. */
  adapted: boolean;
}

export const DEFAULT_ZOOM_HUD_SIZE: HudSize = {
  width: 44,
  height: 116,
};

const COMPACT_HUD_BREAKPOINT = 720;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(value, max));
}

function rectsOverlap(a: ScreenRect, b: ScreenRect, padding = 0): boolean {
  return (
    a.left < b.right + padding &&
    a.right + padding > b.left &&
    a.top < b.bottom + padding &&
    a.bottom + padding > b.top
  );
}

function intersectionArea(a: ScreenRect, b: ScreenRect): number {
  const overlapW = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const overlapH = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return overlapW * overlapH;
}

/**
 * Determines whether a drawer is docked to the left or right edge of the viewport
 * based on its live bounding rectangle, so moving a drawer to the opposite side
 * automatically updates the viewable map.
 */
export function detectDrawerDock(rect: ScreenRect, viewportWidth: number): 'left' | 'right' {
  const distLeft = Math.max(0, rect.left);
  const distRight = Math.max(0, viewportWidth - rect.right);
  return distRight < distLeft ? 'right' : 'left';
}

/**
 * Detects full-viewport-covering drawers (e.g., All Trips / Settings on narrow mobile screens)
 * that span virtually the entire width and height of the map, leaving no meaningful
 * unobstructed strip alongside them.
 */
function isFullViewportOverlay(rect: ScreenRect, viewport: ViewportSize): boolean {
  const panelWidth = rect.right - rect.left;
  const panelHeight = rect.bottom - rect.top;
  return panelWidth >= viewport.width - 80 && panelHeight >= viewport.height * 0.65;
}

/**
 * Computes the main unobstructed "viewable map" rectangle inside the rendered viewport
 * by subtracting any docked panels (left/right drawers, right Side Panel, mobile bottom sheet).
 * Floating panels (such as Anchored Popovers or manually dragged panels) do not carve a full
 * viewport edge and are handled separately for local collision avoidance.
 */
export function computeViewableMapRect(
  viewport: ViewportSize,
  panels: readonly MapPanelOverlay[],
): ViewableMapRect {
  const vw = Math.max(0, viewport.width);
  const vh = Math.max(0, viewport.height);

  let left = 0;
  let top = 0;
  let right = vw;
  let bottom = vh;

  for (const panel of panels) {
    const { rect, dock } = panel;
    if (rect.right <= rect.left || rect.bottom <= rect.top) continue;
    if (dock === 'floating') continue;
    if (isFullViewportOverlay(rect, viewport)) continue;

    if (dock === 'left') {
      left = Math.max(left, clamp(rect.right, 0, vw));
    } else if (dock === 'right') {
      right = Math.min(right, clamp(rect.left, 0, vw));
    } else if (dock === 'bottom') {
      bottom = Math.min(bottom, clamp(rect.top, 0, vh));
    }
  }

  right = Math.max(left, right);
  bottom = Math.max(top, bottom);

  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

/**
 * Computes the bottom-right HUD coordinates (distance from viewport inline-end and bottom edges)
 * so the map zoom controls always float cleanly at the bottom-right corner of the viewable map,
 * adapting dynamically as docked or floating panels open, close, resize, collapse, or move.
 */
export function computeBottomRightHudPosition(
  viewport: ViewportSize,
  panels: readonly MapPanelOverlay[],
  hudSize: HudSize = DEFAULT_ZOOM_HUD_SIZE,
): HudBottomRightPosition {
  const vw = Math.max(0, viewport.width);
  const vh = Math.max(0, viewport.height);
  const isCompact = vw <= COMPACT_HUD_BREAKPOINT;

  const baseRight = isCompact ? 12 : 20;
  const baseBottom = isCompact ? 14 : 20;
  const panelGapX = isCompact ? 12 : 20;
  const panelGapY = isCompact ? 12 : 16;
  const topSafe = isCompact ? 66 : 72;
  const floatClearance = 12;

  const hudW = Math.max(1, hudSize.width || DEFAULT_ZOOM_HUD_SIZE.width);
  const hudH = Math.max(1, hudSize.height || DEFAULT_ZOOM_HUD_SIZE.height);

  const viewable = computeViewableMapRect(viewport, panels);

  let desiredRight = viewable.right < vw ? vw - viewable.right + panelGapX : baseRight;
  let desiredBottom = viewable.bottom < vh ? vh - viewable.bottom + panelGapY : baseBottom;

  const makeHudRect = (r: number, b: number): ScreenRect => ({
    left: vw - r - hudW,
    right: vw - r,
    top: vh - b - hudH,
    bottom: vh - b,
  });

  // Check floating panels (Anchored Popover / manually dragged panel) for local overlap
  const floatingPanels = panels.filter(
    (p) =>
      p.dock === 'floating' &&
      p.rect.right > p.rect.left &&
      p.rect.bottom > p.rect.top &&
      !isFullViewportOverlay(p.rect, viewport),
  );

  for (const fp of floatingPanels) {
    const currentHudRect = makeHudRect(desiredRight, desiredBottom);
    if (!rectsOverlap(currentHudRect, fp.rect, floatClearance)) continue;

    // Candidate 1 (preferred): shift left of the floating panel along the bottom of the viewable map
    const leftCandRight = Math.max(desiredRight, vw - fp.rect.left + panelGapX);
    const leftCandBottom = desiredBottom;
    const leftCandRect = makeHudRect(leftCandRight, leftCandBottom);
    const minAllowedLeft = viewable.left > 0 ? viewable.left + 8 : baseRight;
    const leftFits = leftCandRect.left >= minAllowedLeft;

    // Candidate 2 (fallback): shift above the floating panel along the right edge
    const aboveCandRight = desiredRight;
    const aboveCandBottom = Math.max(desiredBottom, vh - fp.rect.top + panelGapY);
    const aboveCandRect = makeHudRect(aboveCandRight, aboveCandBottom);
    const aboveFits = aboveCandRect.top >= topSafe;

    if (leftFits) {
      desiredRight = leftCandRight;
      desiredBottom = leftCandBottom;
    } else if (aboveFits) {
      desiredRight = aboveCandRight;
      desiredBottom = aboveCandBottom;
    } else {
      // Neither fits with full clearance: pick whichever stays further inside the viewable bounds
      const maxRightBound = Math.max(baseRight, vw - hudW - baseRight);
      const maxBottomBound = Math.max(baseBottom, vh - topSafe - hudH);
      const clampedLeftRect = makeHudRect(
        clamp(leftCandRight, baseRight, maxRightBound),
        clamp(leftCandBottom, baseBottom, maxBottomBound),
      );
      const clampedAboveRect = makeHudRect(
        clamp(aboveCandRight, baseRight, maxRightBound),
        clamp(aboveCandBottom, baseBottom, maxBottomBound),
      );
      if (intersectionArea(clampedAboveRect, fp.rect) < intersectionArea(clampedLeftRect, fp.rect)) {
        desiredRight = aboveCandRight;
        desiredBottom = aboveCandBottom;
      } else {
        desiredRight = leftCandRight;
        desiredBottom = leftCandBottom;
      }
    }
  }

  const maxRight = Math.max(baseRight, vw - hudW - baseRight);
  const maxBottom = Math.max(baseBottom, vh - topSafe - hudH);

  const finalRight = Math.round(clamp(desiredRight, baseRight, maxRight));
  const finalBottom = Math.round(clamp(desiredBottom, baseBottom, maxBottom));

  return {
    right: finalRight,
    bottom: finalBottom,
    adapted: finalRight !== baseRight || finalBottom !== baseBottom,
  };
}
