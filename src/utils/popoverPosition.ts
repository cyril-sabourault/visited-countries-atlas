export interface AnchorBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  cx: number;
  cy: number;
}

export interface PopoverBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PopoverLayoutInput {
  anchor: AnchorBounds | null;
  popoverWidth: number;
  popoverHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Optional unobstructed viewable map bounds (e.g. excluding open left/right drawers). */
  bounds?: PopoverBounds;
  margin?: number;
  topSafe?: number;
  gap?: number;
}

export interface PopoverCoordinates {
  left: number;
  top: number;
  placement: 'right' | 'left' | 'bottom' | 'top';
}

interface Candidate {
  left: number;
  top: number;
  placement: 'right' | 'left' | 'bottom' | 'top';
  fitsCleanly: boolean;
}

export const PANEL_TOP_SAFE = 72;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(value, max));
}

/**
 * Clamps a manually dragged panel/popover position to the viewport while confining
 * its top edge at or below the side panels' top offset (`PANEL_TOP_SAFE = 72px`)
 * so it never covers the top-left / top-right HUD headers.
 */
export function clampPanelPosition(
  left: number,
  top: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 8,
  minTop = PANEL_TOP_SAFE,
): { left: number; top: number } {
  const effectiveMinTop = Math.max(margin, minTop);
  const maxLeft = Math.max(margin, viewportWidth - width - margin);
  const maxTop = Math.max(effectiveMinTop, viewportHeight - height - margin);
  return {
    left: Math.round(clamp(left, margin, maxLeft)),
    top: Math.round(clamp(top, effectiveMinTop, maxTop)),
  };
}

function intersectionArea(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
): number {
  const overlapW = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const overlapH = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return overlapW * overlapH;
}

/**
 * Computes viewport-safe coordinates for an Anchored Popover positioned OUTSIDE
 * the selected country/region's screen bounding box so it never covers the selection.
 */
export function computePopoverPosition({
  anchor,
  popoverWidth,
  popoverHeight,
  viewportWidth,
  viewportHeight,
  bounds,
  margin = 16,
  topSafe = PANEL_TOP_SAFE,
  gap = 18,
}: PopoverLayoutInput): PopoverCoordinates {
  const boundLeft = bounds ? clamp(bounds.left, 0, viewportWidth) : 0;
  const boundRight = bounds ? clamp(bounds.right, boundLeft, viewportWidth) : viewportWidth;
  const boundTop = bounds ? clamp(bounds.top, 0, viewportHeight) : 0;
  const boundBottom = bounds ? clamp(bounds.bottom, boundTop, viewportHeight) : viewportHeight;

  // Only constrain to viewable bounds if the strip is wide enough to hold the popover;
  // otherwise gracefully fall back to the full viewport so the popover stays readable.
  const useHorizontalBounds = boundRight - boundLeft >= popoverWidth + margin * 2;
  const effLeft = useHorizontalBounds ? boundLeft : 0;
  const effRight = useHorizontalBounds ? boundRight : viewportWidth;

  const minX = effLeft + margin;
  const maxX = Math.max(minX, effRight - popoverWidth - margin);
  const minY = Math.max(topSafe, boundTop + margin);
  const maxY = Math.max(minY, boundBottom - popoverHeight - margin);
  const boundsCenterX = (effLeft + effRight) / 2;

  if (!anchor) {
    return {
      left: Math.round(clamp(effLeft + (effRight - effLeft - popoverWidth) / 2, minX, maxX)),
      top: Math.round(clamp(minY + 12, minY, maxY)),
      placement: 'right',
    };
  }

  // Clamp anchor to visible viewable bounds for placement math when zoomed in
  const visibleAnchor = {
    left: clamp(anchor.left, effLeft, effRight),
    right: clamp(anchor.right, effLeft, effRight),
    top: clamp(anchor.top, boundTop, boundBottom),
    bottom: clamp(anchor.bottom, boundTop, boundBottom),
  };

  const centeredY = clamp(anchor.cy - popoverHeight * 0.35, minY, maxY);
  const centeredX = clamp(anchor.cx - popoverWidth / 2, minX, maxX);

  const rightCandidate: Candidate = {
    placement: 'right',
    left: anchor.right + gap,
    top: centeredY,
    fitsCleanly: anchor.right + gap + popoverWidth <= effRight - margin,
  };

  const leftCandidate: Candidate = {
    placement: 'left',
    left: anchor.left - gap - popoverWidth,
    top: centeredY,
    fitsCleanly: anchor.left - gap - popoverWidth >= effLeft + margin,
  };

  const bottomCandidate: Candidate = {
    placement: 'bottom',
    left: centeredX,
    top: anchor.bottom + gap,
    fitsCleanly: anchor.bottom + gap + popoverHeight <= boundBottom - margin,
  };

  const topCandidate: Candidate = {
    placement: 'top',
    left: centeredX,
    top: anchor.top - gap - popoverHeight,
    fitsCleanly: anchor.top - gap - popoverHeight >= minY,
  };

  // Prefer opposite side of the viewable map center so the popover sits in open ocean/space
  const ordered: Candidate[] =
    anchor.cx < boundsCenterX
      ? [rightCandidate, leftCandidate, bottomCandidate, topCandidate]
      : [leftCandidate, rightCandidate, bottomCandidate, topCandidate];

  // First pass: pick the first candidate that fits cleanly inside the viewport with ZERO overlap
  for (const cand of ordered) {
    if (cand.fitsCleanly) {
      return {
        left: Math.round(clamp(cand.left, minX, maxX)),
        top: Math.round(clamp(cand.top, minY, maxY)),
        placement: cand.placement,
      };
    }
  }

  // Fallback when zoomed deeply into a very large country: pick the clamped edge with
  // minimum overlap area against the selected country's visible bounding box.
  const edgeFallbacks: { left: number; top: number; placement: PopoverCoordinates['placement'] }[] =
    [
      { left: maxX, top: centeredY, placement: 'right' },
      { left: minX, top: centeredY, placement: 'left' },
      { left: centeredX, top: maxY, placement: 'bottom' },
      { left: centeredX, top: minY, placement: 'top' },
    ];

  let best = edgeFallbacks[0];
  let bestOverlap = Infinity;

  for (const fb of edgeFallbacks) {
    const rect = {
      left: fb.left,
      top: fb.top,
      right: fb.left + popoverWidth,
      bottom: fb.top + popoverHeight,
    };
    const overlap = intersectionArea(rect, visibleAnchor);
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      best = fb;
    }
  }

  return {
    left: Math.round(best.left),
    top: Math.round(best.top),
    placement: best.placement,
  };
}
