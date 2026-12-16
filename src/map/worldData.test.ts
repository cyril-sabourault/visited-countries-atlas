import { geoArea } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import {
  BASE_GLOBE_SCALE,
  computeGlobeCountriesProjectedBounds,
  getNormalizedCountries,
  getProjectedWorldMap,
  projectGlobeWorldMap,
} from './worldData';

describe('map/worldData', () => {
  it('excludes Antarctica by default and includes it when showAntarctica is true', () => {
    const withoutAntarctica = getProjectedWorldMap(false);
    const withAntarctica = getProjectedWorldMap(true);

    expect(withoutAntarctica.byCode.has('ATA')).toBe(false);
    expect(withAntarctica.byCode.has('ATA')).toBe(true);
    expect(withAntarctica.countries.length).toBe(withoutAntarctica.countries.length + 1);
    expect(withoutAntarctica.countries.length).toBeGreaterThanOrEqual(250);
  });

  it('has unique ISO codes and includes all split distant territories and microstates', () => {
    const map = getProjectedWorldMap(false);
    const codes = map.countries.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);

    const requiredEntities = [
      // Independent territories out of the box
      'GRL', 'HKG', 'PRI', 'TWN', 'PYF',
      // Microstates
      'SGP', 'MCO', 'MLT', 'VAT',
      // Split French overseas departments + Corsica
      'FRA', 'FR-20R', 'GUF', 'REU', 'GLP', 'MTQ', 'MYT',
      // Split Italian islands (Sardinia & Sicily)
      'ITA', 'IT-88', 'IT-82',
      // Split Spanish & Portuguese islands
      'ESP', 'ES-CN', 'ES-IB', 'PRT', 'PT-20', 'PT-30',
      // Split US, Norway, Ecuador, Yemen territories
      'USA', 'US-HI', 'US-AK', 'NOR', 'SJM', 'ECU', 'EC-W', 'YEM', 'YE-SU',
    ];

    for (const code of requiredEntities) {
      const entity = map.byCode.get(code);
      expect(entity, `Missing expected entity ${code}`).toBeDefined();
      expect(entity!.pathD.length, `Empty pathD for ${code}`).toBeGreaterThan(10);
      expect(Number.isFinite(entity!.centroid[0])).toBe(true);
      expect(Number.isFinite(entity!.centroid[1])).toBe(true);
    }
  });

  it('never produces inverted spherical polygons (> 2*PI area) in full or simplified globe geometry', () => {
    const normalized = getNormalizedCountries();
    for (const country of normalized) {
      if (country.code === 'ATA') continue;
      const fullArea = geoArea({ type: 'Feature', properties: {}, geometry: country.geometry });
      const simpArea = geoArea({
        type: 'Feature',
        properties: {},
        geometry: country.simplifiedGeometry,
      });
      expect(fullArea, `Inverted full geometry for ${country.code}`).toBeLessThan(2 * Math.PI);
      expect(simpArea, `Inverted simplified geometry for ${country.code}`).toBeLessThan(
        2 * Math.PI,
      );
    }
  });

  it('excludes Russia far top-left antimeridian sliver from 2D primaryBounds and centroid', () => {
    for (const showAntarctica of [false, true]) {
      const map = getProjectedWorldMap(showAntarctica);
      const russia = map.byCode.get('RUS');
      expect(russia).toBeDefined();

      // Full SVG pathD still renders the antimeridian-wrapped Chukotka piece next to Alaska
      expect(russia!.bounds[0][0]).toBeLessThan(250);
      expect(russia!.bounds[1][0]).toBeGreaterThan(1000);

      // 2D primaryBounds & centroid strictly cover the mainland Eastern-Hemisphere landmass
      const [[minX, minY], [maxX, maxY]] = russia!.primaryBounds;
      expect(minX).toBeGreaterThan(600);
      expect(maxX).toBeGreaterThan(1000);
      expect(maxX - minX).toBeLessThan(450);
      expect(maxY).toBeGreaterThan(minY);
      expect(russia!.centroid[0]).toBeGreaterThan(750);
      expect(russia!.centroid[0]).toBeLessThan(950);
    }
  });

  it('pre-computes orthographic globe country bounds matching full globe projection at the target rotation', () => {
    const targetRotation: [number, number] = [-138, -36]; // Centered on Japan
    const precomputed = computeGlobeCountriesProjectedBounds(['JPN'], targetRotation);
    const fullGlobe = projectGlobeWorldMap(true, targetRotation, BASE_GLOBE_SCALE, false);
    const fullMetrics = fullGlobe.getCountryMetrics('JPN');

    expect(precomputed).not.toBeNull();
    expect(fullMetrics).not.toBeNull();
    expect(precomputed![0][0]).toBeCloseTo(fullMetrics!.bounds[0][0], 3);
    expect(precomputed![0][1]).toBeCloseTo(fullMetrics!.bounds[0][1], 3);
    expect(precomputed![1][0]).toBeCloseTo(fullMetrics!.bounds[1][0], 3);
    expect(precomputed![1][1]).toBeCloseTo(fullMetrics!.bounds[1][1], 3);
  });
});
