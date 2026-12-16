import {
  geoArea,
  geoBounds,
  geoCentroid,
  geoDistance,
  geoEqualEarth,
  geoGraticule10,
  geoOrthographic,
  geoPath,
} from 'd3-geo';
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon, Position } from 'geojson';
import { feature as topojsonFeature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import rawWorldTopology from 'world-atlas/countries-50m.json';
import {
  NAME_FALLBACK_META,
  NUMERIC_TO_META,
  SPLIT_TERRITORY_META,
  type CountryMeta,
} from '../data/countryMetadata';
import type { TripStopover } from '../domain/types';

export const MAP_WIDTH = 1200;
export const MAP_HEIGHT = 640;
export const BASE_GLOBE_SCALE = 278;

export interface NormalizedCountryFeature {
  code: string;
  name: string;
  parentName?: string;
  aliases: string[];
  searchKey: string;
  geometry: Polygon | MultiPolygon;
  simplifiedGeometry: Polygon | MultiPolygon;
  geoCentroid: [number, number]; // [lon, lat] of primary landmass
  geoRadius: number;             // Spherical bounding radius in radians for fast globe culling
}

export interface ProjectedCountry {
  code: string;
  name: string;
  parentName?: string;
  aliases: string[];
  searchKey: string;
  pathD: string;
  centroid: [number, number];
  bounds: [[number, number], [number, number]];
  primaryBounds: [[number, number], [number, number]];
  area: number;
  geoCentroid: [number, number];
}

export interface CountryMetrics {
  centroid: [number, number];
  bounds: [[number, number], [number, number]];
  primaryBounds: [[number, number], [number, number]];
  area: number;
}

export interface ProjectedWorldMap {
  width: number;
  height: number;
  countries: ProjectedCountry[];
  byCode: Map<string, ProjectedCountry>;
  spherePathD: string;
  graticulePathD?: string;
  projectPoint: (lon: number, lat: number) => [number, number] | null;
  invertPoint: (x: number, y: number) => [number, number] | null;
  projectRoutePath: (stopovers: TripStopover[]) => string;
  getCountryMetrics: (code: string) => CountryMetrics | null;
}

interface PolyBBox {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

function getPolygonBBox(rings: Position[][]): PolyBBox {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const [lon, lat] of rings[0]) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  return { minLon, maxLon, minLat, maxLat };
}

function makeGeometry(polygons: Position[][][]): Polygon | MultiPolygon {
  if (polygons.length === 1) {
    return { type: 'Polygon', coordinates: polygons[0] };
  }
  return { type: 'MultiPolygon', coordinates: polygons };
}

function simplifyRing(ring: Position[], minDegSq: number): Position[] {
  if (ring.length <= 12) return ring;
  const out: Position[] = [ring[0]];
  let prev = ring[0];
  for (let i = 1; i < ring.length - 1; i += 1) {
    const pt = ring[i];
    const dx = pt[0] - prev[0];
    const dy = pt[1] - prev[1];
    if (dx * dx + dy * dy >= minDegSq) {
      out.push(pt);
      prev = pt;
    }
  }
  out.push(ring[ring.length - 1]);
  return out.length >= 4 ? out : ring;
}

/**
 * Simplifies polygon rings for fast 60fps globe rotation while strictly verifying
 * spherical winding order via geoArea so NO polygon can ever invert and flood the globe.
 */
function simplifyGeometry(geometry: Polygon | MultiPolygon, minDegSq: number): Polygon | MultiPolygon {
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const kept: Position[][][] = [];

  for (const poly of polys) {
    const origFeature: Feature = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: poly },
    };
    const origArea = geoArea(origFeature);

    // During fast drag, skip microscopic islets on large multi-island countries
    if (polys.length > 1 && origArea < 0.000015) continue;

    const simplifiedPoly = poly.map((ring) => simplifyRing(ring, minDegSq));
    const simpFeature: Feature = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: simplifiedPoly },
    };
    const simpArea = geoArea(simpFeature);

    // Strictly reject any simplification that inverts spherical winding or distorts area
    if (
      !Number.isFinite(simpArea) ||
      simpArea > 2 * Math.PI ||
      Math.abs(simpArea - origArea) > Math.max(0.05, origArea * 0.35)
    ) {
      kept.push(poly);
    } else {
      kept.push(simplifiedPoly);
    }
  }

  const finalPolys = kept.length > 0 ? kept : polys;
  return makeGeometry(finalPolys);
}

function normalizeSearchKey(meta: CountryMeta): string {
  const parts = [
    meta.name,
    meta.code,
    ...(meta.aliases ?? []),
    ...(meta.parentName ? [meta.parentName] : []),
  ];
  return parts
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function classifySplitPolygon(parentCode: string, box: PolyBBox): string | null {
  switch (parentCode) {
    case 'FRA': {
      if (box.minLon >= 8.3 && box.maxLon <= 9.8 && box.minLat >= 41.2 && box.maxLat <= 43.2) {
        return 'FR-20R';
      }
      if (box.minLon >= -56 && box.maxLon <= -50 && box.minLat >= 1 && box.maxLat <= 7) {
        return 'GUF';
      }
      if (box.minLon >= 54 && box.maxLon <= 57 && box.minLat >= -22 && box.maxLat <= -20) {
        return 'REU';
      }
      if (box.minLon >= 44 && box.maxLon <= 46 && box.minLat >= -14 && box.maxLat <= -12) {
        return 'MYT';
      }
      if (box.minLon >= -62.5 && box.maxLon <= -60.5 && box.minLat >= 14 && box.maxLat <= 15.2) {
        return 'MTQ';
      }
      if (box.minLon >= -62.5 && box.maxLon <= -60.5 && box.minLat >= 15.5 && box.maxLat <= 17) {
        return 'GLP';
      }
      return null;
    }
    case 'ITA': {
      if (box.minLon >= 8.0 && box.maxLon <= 10.0 && box.minLat >= 38.7 && box.maxLat <= 41.4) {
        return 'IT-88';
      }
      if (box.minLon >= 11.5 && box.maxLon <= 16.0 && box.minLat >= 36.4 && box.maxLat <= 38.5) {
        return 'IT-82';
      }
      return null;
    }
    case 'ESP': {
      if (box.maxLon <= -12 && box.minLat >= 27 && box.maxLat <= 30) {
        return 'ES-CN';
      }
      if (box.minLon >= 1.0 && box.maxLon <= 5.0 && box.minLat >= 38.4 && box.maxLat <= 40.3) {
        return 'ES-IB';
      }
      return null;
    }
    case 'PRT': {
      if (box.minLon >= -18 && box.maxLon <= -16 && box.minLat >= 32 && box.maxLat <= 33.5) {
        return 'PT-30';
      }
      if (box.maxLon <= -24 && box.minLat >= 36.5 && box.maxLat <= 40.5) {
        return 'PT-20';
      }
      return null;
    }
    case 'USA': {
      if (box.minLon >= -161 && box.maxLon <= -154 && box.minLat >= 18 && box.maxLat <= 23) {
        return 'US-HI';
      }
      if (box.minLat >= 50) {
        return 'US-AK';
      }
      return null;
    }
    case 'NOR': {
      if (box.minLat >= 73 || box.maxLon < 0) {
        return 'SJM';
      }
      return null;
    }
    case 'ECU': {
      if (box.maxLon <= -85) {
        return 'EC-W';
      }
      return null;
    }
    case 'YEM': {
      if (box.minLon >= 53.1 && box.maxLat <= 13) {
        return 'YE-SU';
      }
      return null;
    }
    default:
      return null;
  }
}

let cachedNormalizedFeatures: NormalizedCountryFeature[] | null = null;
const cachedGraticule = geoGraticule10();

export function getNormalizedCountries(): NormalizedCountryFeature[] {
  if (cachedNormalizedFeatures) return cachedNormalizedFeatures;

  const topology = rawWorldTopology as unknown as Topology;
  const countriesObj = topology.objects.countries;
  const fc = topojsonFeature(topology, countriesObj) as unknown as FeatureCollection<
    Geometry,
    { name?: string }
  >;

  const polygonsByCode = new Map<string, { meta: CountryMeta; polygons: Position[][][] }>();

  const pushPolygons = (meta: CountryMeta, polys: Position[][][]) => {
    const existing = polygonsByCode.get(meta.code);
    if (existing) {
      existing.polygons.push(...polys);
    } else {
      polygonsByCode.set(meta.code, { meta, polygons: [...polys] });
    }
  };

  for (const feat of fc.features) {
    if (!feat.geometry) continue;
    if (feat.geometry.type !== 'Polygon' && feat.geometry.type !== 'MultiPolygon') continue;

    const rawName = feat.properties?.name ?? 'Unknown';
    const rawId = feat.id !== undefined ? String(feat.id).padStart(3, '0') : undefined;

    const meta: CountryMeta =
      (rawId ? NUMERIC_TO_META[rawId] : undefined) ??
      NAME_FALLBACK_META[rawName] ?? {
        code: rawId ?? rawName.toUpperCase().replace(/[^A-Z0-9]+/g, '-'),
        name: rawName,
      };

    const polys: Position[][][] =
      feat.geometry.type === 'Polygon'
        ? [feat.geometry.coordinates]
        : feat.geometry.coordinates;

    const parentKept: Position[][][] = [];
    const splitBuckets = new Map<string, Position[][][]>();

    for (const poly of polys) {
      const box = getPolygonBBox(poly);
      const splitCode = classifySplitPolygon(meta.code, box);
      if (splitCode && SPLIT_TERRITORY_META[splitCode]) {
        const list = splitBuckets.get(splitCode) ?? [];
        list.push(poly);
        splitBuckets.set(splitCode, list);
      } else {
        parentKept.push(poly);
      }
    }

    if (parentKept.length > 0) {
      pushPolygons(meta, parentKept);
    }

    for (const [splitCode, splitPolys] of splitBuckets.entries()) {
      pushPolygons(SPLIT_TERRITORY_META[splitCode], splitPolys);
    }
  }

  cachedNormalizedFeatures = Array.from(polygonsByCode.values())
    .map(({ meta, polygons }) => {
      const geometry = makeGeometry(polygons);
      const simplifiedGeometry = simplifyGeometry(geometry, 0.25);
      const fullFeature: Feature = { type: 'Feature', properties: {}, geometry };
      const c = geoCentroid(fullFeature);
      const b = geoBounds(fullFeature);
      const validCentroid: [number, number] =
        Number.isFinite(c[0]) && Number.isFinite(c[1]) ? [c[0], c[1]] : [0, 0];
      const rad = Math.min(
        Math.PI,
        Math.max(
          geoDistance(validCentroid, b[0]),
          geoDistance(validCentroid, b[1]),
          geoDistance(validCentroid, [b[0][0], b[1][1]]),
          geoDistance(validCentroid, [b[1][0], b[0][1]]),
        ) + 0.18,
      );

      return {
        code: meta.code,
        name: meta.name,
        parentName: meta.parentName,
        aliases: meta.aliases ?? [],
        searchKey: normalizeSearchKey(meta),
        geometry,
        simplifiedGeometry,
        geoCentroid: validCentroid,
        geoRadius: Number.isFinite(rad) ? rad : Math.PI,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return cachedNormalizedFeatures;
}

const projectedMapCache = new Map<boolean, ProjectedWorldMap>();

/**
 * For countries whose 2D Equal Earth projection crosses the ±180° antimeridian
 * (such as Russia's eastern Chukotka peninsula wrapping to the far top-left next to Alaska),
 * computes bounds and centroid strictly from the projected SVG subpaths on the
 * mainland hemisphere — excluding separated wrap-around fragments on the opposite edge.
 */
function computeAntimeridianSafeBounds(
  pathD: string,
  mapWidth: number,
): { bounds: [[number, number], [number, number]]; centroid: [number, number] } | null {
  const parts = pathD.split('M').slice(1);
  if (parts.length === 0) return null;

  interface SubpathStats {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    area: number;
    cx: number;
    cy: number;
  }

  const subpaths: SubpathStats[] = [];
  for (const sp of parts) {
    const matches = sp.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi);
    if (!matches || matches.length < 2) continue;

    const count = Math.floor(matches.length / 2);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let area2 = 0;
    let cxSum = 0;
    let cySum = 0;

    for (let i = 0; i < count; i += 1) {
      const x0 = Number(matches[i * 2]);
      const y0 = Number(matches[i * 2 + 1]);
      const next = (i + 1) % count;
      const x1 = Number(matches[next * 2]);
      const y1 = Number(matches[next * 2 + 1]);
      if (!Number.isFinite(x0) || !Number.isFinite(y0)) continue;

      if (x0 < minX) minX = x0;
      if (x0 > maxX) maxX = x0;
      if (y0 < minY) minY = y0;
      if (y0 > maxY) maxY = y0;

      if (Number.isFinite(x1) && Number.isFinite(y1)) {
        const cross = x0 * y1 - x1 * y0;
        area2 += cross;
        cxSum += (x0 + x1) * cross;
        cySum += (y0 + y1) * cross;
      }
    }

    if (!Number.isFinite(minX)) continue;
    const area = Math.abs(area2) / 2;
    const cx = area2 !== 0 ? cxSum / (3 * area2) : (minX + maxX) / 2;
    const cy = area2 !== 0 ? cySum / (3 * area2) : (minY + maxY) / 2;
    subpaths.push({ minX, maxX, minY, maxY, area, cx, cy });
  }

  if (subpaths.length === 0) return null;

  let largest = subpaths[0];
  for (const s of subpaths) {
    if (s.area > largest.area) largest = s;
  }

  // Keep all subpaths on the mainland side, excluding separated antimeridian wrap-around pieces
  // on the opposite edge of the 2D projection.
  const isEasternMainland = largest.cx >= mapWidth / 2;
  const kept = subpaths.filter((s) =>
    isEasternMainland ? s.maxX >= mapWidth * 0.35 : s.minX <= mapWidth * 0.65,
  );
  const effective = kept.length > 0 ? kept : [largest];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of effective) {
    if (s.minX < minX) minX = s.minX;
    if (s.minY < minY) minY = s.minY;
    if (s.maxX > maxX) maxX = s.maxX;
    if (s.maxY > maxY) maxY = s.maxY;
  }

  return {
    bounds: [
      [minX, minY],
      [maxX, maxY],
    ],
    centroid: [largest.cx, largest.cy],
  };
}

export function getProjectedWorldMap(showAntarctica: boolean): ProjectedWorldMap {
  const cached = projectedMapCache.get(showAntarctica);
  if (cached) return cached;

  const allNormalized = getNormalizedCountries();
  const visible = showAntarctica
    ? allNormalized
    : allNormalized.filter((c) => c.code !== 'ATA');

  const fc: FeatureCollection = {
    type: 'FeatureCollection',
    features: visible.map(
      (c): Feature => ({
        type: 'Feature',
        properties: { code: c.code },
        geometry: c.geometry,
      }),
    ),
  };

  const paddingX = 24;
  const paddingY = showAntarctica ? 20 : 28;
  const projection = geoEqualEarth().fitExtent(
    [
      [paddingX, paddingY],
      [MAP_WIDTH - paddingX, MAP_HEIGHT - paddingY],
    ],
    fc,
  );
  const pathGen = geoPath(projection);

  const countries: ProjectedCountry[] = [];
  const byCode = new Map<string, ProjectedCountry>();

  for (const item of visible) {
    const geoFeature: Feature = {
      type: 'Feature',
      properties: { code: item.code },
      geometry: item.geometry,
    };
    const pathD = pathGen(geoFeature) ?? '';
    if (!pathD) continue;

    const bounds = pathGen.bounds(geoFeature);
    const area = pathGen.area(geoFeature);

    let centroid: [number, number];
    let primaryBounds: [[number, number], [number, number]] = bounds;
    let primaryGeoCentroid = item.geoCentroid;

    if (item.geometry.type === 'MultiPolygon') {
      let bestArea = -1;
      let bestCentroid: [number, number] = [MAP_WIDTH / 2, MAP_HEIGHT / 2];
      let bestBounds: [[number, number], [number, number]] = bounds;
      for (const polyCoords of item.geometry.coordinates) {
        const subFeature: Feature = {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: polyCoords },
        };
        const subArea = pathGen.area(subFeature);
        if (subArea > bestArea) {
          const c = pathGen.centroid(subFeature);
          if (Number.isFinite(c[0]) && Number.isFinite(c[1])) {
            bestArea = subArea;
            bestCentroid = c;
            bestBounds = pathGen.bounds(subFeature);
            const gc = geoCentroid(subFeature);
            if (Number.isFinite(gc[0]) && Number.isFinite(gc[1])) {
              primaryGeoCentroid = [gc[0], gc[1]];
            }
          }
        }
      }
      centroid = bestCentroid;
      primaryBounds = bestBounds;
    } else {
      const c = pathGen.centroid(geoFeature);
      centroid =
        Number.isFinite(c[0]) && Number.isFinite(c[1]) ? c : [MAP_WIDTH / 2, MAP_HEIGHT / 2];
    }

    // If a country's 2D Equal Earth projection wraps across the ±180° antimeridian
    // (e.g., Russia's far top-left Chukotka sliver next to Alaska), compute primaryBounds
    // and centroid strictly from the mainland hemisphere subpaths so framing and popover
    // placement never stretch across the entire world map.
    if (item.code !== 'ATA' && bounds[1][0] - bounds[0][0] > MAP_WIDTH * 0.65) {
      const safe = computeAntimeridianSafeBounds(pathD, MAP_WIDTH);
      if (safe) {
        primaryBounds = safe.bounds;
        centroid = safe.centroid;
      }
    }

    const projected: ProjectedCountry = {
      code: item.code,
      name: item.name,
      parentName: item.parentName,
      aliases: item.aliases,
      searchKey: item.searchKey,
      pathD,
      centroid,
      bounds,
      primaryBounds,
      area,
      geoCentroid: primaryGeoCentroid,
    };

    countries.push(projected);
    byCode.set(projected.code, projected);
  }

  const spherePathD = pathGen({ type: 'Sphere' }) ?? '';

  const result: ProjectedWorldMap = {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    countries,
    byCode,
    spherePathD,
    projectPoint: (lon: number, lat: number) => {
      const pt = projection([lon, lat]);
      if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return null;
      return [pt[0], pt[1]];
    },
    invertPoint: (x: number, y: number) => {
      const inv = projection.invert?.([x, y]);
      if (!inv || !Number.isFinite(inv[0]) || !Number.isFinite(inv[1])) return null;
      return [inv[0], inv[1]];
    },
    projectRoutePath: (stopovers: TripStopover[]) => {
      const pts = stopovers
        .map((s) => projection([s.lon, s.lat]))
        .filter((p): p is [number, number] => Boolean(p && Number.isFinite(p[0]) && Number.isFinite(p[1])));
      if (pts.length < 2) return '';
      return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ');
    },
    getCountryMetrics: (code: string) => {
      const c = byCode.get(code);
      if (!c) return null;
      return {
        centroid: c.centroid,
        bounds: c.bounds,
        primaryBounds: c.primaryBounds,
        area: c.area,
      };
    },
  };

  projectedMapCache.set(showAntarctica, result);
  return result;
}

/**
 * Projects the world onto a rotatable 3D Orthographic Globe with back-hemisphere culling,
 * smooth drag simplification, and true geodesic great-circle stopover arcs.
 */
export function projectGlobeWorldMap(
  showAntarctica: boolean,
  rotation: [number, number],
  scale: number,
  useSimplified = false,
): ProjectedWorldMap {
  const allNormalized = getNormalizedCountries();
  const visible = showAntarctica
    ? allNormalized
    : allNormalized.filter((c) => c.code !== 'ATA');

  const projection = geoOrthographic()
    .scale(scale)
    .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2])
    .rotate([rotation[0], rotation[1], 0])
    .clipAngle(90)
    .precision(useSimplified ? 1.2 : 0.45);

  const pathGen = geoPath(projection);
  const viewCenter: [number, number] = [-rotation[0], -rotation[1]];

  const countries: ProjectedCountry[] = [];
  const byCode = new Map<string, ProjectedCountry>();
  const featureByCode = new Map<string, Feature>();
  const metricsCache = new Map<string, CountryMetrics>();

  const defaultBounds: [[number, number], [number, number]] = [
    [MAP_WIDTH / 2, MAP_HEIGHT / 2],
    [MAP_WIDTH / 2, MAP_HEIGHT / 2],
  ];

  for (const item of visible) {
    // Fast spherical culling: skip countries completely on the far side of the globe
    if (geoDistance(viewCenter, item.geoCentroid) > Math.PI / 2 + item.geoRadius) {
      continue;
    }

    const geom = useSimplified ? item.simplifiedGeometry : item.geometry;
    const geoFeature: Feature = {
      type: 'Feature',
      properties: { code: item.code },
      geometry: geom,
    };

    // Single pass only during frame render — bounds/centroid/area are computed lazily on demand!
    const pathD = pathGen(geoFeature) ?? '';
    if (!pathD) continue;

    featureByCode.set(item.code, geoFeature);

    const projected: ProjectedCountry = {
      code: item.code,
      name: item.name,
      parentName: item.parentName,
      aliases: item.aliases,
      searchKey: item.searchKey,
      pathD,
      centroid: [MAP_WIDTH / 2, MAP_HEIGHT / 2],
      bounds: defaultBounds,
      primaryBounds: defaultBounds,
      area: 1000,
      geoCentroid: item.geoCentroid,
    };

    countries.push(projected);
    byCode.set(projected.code, projected);
  }

  const getCountryMetrics = (code: string): CountryMetrics | null => {
    const cached = metricsCache.get(code);
    if (cached) return cached;
    const feat = featureByCode.get(code);
    if (!feat) return null;

    const bounds = pathGen.bounds(feat);
    const c = pathGen.centroid(feat);
    const centroid: [number, number] =
      Number.isFinite(c[0]) && Number.isFinite(c[1])
        ? c
        : [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2];
    const area = pathGen.area(feat);
    const metrics: CountryMetrics = {
      centroid,
      bounds,
      primaryBounds: bounds,
      area,
    };
    metricsCache.set(code, metrics);
    return metrics;
  };

  const spherePathD = pathGen({ type: 'Sphere' }) ?? '';
  const graticulePathD = pathGen(cachedGraticule) ?? '';

  return {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    countries,
    byCode,
    spherePathD,
    graticulePathD,
    projectPoint: (lon: number, lat: number) => {
      if (geoDistance(viewCenter, [lon, lat]) > Math.PI / 2 - 0.01) return null;
      const pt = projection([lon, lat]);
      if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return null;
      return [pt[0], pt[1]];
    },
    invertPoint: (x: number, y: number) => {
      const dx = x - MAP_WIDTH / 2;
      const dy = y - MAP_HEIGHT / 2;
      if (dx * dx + dy * dy > scale * scale) return null;
      const inv = projection.invert?.([x, y]);
      if (!inv || !Number.isFinite(inv[0]) || !Number.isFinite(inv[1])) return null;
      return [inv[0], inv[1]];
    },
    projectRoutePath: (stopovers: TripStopover[]) => {
      if (stopovers.length < 2) return '';
      return (
        pathGen({
          type: 'LineString',
          coordinates: stopovers.map((s) => [s.lon, s.lat]),
        }) ?? ''
      );
    },
    getCountryMetrics,
  };
}

/**
 * Computes the projected orthographic SVG bounding box for one or more countries
 * at a given destination globe rotation (at `BASE_GLOBE_SCALE`) without projecting
 * the entire world. Used to anticipate where a country will land after globe framing.
 */
export function computeGlobeCountriesProjectedBounds(
  countryCodes: string[],
  rotation: [number, number],
  scale = BASE_GLOBE_SCALE,
  extraPoints?: ReadonlyArray<[number, number]>,
): [[number, number], [number, number]] | null {
  if (countryCodes.length === 0 && (!extraPoints || extraPoints.length === 0)) return null;

  const allNormalized = getNormalizedCountries();
  const byCode = new Map<string, NormalizedCountryFeature>();
  for (const item of allNormalized) {
    byCode.set(item.code, item);
  }

  const projection = geoOrthographic()
    .scale(scale)
    .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2])
    .rotate([rotation[0], rotation[1], 0])
    .clipAngle(90)
    .precision(0.45);
  const pathGen = geoPath(projection);
  const viewCenter: [number, number] = [-rotation[0], -rotation[1]];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const code of countryCodes) {
    const item = byCode.get(code);
    if (!item) continue;
    const [[x0, y0], [x1, y1]] = pathGen.bounds({
      type: 'Feature',
      properties: { code: item.code },
      geometry: item.geometry,
    });
    if (
      Number.isFinite(x0) &&
      Number.isFinite(y0) &&
      Number.isFinite(x1) &&
      Number.isFinite(y1)
    ) {
      if (x0 < minX) minX = x0;
      if (y0 < minY) minY = y0;
      if (x1 > maxX) maxX = x1;
      if (y1 > maxY) maxY = y1;
    }
  }

  if (extraPoints) {
    for (const [lon, lat] of extraPoints) {
      if (geoDistance(viewCenter, [lon, lat]) > Math.PI / 2 - 0.01) continue;
      const pt = projection([lon, lat]);
      if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] > maxY) maxY = pt[1];
    }
  }

  if (!Number.isFinite(minX)) return null;
  return [
    [minX, minY],
    [maxX, maxY],
  ];
}
