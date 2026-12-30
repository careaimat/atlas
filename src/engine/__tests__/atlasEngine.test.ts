import { geoArea } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import {
  CITIES_BY_COUNTRY,
  CITIES_BY_ID,
  CITIES_CATALOG,
  formatCoords,
  getHaversineKm,
} from '../../data/citiesCatalog';
import { COUNTRIES_META } from '../../data/countriesMeta';
import { INSET_REGIONS, INSETS_BY_ID } from '../../data/insetsCatalog';
import { getWorldAtlasData } from '../../data/worldLoader';
import type {
  CityPin,
  CountingRules,
  CountryVisit,
  JourneyPlaybackState,
} from '../../types/atlas';
import {
  buildChronologicalJourney,
  computeAntipodeCoords,
  computeAtlasStats,
  computeTravelYears,
  computeDiffStats,
  deriveCountryVisitsFromPins,
  filterPinsByYear,
  getJourneyVisiblePins,
  getNextCycledTier,
  getPinYearRange,
  isPinCounted,
  resolveLegTransport,
} from '../statsAndRules';
import {
  DEMO_PARTNER_PINS,
  SAMPLE_HOME_CITY_ID,
  SAMPLE_TRAVELER_PINS,
  decodePinsFromHash,
  encodePinsToHash,
  exportPinsToJson,
  migrateV1VisitsToPins,
  parseImportedJson,
} from '../urlCodec';

const DEFAULT_RULES: CountingRules = {
  standard: 'un193',
  includeTransits: false,
  includeMicrostates: true,
};

function makePin(
  cityId: string,
  tier: CityPin['tier'],
  year?: number,
  note?: string,
): CityPin {
  const c = CITIES_BY_ID[cityId];
  expect(c).toBeDefined();
  return {
    id: c.id,
    cityId: c.id,
    name: c.name,
    countryId: c.countryId,
    coords: c.coords,
    tier,
    year,
    note,
    wikiTitle: c.wikiTitle,
  };
}

describe('Atlas 193 v2 data integrity', () => {
  const atlas = getWorldAtlasData();

  it('keeps exact UN 193 member states and zero duplicate country IDs', () => {
    expect(COUNTRIES_META.filter((c) => c.isUN193).length).toBe(193);
    expect(atlas.countries.filter((c) => c.isUN193).length).toBe(193);
    expect(new Set(COUNTRIES_META.map((c) => c.id)).size).toBe(COUNTRIES_META.length);
    expect(new Set(atlas.countries.map((c) => c.id)).size).toBe(atlas.countries.length);
    expect(atlas.countries.length).toBe(242);
  });

  it('satisfies the 5-color DSATUR adjacency invariant with zero border conflicts', () => {
    let conflicts = 0;
    for (const country of atlas.countries) {
      expect(country.colorGroup).toBeGreaterThanOrEqual(0);
      expect(country.colorGroup).toBeLessThanOrEqual(4);
      for (const nid of atlas.adjacency[country.id] ?? []) {
        if (atlas.byId[nid].colorGroup === country.colorGroup) conflicts += 1;
      }
    }
    expect(conflicts).toBe(0);
  });

  it('builds a valid 350+ cities catalog with unique IDs and valid country references', () => {
    expect(CITIES_CATALOG.length).toBeGreaterThanOrEqual(350);
    const idSet = new Set<string>();
    const validCountryIds = new Set(atlas.countries.map((c) => c.id));

    for (const city of CITIES_CATALOG) {
      expect(idSet.has(city.id)).toBe(false);
      idSet.add(city.id);
      expect(validCountryIds.has(city.countryId)).toBe(true);
      expect(city.coords[0]).toBeGreaterThanOrEqual(-180);
      expect(city.coords[0]).toBeLessThanOrEqual(180);
      expect(city.coords[1]).toBeGreaterThanOrEqual(-90);
      expect(city.coords[1]).toBeLessThanOrEqual(90);
    }

    expect(CITIES_BY_ID[SAMPLE_HOME_CITY_ID]?.name).toBe('Madrid');
    expect(CITIES_BY_COUNTRY['724']?.some((c) => c.name === 'Barcelona')).toBe(true);
  });

  it('validates all 8 INSET_REGIONS and their featuredCityIds', () => {
    expect(INSET_REGIONS.length).toBe(8);
    const expectedIds = [
      'caribbean',
      'europe',
      'mediterranean',
      'se_asia',
      'gulf',
      'pacific',
      'east_asia',
      'ne_americas',
    ];
    for (const id of expectedIds) {
      const def = INSETS_BY_ID[id as keyof typeof INSETS_BY_ID];
      expect(def).toBeDefined();
      expect(def.featuredCityIds && def.featuredCityIds.length).toBeGreaterThan(0);
      for (const cid of def.featuredCityIds ?? []) {
        expect(CITIES_BY_ID[cid]).toBeDefined();
      }
    }
  });
});

describe('City-to-country derivation, rules & stats engine', () => {
  const atlas = getWorldAtlasData();

  it('derives country visit tiers using strict priority lived > explored > short_stop > transit > wishlist', () => {
    const pins: Record<string, CityPin> = {
      'city-es-madrid': makePin('city-es-madrid', 'short_stop', 2022),
      'city-es-barcelona': makePin('city-es-barcelona', 'lived', 2019, 'Best year'),
      'city-es-seville': makePin('city-es-seville', 'transit', 2024),
      'city-fr-paris': makePin('city-fr-paris', 'wishlist'),
      'city-fr-lyon': makePin('city-fr-lyon', 'short_stop', 2021),
      'city-qa-doha': makePin('city-qa-doha', 'transit', 2023),
    };

    const derived = deriveCountryVisitsFromPins(pins, DEFAULT_RULES);
    expect(derived['724']?.tier).toBe('lived');
    expect(derived['724']?.year).toBe(2019);
    expect(derived['724']?.note).toBe('Best year');
    expect(derived['250']?.tier).toBe('short_stop');
    expect(derived['634']?.tier).toBe('transit');
    expect(isPinCounted(pins['city-qa-doha'], atlas.byId['634'], DEFAULT_RULES)).toBe(false);
    expect(
      isPinCounted(pins['city-qa-doha'], atlas.byId['634'], { ...DEFAULT_RULES, includeTransits: true }),
    ).toBe(true);
  });

  it('toggles includeTransits, includeMicrostates, and standard (un193 vs all) properly', () => {
    const pins: Record<string, CityPin> = {
      'city-fr-paris': makePin('city-fr-paris', 'explored', 2020),
      'city-qa-doha': makePin('city-qa-doha', 'transit', 2022),
      'city-ad-andorra-la-vella': makePin('city-ad-andorra-la-vella', 'short_stop', 2021),
      'city-tw-taipei': makePin('city-tw-taipei', 'explored', 2023),
      'city-is-reykjavik': makePin('city-is-reykjavik', 'wishlist'),
    };

    const s1 = computeAtlasStats(atlas, pins, DEFAULT_RULES, null);
    expect(s1.totalInStandard).toBe(193);
    expect(s1.countedVisited).toBe(2);
    expect(s1.countedCitiesCount).toBe(2);
    expect(s1.pinnedCitiesCount).toBe(4); // excludes Taiwan (non-UN)

    const s2 = computeAtlasStats(
      atlas,
      pins,
      { standard: 'un193', includeTransits: true, includeMicrostates: true },
      null,
    );
    expect(s2.countedVisited).toBe(3);
    expect(s2.countedCitiesCount).toBe(3);

    const s3 = computeAtlasStats(
      atlas,
      pins,
      { standard: 'un193', includeTransits: false, includeMicrostates: false },
      null,
    );
    expect(s3.countedVisited).toBe(1);
    expect(s3.totalInStandard).toBeLessThan(193);

    const s4 = computeAtlasStats(
      atlas,
      pins,
      { standard: 'all', includeTransits: true, includeMicrostates: true },
      null,
    );
    expect(s4.totalInStandard).toBe(atlas.countries.length);
    expect(s4.countedVisited).toBe(4);
    expect(s4.countedCitiesCount).toBe(4);
  });

  it('computes Haversine distances, farthestFromHome, totalHomeArcKm, and antipode from homeCity', () => {
    const madrid = CITIES_BY_ID['city-es-madrid'];
    const melbourne = CITIES_BY_ID['city-au-melbourne'];
    const paris = CITIES_BY_ID['city-fr-paris'];

    const parisDist = getHaversineKm(madrid.coords, paris.coords);
    expect(parisDist).toBeGreaterThan(1000);
    expect(parisDist).toBeLessThan(1100);

    const melbDist = getHaversineKm(madrid.coords, melbourne.coords);
    expect(melbDist).toBeGreaterThan(17000);

    expect(formatCoords(madrid.coords)).toBe('40.42° N, 3.70° W');

    const pins: Record<string, CityPin> = {
      'city-es-madrid': makePin('city-es-madrid', 'lived', 2020),
      'city-fr-paris': makePin('city-fr-paris', 'explored', 2021),
      'city-au-melbourne': makePin('city-au-melbourne', 'explored', 2025),
    };

    const stats = computeAtlasStats(atlas, pins, DEFAULT_RULES, madrid);
    expect(stats.homeCity?.id).toBe('city-es-madrid');
    expect(stats.farthestFromHome?.cityName).toBe('Melbourne');
    expect(stats.totalHomeArcKm).toBe(parisDist + melbDist);

    const [antiLon, antiLat] = computeAntipodeCoords(madrid.coords);
    expect(antiLon).toBeCloseTo(176.3, 2);
    expect(antiLat).toBeCloseTo(-40.42, 2);
    expect(stats.antipode?.homeCityName).toBe('Madrid');
    expect(stats.antipode?.targetName).toBe('New Zealand');
  });

  it('detects missing enclaves from derived city pins', () => {
    const pins: Record<string, CityPin> = {
      'city-za-cape-town': makePin('city-za-cape-town', 'explored'),
      'city-na-windhoek': makePin('city-na-windhoek', 'explored'),
      'city-zw-harare': makePin('city-zw-harare', 'short_stop'),
    };
    const stats = computeAtlasStats(atlas, pins, DEFAULT_RULES, null);
    const botswana = stats.missingEnclaves.find((e) => e.countryId === '072');
    expect(botswana).toBeDefined();
    expect(botswana!.visitedNeighborCount).toBe(3);
  });

  it('filters pins by year and extracts year ranges cleanly', () => {
    const range = getPinYearRange(SAMPLE_TRAVELER_PINS);
    expect(range).not.toBeNull();
    expect(range!.min).toBe(2016);
    expect(range!.max).toBe(2026);

    const early = filterPinsByYear(SAMPLE_TRAVELER_PINS, 2018);
    expect(Object.keys(early).length).toBeGreaterThan(0);
    for (const p of Object.values(early)) {
      expect(p.year).toBeLessThanOrEqual(2018);
    }
    expect(getNextCycledTier('explored')).toBe('lived');
    expect(getNextCycledTier('wishlist')).toBeNull();
  });
});

describe('v2 Diff engine, codecs, v1 migration & sample datasets', () => {
  const atlas = getWorldAtlasData();
  const validCountryIds = new Set(atlas.countries.map((c) => c.id));

  it('computes both country sets and city ID sets in Diff Mode', () => {
    const diff = computeDiffStats(atlas, SAMPLE_TRAVELER_PINS, DEMO_PARTNER_PINS, DEFAULT_RULES);
    const totalCountries =
      diff.bothCountries.length +
      diff.onlyMeCountries.length +
      diff.onlyThemCountries.length +
      diff.neitherCountries.length;
    expect(totalCountries).toBe(193);
    expect(diff.bothCountries.length).toBeGreaterThanOrEqual(8);
    expect(diff.bothCityIds.length).toBeGreaterThanOrEqual(8);
    expect(diff.onlyMeCityIds.length).toBeGreaterThan(0);
    expect(diff.onlyThemCityIds.length).toBeGreaterThan(0);
    expect(diff.sharedWishlistCityIds.length).toBeGreaterThanOrEqual(3);
  });

  it('round-trips curated pins, custom pins, and homeCityId through base64url hash codec', () => {
    const customPin: CityPin = {
      id: 'custom-test-1',
      name: 'Café del Sol Village',
      countryId: '724',
      coords: [-4.1234, 36.7891],
      tier: 'short_stop',
      year: 2024,
      note: 'Coastal hike — résumé',
      isCustom: true,
    };

    const pins: Record<string, CityPin> = {
      'city-es-madrid': makePin('city-es-madrid', 'lived', 2020, 'Home base'),
      'city-jp-kyoto': makePin('city-jp-kyoto', 'wishlist'),
      [customPin.id]: customPin,
    };

    const encoded = encodePinsToHash(pins, 'city-es-madrid');
    expect(encoded).toMatch(/^[A-Za-z0-9\-_]+$/);

    const decoded = decodePinsFromHash(`#m=${encoded}`, validCountryIds);
    expect(decoded).not.toBeNull();
    expect(decoded!.homeCityId).toBe('city-es-madrid');
    expect(decoded!.pins['city-es-madrid'].tier).toBe('lived');
    expect(decoded!.pins['city-es-madrid'].note).toBe('Home base');
    expect(decoded!.pins['city-jp-kyoto'].tier).toBe('wishlist');
    expect(decoded!.pins[customPin.id].isCustom).toBe(true);
    expect(decoded!.pins[customPin.id].name).toBe('Café del Sol Village');
    expect(decoded!.pins[customPin.id].coords).toEqual([-4.1234, 36.7891]);

    expect(decodePinsFromHash('bad!!!hash')).toBeNull();
  });

  it('round-trips v2 JSON export/import and migrates legacy v1 country exports seamlessly', () => {
    const jsonV2 = exportPinsToJson(SAMPLE_TRAVELER_PINS, SAMPLE_HOME_CITY_ID, DEFAULT_RULES, {
      showHomeArcs: true,
      showCountryTint: true,
      showCityLabels: false,
    });
    const parsedV2 = parseImportedJson(jsonV2, validCountryIds);
    expect(parsedV2.ok).toBe(true);
    if (parsedV2.ok) {
      expect(parsedV2.migratedFromV1).toBe(false);
      expect(parsedV2.homeCityId).toBe(SAMPLE_HOME_CITY_ID);
      expect(parsedV2.importedCount).toBe(Object.keys(SAMPLE_TRAVELER_PINS).length);
      expect(parsedV2.displayOptions?.showCityLabels).toBe(false);
    }

    const v1Visits: Record<string, CountryVisit> = {
      '250': { tier: 'explored', year: 2019, note: 'France trip' },
      '724': { tier: 'lived', year: 2021 },
    };
    const legacyPayload = JSON.stringify({
      app: 'atlas-193',
      version: 1,
      exportedAt: '2025-01-01T00:00:00.000Z',
      visits: v1Visits,
      homeCountryId: '724',
    });
    const parsedV1 = parseImportedJson(legacyPayload, validCountryIds);
    expect(parsedV1.ok).toBe(true);
    if (parsedV1.ok) {
      expect(parsedV1.migratedFromV1).toBe(true);
      expect(parsedV1.importedCount).toBe(2);
      expect(parsedV1.pins['city-fr-paris']?.tier).toBe('explored');
      expect(parsedV1.pins['city-es-madrid']?.tier).toBe('lived');
      expect(parsedV1.homeCityId).toBe('city-es-madrid');
    }

    const migrated = migrateV1VisitsToPins(v1Visits, validCountryIds);
    expect(migrated['city-fr-paris']?.note).toBe('France trip');
    expect(parseImportedJson('{invalid').ok).toBe(false);
  });

  it('validates SAMPLE_TRAVELER_PINS and DEMO_PARTNER_PINS generate enclaves and transit delta', () => {
    const home = CITIES_BY_ID[SAMPLE_HOME_CITY_ID];
    const statsNoTransit = computeAtlasStats(atlas, SAMPLE_TRAVELER_PINS, DEFAULT_RULES, home);
    const statsWithTransit = computeAtlasStats(
      atlas,
      SAMPLE_TRAVELER_PINS,
      { ...DEFAULT_RULES, includeTransits: true },
      home,
    );
    expect(statsWithTransit.countedVisited).toBeGreaterThan(statsNoTransit.countedVisited);
    expect(statsNoTransit.missingEnclaves.length).toBeGreaterThanOrEqual(2);
    expect(statsNoTransit.antipode?.targetName).toBe('New Zealand');
  });
});

describe('Chronological journey playback engine', () => {
  const atlas = getWorldAtlasData();

  it('resolves leg transport using explicit overrides, adjacency, and distance threshold', () => {
    expect(resolveLegTransport('724', '620', 503, atlas.adjacency)).toBe('train');
    expect(resolveLegTransport('250', '250', 392, atlas.adjacency)).toBe('train');
    expect(resolveLegTransport('724', '392', 10762, atlas.adjacency)).toBe('flight');
    expect(resolveLegTransport('724', '032', 10040, atlas.adjacency, 'auto')).toBe('flight');
    expect(resolveLegTransport('724', '620', 503, atlas.adjacency, 'car')).toBe('car');
    expect(resolveLegTransport('191', '191', 190, atlas.adjacency, 'ferry')).toBe('ferry');
    expect(resolveLegTransport('724', '620', 503, atlas.adjacency, 'flight')).toBe('flight');
    // Non-bordering countries <= 750 km still resolve to flight on auto
    expect(resolveLegTransport('826', '276', 650, atlas.adjacency)).toBe('flight');
  });

  it('orders journey legs by year/month, chains nearest neighbors, prepends home, and sums cumulative km', () => {
    const home = CITIES_BY_ID['city-es-madrid'];
    const pins: Record<string, CityPin> = {
      'city-fr-paris': { ...makePin('city-fr-paris', 'explored', 2021), month: 6 },
      'city-fr-lyon': { ...makePin('city-fr-lyon', 'explored', 2021), month: 6 },
      'city-pt-lisbon': { ...makePin('city-pt-lisbon', 'short_stop', 2021), month: 3 },
      'city-qa-doha': { ...makePin('city-qa-doha', 'transit', 2022), month: 1 },
      'city-jp-tokyo': { ...makePin('city-jp-tokyo', 'wishlist', 2023), month: 4 },
      'city-hr-dubrovnik': {
        ...makePin('city-hr-dubrovnik', 'explored', 2022),
        month: 7,
        transport: 'ferry',
      },
    };

    const legs = buildChronologicalJourney(atlas, pins, DEFAULT_RULES, home);
    // Home -> Lisbon (Mar 2021) -> Lyon (nearest to Lisbon in Jun 2021!) -> Paris (Jun 2021) -> Dubrovnik (Jul 2022)
    // Doha (transit excluded under DEFAULT_RULES) and Tokyo (wishlist) are skipped.
    expect(legs.length).toBe(4);
    expect(legs[0].fromCityId).toBe('city-es-madrid');
    expect(legs[0].toCityId).toBe('city-pt-lisbon');
    expect(legs[0].transport).toBe('train');
    expect(legs[1].toCityId).toBe('city-fr-lyon');
    expect(legs[2].toCityId).toBe('city-fr-paris');
    expect(legs[2].transport).toBe('train');
    expect(legs[3].toCityId).toBe('city-hr-dubrovnik');
    expect(legs[3].transport).toBe('ferry');

    let sum = 0;
    for (const leg of legs) {
      sum += leg.distanceKm;
      expect(leg.cumulativeKm).toBe(sum);
    }

    // Enabling transits includes Doha
    const legsWithTransit = buildChronologicalJourney(
      atlas,
      pins,
      { ...DEFAULT_RULES, includeTransits: true },
      home,
    );
    expect(legsWithTransit.length).toBe(5);
    expect(legsWithTransit.some((l) => l.toCityId === 'city-qa-doha')).toBe(true);
  });

  it('filters visible pins progressively during active journey playback', () => {
    const pins: Record<string, CityPin> = {
      'city-es-madrid': makePin('city-es-madrid', 'lived', 2020),
      'city-pt-lisbon': makePin('city-pt-lisbon', 'explored', 2021),
      'city-fr-paris': makePin('city-fr-paris', 'explored', 2022),
    };
    const baseJourney: JourneyPlaybackState = {
      active: true,
      isPlaying: true,
      legs: [],
      progress: 1,
      speed: 1,
      followCamera: true,
      activeLeg: null,
      activeLegT: 0,
      reachedCityIds: ['city-pt-lisbon'],
      distanceTraveledKm: 503,
      totalDistanceKm: 1500,
    };

    const visible = getJourneyVisiblePins(pins, baseJourney, 'city-es-madrid');
    expect(Object.keys(visible).sort()).toEqual(['city-es-madrid', 'city-pt-lisbon']);

    const inactive = getJourneyVisiblePins(pins, { ...baseJourney, active: false }, 'city-es-madrid');
    expect(Object.keys(inactive).length).toBe(3);
  });

  it('round-trips month and transport in hash & JSON codecs while staying backwards-compatible', () => {
    const pins: Record<string, CityPin> = {
      'city-pt-lisbon': {
        ...makePin('city-pt-lisbon', 'explored', 2021, 'Scenic night train'),
        month: 4,
        transport: 'train',
      },
      'city-hr-dubrovnik': {
        ...makePin('city-hr-dubrovnik', 'short_stop', 2023),
        month: 8,
        transport: 'ferry',
      },
      'custom-road-1': {
        id: 'custom-road-1',
        name: 'Sossusvlei Camp',
        countryId: '516',
        coords: [15.79, -24.73],
        tier: 'short_stop',
        year: 2023,
        month: 10,
        transport: 'car',
        isCustom: true,
      },
    };

    const validCountryIds = new Set(atlas.countries.map((c) => c.id));
    const hash = encodePinsToHash(pins, 'city-es-madrid');
    const decoded = decodePinsFromHash(`#m=${hash}`, validCountryIds);
    expect(decoded).not.toBeNull();
    expect(decoded!.pins['city-pt-lisbon'].month).toBe(4);
    expect(decoded!.pins['city-pt-lisbon'].transport).toBe('train');
    expect(decoded!.pins['city-hr-dubrovnik'].month).toBe(8);
    expect(decoded!.pins['city-hr-dubrovnik'].transport).toBe('ferry');
    expect(decoded!.pins['custom-road-1'].month).toBe(10);
    expect(decoded!.pins['custom-road-1'].transport).toBe('car');

    // Backwards-compatibility with old v2 tuple lacking month/transport
    const oldPayload = btoa(JSON.stringify({ v: 2, p: [['city-fr-paris', 'e', 2019, 'Old link']] }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    const decodedOld = decodePinsFromHash(oldPayload, validCountryIds);
    expect(decodedOld?.pins['city-fr-paris']?.note).toBe('Old link');
    expect(decodedOld?.pins['city-fr-paris']?.month).toBeUndefined();
    expect(decodedOld?.pins['city-fr-paris']?.transport).toBeUndefined();

    // JSON round-trip preserves month & transport
    const json = exportPinsToJson(pins, 'city-es-madrid', DEFAULT_RULES);
    const parsed = parseImportedJson(json, validCountryIds);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.pins['city-pt-lisbon'].month).toBe(4);
      expect(parsed.pins['city-pt-lisbon'].transport).toBe('train');
      expect(parsed.pins['custom-road-1'].transport).toBe('car');
    }

    // Sample traveler journey has rich mix of flights and overland rides with no absurd long-haul overland legs
    const sampleLegs = buildChronologicalJourney(
      atlas,
      SAMPLE_TRAVELER_PINS,
      DEFAULT_RULES,
      CITIES_BY_ID[SAMPLE_HOME_CITY_ID],
    );
    expect(sampleLegs.length).toBeGreaterThanOrEqual(35);
    expect(sampleLegs.some((l) => l.transport === 'flight')).toBe(true);
    expect(sampleLegs.some((l) => l.transport === 'train')).toBe(true);
    expect(sampleLegs.some((l) => l.transport === 'car')).toBe(true);
    expect(sampleLegs.some((l) => l.transport === 'ferry')).toBe(true);

    for (const leg of sampleLegs) {
      if (leg.transport === 'train' || leg.transport === 'car' || leg.transport === 'ferry') {
        expect(leg.distanceKm).toBeLessThanOrEqual(1500);
      }
    }

    const bostonToNyc = sampleLegs.find(
      (l) => l.fromCityId === 'city-us-boston' && l.toCityId === 'city-us-new-york',
    );
    const nycToBangkok = sampleLegs.find(
      (l) => l.fromCityId === 'city-us-new-york' && l.toCityId === 'city-th-bangkok',
    );
    const bangkokToChiangMai = sampleLegs.find(
      (l) => l.fromCityId === 'city-th-bangkok' && l.toCityId === 'city-th-chiang-mai',
    );
    expect(bostonToNyc?.transport).toBe('train');
    expect(nycToBangkok?.transport).toBe('flight');
    expect(bangkokToChiangMai?.transport).toBe('train');
  });

  it('adds gazetteer cities without duplicating hand-picked ones', () => {
    expect(CITIES_CATALOG.length).toBeGreaterThan(4000);
    expect(CITIES_BY_ID['city-kz-shymkent']?.countryId).toBe('398');
    expect(CITIES_BY_COUNTRY['398'].filter((c) => /Astana|Nur-Sultan/.test(c.name))).toHaveLength(1);
    expect(CITIES_BY_COUNTRY['398'][0].isCapital).toBe(true);
  });

  it('labels a country on its main landmass, not its overseas territory', () => {
    const [lon, lat] = atlas.byId['250'].labelPoint;
    expect(lon).toBeGreaterThan(-2);
    expect(lon).toBeLessThan(6);
    expect(lat).toBeGreaterThan(44);
    expect(lat).toBeLessThan(49);
  });

  it('reports travel years without claiming undated countries as new', () => {
    const rules = { standard: 'un193', includeTransits: false, includeMicrostates: true } as const;
    const pin = (cityId: string, year?: number) => ({
      ...CITIES_BY_ID[cityId],
      cityId,
      tier: 'explored' as const,
      year,
    });
    const pins = {
      a: pin('city-kz-astana', 2020),
      b: pin('city-kz-almaty', 2022),
      c: pin('city-es-madrid', 2022),
      d: pin('city-es-barcelona'),
    };
    const years = computeTravelYears(atlas, pins, rules);
    expect(years.map((y) => [y.year, y.cities])).toEqual([[2020, 1], [2021, 0], [2022, 2]]);
    expect(years[0].newCountries).toEqual(['Kazakhstan']);
    expect(years[2].newCountries).toEqual([]);
  });

  it('has no inside-out shapes in the coastline used for shallow water', () => {
    for (const shape of [atlas.land, atlas.liteLand]) {
      expect(shape.coordinates.length).toBeGreaterThan(20);
      for (const coordinates of shape.coordinates) {
        expect(geoArea({ type: 'Polygon', coordinates })).toBeLessThan(2 * Math.PI);
      }
    }
  });
});
