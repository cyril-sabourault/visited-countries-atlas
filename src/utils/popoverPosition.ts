export interface AnchorBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  cx: number;
  cy: number;
}

export interface PopoverLayoutInput {
  anchor: AnchorBounds | null;
  popoverWidth: number;
  popoverHeight: number;
  viewportWidth: number;
  viewportHeight: number;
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

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(value, max));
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
  margin = 16,
  topSafe = 72,
  gap = 18,
}: PopoverLayoutInput): PopoverCoordinates {
  const minX = margin;
  const maxX = Math.max(margin, viewportWidth - popoverWidth - margin);
  const minY = topSafe;
  const maxY = Math.max(topSafe, viewportHeight - popoverHeight - margin);

  if (!anchor) {
    return {
      left: Math.round(clamp((viewportWidth - popoverWidth) / 2, minX, maxX)),
      top: Math.round(clamp(topSafe + 12, minY, maxY)),
      placement: 'right',
    };
  }

  // Clamp anchor to visible viewport for placement math when zoomed in
  const visibleAnchor = {
    left: clamp(anchor.left, 0, viewportWidth),
    right: clamp(anchor.right, 0, viewportWidth),
    top: clamp(anchor.top, 0, viewportHeight),
    bottom: clamp(anchor.bottom, 0, viewportHeight),
  };

  const centeredY = clamp(anchor.cy - popoverHeight * 0.35, minY, maxY);
  const centeredX = clamp(anchor.cx - popoverWidth / 2, minX, maxX);

  const rightCandidate: Candidate = {
    placement: 'right',
    left: anchor.right + gap,
    top: centeredY,
    fitsCleanly: anchor.right + gap + popoverWidth <= viewportWidth - margin,
  };

  const leftCandidate: Candidate = {
    placement: 'left',
    left: anchor.left - gap - popoverWidth,
    top: centeredY,
    fitsCleanly: anchor.left - gap - popoverWidth >= margin,
  };

  const bottomCandidate: Candidate = {
    placement: 'bottom',
    left: centeredX,
    top: anchor.bottom + gap,
    fitsCleanly: anchor.bottom + gap + popoverHeight <= viewportHeight - margin,
  };

  const topCandidate: Candidate = {
    placement: 'top',
    left: centeredX,
    top: anchor.top - gap - popoverHeight,
    fitsCleanly: anchor.top - gap - popoverHeight >= topSafe,
  };

  // Prefer opposite side of the viewport center so the popover sits in open ocean/space
  const ordered: Candidate[] =
    anchor.cx < viewportWidth / 2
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
