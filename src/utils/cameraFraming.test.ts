import { geoOrthographic } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import type { TripRecord } from '../domain/types';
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
  getViewableCenterInSvg,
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

    // Left drawer only (All Trips) -> available center shifts cleanly right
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

    // Right drawer only (Settings) -> available center shifts cleanly left
    const availRightDrawer = getAvailableScreenRect(VIEWPORT, {
      sidePanelOpen: false,
      rightDrawerOpen: true,
    });
    expect(availRightDrawer.centerX).toBeLessThan(centerFull.x - 170);

    // Right Settings drawer + shifted right Side Panel -> available center shifts further left
    const availRightStacked = getAvailableScreenRect(VIEWPORT, {
      sidePanelOpen: true,
      rightDrawerOpen: true,
    });
    expect(availRightStacked.centerX).toBeLessThan(availSide.centerX - 150);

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

    // Only right Settings drawer open -> shifts left
    const settingsOnly = computeGlobePanelOffset(MAP_W, MAP_H, { width: 1440, height: 900 }, {
      sidePanelVisible: false,
      settingsOpen: true,
    });
    expect(settingsOnly.x).toBeLessThan(-100);
    expect(settingsOnly.y).toBe(0);

    // Both right Settings drawer and shifted Side Panel open -> shifts further left
    const settingsAndSide = computeGlobePanelOffset(MAP_W, MAP_H, { width: 1440, height: 900 }, {
      sidePanelVisible: true,
      settingsOpen: true,
    });
    expect(settingsAndSide.x).toBeLessThan(rightOnly.x - 100);
    expect(settingsAndSide.y).toBe(0);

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

  it('fits reset view, zoom-around-center, double-click centering, and pan extents to the viewable map', () => {
    const MAP_WIDTH = 1200;
    const MAP_HEIGHT = 640;
    const poleSpan = { minY: 40, maxY: 600 };
    const desktop = { width: 1440, height: 900 };
    const rightPanelViewable = {
      left: 0,
      top: 0,
      right: 1010,
      bottom: 900,
      width: 1010,
      height: 900,
    };

    // 1. Flat 2D reset fits horizontally inside the narrowed viewable map and centers at x = 505
    const resetFull = computeDefaultFlatTransform(MAP_WIDTH, MAP_HEIGHT, desktop, poleSpan);
    const resetViewable = computeDefaultFlatTransform(
      MAP_WIDTH,
      MAP_HEIGHT,
      desktop,
      poleSpan,
      40,
      0.86,
      rightPanelViewable,
    );
    expect(resetViewable.k).toBeLessThan(resetFull.k);
    const resetCenterScreen = mapPointToScreenWithTransform(
      MAP_WIDTH * 0.51,
      (poleSpan.minY + poleSpan.maxY) / 2,
      resetViewable,
      MAP_WIDTH,
      MAP_HEIGHT,
      desktop,
    );
    expect(resetCenterScreen.x).toBeCloseTo(505, 1);
    expect(resetCenterScreen.y).toBeCloseTo(450, 1);

    // 2. 3D Globe reset shrinks diameter to fit inside a narrow viewable strip (e.g., both drawers open)
    const middleStripViewable = {
      left: 410,
      top: 0,
      right: 1010,
      bottom: 900,
      width: 600,
      height: 900,
    };
    const globeFull = computeDefaultGlobeScale(MAP_WIDTH, MAP_HEIGHT, desktop, 150, 7600);
    const globeMiddle = computeDefaultGlobeScale(
      MAP_WIDTH,
      MAP_HEIGHT,
      desktop,
      150,
      7600,
      0.84,
      middleStripViewable,
    );
    const desktopFit = Math.min(desktop.width / MAP_WIDTH, desktop.height / MAP_HEIGHT);
    expect(globeMiddle).toBeLessThan(globeFull);
    expect(2 * globeMiddle * desktopFit).toBeLessThanOrEqual(middleStripViewable.width * 0.85);

    // Mobile bottom-sheet reset fits globe vertically above the bottom sheet
    const mobile = { width: 390, height: 844 };
    const mobileViewable = { left: 0, top: 0, right: 390, bottom: 456, width: 390, height: 456 };
    const mobileGlobeFull = computeDefaultGlobeScale(MAP_WIDTH, MAP_HEIGHT, mobile, 150, 7600);
    const mobileGlobeViewable = computeDefaultGlobeScale(
      MAP_WIDTH,
      MAP_HEIGHT,
      mobile,
      150,
      7600,
      0.84,
      mobileViewable,
    );
    expect(mobileGlobeViewable).toBeLessThan(mobileGlobeFull * 0.6);

    // 3. Zoom in/out keeps the map point at the viewable center anchored in place
    const minK = computeFlatMinZoom(MAP_WIDTH, MAP_HEIGHT, desktop, rightPanelViewable);
    expect(minK).toBeLessThan(1);
    const startTransform = computeFlatCenterOnPoint({
      mapX: 620,
      mapY: 240,
      currentScale: 3.0,
      mapWidth: MAP_WIDTH,
      mapHeight: MAP_HEIGHT,
      viewport: desktop,
      viewable: rightPanelViewable,
    });
    const beforeScreen = mapPointToScreenWithTransform(
      620,
      240,
      startTransform,
      MAP_WIDTH,
      MAP_HEIGHT,
      desktop,
    );
    expect(beforeScreen.x).toBeCloseTo(505, 1);

    const zoomedIn = computeFlatZoomAroundViewableCenter({
      current: startTransform,
      factor: 1.55,
      mapWidth: MAP_WIDTH,
      mapHeight: MAP_HEIGHT,
      viewport: desktop,
      viewable: rightPanelViewable,
      minScale: minK,
      maxScale: 40,
    });
    const afterZoomScreen = mapPointToScreenWithTransform(
      620,
      240,
      zoomedIn,
      MAP_WIDTH,
      MAP_HEIGHT,
      desktop,
    );
    expect(afterZoomScreen.x).toBeCloseTo(505, 1);
    expect(afterZoomScreen.y).toBeCloseTo(450, 1);

    // 4. Double-click centering places target point at viewable center (not full viewport center)
    const viewableSvgCenter = getViewableCenterInSvg(
      MAP_WIDTH,
      MAP_HEIGHT,
      desktop,
      rightPanelViewable,
    );
    expect(viewableSvgCenter.x).toBeLessThan(MAP_WIDTH / 2 - 150);

    // 5. Translate extent expands on the right side when a right panel covers the edge
    const fullExtent = computeFlatTranslateExtent(MAP_WIDTH, MAP_HEIGHT, desktop);
    const panelExtent = computeFlatTranslateExtent(
      MAP_WIDTH,
      MAP_HEIGHT,
      desktop,
      rightPanelViewable,
    );
    expect(panelExtent[0][0]).toBeCloseTo(fullExtent[0][0], 1);
    expect(panelExtent[1][0]).toBeGreaterThan(fullExtent[1][0] + 300);
  });

  it('pins the exact geographic point under the cursor during 3D globe zoom-to-cursor (zoom in & zoom out)', () => {
    const cases: Array<{
      rotation: [number, number];
      currentScale: number;
      nextScale: number;
      dx: number;
      dy: number;
    }> = [
      // Zoom in on Northern/Eastern hemisphere (Europe/Asia)
      { rotation: [-12, -24], currentScale: 320, nextScale: 520, dx: 110, dy: -85 },
      // Zoom in on Southern/Western hemisphere (South America)
      { rotation: [45, 18], currentScale: 400, nextScale: 780, dx: -140, dy: 120 },
      // Zoom out while cursor remains inside the shrunken globe
      { rotation: [-120, -30], currentScale: 900, nextScale: 550, dx: 150, dy: 90 },
      // Crossing antimeridian (Pacific)
      { rotation: [172, -15], currentScale: 350, nextScale: 620, dx: -95, dy: -60 },
    ];

    for (const c of cases) {
      const beforeProj = geoOrthographic()
        .scale(c.currentScale)
        .translate([0, 0])
        .rotate([c.rotation[0], c.rotation[1], 0])
        .clipAngle(90);

      const geoUnderCursor = beforeProj.invert!([c.dx, c.dy]);
      expect(geoUnderCursor).not.toBeNull();

      const nextRotation = computeGlobeZoomToCursorRotation({
        currentRotation: c.rotation,
        currentScale: c.currentScale,
        nextScale: c.nextScale,
        cursorOffsetSvg: { dx: c.dx, dy: c.dy },
      });

      const afterProj = geoOrthographic()
        .scale(c.nextScale)
        .translate([0, 0])
        .rotate([nextRotation[0], nextRotation[1], 0])
        .clipAngle(90);

      const projectedAfter = afterProj(geoUnderCursor!)!;
      expect(projectedAfter[0]).toBeCloseTo(c.dx, 2);
      expect(projectedAfter[1]).toBeCloseTo(c.dy, 2);
    }

    // Cursor outside the globe sphere leaves rotation unchanged
    const outsideRot = computeGlobeZoomToCursorRotation({
      currentRotation: [-12, -24],
      currentScale: 300,
      nextScale: 450,
      cursorOffsetSvg: { dx: 350, dy: 0 },
    });
    expect(outsideRot).toEqual([-12, -24]);
  });

  it('collects all countries and stopovers from every trip related to the selected country', () => {
    const trips: TripRecord[] = [
      {
        id: 't1',
        countryCodes: ['FRA', 'ESP'],
        notes: 'Pyrenees road trip (no stopovers)',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
      },
      {
        id: 't2',
        countryCodes: ['FRA', 'DEU'],
        notes: 'Rhine hop',
        stopovers: [
          { id: 's1', name: 'Strasbourg', countryCode: 'FRA', lon: 7.75, lat: 48.57 },
          { id: 's2', name: 'Munich', countryCode: 'DEU', lon: 11.58, lat: 48.13 },
          { id: 's3', name: 'Salzburg', countryCode: 'AUT', lon: 13.05, lat: 47.8 },
        ],
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z',
      },
      {
        id: 't3',
        countryCodes: ['JPN'],
        notes: 'Unrelated trip',
        createdAt: '2023-01-01T00:00:00Z',
        updatedAt: '2023-01-01T00:00:00Z',
      },
    ];

    const fromFrance = collectRelatedTripCountries(['FRA'], trips);
    expect(new Set(fromFrance.countryCodes)).toEqual(new Set(['FRA', 'ESP', 'DEU', 'AUT']));
    expect(fromFrance.stopovers.map((s) => s.name)).toEqual(['Strasbourg', 'Munich', 'Salzburg']);

    // Selecting a country only referenced via a stopover also pulls in its related trip
    const fromAustria = collectRelatedTripCountries(['AUT'], trips);
    expect(new Set(fromAustria.countryCodes)).toEqual(new Set(['AUT', 'FRA', 'DEU']));
    expect(fromAustria.stopovers).toHaveLength(3);

    // Selecting an unvisited country returns only itself
    const fromBrazil = collectRelatedTripCountries(['BRA'], trips);
    expect(fromBrazil.countryCodes).toEqual(['BRA']);
    expect(fromBrazil.stopovers).toEqual([]);
  });

  it('scales stopover city labels and markers larger on small-width screens while preserving desktop sizing', () => {
    const mapW = 1200;
    const mapH = 640;

    // Desktop (>= 1200x640, fitScale >= 1): unchanged SVG sizing
    const desktopMetrics = computeStopoverMarkerMetrics(4, mapW, mapH, { width: 1280, height: 800 });
    expect(desktopMetrics.labelFontSize).toBeCloseTo((11 + 2.4 * 2) / 4, 4);
    expect(desktopMetrics.dotRadius).toBeCloseTo((4.2 + 0.5 * 2) / 4, 4);

    // Small-width phone (390x844, fitScale = 0.325): SVG fontSize scales up to compensate for narrow fitScale
    const mobileViewport = { width: 390, height: 844 };
    const mobileFitScale = Math.min(mobileViewport.width / mapW, mobileViewport.height / mapH);
    const mobileMetrics = computeStopoverMarkerMetrics(5.5, mapW, mapH, mobileViewport);
    const renderedMobileFontPx = mobileMetrics.labelFontSize * 5.5 * mobileFitScale;
    const renderedMobileDotPx = mobileMetrics.dotRadius * 5.5 * mobileFitScale;

    expect(mobileMetrics.labelFontSize).toBeGreaterThan(desktopMetrics.labelFontSize * 2);
    expect(renderedMobileFontPx).toBeGreaterThanOrEqual(14);
    expect(renderedMobileFontPx).toBeLessThanOrEqual(22);
    expect(renderedMobileDotPx).toBeGreaterThanOrEqual(4.5);

    // Zooming in further on mobile continues to scale rendered CSS label size up smoothly
    const mobileZoomedMetrics = computeStopoverMarkerMetrics(20, mapW, mapH, mobileViewport);
    const renderedMobileZoomedPx = mobileZoomedMetrics.labelFontSize * 20 * mobileFitScale;
    expect(renderedMobileZoomedPx).toBeGreaterThan(renderedMobileFontPx);
    expect(renderedMobileZoomedPx).toBeLessThanOrEqual(22);

    // Very narrow viewport (320x568) still maintains readable >= 11px CSS labels
    const compactViewport = { width: 320, height: 568 };
    const compactFitScale = Math.min(compactViewport.width / mapW, compactViewport.height / mapH);
    const compactMetrics = computeStopoverMarkerMetrics(3, mapW, mapH, compactViewport);
    expect(compactMetrics.labelFontSize * 3 * compactFitScale).toBeGreaterThanOrEqual(11);
  });

  it('compensates 3D globe drag sensitivity for narrow fitScale on small-width screens while preserving desktop speed', () => {
    const mapW = 1200;
    const mapH = 640;
    const baseScale = 278;

    // Desktop (>= 1200x640, fitScale >= 1): unchanged (0.32 * baseScale) / globeScale
    const desktopViewport = { width: 1440, height: 900 };
    const desktopGlobeScale = computeDefaultGlobeScale(mapW, mapH, desktopViewport, 150, 7600);
    const desktopSensitivity = computeGlobeDragSensitivity(
      desktopGlobeScale,
      baseScale,
      mapW,
      mapH,
      desktopViewport,
    );
    expect(desktopSensitivity).toBeCloseTo((0.32 * baseScale) / desktopGlobeScale, 5);

    // Small-width phone (390x844, fitScale = 0.325): compensates for fitScale so dragging matches desktop feel
    const mobileViewport = { width: 390, height: 844 };
    const mobileFitScale = Math.min(mobileViewport.width / mapW, mobileViewport.height / mapH);
    const mobileGlobeScale = computeDefaultGlobeScale(mapW, mapH, mobileViewport, 150, 7600);
    const mobileSensitivity = computeGlobeDragSensitivity(
      mobileGlobeScale,
      baseScale,
      mapW,
      mapH,
      mobileViewport,
    );
    const uncompensatedMobileSensitivity = (0.32 * baseScale) / mobileGlobeScale;

    expect(mobileSensitivity).toBeCloseTo(uncompensatedMobileSensitivity / mobileFitScale, 5);
    expect(mobileSensitivity).toBeGreaterThan(uncompensatedMobileSensitivity * 3);
    // Keeps a consistent ~1.55x of 1:1 surface tracking (57.2958 / renderedRadiusPx)
    const renderedRadiusPx = mobileGlobeScale * mobileFitScale;
    const oneToOneDegPerPx = (180 / Math.PI) / renderedRadiusPx;
    expect(mobileSensitivity / oneToOneDegPerPx).toBeCloseTo(1.5526, 2);

    // Zooming in on mobile scales sensitivity proportionally to the new rendered radius
    const zoomedMobileSensitivity = computeGlobeDragSensitivity(
      mobileGlobeScale * 2,
      baseScale,
      mapW,
      mapH,
      mobileViewport,
    );
    expect(zoomedMobileSensitivity).toBeCloseTo(mobileSensitivity / 2, 5);
  });
});
