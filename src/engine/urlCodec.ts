import { CITIES_BY_COUNTRY, CITIES_BY_ID } from '../data/citiesCatalog';
import { COUNTRIES_META } from '../data/countriesMeta';
import type {
  CityPin,
  CountingRules,
  CountryVisit,
  ExportPayloadV2,
  MapDisplayOptions,
  TransportMode,
  VisitTier,
} from '../types/atlas';

const TIER_TO_CODE: Record<VisitTier, string> = {
  lived: 'l',
  explored: 'e',
  short_stop: 's',
  transit: 't',
  wishlist: 'w',
};

const CODE_TO_TIER: Record<string, VisitTier> = {
  l: 'lived',
  e: 'explored',
  s: 'short_stop',
  t: 'transit',
  w: 'wishlist',
};

const TRANSPORT_TO_CODE: Record<TransportMode, string> = {
  auto: 'a',
  flight: 'f',
  train: 'r',
  car: 'c',
  ferry: 'b',
};

const CODE_TO_TRANSPORT: Record<string, TransportMode> = {
  a: 'auto',
  f: 'flight',
  r: 'train',
  c: 'car',
  b: 'ferry',
};

const VALID_TIERS = new Set<VisitTier>(['lived', 'explored', 'short_stop', 'transit', 'wishlist']);
const VALID_TRANSPORTS = new Set<TransportMode>(['auto', 'flight', 'train', 'car', 'ferry']);
const META_BY_ID = new Map(COUNTRIES_META.map((m) => [m.id, m]));

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array | null {
  if (!b64url || !/^[A-Za-z0-9\-_]+$/.test(b64url)) return null;
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + '='.repeat(padLen);
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function roundCoord(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function pinFromCatalog(
  cityId: string,
  tier: VisitTier,
  year?: number,
  note?: string,
  month?: number,
  transport?: TransportMode,
): CityPin {
  const city = CITIES_BY_ID[cityId];
  if (!city) {
    throw new Error(`Unknown sample cityId: ${cityId}`);
  }
  const pin: CityPin = {
    id: city.id,
    cityId: city.id,
    name: city.name,
    countryId: city.countryId,
    coords: city.coords,
    tier,
    wikiTitle: city.wikiTitle,
  };
  if (typeof year === 'number' && Number.isFinite(year)) pin.year = Math.round(year);
  if (typeof month === 'number' && Number.isFinite(month) && month >= 1 && month <= 12) {
    pin.month = Math.round(month);
  }
  if (transport && VALID_TRANSPORTS.has(transport)) pin.transport = transport;
  if (note && note.trim().length > 0) pin.note = note.trim();
  return pin;
}

/**
 * Seamlessly upgrades legacy v1 country visits into capital-city pins.
 */
export function migrateV1VisitsToPins(
  visits: Record<string, CountryVisit>,
  validCountryIds?: Set<string>,
): Record<string, CityPin> {
  const pins: Record<string, CityPin> = {};
  for (const [countryId, visit] of Object.entries(visits)) {
    if (!visit || !VALID_TIERS.has(visit.tier)) continue;
    if (validCountryIds && !validCountryIds.has(countryId)) continue;
    const countryCities = CITIES_BY_COUNTRY[countryId];
    const capital = countryCities?.find((c) => c.isCapital) ?? countryCities?.[0];
    if (capital) {
      pins[capital.id] = pinFromCatalog(capital.id, visit.tier, visit.year, visit.note);
    } else {
      const meta = META_BY_ID.get(countryId);
      if (!meta) continue;
      const customId = `custom-mig-${countryId}`;
      const pin: CityPin = {
        id: customId,
        name: meta.capital !== '—' ? meta.capital : meta.name,
        countryId,
        coords: meta.capitalCoords,
        tier: visit.tier,
        isCustom: true,
      };
      if (typeof visit.year === 'number' && Number.isFinite(visit.year)) {
        pin.year = Math.round(visit.year);
      }
      if (visit.note && visit.note.trim().length > 0) {
        pin.note = visit.note.trim();
      }
      pins[customId] = pin;
    }
  }
  return pins;
}

/**
 * Encodes city pins + optional homeCityId into a compact URL-safe base64url string.
 * Curated city tuple: [cityId, tierCode, year|0, note?]
 * Custom pin tuple:   [id, tierCode, year|0, note, 1, name, countryId, lon, lat]
 */
export function encodePinsToHash(
  pins: Record<string, CityPin>,
  homeCityId?: string | null,
): string {
  const packed: unknown[] = [];
  const sortedIds = Object.keys(pins).sort();

  for (const id of sortedIds) {
    const pin = pins[id];
    if (!pin || !VALID_TIERS.has(pin.tier)) continue;
    const code = TIER_TO_CODE[pin.tier];
    const year = typeof pin.year === 'number' && Number.isFinite(pin.year) ? Math.round(pin.year) : 0;
    const note = typeof pin.note === 'string' ? pin.note.trim() : '';

    const catalogEntry = pin.cityId ? CITIES_BY_ID[pin.cityId] : undefined;
    const month =
      typeof pin.month === 'number' && Number.isFinite(pin.month) && pin.month >= 1 && pin.month <= 12
        ? Math.round(pin.month)
        : 0;
    const transportCode =
      pin.transport && pin.transport !== 'auto' && VALID_TRANSPORTS.has(pin.transport)
        ? TRANSPORT_TO_CODE[pin.transport]
        : '';
    const hasJourneyMeta = month > 0 || transportCode.length > 0;

    if (catalogEntry && !pin.isCustom) {
      if (hasJourneyMeta) {
        packed.push([catalogEntry.id, code, year, note, 0, month, transportCode]);
      } else if (note.length > 0) {
        packed.push([catalogEntry.id, code, year, note]);
      } else if (year > 0) {
        packed.push([catalogEntry.id, code, year]);
      } else {
        packed.push([catalogEntry.id, code]);
      }
    } else if (hasJourneyMeta) {
      packed.push([
        pin.id,
        code,
        year,
        note,
        1,
        pin.name,
        pin.countryId,
        roundCoord(pin.coords[0]),
        roundCoord(pin.coords[1]),
        month,
        transportCode,
      ]);
    } else {
      packed.push([
        pin.id,
        code,
        year,
        note,
        1,
        pin.name,
        pin.countryId,
        roundCoord(pin.coords[0]),
        roundCoord(pin.coords[1]),
      ]);
    }
  }

  const envelope: { v: 2; h?: string; p: unknown[] } = { v: 2, p: packed };
  if (homeCityId) envelope.h = homeCityId;

  const bytes = new TextEncoder().encode(JSON.stringify(envelope));
  return bytesToBase64Url(bytes);
}

export function decodePinsFromHash(
  rawHash: string,
  validCountryIds?: Set<string>,
): { pins: Record<string, CityPin>; homeCityId: string | null } | null {
  if (!rawHash || typeof rawHash !== 'string') return null;

  let token = rawHash.trim();
  const hashIdx = token.indexOf('#');
  if (hashIdx !== -1) token = token.slice(hashIdx + 1);
  if (token.startsWith('m=')) token = token.slice(2);
  if (token.startsWith('atlas=')) token = token.slice(6);
  const ampIdx = token.indexOf('&');
  if (ampIdx !== -1) token = token.slice(0, ampIdx);

  const bytes = base64UrlToBytes(token);
  if (!bytes) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }

  // Legacy v1 array hash: [[countryId, code, year?, note?], ...]
  if (Array.isArray(parsed)) {
    const visits: Record<string, CountryVisit> = {};
    for (const item of parsed) {
      if (!Array.isArray(item) || item.length < 2) return null;
      const [id, code, rawYear, rawNote] = item;
      if (typeof id !== 'string' || typeof code !== 'string') return null;
      const tier = CODE_TO_TIER[code];
      if (!tier) return null;
      const v: CountryVisit = { tier };
      if (typeof rawYear === 'number' && Number.isFinite(rawYear) && rawYear > 0) {
        v.year = Math.round(rawYear);
      }
      if (typeof rawNote === 'string' && rawNote.length > 0) v.note = rawNote;
      visits[id] = v;
    }
    return { pins: migrateV1VisitsToPins(visits, validCountryIds), homeCityId: null };
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  if (obj.v !== 2 || !Array.isArray(obj.p)) return null;

  const pins: Record<string, CityPin> = {};
  for (const item of obj.p) {
    if (!Array.isArray(item) || item.length < 2) return null;
    const id = item[0];
    const code = item[1];
    const rawYear = item[2];
    const rawNote = item[3];
    const isCustomFlag = item[4] === 1;

    if (typeof id !== 'string' || typeof code !== 'string') return null;
    const tier = CODE_TO_TIER[code];
    if (!tier) return null;

    const year = typeof rawYear === 'number' && Number.isFinite(rawYear) && rawYear > 0
      ? Math.round(rawYear)
      : undefined;
    const note = typeof rawNote === 'string' && rawNote.length > 0 ? rawNote : undefined;

    if (isCustomFlag) {
      const name = item[5];
      const countryId = item[6];
      const lon = item[7];
      const lat = item[8];
      const rawMonth = item[9];
      const rawTransport = item[10];
      if (
        typeof name !== 'string' ||
        typeof countryId !== 'string' ||
        typeof lon !== 'number' ||
        typeof lat !== 'number' ||
        !Number.isFinite(lon) ||
        !Number.isFinite(lat)
      ) {
        return null;
      }
      if (validCountryIds && !validCountryIds.has(countryId)) continue;
      const customPin: CityPin = {
        id,
        name,
        countryId,
        coords: [lon, lat],
        tier,
        isCustom: true,
      };
      if (year !== undefined) customPin.year = year;
      if (note !== undefined) customPin.note = note;
      if (
        typeof rawMonth === 'number' &&
        Number.isFinite(rawMonth) &&
        rawMonth >= 1 &&
        rawMonth <= 12
      ) {
        customPin.month = Math.round(rawMonth);
      }
      if (typeof rawTransport === 'string' && CODE_TO_TRANSPORT[rawTransport]) {
        customPin.transport = CODE_TO_TRANSPORT[rawTransport];
      }
      pins[id] = customPin;
    } else {
      const city = CITIES_BY_ID[id];
      if (!city) continue;
      if (validCountryIds && !validCountryIds.has(city.countryId)) continue;
      const rawMonth = item[4] === 0 ? item[5] : undefined;
      const rawTransport = item[4] === 0 ? item[6] : undefined;
      const month =
        typeof rawMonth === 'number' &&
        Number.isFinite(rawMonth) &&
        rawMonth >= 1 &&
        rawMonth <= 12
          ? Math.round(rawMonth)
          : undefined;
      const transport =
        typeof rawTransport === 'string' && CODE_TO_TRANSPORT[rawTransport]
          ? CODE_TO_TRANSPORT[rawTransport]
          : undefined;
      pins[city.id] = pinFromCatalog(city.id, tier, year, note, month, transport);
    }
  }

  const homeCityId = typeof obj.h === 'string' && obj.h.length > 0 ? obj.h : null;
  return { pins, homeCityId };
}

export function exportPinsToJson(
  pins: Record<string, CityPin>,
  homeCityId?: string | null,
  rules?: CountingRules,
  displayOptions?: MapDisplayOptions,
): string {
  const payload: ExportPayloadV2 = {
    app: 'atlas-193',
    version: 2,
    exportedAt: new Date().toISOString(),
    pins,
    homeCityId: homeCityId ?? null,
    rules,
    displayOptions,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedJson(
  raw: string,
  validCountryIds?: Set<string>,
):
  | {
      ok: true;
      pins: Record<string, CityPin>;
      homeCityId?: string | null;
      rules?: CountingRules;
      displayOptions?: MapDisplayOptions;
      importedCount: number;
      skippedCount: number;
      migratedFromV1: boolean;
    }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== 'string') {
    return { ok: false, error: 'Input is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Please check the file contents.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Expected an Atlas 193 JSON export object.' };
  }

  const obj = parsed as Record<string, unknown>;

  let rules: CountingRules | undefined;
  if (obj.rules && typeof obj.rules === 'object' && !Array.isArray(obj.rules)) {
    const r = obj.rules as Record<string, unknown>;
    if (
      (r.standard === 'un193' || r.standard === 'all') &&
      typeof r.includeTransits === 'boolean' &&
      typeof r.includeMicrostates === 'boolean'
    ) {
      rules = {
        standard: r.standard,
        includeTransits: r.includeTransits,
        includeMicrostates: r.includeMicrostates,
      };
    }
  }

  let displayOptions: MapDisplayOptions | undefined;
  if (
    obj.displayOptions &&
    typeof obj.displayOptions === 'object' &&
    !Array.isArray(obj.displayOptions)
  ) {
    const d = obj.displayOptions as Record<string, unknown>;
    if (
      typeof d.showHomeArcs === 'boolean' &&
      typeof d.showCountryTint === 'boolean' &&
      typeof d.showCityLabels === 'boolean'
    ) {
      displayOptions = {
        showHomeArcs: d.showHomeArcs,
        showCountryTint: d.showCountryTint,
        showCityLabels: d.showCityLabels,
      };
    }
  }

  // Case 1: v2 pins export
  if (obj.pins && typeof obj.pins === 'object' && !Array.isArray(obj.pins)) {
    const sourcePins = obj.pins as Record<string, unknown>;
    const pins: Record<string, CityPin> = {};
    let importedCount = 0;
    let skippedCount = 0;

    for (const [key, entry] of Object.entries(sourcePins)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        skippedCount += 1;
        continue;
      }
      const p = entry as Record<string, unknown>;
      if (typeof p.tier !== 'string' || !VALID_TIERS.has(p.tier as VisitTier)) {
        skippedCount += 1;
        continue;
      }
      const countryId = typeof p.countryId === 'string' ? p.countryId : '';
      const name = typeof p.name === 'string' ? p.name.trim() : '';
      const coords = p.coords;
      const validCoords =
        Array.isArray(coords) &&
        coords.length === 2 &&
        typeof coords[0] === 'number' &&
        typeof coords[1] === 'number' &&
        Number.isFinite(coords[0]) &&
        Number.isFinite(coords[1]);

      if (!name || !countryId || !validCoords) {
        skippedCount += 1;
        continue;
      }
      if (validCountryIds && !validCountryIds.has(countryId)) {
        skippedCount += 1;
        continue;
      }

      const id = typeof p.id === 'string' && p.id.trim().length > 0 ? p.id.trim() : key;
      const clean: CityPin = {
        id,
        name,
        countryId,
        coords: [coords[0] as number, coords[1] as number],
        tier: p.tier as VisitTier,
      };
      if (typeof p.cityId === 'string' && p.cityId.length > 0) clean.cityId = p.cityId;
      if (typeof p.year === 'number' && Number.isFinite(p.year) && p.year >= 1900 && p.year <= 2100) {
        clean.year = Math.round(p.year);
      }
      if (
        typeof p.month === 'number' &&
        Number.isFinite(p.month) &&
        p.month >= 1 &&
        p.month <= 12
      ) {
        clean.month = Math.round(p.month);
      }
      if (typeof p.transport === 'string' && VALID_TRANSPORTS.has(p.transport as TransportMode)) {
        clean.transport = p.transport as TransportMode;
      }
      if (typeof p.note === 'string' && p.note.trim().length > 0) clean.note = p.note.trim();
      if (typeof p.photoUrl === 'string' && p.photoUrl.trim().length > 0) {
        clean.photoUrl = p.photoUrl.trim();
      }
      if (typeof p.wikiTitle === 'string' && p.wikiTitle.trim().length > 0) {
        clean.wikiTitle = p.wikiTitle.trim();
      }
      if (typeof p.isCustom === 'boolean') clean.isCustom = p.isCustom;

      pins[id] = clean;
      importedCount += 1;
    }

    if (importedCount === 0 && Object.keys(sourcePins).length > 0) {
      return { ok: false, error: 'No valid city pins found in the JSON payload.' };
    }

    const homeCityId =
      typeof obj.homeCityId === 'string' && obj.homeCityId.length > 0
        ? obj.homeCityId
        : obj.homeCityId === null
          ? null
          : undefined;

    return {
      ok: true,
      pins,
      homeCityId,
      rules,
      displayOptions,
      importedCount,
      skippedCount,
      migratedFromV1: false,
    };
  }

  // Case 2: legacy v1 country visits export (or bare { countryId: CountryVisit })
  const sourceVisits =
    obj.visits && typeof obj.visits === 'object' && !Array.isArray(obj.visits)
      ? (obj.visits as Record<string, unknown>)
      : obj;

  const visits: Record<string, CountryVisit> = {};
  let skippedCount = 0;

  for (const [id, entry] of Object.entries(sourceVisits)) {
    if (
      id === 'app' ||
      id === 'version' ||
      id === 'exportedAt' ||
      id === 'rules' ||
      id === 'homeCountryId' ||
      id === 'homeCityId' ||
      id === 'displayOptions'
    ) {
      continue;
    }
    if (validCountryIds && !validCountryIds.has(id)) {
      skippedCount += 1;
      continue;
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      skippedCount += 1;
      continue;
    }
    const v = entry as Record<string, unknown>;
    if (typeof v.tier !== 'string' || !VALID_TIERS.has(v.tier as VisitTier)) {
      skippedCount += 1;
      continue;
    }
    const clean: CountryVisit = { tier: v.tier as VisitTier };
    if (typeof v.year === 'number' && Number.isFinite(v.year) && v.year >= 1900 && v.year <= 2100) {
      clean.year = Math.round(v.year);
    }
    if (typeof v.note === 'string' && v.note.trim().length > 0) clean.note = v.note.trim();
    visits[id] = clean;
  }

  const pins = migrateV1VisitsToPins(visits, validCountryIds);
  const importedCount = Object.keys(pins).length;
  if (importedCount === 0 && Object.keys(sourceVisits).length > 0) {
    return { ok: false, error: 'No valid city pins or country visits found in the JSON payload.' };
  }

  let homeCityId: string | null | undefined;
  if (typeof obj.homeCountryId === 'string') {
    const cap = CITIES_BY_COUNTRY[obj.homeCountryId]?.find((c) => c.isCapital);
    homeCityId = cap ? cap.id : null;
  }

  return {
    ok: true,
    pins,
    homeCityId,
    rules,
    displayOptions,
    importedCount,
    skippedCount,
    migratedFromV1: true,
  };
}

/** Madrid's exact antipode falls on New Zealand's North Island (~40.4°S, 176.3°E). */
export const SAMPLE_HOME_CITY_ID = 'city-es-madrid';

const SAMPLE_SPECS: Array<
  [cityId: string, tier: VisitTier, year?: number, note?: string, month?: number, transport?: TransportMode]
> = [
  // 2016: Boston studies + NYC rail + SE Asia winter trip
  ['city-us-boston', 'lived', 2016, 'Two years studying along the Charles', 1, 'flight'],
  ['city-us-new-york', 'explored', 2016, 'Brooklyn Bridge and West Village jazz', 4, 'train'],
  ['city-th-bangkok', 'explored', 2016, 'Chao Phraya boats and Chinatown stalls', 11, 'flight'],
  ['city-th-chiang-mai', 'explored', 2016, 'Old City temples and Doi Suthep', 11, 'train'],

  // 2017: Barcelona summer
  ['city-es-barcelona', 'explored', 2017, 'Eixample architecture and Gothic Quarter', 7, 'flight'],

  // 2018: London graduate year + Scotland & Bruges trains
  ['city-gb-london', 'lived', 2018, 'Graduate year near Bloomsbury', 2, 'flight'],
  ['city-gb-edinburgh', 'explored', 2018, 'Arthur’s Seat fog and Old Town bookshops', 8, 'train'],
  ['city-be-bruges', 'short_stop', 2018, 'Eurostar weekend by the canals', 10, 'train'],

  // 2019: Southern Spain + France + Italy rail loop
  ['city-es-seville', 'explored', 2019, 'Triana tiles and orange-blossom courtyards', 3, 'flight'],
  ['city-fr-paris', 'explored', 2019, 'Seine walks and Saint-Germain cafés', 6, 'flight'],
  ['city-fr-lyon', 'explored', 2019, 'Traboules and bouchon dinners', 6, 'train'],
  ['city-it-florence', 'explored', 2019, 'Oltrarno workshops and Duomo climb', 7, 'train'],
  ['city-it-rome', 'explored', 2019, 'Trastevere evenings and Pantheon light', 7, 'train'],

  // 2020: Madrid home base + Marrakech + Germany
  ['city-es-madrid', 'lived', 2020, 'Home base — Retiro mornings and Atocha trains', 1, 'flight'],
  ['city-ma-marrakech', 'explored', 2020, 'Medina riads and High Atlas pass', 3, 'flight'],
  ['city-de-berlin', 'explored', 2020, 'Kreuzberg galleries and Tiergarten bikes', 9, 'flight'],
  ['city-de-munich', 'explored', 2020, 'English Garden and alpine rail link', 9, 'train'],

  // 2021: Iberian rail + French Riviera + Prague + Montreal
  ['city-pt-lisbon', 'explored', 2021, 'Tram 28 hills and Alfama miradouros', 4, 'flight'],
  ['city-pt-porto', 'explored', 2021, 'Ribeira riverfront and Douro valley', 4, 'train'],
  ['city-fr-nice', 'short_stop', 2021, 'Coastal drive along the Riviera', 6, 'flight'],
  ['city-cz-prague', 'explored', 2021, 'Old Town dawn walk across Charles Bridge', 9, 'flight'],
  ['city-ca-montreal', 'explored', 2021, 'Mile End bagels and Mont Royal lookout', 11, 'flight'],

  // 2022: Venice, Switzerland, Vienna, Greece, Oaxaca
  ['city-it-venice', 'short_stop', 2022, 'Early vaporetto before the crowds', 4, 'flight'],
  ['city-ch-zurich', 'short_stop', 2022, 'Lake ferry loop', 5, 'train'],
  ['city-ch-lucerne', 'short_stop', 2022, 'Chapel Bridge and Mount Pilatus', 5, 'train'],
  ['city-at-vienna', 'short_stop', 2022, 'Central coffeehouses and Kunsthistorisches', 6, 'train'],
  ['city-gr-athens', 'explored', 2022, 'Plaka terrace overlooking the Acropolis', 8, 'flight'],
  ['city-mx-oaxaca', 'explored', 2022, 'Monte Albán and mercados', 11, 'flight'],

  // 2023: Amsterdam, Adriatic ferry, Southern Africa road loop
  ['city-nl-amsterdam', 'explored', 2023, 'Jordaan bridges and Rijksmuseum', 4, 'flight'],
  ['city-hr-split', 'explored', 2023, 'Diocletian’s Palace stone alleys', 7, 'flight'],
  ['city-hr-dubrovnik', 'explored', 2023, 'Adriatic ramparts and Elaphiti boat', 7, 'ferry'],
  ['city-za-cape-town', 'explored', 2023, 'Table Mountain sunrise and Cape Point', 10, 'flight'],
  ['city-na-windhoek', 'explored', 2023, 'Start of Sossusvlei and Etosha drive', 10, 'car'],
  ['city-zw-victoria-falls', 'short_stop', 2023, 'Zambezi gorge mist walk', 10, 'car'],

  // 2024: Korea rail + Doha transit + Central Europe rail
  ['city-qa-doha', 'transit', 2024, '6-hour Hamad layover', 4, 'flight'],
  ['city-kr-seoul', 'explored', 2024, 'Bukchon hanok lanes and Gwangjang market', 4, 'flight'],
  ['city-kr-busan', 'explored', 2024, 'Haeundae rail and Jagalchi harbor', 5, 'train'],
  ['city-pl-krakow', 'explored', 2024, 'Kazimierz evenings and Wawel Hill', 9, 'flight'],
  ['city-hu-budapest', 'short_stop', 2024, 'Széchenyi thermal baths at dusk', 9, 'train'],

  // 2025: Vietnam + Dubai transit + Buenos Aires
  ['city-ae-dubai', 'transit', 2025, 'DXB overnight connection', 2, 'flight'],
  ['city-vn-hanoi', 'explored', 2025, 'Egg coffee in the Old Quarter', 3, 'flight'],
  ['city-vn-hoi-an', 'explored', 2025, 'Lantern river and cycling to An Bang', 3, 'car'],
  ['city-ar-buenos-aires', 'explored', 2025, 'San Telmo Sunday market and Palermo', 10, 'flight'],

  // 2026: Melbourne
  ['city-au-melbourne', 'explored', 2026, 'Laneway espresso and Great Ocean Road', 2, 'flight'],

  // Wishlist (shared with Demo Partner!)
  ['city-jp-tokyo', 'wishlist', undefined, 'Autumn momiji and Shimokitazawa'],
  ['city-is-reykjavik', 'wishlist', undefined, 'Ring Road winter aurora loop'],
  ['city-pe-cusco', 'wishlist', undefined, 'Sacred Valley and Inca Trail'],
  ['city-nz-queenstown', 'wishlist', undefined, 'South Island fiords campervan'],
];

export const SAMPLE_TRAVELER_PINS: Record<string, CityPin> = {};
for (const [cityId, tier, year, note, month, transport] of SAMPLE_SPECS) {
  SAMPLE_TRAVELER_PINS[cityId] = pinFromCatalog(cityId, tier, year, note, month, transport);
}

const DEMO_PARTNER_SPECS: Array<[cityId: string, tier: VisitTier, year?: number, note?: string]> = [
  // Overlapping cities & countries
  ['city-es-madrid', 'explored', 2021, 'Prado and late tapas in La Latina'],
  ['city-gb-london', 'explored', 2019, 'Tate Modern and Borough Market'],
  ['city-fr-paris', 'lived', 2020, 'Six months based in the 11th'],
  ['city-fr-lyon', 'lived', 2020, 'Semester exchange near Croix-Rousse'],
  ['city-it-venice', 'explored', 2022, 'Biennale gardens and cicchetti'],
  ['city-de-berlin', 'short_stop', 2023, 'Tempelhof sunset bike ride'],
  ['city-gr-athens', 'explored', 2023, 'Cyclades ferry staging stop'],
  ['city-th-bangkok', 'short_stop', 2020, 'Street food week near Yaowarat'],
  ['city-us-new-york', 'explored', 2022, 'High Line and Queens night market'],
  ['city-ar-buenos-aires', 'explored', 2024, 'Recoleta and tango milonga'],

  // Partner-only cities & countries
  ['city-br-rio-de-janeiro', 'explored', 2023, 'Sugarloaf twilight and Ipanema'],
  ['city-cl-valparaiso', 'explored', 2024, 'Hillside murals and funiculars'],
  ['city-co-medellin', 'explored', 2024, 'Eternal spring and Comuna 13'],
  ['city-cn-shanghai', 'explored', 2019, 'French Concession plane trees'],
  ['city-id-denpasar', 'explored', 2022, 'Uluwatu cliffs and rice terraces'],
  ['city-my-penang', 'short_stop', 2022, 'George Town hawker trails'],
  ['city-sg-singapore', 'transit', 2022, 'Changi Jewel layover'],
  ['city-ke-nairobi', 'explored', 2025, 'Safari start into Maasai Mara'],
  ['city-eg-cairo', 'explored', 2023, 'Giza dawn and Islamic Cairo'],
  ['city-se-stockholm', 'explored', 2021, 'Archipelago ferry to Sandhamn'],
  ['city-no-bergen', 'explored', 2021, 'Bryggen wharf and fjords'],
  ['city-dk-copenhagen', 'short_stop', 2021, 'Design week bike loop'],
  ['city-ie-dublin', 'explored', 2020, 'Trinity library and Howth cliffs'],
  ['city-ie-galway', 'explored', 2020, 'Cliffs of Moher day trip'],

  // Shared wishlist matching SAMPLE_TRAVELER_PINS
  ['city-jp-tokyo', 'wishlist', undefined, 'Izakaya hopping in Shinjuku'],
  ['city-is-reykjavik', 'wishlist', undefined, 'Together for northern lights'],
  ['city-pe-cusco', 'wishlist', undefined, 'Andean trek plan'],
  ['city-nz-queenstown', 'wishlist', undefined, 'Milford Sound drive'],
];

export const DEMO_PARTNER_PINS: Record<string, CityPin> = {};
for (const [cityId, tier, year, note] of DEMO_PARTNER_SPECS) {
  DEMO_PARTNER_PINS[cityId] = pinFromCatalog(cityId, tier, year, note);
}
