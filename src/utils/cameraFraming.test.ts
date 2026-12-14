import { describe, expect, it } from 'vitest';
import {
  computeDefaultFlatTransform,
  computeDefaultGlobeScale,
  computeFlatFocusTransform,
  computeGlobeFocusBaseScale,
  computeGlobeFocusForPoints,
  computeGlobePanelOffset,
  computeGlobeScaleForHeightChange,
  getAvailableScreenRect,
  mapPointToScreenWithTransform,
} from './cameraFraming';

describe('cameraFraming helpers', () => {
  const MAP_W = 960;
  const MAP_H = 500;
  const VIEWPORT = { width: 1440, height: 900 };

  it('centers an unvisited country horizontally in the full view and zooms to fill ~64% without overflowing', () => {
    const countryBox = { minX: 460, minY: 160, maxX: 520, maxY: 220 }; // 60x60 box
    const t = computeFlatFocusTransform({
      mapWidth: MAP_W,
      mapHeight: MAP_H,
      viewport: VIEWPORT,
      sidePanelOpen: false,
      targetBox: countryBox,
    });

    const avail = getAvailableScreenRect(VIEWPORT, false);
    const center = mapPointToScreenWithTransform(490, 190, t, MAP_W, MAP_H, VIEWPORT);
    const topLeft = mapPointToScreenWithTransform(460, 160, t, MAP_W, MAP_H, VIEWPORT);
    const bottomRight = mapPointToScreenWithTransform(520, 220, t, MAP_W, MAP_H, VIEWPORT);

    // Horizontally and vertically centered in available viewport
    expect(center.x).toBeCloseTo(avail.centerX, 1);
    expect(center.y).toBeCloseTo(avail.centerY, 1);

    // Fills most of the smaller dimension (~64%), never overflows
    const renderedW = bottomRight.x - topLeft.x;
    const renderedH = bottomRight.y - topLeft.y;
    expect(renderedH / avail.height).toBeCloseTo(0.64, 1);
    expect(renderedW).toBeLessThan(avail.width);
    expect(t.k).toBeGreaterThan(2);
  });

  it('centers horizontally inside the available left region when the Side Panel is open', () => {
    const countryBox = { minX: 700, minY: 180, maxX: 760, maxY: 230 };
    const tFull = computeFlatFocusTransform({
      mapWidth: MAP_W,
      mapHeight: MAP_H,
      viewport: VIEWPORT,
      sidePanelOpen: false,
      targetBox: countryBox,
    });
    const tSide = computeFlatFocusTransform({
      mapWidth: MAP_W,
      mapHeight: MAP_H,
      viewport: VIEWPORT,
      sidePanelOpen: true,
      targetBox: countryBox,
    });

    const availSide = getAvailableScreenRect(VIEWPORT, true);
    const centerFull = mapPointToScreenWithTransform(730, 205, tFull, MAP_W, MAP_H, VIEWPORT);
    const centerSide = mapPointToScreenWithTransform(730, 205, tSide, MAP_W, MAP_H, VIEWPORT);

    // Side panel occupies right side (~450px), so available center shifts cleanly left
    expect(availSide.right).toBeLessThan(VIEWPORT.width - 420);
    expect(centerSide.x).toBeCloseTo(availSide.centerX, 1);
    expect(centerSide.x).toBeLessThan(centerFull.x - 180);

    // Left drawer only (All Trips / Settings) -> available center shifts cleanly right
    const tLeft = computeFlatFocusTransform({
      mapWidth: MAP_W,
      mapHeight: MAP_H,
      viewport: VIEWPORT,
      sidePanelOpen: false,
      leftDrawerOpen: true,
      targetBox: countryBox,
    });
    const availLeft = getAvailableScreenRect(VIEWPORT, {
      sidePanelOpen: false,
      leftDrawerOpen: true,
    });
    const centerLeft = mapPointToScreenWithTransform(730, 205, tLeft, MAP_W, MAP_H, VIEWPORT);
    expect(centerLeft.x).toBeCloseTo(availLeft.centerX, 1);
    expect(centerLeft.x).toBeGreaterThan(centerFull.x + 170);

    // Both left drawer AND right Side Panel open -> centers in the middle gap & fits inside it
    const tBoth = computeFlatFocusTransform({
      mapWidth: MAP_W,
      mapHeight: MAP_H,
      viewport: VIEWPORT,
      sidePanelOpen: true,
      leftDrawerOpen: true,
      targetBox: countryBox,
    });
    const availBoth = getAvailableScreenRect(VIEWPORT, {
      sidePanelOpen: true,
      leftDrawerOpen: true,
    });
    const centerBoth = mapPointToScreenWithTransform(730, 205, tBoth, MAP_W, MAP_H, VIEWPORT);
    expect(centerBoth.x).toBeCloseTo(availBoth.centerX, 1);
    expect(Math.abs(centerBoth.x - VIEWPORT.width / 2)).toBeLessThan(25);

    // Narrow mobile screen with bottom-sheet Side Panel -> frames country in the upper half
    const mobileViewport = { width: 390, height: 844 };
    const tMobile = computeFlatFocusTransform({
      mapWidth: MAP_W,
      mapHeight: MAP_H,
      viewport: mobileViewport,
      sidePanelOpen: true,
      targetBox: countryBox,
    });
    const availMobile = getAvailableScreenRect(mobileViewport, { sidePanelOpen: true });
    const centerMobile = mapPointToScreenWithTransform(
      730,
      205,
      tMobile,
      MAP_W,
      MAP_H,
      mobileViewport,
    );
    expect(centerMobile.y).toBeCloseTo(availMobile.centerY, 1);
    expect(centerMobile.y).toBeLessThan(mobileViewport.height * 0.4);
  });

  it('fits a multi-country stopover itinerary comfortably inside the available viewport', () => {
    // Wide itinerary spanning Europe -> East Asia
    const stops: Array<[number, number]> = [
      [480, 175], // Paris
      [620, 210], // Istanbul
      [780, 225], // Shanghai
      [835, 205], // Tokyo
    ];
    const stopBox = {
      minX: Math.min(...stops.map(([x]) => x)),
      minY: Math.min(...stops.map(([, y]) => y)),
      maxX: Math.max(...stops.map(([x]) => x)),
      maxY: Math.max(...stops.map(([, y]) => y)),
    };

    const t = computeFlatFocusTransform({
      mapWidth: MAP_W,
      mapHeight: MAP_H,
      viewport: VIEWPORT,
      sidePanelOpen: true,
      targetBox: stopBox,
      fillRatio: 0.62,
    });

    const avail = getAvailableScreenRect(VIEWPORT, true);
    for (const [sx, sy] of stops) {
      const pt = mapPointToScreenWithTransform(sx, sy, t, MAP_W, MAP_H, VIEWPORT);
      expect(pt.x).toBeGreaterThanOrEqual(avail.left);
      expect(pt.x).toBeLessThanOrEqual(avail.right);
      expect(pt.y).toBeGreaterThanOrEqual(avail.top);
      expect(pt.y).toBeLessThanOrEqual(avail.bottom);
    }
  });

  it('computes 3D globe rotation and tighter/wider scale based on multi-stopover angular spread', () => {
    // Tight regional itinerary (Shanghai -> Hong Kong)
    const regional = computeGlobeFocusForPoints(
      [
        [121.47, 31.23],
        [114.17, 22.32],
      ],
      278,
      195,
      1400,
    );
    // Wide trans-continental itinerary (Paris -> Tokyo)
    const transcontinental = computeGlobeFocusForPoints(
      [
        [2.35, 48.85],
        [139.69, 35.68],
      ],
      278,
      195,
      1400,
    );

    expect(regional.scale).toBeGreaterThan(transcontinental.scale);
    expect(regional.scale).toBeGreaterThan(500);
  });

  it('shifts the 3D globe for Side Panel, All Trips, both open together, and mobile bottom sheet', () => {
    expect(computeGlobePanelOffset(MAP_W, MAP_H, VIEWPORT, false)).toEqual({ x: 0, y: 0 });

    // Only right Side Panel open -> shifts left
    const rightOnly = computeGlobePanelOffset(MAP_W, MAP_H, { width: 1440, height: 900 }, {
      sidePanelVisible: true,
      allTripsOpen: false,
    });
    expect(rightOnly.x).toBeLessThan(-100);
    expect(rightOnly.y).toBe(0);

    // Only left All Trips drawer open -> shifts right
    const leftOnly = computeGlobePanelOffset(MAP_W, MAP_H, { width: 1440, height: 900 }, {
      sidePanelVisible: false,
      allTripsOpen: true,
    });
    expect(leftOnly.x).toBeGreaterThan(100);
    expect(leftOnly.y).toBe(0);

    // Both All Trips (left, 390+20=410px) and Side Panel (right, 410+20=430px) open -> centers in the middle gap
    const bothOpen = computeGlobePanelOffset(MAP_W, MAP_H, { width: 1440, height: 900 }, {
      sidePanelVisible: true,
      allTripsOpen: true,
    });
    expect(Math.abs(bothOpen.x)).toBeLessThan(20);
    expect(bothOpen.y).toBe(0);

    // Narrow mobile screen with Side Panel open -> shifts dynamically above expanded vs collapsed height
    const mobileExpanded = computeGlobePanelOffset(MAP_W, MAP_H, { width: 390, height: 844 }, {
      sidePanelVisible: true,
      allTripsOpen: false,
      mobileBottomOccupied: 420,
    });
    const mobileCollapsed = computeGlobePanelOffset(MAP_W, MAP_H, { width: 390, height: 844 }, {
      sidePanelVisible: true,
      allTripsOpen: false,
      mobileBottomOccupied: 76,
    });
    expect(mobileExpanded.x).toBe(0);
    expect(mobileExpanded.y).toBeLessThan(-200);
    expect(mobileCollapsed.x).toBe(0);
    expect(mobileCollapsed.y).toBeGreaterThan(mobileExpanded.y + 150);
  });

  it('computes dynamic default zoom for 2D map and 3D globe so north-to-south height fills ~84-86% across screen widths', () => {
    const MAP_WIDTH = 1200;
    const MAP_HEIGHT = 640;
    const poleSpan = { minY: 40, maxY: 600 }; // 560 SVG units pole-to-pole

    const desktopFlat = computeDefaultFlatTransform(
      MAP_WIDTH,
      MAP_HEIGHT,
      { width: 1440, height: 900 },
      poleSpan,
    );
    const mobileFlat = computeDefaultFlatTransform(
      MAP_WIDTH,
      MAP_HEIGHT,
      { width: 390, height: 844 },
      poleSpan,
    );

    // Narrow mobile screen zooms in much further than desktop so poles fill ~86% of viewport height
    expect(mobileFlat.k).toBeGreaterThan(desktopFlat.k * 2.5);
    const mobileFit = Math.min(390 / MAP_WIDTH, 844 / MAP_HEIGHT);
    const renderedMobilePoleHeight = (poleSpan.maxY - poleSpan.minY) * mobileFlat.k * mobileFit;
    expect(renderedMobilePoleHeight / 844).toBeCloseTo(0.86, 2);

    // 3D Globe: pole-to-pole diameter (2 * scale * fitScale) fills ~84% of viewport height on both desktop & mobile
    const desktopGlobe = computeDefaultGlobeScale(
      MAP_WIDTH,
      MAP_HEIGHT,
      { width: 1440, height: 900 },
      220,
      5600,
    );
    const mobileGlobe = computeDefaultGlobeScale(
      MAP_WIDTH,
      MAP_HEIGHT,
      { width: 390, height: 844 },
      220,
      5600,
    );
    expect(mobileGlobe).toBeGreaterThan(desktopGlobe * 2.5);
    expect((2 * mobileGlobe * mobileFit) / 844).toBeCloseTo(0.84, 2);
    const desktopFit = Math.min(1440 / MAP_WIDTH, 900 / MAP_HEIGHT);
    expect((2 * desktopGlobe * desktopFit) / 900).toBeCloseTo(0.84, 2);
  });

  it('adapts 3D globe zoom proportionally to newly available height on mobile collapse/expand and returns null on desktop', () => {
    const mobileViewport = { width: 390, height: 844 };
    const expanded = { sidePanelOpen: true, mobileBottomOccupied: 388 };
    const collapsed = { sidePanelOpen: true, mobileBottomOccupied: 76 };

    const expandedScale = 520;
    const collapsedScale = computeGlobeScaleForHeightChange(
      expandedScale,
      mobileViewport,
      expanded,
      collapsed,
      220,
      5600,
    );
    expect(collapsedScale).not.toBeNull();
    expect(collapsedScale!).toBeGreaterThan(expandedScale * 1.7);

    // Expanding back restores the exact original scale
    const restoredScale = computeGlobeScaleForHeightChange(
      collapsedScale!,
      mobileViewport,
      collapsed,
      expanded,
      220,
      5600,
    );
    expect(restoredScale).toBeCloseTo(expandedScale, 1);

    // Desktop (>= 640px) never triggers mobile height-ratio rescaling
    expect(
      computeGlobeScaleForHeightChange(520, { width: 1280, height: 800 }, expanded, collapsed, 220, 5600),
    ).toBeNull();
  });

  it('computes a viewport-scaled globe focus base radius on small-width screens so countries and itineraries zoom closer', () => {
    const MAP_WIDTH = 1200;
    const MAP_HEIGHT = 640;
    const BASE = 278;

    const desktopBase = computeGlobeFocusBaseScale(
      MAP_WIDTH,
      MAP_HEIGHT,
      { width: 1440, height: 900 },
      { sidePanelOpen: true },
      BASE,
    );
    expect(desktopBase).toBe(BASE);

    const mobileBase = computeGlobeFocusBaseScale(
      MAP_WIDTH,
      MAP_HEIGHT,
      { width: 390, height: 844 },
      { sidePanelOpen: true, mobileBottomOccupied: 388 },
      BASE,
    );
    expect(mobileBase).toBeGreaterThan(BASE * 1.8);

    // Single country with bounding corners + anchorCenter zooms tightly on mobile while centering on geoCentroid
    const franceCorners: Array<[number, number]> = [
      [2.2, 46.6],
      [-4.8, 51.1],
      [8.2, 51.1],
      [-4.8, 42.3],
      [8.2, 42.3],
    ];
    const desktopFocus = computeGlobeFocusForPoints([[2.2, 46.6]], desktopBase, 220, 7600, 620);
    const mobileFocus = computeGlobeFocusForPoints(franceCorners, mobileBase, 220, 7600, 620, {
      fillRatio: 0.6,
      anchorCenter: [2.2, 46.6],
    });
    expect(mobileFocus.scale).toBeGreaterThan(desktopFocus.scale * 4);
    expect(mobileFocus.rotation[0]).toBeCloseTo(-2.2, 1);
    expect(mobileFocus.rotation[1]).toBeCloseTo(-46.6, 1);
  });
});
