import { describe, expect, it } from 'vitest';
import {
  computeBottomRightHudPosition,
  computeViewableMapRect,
  detectDrawerDock,
  type MapPanelOverlay,
} from './viewableMap';

describe('viewableMap helpers', () => {
  const DESKTOP = { width: 1440, height: 900 };
  const MOBILE = { width: 390, height: 844 };

  it('returns full viewport and default HUD corner when no panels are open', () => {
    expect(computeViewableMapRect(DESKTOP, [])).toEqual({
      left: 0,
      top: 0,
      right: 1440,
      bottom: 900,
      width: 1440,
      height: 900,
    });
    expect(computeBottomRightHudPosition(DESKTOP, [])).toEqual({
      right: 20,
      bottom: 20,
      adapted: false,
    });
    expect(computeBottomRightHudPosition(MOBILE, [])).toEqual({
      right: 12,
      bottom: 14,
      adapted: false,
    });
  });

  it('shifts the HUD left of a right-docked Side Panel on desktop', () => {
    const rightSidePanel: MapPanelOverlay = {
      id: 'country-panel',
      dock: 'right',
      rect: { left: 1010, top: 72, right: 1420, bottom: 880 },
    };

    const viewable = computeViewableMapRect(DESKTOP, [rightSidePanel]);
    expect(viewable.left).toBe(0);
    expect(viewable.right).toBe(1010);
    expect(viewable.width).toBe(1010);

    const hud = computeBottomRightHudPosition(DESKTOP, [rightSidePanel]);
    expect(hud).toEqual({
      right: 450, // (1440 - 1010) + 20px gap
      bottom: 20,
      adapted: true,
    });
  });

  it('keeps the HUD at the bottom-right when only a left drawer is open, and centers inside the middle gap when both sides are open', () => {
    const leftDrawer: MapPanelOverlay = {
      id: 'all-trips-drawer',
      dock: 'left',
      rect: { left: 20, top: 72, right: 410, bottom: 880 },
    };
    const rightSidePanel: MapPanelOverlay = {
      id: 'country-panel',
      dock: 'right',
      rect: { left: 1010, top: 72, right: 1420, bottom: 880 },
    };

    // Only left drawer open
    const leftViewable = computeViewableMapRect(DESKTOP, [leftDrawer]);
    expect(leftViewable.left).toBe(410);
    expect(leftViewable.right).toBe(1440);
    expect(computeBottomRightHudPosition(DESKTOP, [leftDrawer])).toEqual({
      right: 20,
      bottom: 20,
      adapted: false,
    });

    // Both left drawer and right Side Panel open
    const bothViewable = computeViewableMapRect(DESKTOP, [leftDrawer, rightSidePanel]);
    expect(bothViewable.left).toBe(410);
    expect(bothViewable.right).toBe(1010);
    expect(computeBottomRightHudPosition(DESKTOP, [leftDrawer, rightSidePanel])).toEqual({
      right: 450,
      bottom: 20,
      adapted: true,
    });
  });

  it('auto-detects left vs right drawer docking so a right-docked Settings/All Trips drawer automatically adapts the HUD', () => {
    const leftRect = { left: 20, top: 72, right: 410, bottom: 880 };
    const rightRect = { left: 1030, top: 72, right: 1420, bottom: 880 };
    expect(detectDrawerDock(leftRect, DESKTOP.width)).toBe('left');
    expect(detectDrawerDock(rightRect, DESKTOP.width)).toBe('right');

    const rightDrawer: MapPanelOverlay = {
      id: 'settings-drawer',
      dock: detectDrawerDock(rightRect, DESKTOP.width),
      rect: rightRect,
    };
    expect(computeBottomRightHudPosition(DESKTOP, [rightDrawer])).toEqual({
      right: 430, // (1440 - 1030) + 20px gap
      bottom: 20,
      adapted: true,
    });
  });

  it('floats the HUD directly above the mobile bottom-sheet panel and adapts as it collapses or expands', () => {
    const expandedSheet: MapPanelOverlay = {
      id: 'country-panel',
      dock: 'bottom',
      rect: { left: 12, top: 456, right: 378, bottom: 832 },
    };
    const collapsedSheet: MapPanelOverlay = {
      id: 'country-panel',
      dock: 'bottom',
      rect: { left: 12, top: 768, right: 378, bottom: 832 },
    };

    const hudExpanded = computeBottomRightHudPosition(MOBILE, [expandedSheet]);
    expect(hudExpanded).toEqual({
      right: 12,
      bottom: 400, // (844 - 456) + 12px gap
      adapted: true,
    });

    const hudCollapsed = computeBottomRightHudPosition(MOBILE, [collapsedSheet]);
    expect(hudCollapsed).toEqual({
      right: 12,
      bottom: 88, // (844 - 768) + 12px gap
      adapted: true,
    });

    // Clamps cleanly below the top HUD on very short screens
    const shortMobile = { width: 375, height: 600 };
    const tallSheet: MapPanelOverlay = {
      id: 'country-panel',
      dock: 'bottom',
      rect: { left: 12, top: 132, right: 363, bottom: 588 },
    };
    const hudClamped = computeBottomRightHudPosition(shortMobile, [tallSheet]);
    // Top of HUD = 600 - bottom - 116 >= 66 (topSafe)
    expect(shortMobile.height - hudClamped.bottom - 116).toBeGreaterThanOrEqual(66);
  });

  it('ignores full-screen mobile drawers so the HUD stays cleanly anchored behind them', () => {
    const mobileSettings: MapPanelOverlay = {
      id: 'settings-drawer',
      dock: 'left',
      rect: { left: 20, top: 72, right: 378, bottom: 824 },
    };
    expect(computeBottomRightHudPosition(MOBILE, [mobileSettings])).toEqual({
      right: 12,
      bottom: 14,
      adapted: false,
    });
  });

  it('avoids floating Anchored Popovers only when they overlap the bottom-right HUD zone', () => {
    const leftPopover: MapPanelOverlay = {
      id: 'country-panel',
      dock: 'floating',
      rect: { left: 120, top: 160, right: 510, bottom: 640 },
    };
    expect(computeBottomRightHudPosition(DESKTOP, [leftPopover])).toEqual({
      right: 20,
      bottom: 20,
      adapted: false,
    });

    const bottomRightPopover: MapPanelOverlay = {
      id: 'country-panel',
      dock: 'floating',
      rect: { left: 1030, top: 380, right: 1420, bottom: 860 },
    };
    expect(computeBottomRightHudPosition(DESKTOP, [bottomRightPopover])).toEqual({
      right: 430, // shifts left of popover: (1440 - 1030) + 20
      bottom: 20,
      adapted: true,
    });

    // When a left drawer prevents shifting left of a bottom-right floating popover, falls back to above it
    const narrowDesktop = { width: 880, height: 800 };
    const leftDrawer: MapPanelOverlay = {
      id: 'all-trips-drawer',
      dock: 'left',
      rect: { left: 20, top: 72, right: 410, bottom: 780 },
    };
    const crowdedPopover: MapPanelOverlay = {
      id: 'country-panel',
      dock: 'floating',
      rect: { left: 460, top: 420, right: 850, bottom: 780 },
    };
    const hudAbove = computeBottomRightHudPosition(narrowDesktop, [leftDrawer, crowdedPopover]);
    expect(hudAbove).toEqual({
      right: 20,
      bottom: 396, // (800 - 420) + 16px gap above popover
      adapted: true,
    });
  });
});
