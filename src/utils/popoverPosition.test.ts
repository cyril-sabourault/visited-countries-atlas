import { describe, expect, it } from 'vitest';
import {
  clampPanelPosition,
  computePopoverPosition,
  PANEL_TOP_SAFE,
  type AnchorBounds,
} from './popoverPosition';

function overlaps(
  pop: { left: number; top: number; width: number; height: number },
  anchor: AnchorBounds,
): boolean {
  const overlapW = Math.min(pop.left + pop.width, anchor.right) - Math.max(pop.left, anchor.left);
  const overlapH = Math.min(pop.top + pop.height, anchor.bottom) - Math.max(pop.top, anchor.top);
  return overlapW > 0 && overlapH > 0;
}

describe('utils/popoverPosition', () => {
  const vw = 1440;
  const vh = 900;
  const popW = 390;
  const popH = 480;

  it('places popover to the right of a left-half country with zero overlap', () => {
    const brazil: AnchorBounds = {
      left: 340,
      top: 420,
      right: 520,
      bottom: 640,
      cx: 430,
      cy: 530,
    };
    const pos = computePopoverPosition({
      anchor: brazil,
      popoverWidth: popW,
      popoverHeight: popH,
      viewportWidth: vw,
      viewportHeight: vh,
    });

    expect(pos.placement).toBe('right');
    expect(pos.left).toBeGreaterThanOrEqual(brazil.right + 18);
    expect(overlaps({ ...pos, width: popW, height: popH }, brazil)).toBe(false);
  });

  it('places popover to the left of a right-half country with zero overlap', () => {
    const japan: AnchorBounds = {
      left: 1120,
      top: 260,
      right: 1210,
      bottom: 390,
      cx: 1165,
      cy: 325,
    };
    const pos = computePopoverPosition({
      anchor: japan,
      popoverWidth: popW,
      popoverHeight: popH,
      viewportWidth: vw,
      viewportHeight: vh,
    });

    expect(pos.placement).toBe('left');
    expect(pos.left + popW).toBeLessThanOrEqual(japan.left - 18);
    expect(overlaps({ ...pos, width: popW, height: popH }, japan)).toBe(false);
  });

  it('falls back below a very wide northern country (e.g. Russia) with zero overlap', () => {
    const russia: AnchorBounds = {
      left: 360,
      top: 90,
      right: 1180,
      bottom: 290,
      cx: 770,
      cy: 190,
    };
    const pos = computePopoverPosition({
      anchor: russia,
      popoverWidth: popW,
      popoverHeight: popH,
      viewportWidth: vw,
      viewportHeight: vh,
    });

    expect(pos.placement).toBe('bottom');
    expect(pos.top).toBeGreaterThanOrEqual(russia.bottom + 18);
    expect(overlaps({ ...pos, width: popW, height: popH }, russia)).toBe(false);
  });

  it('stays strictly within viewport margins on narrow edges', () => {
    const tinyRightEdge: AnchorBounds = {
      left: 1380,
      top: 800,
      right: 1410,
      bottom: 840,
      cx: 1395,
      cy: 820,
    };
    const pos = computePopoverPosition({
      anchor: tinyRightEdge,
      popoverWidth: popW,
      popoverHeight: popH,
      viewportWidth: vw,
      viewportHeight: vh,
    });

    expect(pos.left).toBeGreaterThanOrEqual(16);
    expect(pos.left + popW).toBeLessThanOrEqual(vw - 16);
    expect(pos.top).toBeGreaterThanOrEqual(72);
    expect(pos.top + popH).toBeLessThanOrEqual(vh - 16);
    expect(overlaps({ ...pos, width: popW, height: popH }, tinyRightEdge)).toBe(false);
  });

  it('keeps the popover inside viewable map bounds when a left drawer is open', () => {
    const leftDrawerViewable = { left: 410, top: 0, right: vw, bottom: vh };
    // Country sits near the middle-left of the viewable area; without bounds it could place left over the drawer
    const countryNearDrawer: AnchorBounds = {
      left: 520,
      top: 300,
      right: 600,
      bottom: 400,
      cx: 560,
      cy: 350,
    };

    const pos = computePopoverPosition({
      anchor: countryNearDrawer,
      popoverWidth: popW,
      popoverHeight: popH,
      viewportWidth: vw,
      viewportHeight: vh,
      bounds: leftDrawerViewable,
    });

    expect(pos.placement).toBe('right');
    expect(pos.left).toBeGreaterThanOrEqual(leftDrawerViewable.left + 16);
    expect(overlaps({ ...pos, width: popW, height: popH }, countryNearDrawer)).toBe(false);
  });

  describe('clampPanelPosition', () => {
    it('confines dragged panel top to PANEL_TOP_SAFE (side panel top) so it cannot cover headers', () => {
      const clampedNegative = clampPanelPosition(120, -40, popW, popH, vw, vh);
      expect(clampedNegative.top).toBe(PANEL_TOP_SAFE);
      expect(clampedNegative.left).toBe(120);

      const clampedHeaderZone = clampPanelPosition(120, 20, popW, popH, vw, vh);
      expect(clampedHeaderZone.top).toBe(PANEL_TOP_SAFE);
    });

    it('still clamps bottom, left, and right edges cleanly within viewport margins', () => {
      const clamped = clampPanelPosition(vw, vh, popW, popH, vw, vh, 8);
      expect(clamped.left).toBe(vw - popW - 8);
      expect(clamped.top).toBe(vh - popH - 8);

      const clampedLeft = clampPanelPosition(-50, 200, popW, popH, vw, vh, 8);
      expect(clampedLeft.left).toBe(8);
      expect(clampedLeft.top).toBe(200);
    });

    it('preserves PANEL_TOP_SAFE even when the viewport is shorter than the panel', () => {
      const clamped = clampPanelPosition(100, 10, popW, popH, vw, 400, 8);
      expect(clamped.top).toBe(PANEL_TOP_SAFE);
    });
  });
});
