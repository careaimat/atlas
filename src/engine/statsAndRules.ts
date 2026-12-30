import { geoContains } from 'd3-geo';
import { getHaversineKm } from '../data/citiesCatalog';
import type {
  AntipodeInfo,
  AtlasStats,
  CityCatalogEntry,
  CityPin,
  Continent,
  ContinentStat,
  CountingRules,
  CountryFeature,
  CountryMeta,
  CountryVisit,
  DiffResult,
  ExtremeEntry,
  FarthestFromHome,
  JourneyLeg,
  JourneyPlaybackState,
  MissingEnclave,
  ResolvedTransport,
  TransportMode,
  VisitTier,
  WorldAtlasData,
} from '../types/atlas';

const CONTINENT_ORDER: Continent[] = [
  'Europe',
  'Asia',
  'Africa',
  'North America',
  'South America',
  'Oceania',
  'Antarctica',
];

const TIER_CYCLE_ORDER: VisitTier[] = ['explored', 'lived', 'short_stop', 'transit', 'wishlist'];

export const TIER_PRIORITY: Record<VisitTier, number> = {
  lived: 5,
  explored: 4,
  short_stop: 3,
  transit: 2,
  wishlist: 1,
};

export function isCountryInDenominator(meta: CountryMeta, rules: CountingRules): boolean {
  if (rules.standard === 'un193' && !meta.isUN193) return false;
  if (!rules.includeMicrostates && meta.isMicrostate) return false;
  return true;
}

export function isCountryCounted(
  meta: CountryMeta,
  visit: CountryVisit | undefined,
  rules: CountingRules,
): boolean {
  if (!visit) return false;
  if (visit.tier === 'wishlist') return false;
  if (!isCountryInDenominator(meta, rules)) return false;
  if (!rules.includeTransits && visit.tier === 'transit') return false;
  return true;
}

export function isPinCounted(
  pin: CityPin | undefined,
  countryMeta: CountryMeta | undefined,
  rules: CountingRules,
): boolean {
  if (!pin || !countryMeta) return false;
  if (pin.tier === 'wishlist') return false;
  if (!isCountryInDenominator(countryMeta, rules)) return false;
  if (!rules.includeTransits && pin.tier === 'transit') return false;
  return true;
}

/**
 * Derives per-country visit status from city pins using tier priority:
 * lived (5) > explored (4) > short_stop (3) > transit (2) > wishlist (1).
 * Earliest visit year among pins of the country (preferring non-wishlist) is retained.
 */
export function deriveCountryVisitsFromPins(
  pins: Record<string, CityPin>,
  rules: CountingRules,
): Record<string, CountryVisit> {
  const byCountry = new Map<string, CityPin[]>();
  for (const pin of Object.values(pins)) {
    if (!pin || !pin.countryId) continue;
    let list = byCountry.get(pin.countryId);
    if (!list) {
      list = [];
      byCountry.set(pin.countryId, list);
    }
    list.push(pin);
  }

  const derived: Record<string, CountryVisit> = {};
  for (const [countryId, list] of byCountry.entries()) {
    let bestTier: VisitTier = list[0].tier;
    let bestRank = TIER_PRIORITY[bestTier];
    let earliestCountedYear: number | undefined;
    let earliestAnyYear: number | undefined;
    let bestNote: string | undefined;

    for (const pin of list) {
      const effectiveRank =
        !rules.includeTransits && pin.tier === 'transit' ? 1.5 : TIER_PRIORITY[pin.tier];
      if (effectiveRank > bestRank) {
        bestRank = effectiveRank;
        bestTier = pin.tier;
        bestNote = pin.note;
      } else if (effectiveRank === bestRank && !bestNote && pin.note) {
        bestNote = pin.note;
      }

      if (typeof pin.year === 'number' && Number.isFinite(pin.year)) {
        if (earliestAnyYear === undefined || pin.year < earliestAnyYear) {
          earliestAnyYear = pin.year;
        }
        const countsForYear =
          pin.tier !== 'wishlist' && (rules.includeTransits || pin.tier !== 'transit');
        if (countsForYear && (earliestCountedYear === undefined || pin.year < earliestCountedYear)) {
          earliestCountedYear = pin.year;
        }
      }
    }

    const visit: CountryVisit = { tier: bestTier };
    const chosenYear = earliestCountedYear ?? earliestAnyYear;
    if (chosenYear !== undefined) visit.year = chosenYear;
    if (bestNote) visit.note = bestNote;
    derived[countryId] = visit;
  }

  return derived;
}

export function getNextCycledTier(current: VisitTier | undefined): VisitTier | null {
  if (!current) return TIER_CYCLE_ORDER[0];
  const idx = TIER_CYCLE_ORDER.indexOf(current);
  if (idx === -1 || idx === TIER_CYCLE_ORDER.length - 1) return null;
  return TIER_CYCLE_ORDER[idx + 1];
}

export function filterPinsByYear(
  pins: Record<string, CityPin>,
  maxYear: number | null,
): Record<string, CityPin> {
  if (maxYear === null) return pins;
  const filtered: Record<string, CityPin> = {};
  for (const [id, pin] of Object.entries(pins)) {
    if (typeof pin.year === 'number' && pin.year <= maxYear) {
      filtered[id] = pin;
    }
  }
  return filtered;
}

export function getPinYearRange(
  pins: Record<string, CityPin>,
): { min: number; max: number; years: number[] } | null {
  const visitedYears = new Set<number>();
  const allYears = new Set<number>();

  for (const pin of Object.values(pins)) {
    if (typeof pin.year === 'number' && Number.isFinite(pin.year)) {
      allYears.add(pin.year);
      if (pin.tier !== 'wishlist') {
        visitedYears.add(pin.year);
      }
    }
  }

  const source = visitedYears.size > 0 ? visitedYears : allYears;
  if (source.size === 0) return null;

  const years = Array.from(source).sort((a, b) => a - b);
  return {
    min: years[0],
    max: years[years.length - 1],
    years,
  };
}

export function computeAntipodeCoords(coords: [number, number]): [number, number] {
  const [lon, lat] = coords;
  let antiLon = lon >= 0 ? lon - 180 : lon + 180;
  if (antiLon > 180) antiLon -= 360;
  if (antiLon < -180) antiLon += 360;
  const antiLat = -lat === 0 ? 0 : -lat;
  const cleanLon = antiLon === 0 ? 0 : antiLon;
  return [cleanLon, antiLat];
}

const antipodeCountryCache = new Map<string, CountryFeature | null>();

/** Testing a point against every outline is slow, and the answer for one home never changes. */
function findCountryAt(atlas: WorldAtlasData, coords: [number, number]): CountryFeature | null {
  const key = coords.join(',');
  const cached = antipodeCountryCache.get(key);
  if (cached !== undefined) return cached;
  let found: CountryFeature | null = null;
  for (const country of atlas.countries) {
    if (!country.geometry) continue;
    try {
      if (geoContains({ type: 'Feature', properties: {}, geometry: country.geometry }, coords)) {
        found = country;
        break;
      }
    } catch {
      // Ignore rare degenerate geometries
    }
  }
  antipodeCountryCache.set(key, found);
  return found;
}

export function lookupAntipode(
  atlas: WorldAtlasData,
  homeSource: CityPin | CityCatalogEntry | string | null,
  derivedVisits: Record<string, CountryVisit>,
  rules: CountingRules,
): AntipodeInfo | null {
  if (!homeSource) return null;

  let homeCountry: CountryFeature | undefined;
  let homeCoords: [number, number];
  let homeCityId: string | undefined;
  let homeCityName: string | undefined;

  if (typeof homeSource === 'string') {
    homeCountry = atlas.byId[homeSource];
    if (!homeCountry) return null;
    homeCoords = homeCountry.capitalCoords;
  } else {
    homeCountry = atlas.byId[homeSource.countryId];
    if (!homeCountry) return null;
    homeCoords = homeSource.coords;
    homeCityId = homeSource.id;
    homeCityName = homeSource.name;
  }

  const coords = computeAntipodeCoords(homeCoords);

  const targetCountry = findCountryAt(atlas, coords);

  const isVisited = targetCountry
    ? isCountryCounted(targetCountry, derivedVisits[targetCountry.id], rules)
    : false;

  return {
    homeCountryId: homeCountry.id,
    homeName: homeCityName ? `${homeCityName}, ${homeCountry.name}` : homeCountry.name,
    homeCityId,
    homeCityName,
    homeCoords,
    coords,
    targetCountryId: targetCountry ? targetCountry.id : null,
    targetName: targetCountry ? targetCountry.name : null,
    isLand: targetCountry !== null,
    isVisited,
  };
}

export function computeAtlasStats(
  atlas: WorldAtlasData,
  pins: Record<string, CityPin>,
  rules: CountingRules,
  homeCity: CityPin | CityCatalogEntry | null,
): AtlasStats {
  const derivedVisits = deriveCountryVisitsFromPins(pins, rules);

  const byTier: Record<VisitTier, number> = {
    lived: 0,
    explored: 0,
    short_stop: 0,
    transit: 0,
    wishlist: 0,
  };

  const citiesByTier: Record<VisitTier, number> = {
    lived: 0,
    explored: 0,
    short_stop: 0,
    transit: 0,
    wishlist: 0,
  };

  const continentBuckets = new Map<Continent, { visited: number; total: number; areaKm2: number }>();
  for (const c of CONTINENT_ORDER) {
    continentBuckets.set(c, { visited: 0, total: 0, areaKm2: 0 });
  }

  const countedCountrySet = new Set<string>();
  const timeZoneSet = new Set<number>();

  let totalInStandard = 0;
  let countedVisited = 0;
  let totalAreaKm2 = 0;
  let habitableAreaKm2 = 0;
  let landlockedCount = 0;
  let islandCount = 0;

  // Derived country metrics
  for (const country of atlas.countries) {
    if (!isCountryInDenominator(country, rules)) continue;

    totalInStandard += 1;
    const bucket = continentBuckets.get(country.continent)!;
    bucket.total += 1;

    const visit = derivedVisits[country.id];
    if (visit) {
      byTier[visit.tier] += 1;
    }

    if (!isCountryCounted(country, visit, rules)) continue;

    countedVisited += 1;
    countedCountrySet.add(country.id);
    bucket.visited += 1;
    bucket.areaKm2 += country.areaKm2;
    totalAreaKm2 += country.areaKm2;
    if (country.continent !== 'Antarctica') {
      habitableAreaKm2 += country.areaKm2;
    }

    if (country.isLandlocked) landlockedCount += 1;
    if (country.isIsland) islandCount += 1;

    for (const tz of country.utcOffsets) {
      timeZoneSet.add(tz);
    }
  }

  // City pin metrics, extremes, hemispheres, and distances from home
  let pinnedCitiesCount = 0;
  let countedCitiesCount = 0;
  let north: ExtremeEntry | null = null;
  let south: ExtremeEntry | null = null;
  let east: ExtremeEntry | null = null;
  let west: ExtremeEntry | null = null;
  let farthestFromHome: FarthestFromHome | null = null;
  let totalHomeArcKm = 0;

  const hemispheres = {
    north: false,
    south: false,
    east: false,
    west: false,
  };

  for (const pin of Object.values(pins)) {
    const meta = atlas.byId[pin.countryId];
    if (!meta || !isCountryInDenominator(meta, rules)) continue;

    pinnedCitiesCount += 1;
    citiesByTier[pin.tier] += 1;

    if (!isPinCounted(pin, meta, rules)) continue;

    countedCitiesCount += 1;
    const [lon, lat] = pin.coords;
    if (lat >= 0) hemispheres.north = true;
    if (lat < 0) hemispheres.south = true;
    if (lon >= 0) hemispheres.east = true;
    if (lon < 0) hemispheres.west = true;

    if (!north || lat > north.value) {
      north = { countryId: pin.countryId, cityId: pin.id, name: pin.name, value: lat, coords: pin.coords };
    }
    if (!south || lat < south.value) {
      south = { countryId: pin.countryId, cityId: pin.id, name: pin.name, value: lat, coords: pin.coords };
    }
    if (!east || lon > east.value) {
      east = { countryId: pin.countryId, cityId: pin.id, name: pin.name, value: lon, coords: pin.coords };
    }
    if (!west || lon < west.value) {
      west = { countryId: pin.countryId, cityId: pin.id, name: pin.name, value: lon, coords: pin.coords };
    }

    if (homeCity && pin.id !== homeCity.id) {
      const dist = getHaversineKm(homeCity.coords, pin.coords);
      if (dist > 0) {
        totalHomeArcKm += dist;
        if (!farthestFromHome || dist > farthestFromHome.distanceKm) {
          farthestFromHome = {
            cityId: pin.id,
            cityName: pin.name,
            countryId: pin.countryId,
            distanceKm: dist,
            coords: pin.coords,
          };
        }
      }
    }
  }

  const byContinent: ContinentStat[] = [];
  for (const continent of CONTINENT_ORDER) {
    const bucket = continentBuckets.get(continent)!;
    if (bucket.total === 0) continue;
    byContinent.push({
      continent,
      visited: bucket.visited,
      total: bucket.total,
      pct: (bucket.visited / bucket.total) * 100,
      areaKm2: bucket.areaKm2,
    });
  }

  const missingEnclaves: MissingEnclave[] = [];
  for (const country of atlas.countries) {
    if (!isCountryInDenominator(country, rules)) continue;
    if (countedCountrySet.has(country.id)) continue;

    const neighbors = atlas.adjacency[country.id] ?? [];
    if (neighbors.length < 2) continue;

    const visitedNeighborIds = neighbors.filter((nid) => countedCountrySet.has(nid));
    if (visitedNeighborIds.length >= 2) {
      missingEnclaves.push({
        countryId: country.id,
        name: country.name,
        continent: country.continent,
        visitedNeighborCount: visitedNeighborIds.length,
        totalNeighborCount: neighbors.length,
        visitedNeighborIds,
      });
    }
  }

  missingEnclaves.sort((a, b) => {
    if (b.visitedNeighborCount !== a.visitedNeighborCount) {
      return b.visitedNeighborCount - a.visitedNeighborCount;
    }
    return a.name.localeCompare(b.name);
  });

  const pctWorld = totalInStandard > 0 ? (countedVisited / totalInStandard) * 100 : 0;
  const pctHabitableLand =
    atlas.totalHabitableLandKm2 > 0
      ? Math.min(100, (habitableAreaKm2 / atlas.totalHabitableLandKm2) * 100)
      : 0;

  return {
    countedVisited,
    totalInStandard,
    pctWorld,
    totalAreaKm2,
    pctHabitableLand,
    byTier,
    pinnedCitiesCount,
    countedCitiesCount,
    citiesByTier,
    homeCity,
    farthestFromHome,
    totalHomeArcKm,
    byContinent,
    missingEnclaves,
    extremes: { north, south, east, west },
    hemispheres,
    timeZones: Array.from(timeZoneSet).sort((a, b) => a - b),
    landlockedCount,
    islandCount,
    antipode: lookupAntipode(atlas, homeCity, derivedVisits, rules),
  };
}

export function computeDiffStats(
  atlas: WorldAtlasData,
  myPins: Record<string, CityPin>,
  partnerPins: Record<string, CityPin>,
  rules: CountingRules,
): DiffResult {
  const myDerived = deriveCountryVisitsFromPins(myPins, rules);
  const partnerDerived = deriveCountryVisitsFromPins(partnerPins, rules);

  const bothCountries: string[] = [];
  const onlyMeCountries: string[] = [];
  const onlyThemCountries: string[] = [];
  const neitherCountries: string[] = [];
  const sharedWishlistCountries: string[] = [];

  for (const country of atlas.countries) {
    if (!isCountryInDenominator(country, rules)) continue;
    const me = isCountryCounted(country, myDerived[country.id], rules);
    const them = isCountryCounted(country, partnerDerived[country.id], rules);

    if (me && them) {
      bothCountries.push(country.id);
    } else if (me) {
      onlyMeCountries.push(country.id);
    } else if (them) {
      onlyThemCountries.push(country.id);
    } else {
      neitherCountries.push(country.id);
      if (
        myDerived[country.id]?.tier === 'wishlist' &&
        partnerDerived[country.id]?.tier === 'wishlist'
      ) {
        sharedWishlistCountries.push(country.id);
      }
    }
  }

  const myCountedCities = new Set<string>();
  const myWishlistCities = new Set<string>();
  for (const pin of Object.values(myPins)) {
    const meta = atlas.byId[pin.countryId];
    if (!meta || !isCountryInDenominator(meta, rules)) continue;
    const key = pin.cityId ?? pin.id;
    if (isPinCounted(pin, meta, rules)) {
      myCountedCities.add(key);
    } else if (pin.tier === 'wishlist') {
      myWishlistCities.add(key);
    }
  }

  const themCountedCities = new Set<string>();
  const themWishlistCities = new Set<string>();
  for (const pin of Object.values(partnerPins)) {
    const meta = atlas.byId[pin.countryId];
    if (!meta || !isCountryInDenominator(meta, rules)) continue;
    const key = pin.cityId ?? pin.id;
    if (isPinCounted(pin, meta, rules)) {
      themCountedCities.add(key);
    } else if (pin.tier === 'wishlist') {
      themWishlistCities.add(key);
    }
  }

  const bothCityIds: string[] = [];
  const onlyMeCityIds: string[] = [];
  const onlyThemCityIds: string[] = [];
  const sharedWishlistCityIds: string[] = [];

  for (const id of myCountedCities) {
    if (themCountedCities.has(id)) {
      bothCityIds.push(id);
    } else {
      onlyMeCityIds.push(id);
    }
  }
  for (const id of themCountedCities) {
    if (!myCountedCities.has(id)) {
      onlyThemCityIds.push(id);
    }
  }
  for (const id of myWishlistCities) {
    if (
      themWishlistCities.has(id) &&
      !myCountedCities.has(id) &&
      !themCountedCities.has(id)
    ) {
      sharedWishlistCityIds.push(id);
    }
  }

  bothCityIds.sort();
  onlyMeCityIds.sort();
  onlyThemCityIds.sort();
  sharedWishlistCityIds.sort();

  return {
    bothCountries,
    onlyMeCountries,
    onlyThemCountries,
    neitherCountries,
    sharedWishlistCountries,
    bothCityIds,
    onlyMeCityIds,
    onlyThemCityIds,
    sharedWishlistCityIds,
  };
}

/**
 * Resolves the travel mode for a journey leg between two countries.
 * Explicit overrides win; otherwise same-country or bordering legs <= 750 km become 'train'.
 */
export function resolveLegTransport(
  fromCountryId: string,
  toCountryId: string,
  distanceKm: number,
  adjacency: Record<string, string[]>,
  requested?: TransportMode,
): ResolvedTransport {
  if (requested && requested !== 'auto') {
    return requested;
  }
  const sameOrNeighbor =
    fromCountryId === toCountryId || Boolean(adjacency[fromCountryId]?.includes(toCountryId));
  if (distanceKm <= 750 && sameOrNeighbor) {
    return 'train';
  }
  return 'flight';
}

interface OrderedStop {
  id: string;
  name: string;
  countryId: string;
  coords: [number, number];
  year?: number;
  month?: number;
  transport?: TransportMode;
}

/**
 * Builds an ordered chronological sequence of travel legs from counted non-wishlist pins with a year.
 * Groups by (year, month ?? 6) ascending and chains pins inside each bucket via greedy nearest-neighbor.
 */
export function buildChronologicalJourney(
  atlas: WorldAtlasData,
  pins: Record<string, CityPin>,
  rules: CountingRules,
  homeCity: CityPin | CityCatalogEntry | null,
): JourneyLeg[] {
  const buckets = new Map<string, { year: number; monthKey: number; items: CityPin[] }>();

  for (const pin of Object.values(pins)) {
    const meta = atlas.byId[pin.countryId];
    if (!meta || !isPinCounted(pin, meta, rules)) continue;
    if (pin.tier === 'wishlist') continue;
    if (typeof pin.year !== 'number' || !Number.isFinite(pin.year)) continue;

    const year = Math.round(pin.year);
    const monthKey =
      typeof pin.month === 'number' && Number.isFinite(pin.month) && pin.month >= 1 && pin.month <= 12
        ? Math.round(pin.month)
        : 6;
    const key = `${year}-${String(monthKey).padStart(2, '0')}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { year, monthKey, items: [] };
      buckets.set(key, bucket);
    }
    bucket.items.push(pin);
  }

  const sortedBuckets = Array.from(buckets.values()).sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.monthKey - b.monthKey;
  });

  if (sortedBuckets.length === 0) return [];

  const orderedStops: OrderedStop[] = [];
  let cursorCoords: [number, number] | null = homeCity ? homeCity.coords : null;

  for (const bucket of sortedBuckets) {
    const remaining = [...bucket.items];

    while (remaining.length > 0) {
      let pickIdx = 0;

      if (cursorCoords) {
        const OVERLAND_HOP_THRESHOLD_KM = 1500;
        const isOverland = (p: CityPin) =>
          p.transport === 'train' || p.transport === 'car' || p.transport === 'ferry';

        const findNearestIdx = (indices: number[]) => {
          let chosen = indices[0];
          let bestDist = getHaversineKm(cursorCoords!, remaining[chosen].coords);
          for (let k = 1; k < indices.length; k += 1) {
            const idx = indices[k];
            const dist = getHaversineKm(cursorCoords!, remaining[idx].coords);
            if (
              dist < bestDist ||
              (dist === bestDist && remaining[idx].name.localeCompare(remaining[chosen].name) < 0)
            ) {
              bestDist = dist;
              chosen = idx;
            }
          }
          return { idx: chosen, dist: bestDist };
        };

        const allIndices = remaining.map((_, i) => i);
        const nearest = findNearestIdx(allIndices);
        pickIdx = nearest.idx;

        // Avoid chaining a long-haul leg onto a local train/car/ferry stop when a flight/auto hub exists in the same bucket.
        if (nearest.dist > OVERLAND_HOP_THRESHOLD_KM && isOverland(remaining[nearest.idx])) {
          const hubIndices = allIndices.filter((i) => !isOverland(remaining[i]));
          if (hubIndices.length > 0) {
            pickIdx = findNearestIdx(hubIndices).idx;
          }
        }
      } else {
        // Deterministic west-to-east seed when no home city exists
        for (let i = 1; i < remaining.length; i += 1) {
          const lonDiff = remaining[i].coords[0] - remaining[pickIdx].coords[0];
          if (
            lonDiff < 0 ||
            (lonDiff === 0 && remaining[i].name.localeCompare(remaining[pickIdx].name) < 0)
          ) {
            pickIdx = i;
          }
        }
      }

      const [picked] = remaining.splice(pickIdx, 1);
      orderedStops.push({
        id: picked.id,
        name: picked.name,
        countryId: picked.countryId,
        coords: picked.coords,
        year: Math.round(picked.year!),
        month:
          typeof picked.month === 'number' && picked.month >= 1 && picked.month <= 12
            ? Math.round(picked.month)
            : undefined,
        transport: picked.transport,
      });
      cursorCoords = picked.coords;
    }
  }

  if (homeCity && orderedStops[0].id !== homeCity.id) {
    orderedStops.unshift({
      id: homeCity.id,
      name: homeCity.name,
      countryId: homeCity.countryId,
      coords: homeCity.coords,
    });
  }

  if (orderedStops.length < 2) return [];

  const legs: JourneyLeg[] = [];
  let cumulativeKm = 0;

  for (let i = 0; i < orderedStops.length - 1; i += 1) {
    const from = orderedStops[i];
    const to = orderedStops[i + 1];
    if (from.id === to.id) continue;

    const distanceKm = Math.round(getHaversineKm(from.coords, to.coords));
    cumulativeKm += distanceKm;
    const transport = resolveLegTransport(
      from.countryId,
      to.countryId,
      distanceKm,
      atlas.adjacency,
      to.transport,
    );

    const leg: JourneyLeg = {
      index: legs.length,
      fromCityId: from.id,
      fromName: from.name,
      fromCountryId: from.countryId,
      fromCoords: from.coords,
      toCityId: to.id,
      toName: to.name,
      toCountryId: to.countryId,
      toCoords: to.coords,
      year: to.year ?? from.year ?? 0,
      distanceKm,
      cumulativeKm,
      transport,
    };
    if (to.month !== undefined) leg.month = to.month;
    legs.push(leg);
  }

  return legs;
}

/**
 * Filters pins to those reached so far during active journey playback (always keeping homeCity).
 */
export function getJourneyVisiblePins(
  pins: Record<string, CityPin>,
  journey: JourneyPlaybackState,
  homeCityId: string | null,
): Record<string, CityPin> {
  if (!journey.active) return pins;

  const reached = new Set(journey.reachedCityIds);
  if (homeCityId) reached.add(homeCityId);

  const visible: Record<string, CityPin> = {};
  for (const [id, pin] of Object.entries(pins)) {
    if (reached.has(id)) {
      visible[id] = pin;
    }
  }
  return visible;
}

export interface TravelYear {
  year: number;
  cities: number;
  newCountries: string[];
}

/** One entry per year from the first dated visit to the last, quiet years included. */
export function computeTravelYears(
  atlas: WorldAtlasData,
  pins: Record<string, CityPin>,
  rules: CountingRules,
): TravelYear[] {
  const firstYearByCountry = new Map<string, number>();
  const citiesByYear = new Map<number, number>();
  const undatedCountries = new Set<string>();
  for (const pin of Object.values(pins)) {
    if (!isPinCounted(pin, atlas.byId[pin.countryId], rules)) continue;
    if (typeof pin.year !== 'number') {
      undatedCountries.add(pin.countryId);
      continue;
    }
    citiesByYear.set(pin.year, (citiesByYear.get(pin.year) ?? 0) + 1);
    const first = firstYearByCountry.get(pin.countryId);
    if (first === undefined || pin.year < first) firstYearByCountry.set(pin.countryId, pin.year);
  }
  if (citiesByYear.size === 0) return [];

  const years = [...citiesByYear.keys()];
  const result: TravelYear[] = [];
  for (let year = Math.min(...years); year <= Math.max(...years); year += 1) {
    const newCountries = [...firstYearByCountry]
      // A country with an undated visit may have been reached earlier, so it is not claimed as new
      .filter(([id, first]) => first === year && !undatedCountries.has(id))
      .map(([id]) => atlas.byId[id].name)
      .sort((a, b) => a.localeCompare(b));
    result.push({ year, cities: citiesByYear.get(year) ?? 0, newCountries });
  }
  return result;
}
