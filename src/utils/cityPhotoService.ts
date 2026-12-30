import { getHaversineKm } from '../data/citiesCatalog';

export interface CityPhotoResult {
  imageUrl: string | null;
  summary: string | null;
  pageUrl: string | null;
}

const CACHE_KEY = 'atlas193_photo_cache_v1';
const MAX_CACHE_ENTRIES = 150;
const TIMEOUT_MS = 4000;

const EMPTY_RESULT: CityPhotoResult = {
  imageUrl: null,
  summary: null,
  pageUrl: null,
};

const memoryCache = new Map<string, CityPhotoResult>();
const inFlight = new Map<string, Promise<CityPhotoResult>>();
let cacheHydrated = false;

function hydrateCache(): void {
  if (cacheHydrated) return;
  cacheHydrated = true;
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const entry = v as Record<string, unknown>;
        memoryCache.set(k, {
          imageUrl: typeof entry.imageUrl === 'string' ? entry.imageUrl : null,
          summary: typeof entry.summary === 'string' ? entry.summary : null,
          pageUrl: typeof entry.pageUrl === 'string' ? entry.pageUrl : null,
        });
      }
    }
  } catch {
    // Silent on storage failure or corrupt cache
  }
}

function persistCache(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    // Cap size by keeping the most recent MAX_CACHE_ENTRIES items (Map preserves insertion order)
    while (memoryCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = memoryCache.keys().next().value;
      if (oldestKey === undefined) break;
      memoryCache.delete(oldestKey);
    }
    const serialized: Record<string, CityPhotoResult> = {};
    for (const [k, v] of memoryCache.entries()) {
      serialized[k] = v;
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(serialized));
  } catch {
    // Silent when quota exceeded or storage disabled
  }
}

/**
 * Fetches a city's thumbnail, short extract, and page link from Wikipedia's REST summary API.
 * Completely silent on network failures, 404s, timeouts, or offline sandboxes.
 */
export async function fetchCityPhoto(
  wikiTitle: string | undefined,
  fallbackName?: string,
  coords?: [number, number],
): Promise<CityPhotoResult> {
  const articleTitle = (wikiTitle || fallbackName || '').trim().replace(/\s+/g, '_');
  if (!articleTitle) return EMPTY_RESULT;

  // A bare name can lead to a person or a namesake town, so those are checked against the map position.
  const mustMatch = !wikiTitle && coords ? coords : null;
  const title = mustMatch
    ? `${articleTitle}@${mustMatch[0].toFixed(1)},${mustMatch[1].toFixed(1)}`
    : articleTitle;

  hydrateCache();

  const cached = memoryCache.get(title);
  if (cached) {
    // Refresh insertion order for basic LRU eviction
    memoryCache.delete(title);
    memoryCache.set(title, cached);
    return cached;
  }

  const pending = inFlight.get(title);
  if (pending) return pending;

  const request = (async (): Promise<CityPhotoResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(articleTitle)}`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        return EMPTY_RESULT;
      }
      const data = (await res.json()) as Record<string, unknown>;
      if (mustMatch) {
        const at = data.coordinates as { lat?: unknown; lon?: unknown } | undefined;
        const isSamePlace =
          at &&
          typeof at.lat === 'number' &&
          typeof at.lon === 'number' &&
          getHaversineKm([at.lon, at.lat], mustMatch) <= 60;
        if (!isSamePlace) {
          memoryCache.set(title, EMPTY_RESULT);
          persistCache();
          return EMPTY_RESULT;
        }
      }
      const thumb =
        data.thumbnail && typeof data.thumbnail === 'object'
          ? (data.thumbnail as Record<string, unknown>)
          : null;
      const orig =
        data.originalimage && typeof data.originalimage === 'object'
          ? (data.originalimage as Record<string, unknown>)
          : null;
      const contentUrls =
        data.content_urls && typeof data.content_urls === 'object'
          ? (data.content_urls as Record<string, unknown>)
          : null;
      const desktop =
        contentUrls && contentUrls.desktop && typeof contentUrls.desktop === 'object'
          ? (contentUrls.desktop as Record<string, unknown>)
          : null;

      const imageUrl =
        (thumb && typeof thumb.source === 'string' && thumb.source) ||
        (orig && typeof orig.source === 'string' && orig.source) ||
        null;
      const summary =
        typeof data.extract === 'string' && data.extract.trim().length > 0
          ? data.extract.trim()
          : null;
      const pageUrl =
        desktop && typeof desktop.page === 'string' ? desktop.page : null;

      const result: CityPhotoResult = { imageUrl, summary, pageUrl };
      memoryCache.set(title, result);
      persistCache();
      return result;
    } catch {
      return EMPTY_RESULT;
    } finally {
      clearTimeout(timer);
      inFlight.delete(title);
    }
  })();

  inFlight.set(title, request);
  return request;
}

export function buildOsmEmbedUrl(coords: [number, number], spanDeg = 0.25): string {
  const [lon, lat] = coords;
  const clampedSpan = Math.max(0.02, Math.min(10, spanDeg));
  const minLon = Math.max(-180, lon - clampedSpan).toFixed(4);
  const maxLon = Math.min(180, lon + clampedSpan).toFixed(4);
  const minLat = Math.max(-85, lat - clampedSpan * 0.72).toFixed(4);
  const maxLat = Math.min(85, lat + clampedSpan * 0.72).toFixed(4);
  const mLat = lat.toFixed(4);
  const mLon = lon.toFixed(4);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${minLon}%2C${minLat}%2C${maxLon}%2C${maxLat}&layer=mapnik&marker=${mLat}%2C${mLon}`;
}

export function buildOsmLinkUrl(coords: [number, number], zoom = 11): string {
  const [lon, lat] = coords;
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(4)}&mlon=${lon.toFixed(4)}#map=${zoom}/${lat.toFixed(4)}/${lon.toFixed(4)}`;
}

export function buildGoogleMapsUrl(coords: [number, number], label?: string): string {
  const [lon, lat] = coords;
  const q = label ? `${lat.toFixed(4)},${lon.toFixed(4)} (${label})` : `${lat.toFixed(4)},${lon.toFixed(4)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
