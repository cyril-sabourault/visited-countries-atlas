import { describe, expect, it } from 'vitest';
import {
  computeFlatFocusTransform,
  computeGlobeFocusForPoints,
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
});
