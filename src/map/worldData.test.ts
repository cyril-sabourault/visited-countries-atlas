import { describe, expect, it } from 'vitest';
import { getProjectedWorldMap } from './worldData';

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
});
