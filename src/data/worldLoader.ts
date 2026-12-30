import { geoArea, geoBounds, geoCentroid } from 'd3-geo';
import type { Geometry, MultiLineString, MultiPolygon, Polygon } from 'geojson';
import { feature, merge, mesh, neighbors } from 'topojson-client';
import type {
  GeometryCollection,
  GeometryObject as TopoGeometry,
  MultiPolygon as TopoMultiPolygon,
  Polygon as TopoPolygon,
  Topology,
} from 'topojson-specification';
import worldAtlasRaw from 'world-atlas/countries-50m.json';
import type {
  CountryFeature,
  MicrostateGroupId,
  WorldAtlasData,
} from '../types/atlas';
import { COUNTRIES_META, MICROSTATE_LOUPE_GROUPS } from './countriesMeta';

/**
 * Earth's approximate habitable land area excluding Antarctica (~148.94M - 13.94M km²).
 */
export const TOTAL_HABITABLE_LAND_KM2 = 135_000_000;

export const UNNAMED_TERRITORY_ID_MAP: Record<string, string> = {
  Kosovo: 'XKX',
  Somaliland: 'SOL',
  'N. Cyprus': 'NCY',
  'Northern Cyprus': 'NCY',
  'Siachen Glacier': 'SIA',
  'Ashmore and Cartier Is.': 'ATC',
  'Indian Ocean Ter.': 'IOT',
  'Coral Sea Is.': 'CSI',
  'Spratly Is.': 'SPR',
  'Paracel Is.': 'PAR',
  Dhekelia: 'DHK',
  Akrotiri: 'AKR',
  'USNB Guantanamo Bay': 'GTB',
  'Cyprus U.N. Buffer Zone': 'CNZ',
  Baikonur: 'BKN',
};

/** Features in world-atlas that share an ISO numeric ID with a sovereign parent. */
const NAME_OVERRIDE_ID_MAP: Record<string, string> = {
  'Ashmore and Cartier Is.': 'ATC',
};

export function normalizeFeatureId(
  rawId: string | number | undefined | null,
  rawName: string | undefined,
): string {
  const cleanName = (rawName ?? '').trim();
  if (cleanName && NAME_OVERRIDE_ID_MAP[cleanName]) {
    return NAME_OVERRIDE_ID_MAP[cleanName];
  }
  if (rawId !== undefined && rawId !== null) {
    const str = String(rawId).trim();
    if (str.length > 0) {
      return /^\d+$/.test(str) ? str.padStart(3, '0') : str.toUpperCase();
    }
  }
  if (cleanName && UNNAMED_TERRITORY_ID_MAP[cleanName]) {
    return UNNAMED_TERRITORY_ID_MAP[cleanName];
  }
  if (cleanName) {
    const slug = cleanName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    return `X_${slug}`;
  }
  return 'UNKNOWN';
}

/**
 * Assigns colors in 0..4 over the border adjacency graph so no two bordering
 * countries share the same political pastel color. Uses DSATUR (highest saturation
 * degree, tie-break by total degree — strictly stronger than plain Welsh-Powell)
 * with an exact 5-color safety guard.
 */
function assignFiveColors(ids: string[], adjacency: Record<string, string[]>): Record<string, number> {
  const colors: Record<string, number> = {};
  const colored = new Set<string>();

  // Deterministic order base for stable colors across runs
  const ordered = [...ids].sort((a, b) => {
    const degDiff = (adjacency[b]?.length ?? 0) - (adjacency[a]?.length ?? 0);
    return degDiff !== 0 ? degDiff : a.localeCompare(b);
  });

  const islands = ordered.filter((id) => (adjacency[id]?.length ?? 0) === 0);
  const connected = ordered.filter((id) => (adjacency[id]?.length ?? 0) > 0);

  for (let step = 0; step < connected.length; step += 1) {
    let bestId = '';
    let bestSat = -1;
    let bestDeg = -1;

    for (const id of connected) {
      if (colored.has(id)) continue;
      const neigh = adjacency[id] ?? [];
      const usedNeighborColors = new Set<number>();
      for (const nid of neigh) {
        if (nid in colors) usedNeighborColors.add(colors[nid]);
      }
      const sat = usedNeighborColors.size;
      const deg = neigh.length;
      if (sat > bestSat || (sat === bestSat && deg > bestDeg)) {
        bestSat = sat;
        bestDeg = deg;
        bestId = id;
      }
    }

    if (!bestId) break;

    const neigh = adjacency[bestId] ?? [];
    const forbidden = new Set<number>();
    const colorFreq = [0, 0, 0, 0, 0];
    for (const nid of neigh) {
      if (nid in colors) {
        const c = colors[nid];
        forbidden.add(c);
        colorFreq[c] += 1;
      }
    }

    let picked = -1;
    for (let c = 0; c < 5; c += 1) {
      if (!forbidden.has(c)) {
        picked = c;
        break;
      }
    }

    if (picked === -1) {
      // Defensive fallback: pick least-used neighbor color (never expected on political maps)
      picked = 0;
      for (let c = 1; c < 5; c += 1) {
        if (colorFreq[c] < colorFreq[picked]) picked = c;
      }
    }

    colors[bestId] = picked;
    colored.add(bestId);
  }

  // Deterministic spread for islands with zero land neighbors
  islands.forEach((id, idx) => {
    colors[id] = idx % 5;
  });

  return colors;
}

function isFiniteCoord(coord: unknown): coord is [number, number] {
  return (
    Array.isArray(coord) &&
    coord.length === 2 &&
    typeof coord[0] === 'number' &&
    typeof coord[1] === 'number' &&
    Number.isFinite(coord[0]) &&
    Number.isFinite(coord[1])
  );
}

/**
 * Drops arc points closer than `minDeg` to the last kept one. Working on shared arcs keeps
 * neighbouring borders glued together, which simplifying each country separately would not.
 */
function coarsenTopology<T extends Topology>(topology: T, minDeg: number): T {
  const { scale, translate } = topology.transform ?? { scale: [1, 1], translate: [0, 0] };
  const isDelta = Boolean(topology.transform);
  const arcs = topology.arcs.map((arc) => {
    const out: [number, number][] = [];
    let x = 0;
    let y = 0;
    arc.forEach((pt, i) => {
      x = isDelta ? x + pt[0] : pt[0];
      y = isDelta ? y + pt[1] : pt[1];
      const at: [number, number] = [x * scale[0] + translate[0], y * scale[1] + translate[1]];
      const last = out[out.length - 1];
      const isEnd = i === arc.length - 1;
      if (!last || isEnd || Math.hypot(at[0] - last[0], at[1] - last[1]) >= minDeg) out.push(at);
    });
    return out;
  });
  const coarse = { ...topology, arcs };
  delete (coarse as { transform?: unknown }).transform;
  return coarse;
}

function largestPolygon(geometry: Geometry): Polygon | null {
  const polys =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  let best: Polygon | null = null;
  let bestArea = -1;
  for (const coordinates of polys) {
    const poly: Polygon = { type: 'Polygon', coordinates };
    const area = geoArea(poly);
    if (area > bestArea) {
      best = poly;
      bestArea = area;
    }
  }
  return best;
}

/** Drops specks that would collapse to a line at coarse resolution. */
function withoutSpecks(geometry: Geometry): Geometry {
  if (geometry.type !== 'MultiPolygon') return geometry;
  const kept = geometry.coordinates.filter((poly) => poly[0].length > 5);
  return { type: 'MultiPolygon', coordinates: kept.length > 0 ? kept : geometry.coordinates.slice(0, 1) };
}

/** About 4,000 square kilometres, in steradians. */
const MIN_SHALLOWS_AREA_SR = 1e-4;

let cachedAtlas: WorldAtlasData | null = null;

export function getWorldAtlasData(): WorldAtlasData {
  if (cachedAtlas) return cachedAtlas;

  const topology = worldAtlasRaw as unknown as Topology<{
    countries: GeometryCollection<{ name?: string }>;
  }>;

  const countriesObj = topology.objects.countries;
  const fc = feature(topology, countriesObj);
  const rawGeoms = countriesObj.geometries;
  const topoNeighbors = neighbors(rawGeoms);

  // Build normalized ID lookup for each TopoJSON geometry index
  const indexToId: string[] = rawGeoms.map((geom, idx) => {
    const props = (geom.properties ?? {}) as { name?: string };
    const id = normalizeFeatureId(geom.id as string | number | undefined, props.name);
    if (id === 'UNKNOWN') {
      return `X_IDX_${idx}`;
    }
    return id;
  });

  // Check for any duplicate normalized IDs within TopoJSON (defensive merge shouldn't happen once mapped)
  const geomById = new Map<string, Geometry>();
  const nameById = new Map<string, string>();
  for (let i = 0; i < fc.features.length; i += 1) {
    const f = fc.features[i];
    const id = indexToId[i];
    const rawName = (f.properties?.name ?? '').trim();
    if (!geomById.has(id) && f.geometry) {
      geomById.set(id, f.geometry);
      nameById.set(id, rawName || id);
    } else if (geomById.has(id) && f.geometry) {
      // Combine duplicate geometries under one MultiPolygon if ever encountered
      const existing = geomById.get(id)!;
      const toPolys = (g: Geometry) =>
        g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      const combined = [...toPolys(existing), ...toPolys(f.geometry)];
      if (combined.length > 0) {
        geomById.set(id, { type: 'MultiPolygon', coordinates: combined });
      }
    }
  }

  const liteTopology = coarsenTopology(topology, 0.9);
  const liteCountries = liteTopology.objects.countries;
  const liteById = new Map<string, Geometry>();
  feature(liteTopology, liteCountries).features.forEach((f, i) => {
    if (f.geometry && !liteById.has(indexToId[i])) liteById.set(indexToId[i], withoutSpecks(f.geometry));
  });

  // Symmetric, deduplicated border adjacency keyed by normalized ID
  const adjSets = new Map<string, Set<string>>();
  const ensureSet = (id: string) => {
    let s = adjSets.get(id);
    if (!s) {
      s = new Set<string>();
      adjSets.set(id, s);
    }
    return s;
  };

  for (let i = 0; i < topoNeighbors.length; i += 1) {
    const a = indexToId[i];
    ensureSet(a);
    for (const j of topoNeighbors[i]) {
      const b = indexToId[j];
      if (!b || a === b) continue;
      ensureSet(a).add(b);
      ensureSet(b).add(a);
    }
  }

  const adjacency: Record<string, string[]> = {};
  for (const [id, set] of adjSets.entries()) {
    adjacency[id] = Array.from(set).sort();
  }

  // Map countryId -> loupeGroup
  const loupeByCountryId = new Map<string, MicrostateGroupId>();
  for (const group of MICROSTATE_LOUPE_GROUPS) {
    for (const cid of group.countryIds) {
      loupeByCountryId.set(cid, group.id);
    }
  }

  // Collect metadata index
  const metaById = new Map(COUNTRIES_META.map((m) => [m.id, m]));
  const allIds = Array.from(
    new Set([...COUNTRIES_META.map((m) => m.id), ...geomById.keys()]),
  ).sort();

  const colorMap = assignFiveColors(allIds, adjacency);

  const countries: CountryFeature[] = [];
  const byId: Record<string, CountryFeature> = {};

  for (const id of allIds) {
    const geometry = geomById.get(id) ?? null;
    const hasGeometry = geometry !== null;
    const meta = metaById.get(id);

    // Fallback metadata only if an unexpected TopoJSON territory wasn't in countriesMeta.ts
    const resolvedMeta = meta ?? {
      id,
      iso2: id.slice(0, 2).toUpperCase(),
      name: nameById.get(id) ?? id,
      capital: '—',
      capitalCoords: [0, 0] as [number, number],
      continent: 'Europe' as const,
      areaKm2: 0,
      isUN193: false,
      isMicrostate: false,
      isIsland: false,
      isLandlocked: false,
      utcOffsets: [0],
    };

    let centroid: [number, number] = resolvedMeta.capitalCoords;
    let bounds: [[number, number], [number, number]] = [
      resolvedMeta.capitalCoords,
      resolvedMeta.capitalCoords,
    ];

    let labelPoint: [number, number] = resolvedMeta.capitalCoords;
    let labelSpan: [number, number] = [0, 0];

    if (geometry) {
      const mainland = largestPolygon(geometry);
      if (mainland) {
        const c = geoCentroid(mainland);
        if (isFiniteCoord(c)) labelPoint = c;
        const [[w, south], [e, north]] = geoBounds(mainland);
        const lonSpan = e >= w ? e - w : 360 - w + e;
        labelSpan = [lonSpan * Math.cos((labelPoint[1] * Math.PI) / 180), north - south];
      }

      try {
        const c = geoCentroid({ type: 'Feature', properties: {}, geometry });
        if (isFiniteCoord(c)) centroid = c;
      } catch {
        centroid = resolvedMeta.capitalCoords;
      }

      try {
        const b = geoBounds({ type: 'Feature', properties: {}, geometry });
        if (Array.isArray(b) && isFiniteCoord(b[0]) && isFiniteCoord(b[1])) {
          bounds = [b[0], b[1]];
        }
      } catch {
        bounds = [resolvedMeta.capitalCoords, resolvedMeta.capitalCoords];
      }
    }

    const countryFeature: CountryFeature = {
      ...resolvedMeta,
      geometry,
      hasGeometry,
      colorGroup: colorMap[id] ?? 0,
      centroid,
      bounds,
      labelPoint,
      labelSpan,
      liteGeometry: liteById.get(id) ?? null,
      loupeGroup: loupeByCountryId.get(id),
    };

    countries.push(countryFeature);
    byId[id] = countryFeature;

    if (!(id in adjacency)) {
      adjacency[id] = [];
    }
  }

  // Sort alphabetically by display name for clean search & drawer lists
  countries.sort((a, b) => a.name.localeCompare(b.name));

  const isArea = (g: TopoGeometry): g is TopoPolygon | TopoMultiPolygon =>
    g.type === 'Polygon' || g.type === 'MultiPolygon';
  const ANTARCTICA = '010';
  const coastal = (geoms: typeof rawGeoms) =>
    geoms.filter((g) => g.id !== ANTARCTICA).filter(isArea);
  // Bands around a speck of an island would dwarf the island, so only real landmasses get them
  const withoutIslets = (shape: MultiPolygon): MultiPolygon => ({
    type: 'MultiPolygon',
    coordinates: shape.coordinates.filter((coordinates) => {
      const area = geoArea({ type: 'Polygon', coordinates });
      // Simplifying can flip a sliver inside out, which then reads as nearly the whole sphere
      return area > MIN_SHALLOWS_AREA_SR && area < 2 * Math.PI;
    }),
  });
  const land = withoutIslets(merge(topology, coastal(countriesObj.geometries)));
  const liteLand = withoutIslets(merge(liteTopology, coastal(liteCountries.geometries)));

  const borderMesh = mesh(topology, countriesObj, (a, b) => a !== b) as MultiLineString;

  cachedAtlas = {
    countries,
    byId,
    adjacency,
    loupeGroups: MICROSTATE_LOUPE_GROUPS,
    mesh: borderMesh,
    land,
    liteLand,
    liteMesh: mesh(liteTopology, liteCountries, (a, b) => a !== b) as MultiLineString,
    totalHabitableLandKm2: TOTAL_HABITABLE_LAND_KM2,
  };

  return cachedAtlas;
}
