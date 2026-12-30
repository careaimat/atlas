import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CITIES_BY_ID } from '../data/citiesCatalog';
import { INSETS_BY_ID } from '../data/insetsCatalog';
import { getWorldAtlasData } from '../data/worldLoader';
import {
  buildChronologicalJourney,
  computeAtlasStats,
  computeDiffStats,
  deriveCountryVisitsFromPins,
  filterPinsByYear,
  getNextCycledTier,
  getPinYearRange,
} from '../engine/statsAndRules';
import {
  DEMO_PARTNER_PINS,
  SAMPLE_HOME_CITY_ID,
  SAMPLE_TRAVELER_PINS,
  decodePinsFromHash,
  encodePinsToHash,
  exportPinsToJson,
  migrateV1VisitsToPins,
  parseImportedJson,
} from '../engine/urlCodec';
import type {
  AtlasTheme,
  BrushTool,
  CityCatalogEntry,
  CityPin,
  CountingRules,
  CountryVisit,
  DiffResult,
  FocusTarget,
  InsetRegionId,
  JourneyPlaybackState,
  JourneySpeed,
  MapDisplayOptions,
  PersistedAtlasStateV2,
  ProjectionId,
  StatsSubTab,
  TransportMode,
  VisitTier,
  WorkbenchTab,
} from '../types/atlas';

const STORAGE_KEY_V2 = 'atlas193_v2';
const STORAGE_KEY_V1 = 'atlas193_v1';
/** Bumped when a default look changes, so saved maps pick up the new default once. */
const LOOK_VERSION = 3;
const MAX_HISTORY = 50;
const TOAST_DURATION_MS = 2800;
const PLAYBACK_INTERVAL_MS = 850;

const DEFAULT_RULES: CountingRules = {
  standard: 'un193',
  includeTransits: false,
  includeMicrostates: true,
};

const DEFAULT_DISPLAY_OPTIONS: MapDisplayOptions = {
  showHomeArcs: true,
  showCountryTint: true,
  showCityLabels: false,
};

const VALID_THEMES = new Set<AtlasTheme>(['classic', 'blueprint', 'night']);
const VALID_PROJECTIONS = new Set<ProjectionId>([
  'naturalEarth',
  'equalEarth',
  'mercator',
  'orthographic',
]);
const VALID_TOOLS = new Set<BrushTool>([
  'lived',
  'explored',
  'short_stop',
  'transit',
  'wishlist',
  'erase',
]);
const VALID_TIERS = new Set<VisitTier>(['lived', 'explored', 'short_stop', 'transit', 'wishlist']);
const VALID_TRANSPORTS = new Set<TransportMode>(['auto', 'flight', 'train', 'car', 'ferry']);
const VALID_INSETS = new Set<InsetRegionId>(Object.keys(INSETS_BY_ID) as InsetRegionId[]);
const SPEED_CYCLE: JourneySpeed[] = [1, 2, 4, 8];

export interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface PinsHistory {
  past: Record<string, CityPin>[];
  present: Record<string, CityPin>;
  future: Record<string, CityPin>[];
}

function sanitizePins(raw: unknown, validCountryIds: Set<string>): Record<string, CityPin> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, CityPin> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const p = value as Record<string, unknown>;
    if (typeof p.tier !== 'string' || !VALID_TIERS.has(p.tier as VisitTier)) continue;
    const countryId = typeof p.countryId === 'string' ? p.countryId : '';
    const name = typeof p.name === 'string' ? p.name.trim() : '';
    if (!validCountryIds.has(countryId) || !name) continue;
    const coords = p.coords;
    if (
      !Array.isArray(coords) ||
      coords.length !== 2 ||
      typeof coords[0] !== 'number' ||
      typeof coords[1] !== 'number' ||
      !Number.isFinite(coords[0]) ||
      !Number.isFinite(coords[1])
    ) {
      continue;
    }

    const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : key;
    const clean: CityPin = {
      id,
      name,
      countryId,
      coords: [coords[0], coords[1]],
      tier: p.tier as VisitTier,
    };
    if (typeof p.cityId === 'string' && p.cityId.trim()) clean.cityId = p.cityId.trim();
    if (typeof p.year === 'number' && Number.isFinite(p.year) && p.year >= 1900 && p.year <= 2100) {
      clean.year = Math.round(p.year);
    }
    if (typeof p.month === 'number' && Number.isFinite(p.month) && p.month >= 1 && p.month <= 12) {
      clean.month = Math.round(p.month);
    }
    if (typeof p.transport === 'string' && VALID_TRANSPORTS.has(p.transport as TransportMode)) {
      clean.transport = p.transport as TransportMode;
    }
    if (typeof p.note === 'string' && p.note.trim().length > 0) {
      clean.note = p.note.trim().slice(0, 120);
    }
    if (typeof p.photoUrl === 'string' && p.photoUrl.trim().length > 0) {
      clean.photoUrl = p.photoUrl.trim();
    }
    if (typeof p.wikiTitle === 'string' && p.wikiTitle.trim().length > 0) {
      clean.wikiTitle = p.wikiTitle.trim();
    }
    if (p.isCustom === true) {
      clean.isCustom = true;
    }
    result[id] = clean;
  }
  return result;
}

function sanitizeRules(raw: unknown): CountingRules {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_RULES;
  const r = raw as Record<string, unknown>;
  return {
    standard: r.standard === 'all' ? 'all' : 'un193',
    includeTransits: typeof r.includeTransits === 'boolean' ? r.includeTransits : false,
    includeMicrostates: typeof r.includeMicrostates === 'boolean' ? r.includeMicrostates : true,
  };
}

function sanitizeDisplayOptions(raw: unknown): MapDisplayOptions {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_DISPLAY_OPTIONS;
  const d = raw as Record<string, unknown>;
  return {
    showHomeArcs: typeof d.showHomeArcs === 'boolean' ? d.showHomeArcs : true,
    showCountryTint: typeof d.showCountryTint === 'boolean' ? d.showCountryTint : true,
    showCityLabels: typeof d.showCityLabels === 'boolean' ? d.showCityLabels : false,
  };
}

function readStoredState(validCountryIds: Set<string>): {
  pins: Record<string, CityPin>;
  homeCityId: string | null;
  rules: CountingRules;
  theme: AtlasTheme;
  projection: ProjectionId;
  displayOptions: MapDisplayOptions;
  activeInsetId: InsetRegionId | null;
  showAntipode: boolean;
  activeTool: BrushTool;
  migratedFromV1: boolean;
} {
  const defaults = {
    pins: {} as Record<string, CityPin>,
    homeCityId: null as string | null,
    rules: DEFAULT_RULES,
    theme: (window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'night'
      : 'classic') as AtlasTheme,
    // A globe fills a phone screen; a flat world map leaves most of it empty
    projection: (window.innerWidth < window.innerHeight * 0.9
      ? 'orthographic'
      : 'naturalEarth') as ProjectionId,
    displayOptions: DEFAULT_DISPLAY_OPTIONS,
    activeInsetId: null as InsetRegionId | null,
    showAntipode: false,
    activeTool: 'explored' as BrushTool,
    migratedFromV1: false,
  };

  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        return {
          pins: sanitizePins(obj.pins, validCountryIds),
          homeCityId:
            typeof obj.homeCityId === 'string' && obj.homeCityId.trim() ? obj.homeCityId : null,
          rules: sanitizeRules(obj.rules),
          theme:
            typeof obj.theme === 'string' && VALID_THEMES.has(obj.theme as AtlasTheme)
              ? (obj.theme as AtlasTheme)
              : 'classic',
          projection:
            typeof obj.projection === 'string' &&
            VALID_PROJECTIONS.has(obj.projection as ProjectionId)
              ? (obj.projection as ProjectionId)
              : 'naturalEarth',
          displayOptions:
            obj.lookVersion === LOOK_VERSION
              ? sanitizeDisplayOptions(obj.displayOptions)
              : { ...sanitizeDisplayOptions(obj.displayOptions), showCountryTint: true },
          activeInsetId:
            typeof obj.activeInsetId === 'string' &&
            VALID_INSETS.has(obj.activeInsetId as InsetRegionId)
              ? (obj.activeInsetId as InsetRegionId)
              : null,
          showAntipode: typeof obj.showAntipode === 'boolean' ? obj.showAntipode : false,
          activeTool:
            typeof obj.activeTool === 'string' && VALID_TOOLS.has(obj.activeTool as BrushTool)
              ? (obj.activeTool as BrushTool)
              : 'explored',
          migratedFromV1: false,
        };
      }
    }

    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        const visitsRaw = obj.visits;
        const v1Visits: Record<string, CountryVisit> = {};
        if (visitsRaw && typeof visitsRaw === 'object' && !Array.isArray(visitsRaw)) {
          for (const [cid, entry] of Object.entries(visitsRaw as Record<string, unknown>)) {
            if (!validCountryIds.has(cid) || !entry || typeof entry !== 'object') continue;
            const v = entry as Record<string, unknown>;
            if (typeof v.tier !== 'string' || !VALID_TIERS.has(v.tier as VisitTier)) continue;
            const clean: CountryVisit = { tier: v.tier as VisitTier };
            if (typeof v.year === 'number' && Number.isFinite(v.year)) clean.year = Math.round(v.year);
            if (typeof v.note === 'string' && v.note.trim()) clean.note = v.note.trim();
            v1Visits[cid] = clean;
          }
        }
        const migratedPins = migrateV1VisitsToPins(v1Visits, validCountryIds);
        return {
          ...defaults,
          pins: migratedPins,
          rules: sanitizeRules(obj.rules),
          theme:
            typeof obj.theme === 'string' && VALID_THEMES.has(obj.theme as AtlasTheme)
              ? (obj.theme as AtlasTheme)
              : 'classic',
          projection:
            typeof obj.projection === 'string' &&
            VALID_PROJECTIONS.has(obj.projection as ProjectionId)
              ? (obj.projection as ProjectionId)
              : 'naturalEarth',
          showAntipode: typeof obj.showAntipode === 'boolean' ? obj.showAntipode : false,
          activeTool:
            typeof obj.activeTool === 'string' && VALID_TOOLS.has(obj.activeTool as BrushTool)
              ? (obj.activeTool as BrushTool)
              : 'explored',
          migratedFromV1: Object.keys(migratedPins).length > 0,
        };
      }
    }
  } catch {
    // Ignore storage read/parse errors
  }

  return defaults;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy copy path
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function useAtlasState() {
  const atlas = useMemo(() => getWorldAtlasData(), []);
  const validCountryIds = useMemo(() => new Set(Object.keys(atlas.byId)), [atlas]);

  const initialBootstrap = useMemo(() => {
    const stored = readStoredState(validCountryIds);
    const hasSavedPins = Object.keys(stored.pins).length > 0;

    let pins = stored.pins;
    let homeCityId = stored.homeCityId;
    let partnerPins: Record<string, CityPin> | null = null;
    let partnerLabel = '';
    let initialWorkbenchOpen = false;
    let initialTab: WorkbenchTab = 'explore';
    let initialToast: { message: string; tone: 'info' | 'success' | 'error' } | null = null;

    if (stored.migratedFromV1) {
      initialToast = {
        message: `Upgraded ${Object.keys(pins).length} countries to city pins`,
        tone: 'info',
      };
    }

    const hash = window.location.hash;
    if (hash && (hash.includes('m=') || hash.includes('atlas='))) {
      const decoded = decodePinsFromHash(hash, validCountryIds);
      if (decoded && Object.keys(decoded.pins).length > 0) {
        if (!hasSavedPins) {
          pins = decoded.pins;
          if (decoded.homeCityId) homeCityId = decoded.homeCityId;
          initialToast = { message: 'Loaded shared city map from link', tone: 'success' };
        } else {
          partnerPins = decoded.pins;
          partnerLabel = 'Shared link';
          initialWorkbenchOpen = true;
          initialTab = 'compare';
          initialToast = { message: 'Comparing your map with shared link', tone: 'info' };
        }
      }
    }

    return {
      ...stored,
      pins,
      homeCityId,
      partnerPins,
      partnerLabel,
      initialWorkbenchOpen,
      initialTab,
      initialToast,
    };
  }, [validCountryIds]);

  const [history, setHistory] = useState<PinsHistory>(() => ({
    past: [],
    present: initialBootstrap.pins,
    future: [],
  }));
  const pins = history.present;

  const [homeCityId, setHomeCityId] = useState<string | null>(initialBootstrap.homeCityId);
  const [rules, setRules] = useState<CountingRules>(initialBootstrap.rules);
  const [theme, setTheme] = useState<AtlasTheme>(initialBootstrap.theme);
  const [projection, setProjection] = useState<ProjectionId>(initialBootstrap.projection);
  const [displayOptions, setDisplayOptions] = useState<MapDisplayOptions>(
    initialBootstrap.displayOptions,
  );
  const [activeInsetId, setActiveInsetId] = useState<InsetRegionId | null>(
    initialBootstrap.activeInsetId,
  );
  const [showAntipode, setShowAntipode] = useState<boolean>(initialBootstrap.showAntipode);
  const [activeTool, setActiveTool] = useState<BrushTool>(initialBootstrap.activeTool);

  const [workbenchOpen, setWorkbenchOpen] = useState<boolean>(
    initialBootstrap.initialWorkbenchOpen,
  );
  const [activeTab, setActiveTab] = useState<WorkbenchTab>(initialBootstrap.initialTab);
  const [statsSubTab, setStatsSubTab] = useState<StatsSubTab>('overview');
  const [zenMode, setZenMode] = useState<boolean>(false);

  const [selectedCountryId, setSelectedCountryId] = useState<string | null>(null);
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [clickedCoords, setClickedCoords] = useState<[number, number] | null>(null);
  const [hoveredCity, setHoveredCity] = useState<CityPin | CityCatalogEntry | null>(null);
  const [hoverCityPoint, setHoverCityPoint] = useState<{ x: number; y: number } | null>(null);
  const [hoveredCountryId, setHoveredCountryId] = useState<string | null>(null);
  const [hoverCountryPoint, setHoverCountryPoint] = useState<{ x: number; y: number } | null>(null);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);

  const [partnerPins, setPartnerPins] = useState<Record<string, CityPin> | null>(
    initialBootstrap.partnerPins,
  );
  const [partnerLabel, setPartnerLabel] = useState<string>(initialBootstrap.partnerLabel);

  const [activeYear, setActiveYear] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Chronological journey playback state
  const [journeyActive, setJourneyActive] = useState<boolean>(false);
  const [journeyPlaying, setJourneyPlaying] = useState<boolean>(false);
  const [journeyProgress, setJourneyProgress] = useState<number>(0);
  const [journeySpeed, setJourneySpeed] = useState<JourneySpeed>(2);
  const [journeyFollowCamera, setJourneyFollowCamera] = useState<boolean>(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeqRef = useRef(0);
  const toastTimersRef = useRef<Map<number, number>>(new Map());

  const pushToast = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      toastSeqRef.current += 1;
      const id = toastSeqRef.current;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      const timerId = window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
        toastTimersRef.current.delete(id);
      }, TOAST_DURATION_MS);
      toastTimersRef.current.set(id, timerId);
    },
    [],
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  // The link has been read by now; leaving it would compare the map with itself on reload
  useEffect(() => {
    if (/^#(m|atlas)=/.test(window.location.hash)) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const initToastShownRef = useRef(false);
  useEffect(() => {
    if (initToastShownRef.current || !initialBootstrap.initialToast) return;
    initToastShownRef.current = true;
    pushToast(initialBootstrap.initialToast.message, initialBootstrap.initialToast.tone);
  }, [initialBootstrap.initialToast, pushToast]);

  useEffect(() => {
    try {
      const payload: PersistedAtlasStateV2 & { activeTool?: BrushTool; lookVersion: number } = {
        version: 2,
        lookVersion: LOOK_VERSION,
        pins,
        homeCityId,
        rules,
        theme,
        projection,
        displayOptions,
        activeInsetId,
        showAntipode,
        activeTool,
        updatedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(payload));
    } catch {
      // Ignore quota / private browsing errors
    }
  }, [
    pins,
    homeCityId,
    rules,
    theme,
    projection,
    displayOptions,
    activeInsetId,
    showAntipode,
    activeTool,
  ]);

  const commitPins = useCallback(
    (updater: (prev: Record<string, CityPin>) => Record<string, CityPin> | null) => {
      setHistory((prev) => {
        const next = updater(prev.present);
        if (!next) return prev;
        const past =
          prev.past.length >= MAX_HISTORY
            ? [...prev.past.slice(prev.past.length - MAX_HISTORY + 1), prev.present]
            : [...prev.past, prev.present];
        return {
          past,
          present: next,
          future: [],
        };
      });
    },
    [],
  );

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future.slice(0, MAX_HISTORY - 1)],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const [next, ...rest] = prev.future;
      return {
        past:
          prev.past.length >= MAX_HISTORY
            ? [...prev.past.slice(prev.past.length - MAX_HISTORY + 1), prev.present]
            : [...prev.past, prev.present],
        present: next,
        future: rest,
      };
    });
  }, []);

  const homeCity: CityPin | CityCatalogEntry | null = useMemo(() => {
    if (!homeCityId) return null;
    return pins[homeCityId] ?? CITIES_BY_ID[homeCityId] ?? null;
  }, [homeCityId, pins]);

  const activeInset = activeInsetId ? INSETS_BY_ID[activeInsetId] ?? null : null;

  const pinCity = useCallback(
    (city: CityCatalogEntry, tierOverride?: VisitTier) => {
      if (!validCountryIds.has(city.countryId)) return;
      commitPins((prev) => {
        const existing = prev[city.id];
        if (!tierOverride && activeTool === 'erase') {
          if (!existing) return null;
          const copy = { ...prev };
          delete copy[city.id];
          return copy;
        }
        const targetTier: VisitTier =
          tierOverride ?? (activeTool === 'erase' ? 'explored' : activeTool);

        if (!tierOverride && existing && existing.tier === targetTier) {
          const copy = { ...prev };
          delete copy[city.id];
          return copy;
        }

        const nextPin: CityPin = existing
          ? { ...existing, tier: targetTier }
          : {
              id: city.id,
              cityId: city.id,
              name: city.name,
              countryId: city.countryId,
              coords: city.coords,
              tier: targetTier,
              wikiTitle: city.wikiTitle,
            };
        return { ...prev, [city.id]: nextPin };
      });
    },
    [activeTool, commitPins, validCountryIds],
  );

  const updatePin = useCallback(
    (pinId: string, patch: Partial<Omit<CityPin, 'id'>>) => {
      commitPins((prev) => {
        const existing = prev[pinId];
        if (!existing) return null;
        const merged: CityPin = { ...existing, ...patch, id: existing.id };
        if (merged.year !== undefined && (!Number.isFinite(merged.year) || merged.year <= 0)) {
          delete merged.year;
        } else if (merged.year !== undefined) {
          merged.year = Math.round(merged.year);
        }
        if (
          merged.month !== undefined &&
          (!Number.isFinite(merged.month) || merged.month < 1 || merged.month > 12)
        ) {
          delete merged.month;
        } else if (merged.month !== undefined) {
          merged.month = Math.round(merged.month);
        }
        if (merged.transport !== undefined && !VALID_TRANSPORTS.has(merged.transport)) {
          delete merged.transport;
        }
        if (merged.note !== undefined) {
          const trimmed = merged.note.trim().slice(0, 120);
          if (trimmed) merged.note = trimmed;
          else delete merged.note;
        }
        if (merged.photoUrl !== undefined) {
          const trimmed = merged.photoUrl.trim();
          if (trimmed) merged.photoUrl = trimmed;
          else delete merged.photoUrl;
        }
        return { ...prev, [pinId]: merged };
      });
    },
    [commitPins],
  );

  const removePin = useCallback(
    (pinId: string) => {
      commitPins((prev) => {
        if (!prev[pinId]) return null;
        const copy = { ...prev };
        delete copy[pinId];
        return copy;
      });
    },
    [commitPins],
  );

  const cycleCityPin = useCallback(
    (cityId: string) => {
      commitPins((prev) => {
        const existing = prev[cityId];
        if (!existing) return null;
        const nextTier = getNextCycledTier(existing.tier);
        if (nextTier === null) {
          const copy = { ...prev };
          delete copy[cityId];
          return copy;
        }
        return { ...prev, [cityId]: { ...existing, tier: nextTier } };
      });
    },
    [commitPins],
  );

  const dropCustomPin = useCallback(
    (payload: {
      name: string;
      countryId: string;
      coords: [number, number];
      tier: VisitTier;
      year?: number;
      note?: string;
    }) => {
      const cleanName = payload.name.trim();
      if (!cleanName || !validCountryIds.has(payload.countryId)) return;
      const rand = Math.random().toString(36).slice(2, 7);
      const id = `custom-${Date.now()}-${rand}`;
      const pin: CityPin = {
        id,
        name: cleanName,
        countryId: payload.countryId,
        coords: [
          Math.round(payload.coords[0] * 10000) / 10000,
          Math.round(payload.coords[1] * 10000) / 10000,
        ],
        tier: payload.tier,
        isCustom: true,
      };
      if (typeof payload.year === 'number' && Number.isFinite(payload.year)) {
        pin.year = Math.round(payload.year);
      }
      if (payload.note && payload.note.trim()) {
        pin.note = payload.note.trim().slice(0, 120);
      }
      commitPins((prev) => ({ ...prev, [id]: pin }));
      setSelectedCountryId(payload.countryId);
      setSelectedCityId(id);
      setActiveTab('explore');
      setWorkbenchOpen(true);
      setFocusTarget({ type: 'city', coords: pin.coords, zoom: 5 });
      pushToast(`Pinned ${cleanName}`, 'success');
    },
    [commitPins, pushToast, validCountryIds],
  );

  const stampInsetCity = useCallback(
    (city: CityCatalogEntry) => {
      const existing = pins[city.id];
      if (activeTool === 'erase') {
        if (existing) {
          removePin(city.id);
          pushToast(`Removed ${city.name}`, 'info');
        }
        return;
      }
      const removing = existing && existing.tier === activeTool;
      pinCity(city);
      pushToast(
        removing ? `Removed ${city.name}` : `Pinned ${city.name}`,
        removing ? 'info' : 'success',
      );
    },
    [activeTool, pinCity, pins, pushToast, removePin],
  );

  const selectCountryFromMap = useCallback(
    (countryId: string, coords?: [number, number]) => {
      if (!validCountryIds.has(countryId)) return;
      setSelectedCountryId(countryId);
      setSelectedCityId(null);
      setClickedCoords(coords ?? null);
      setActiveTab('explore');
      setWorkbenchOpen(true);
      setZenMode(false);
    },
    [validCountryIds],
  );

  const selectCityFromMapOrInset = useCallback((city: CityPin | CityCatalogEntry) => {
    setSelectedCityId(city.id);
    setSelectedCountryId(city.countryId);
    setClickedCoords(city.coords);
    setActiveTab('explore');
    setWorkbenchOpen(true);
    setZenMode(false);
  }, []);

  const selectSearchCountry = useCallback(
    (countryId: string) => {
      if (!validCountryIds.has(countryId)) return;
      setSelectedCountryId(countryId);
      setSelectedCityId(null);
      setClickedCoords(null);
      setActiveTab('explore');
      setWorkbenchOpen(true);
      setZenMode(false);
      setFocusTarget({ type: 'country', id: countryId });
    },
    [validCountryIds],
  );

  const selectSearchCity = useCallback((city: CityPin | CityCatalogEntry) => {
    setSelectedCityId(city.id);
    setSelectedCountryId(city.countryId);
    setClickedCoords(city.coords);
    setActiveTab('explore');
    setWorkbenchOpen(true);
    setZenMode(false);
    setFocusTarget({ type: 'city', coords: city.coords, zoom: 5 });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedCityId(null);
    setSelectedCountryId(null);
    setClickedCoords(null);
  }, []);

  const handleSetHomeCity = useCallback(
    (city: CityPin | CityCatalogEntry | null) => {
      if (!city) {
        setHomeCityId(null);
        pushToast('Cleared home city', 'info');
        return;
      }
      setHomeCityId(city.id);
      pushToast(`Home city set to ${city.name}`, 'success');
    },
    [pushToast],
  );

  const goHome = useCallback(() => {
    if (!homeCity) {
      setActiveTab('explore');
      setWorkbenchOpen(true);
      return;
    }
    setFocusTarget({ type: 'city', coords: homeCity.coords, zoom: 4.5 });
  }, [homeCity]);

  const openTab = useCallback((tab: WorkbenchTab) => {
    setActiveTab(tab);
    setWorkbenchOpen(true);
    setZenMode(false);
  }, []);

  const toggleWorkbench = useCallback(() => {
    setWorkbenchOpen((prev) => !prev);
  }, []);

  const toggleZenMode = useCallback(() => {
    setZenMode((prev) => {
      const next = !prev;
      if (next) {
        setHoveredCity(null);
        setHoveredCountryId(null);
      }
      return next;
    });
  }, []);

  const handleHoverCity = useCallback(
    (city: CityPin | CityCatalogEntry | null, point?: { x: number; y: number }) => {
      setHoveredCity(city);
      if (!city) {
        setHoverCityPoint(null);
      } else {
        setHoveredCountryId(null);
        setHoverCountryPoint(null);
        if (point) setHoverCityPoint(point);
      }
    },
    [],
  );

  const handleHoverCountry = useCallback((id: string | null, point?: { x: number; y: number }) => {
    setHoveredCountryId(id);
    if (!id) {
      setHoverCountryPoint(null);
    } else if (point) {
      setHoverCountryPoint(point);
    }
  }, []);

  const onFocusComplete = useCallback(() => {
    setFocusTarget(null);
  }, []);

  const loadSampleTraveler = useCallback(() => {
    setIsPlaying(false);
    setActiveYear(null);
    setJourneyPlaying(false);
    setJourneyActive(false);
    setJourneyProgress(0);
    commitPins(() => ({ ...SAMPLE_TRAVELER_PINS }));
    setHomeCityId(SAMPLE_HOME_CITY_ID);
    pushToast(
      `Example map loaded with ${Object.keys(SAMPLE_TRAVELER_PINS).length} cities`,
      'success',
    );
  }, [commitPins, pushToast]);

  const clearAll = useCallback(() => {
    setIsPlaying(false);
    setActiveYear(null);
    setJourneyPlaying(false);
    setJourneyActive(false);
    setJourneyProgress(0);
    setSelectedCityId(null);
    setSelectedCountryId(null);
    commitPins((prev) => (Object.keys(prev).length === 0 ? null : {}));
    pushToast('Map cleared. Press Ctrl+Z to undo', 'info');
  }, [commitPins, pushToast]);

  const updateRules = useCallback((patch: Partial<CountingRules>) => {
    setRules((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateDisplayOptions = useCallback((patch: Partial<MapDisplayOptions>) => {
    setDisplayOptions((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleAntipode = useCallback(() => {
    setShowAntipode((prev) => !prev);
  }, []);

  const yearRange = useMemo(() => getPinYearRange(pins), [pins]);

  useEffect(() => {
    if (!yearRange) {
      if (activeYear !== null) setActiveYear(null);
      if (isPlaying) setIsPlaying(false);
    } else if (activeYear !== null) {
      if (activeYear < yearRange.min) setActiveYear(yearRange.min);
      if (activeYear > yearRange.max) setActiveYear(yearRange.max);
    }
  }, [yearRange, activeYear, isPlaying]);

  useEffect(() => {
    if (!isPlaying || !yearRange) return;
    if (yearRange.min === yearRange.max) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setActiveYear((prev) => {
        if (prev === null) return yearRange.min;
        if (prev >= yearRange.max) {
          setIsPlaying(false);
          return yearRange.max;
        }
        return prev + 1;
      });
    }, PLAYBACK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPlaying, yearRange]);

  const journeyLegs = useMemo(
    () => buildChronologicalJourney(atlas, pins, rules, homeCity),
    [atlas, homeCity, pins, rules],
  );

  // Clamp journeyProgress whenever legs shrink or clear
  useEffect(() => {
    if (journeyLegs.length === 0) {
      if (journeyActive) setJourneyActive(false);
      if (journeyPlaying) setJourneyPlaying(false);
      if (journeyProgress !== 0) setJourneyProgress(0);
    } else if (journeyProgress > journeyLegs.length) {
      setJourneyProgress(journeyLegs.length);
      if (journeyPlaying) setJourneyPlaying(false);
    }
  }, [journeyActive, journeyLegs.length, journeyPlaying, journeyProgress]);

  // Smooth 60fps requestAnimationFrame journey loop (ref-driven to avoid updater timing quirks)
  const journeyLegsRef = useRef(journeyLegs);
  journeyLegsRef.current = journeyLegs;
  const journeySpeedRef = useRef(journeySpeed);
  journeySpeedRef.current = journeySpeed;
  const journeyProgressRef = useRef(journeyProgress);
  journeyProgressRef.current = journeyProgress;

  useEffect(() => {
    if (!journeyPlaying || journeyLegs.length === 0) return;

    let rafId = 0;
    let lastTime: number | null = null;

    const tick = (now: number) => {
      if (lastTime === null) {
        lastTime = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const legs = journeyLegsRef.current;
      if (legs.length === 0) {
        journeyProgressRef.current = 0;
        setJourneyProgress(0);
        setJourneyPlaying(false);
        return;
      }

      const prev = journeyProgressRef.current;
      const legIdx = Math.min(Math.floor(prev), legs.length - 1);
      const leg = legs[legIdx];
      const baseSec = Math.min(1.38, Math.max(0.72, 0.72 + (leg.distanceKm / 12000) * 0.65));
      const speed = journeySpeedRef.current;
      const next = prev + dtSec / (baseSec / speed);

      if (next >= legs.length) {
        journeyProgressRef.current = legs.length;
        setJourneyProgress(legs.length);
        setJourneyPlaying(false);
        return;
      }

      journeyProgressRef.current = next;
      setJourneyProgress(next);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [journeyLegs.length, journeyPlaying]);

  const journey: JourneyPlaybackState = useMemo(() => {
    const totalLegs = journeyLegs.length;
    const totalDistanceKm = totalLegs > 0 ? journeyLegs[totalLegs - 1].cumulativeKm : 0;

    if (!journeyActive || totalLegs === 0) {
      return {
        active: false,
        isPlaying: false,
        legs: journeyLegs,
        progress: 0,
        speed: journeySpeed,
        followCamera: journeyFollowCamera,
        activeLeg: null,
        activeLegT: 0,
        reachedCityIds: [],
        distanceTraveledKm: 0,
        totalDistanceKm,
      };
    }

    const clamped = Math.min(totalLegs, Math.max(0, journeyProgress));
    const atEnd = clamped >= totalLegs;
    const legIdx = Math.min(Math.floor(clamped), totalLegs - 1);
    const activeLeg = journeyLegs[legIdx];
    const activeLegT = atEnd ? 1 : clamped - Math.floor(clamped);

    const reachedSet = new Set<string>();
    reachedSet.add(journeyLegs[0].fromCityId);
    const completedCount = atEnd ? totalLegs : legIdx;
    for (let i = 0; i < completedCount; i += 1) {
      reachedSet.add(journeyLegs[i].toCityId);
    }
    if (!atEnd && activeLegT >= 0.92) {
      reachedSet.add(activeLeg.toCityId);
    }

    const prevCumulative = legIdx > 0 ? journeyLegs[legIdx - 1].cumulativeKm : 0;
    const distanceTraveledKm = atEnd
      ? totalDistanceKm
      : Math.min(totalDistanceKm, prevCumulative + Math.round(activeLeg.distanceKm * activeLegT));

    return {
      active: true,
      isPlaying: journeyPlaying,
      legs: journeyLegs,
      progress: clamped,
      speed: journeySpeed,
      followCamera: journeyFollowCamera,
      activeLeg,
      activeLegT,
      reachedCityIds: Array.from(reachedSet),
      distanceTraveledKm,
      totalDistanceKm,
    };
  }, [journeyActive, journeyFollowCamera, journeyLegs, journeyPlaying, journeyProgress, journeySpeed]);

  const toggleTimelinePlay = useCallback(() => {
    if (journeyLegs.length > 0) {
      setIsPlaying(false);
      setActiveYear(null);
      if (journeyPlaying) {
        setJourneyPlaying(false);
        return;
      }
      if (!journeyActive || journeyProgress >= journeyLegs.length) {
        setJourneyProgress(0);
      }
      setJourneyActive(true);
      setJourneyPlaying(true);
      return;
    }

    if (!yearRange) return;
    if (yearRange.min === yearRange.max) {
      setActiveYear(yearRange.min);
      setIsPlaying(false);
      return;
    }
    setIsPlaying((prev) => {
      if (!prev) {
        setActiveYear((cur) => (cur === null || cur >= yearRange.max ? yearRange.min : cur));
      }
      return !prev;
    });
  }, [journeyActive, journeyLegs.length, journeyPlaying, journeyProgress, yearRange]);

  const scrubJourney = useCallback(
    (progress: number) => {
      if (journeyLegs.length === 0) return;
      setIsPlaying(false);
      setActiveYear(null);
      setJourneyPlaying(false);
      setJourneyActive(true);
      setJourneyProgress(Math.min(journeyLegs.length, Math.max(0, progress)));
    },
    [journeyLegs.length],
  );

  const cycleJourneySpeed = useCallback(() => {
    setJourneySpeed((prev) => {
      const idx = SPEED_CYCLE.indexOf(prev);
      return SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    });
  }, []);

  const toggleJourneyFollowCamera = useCallback(() => {
    setJourneyFollowCamera((prev) => !prev);
  }, []);

  const changeTimelineYear = useCallback((year: number | null) => {
    setIsPlaying(false);
    setJourneyPlaying(false);
    setJourneyActive(false);
    setJourneyProgress(0);
    setActiveYear(year);
  }, []);

  const resetTimeline = useCallback(() => {
    setIsPlaying(false);
    setJourneyPlaying(false);
    setJourneyActive(false);
    setJourneyProgress(0);
    setActiveYear(null);
  }, []);

  // The replay ticks every frame, but which cities are on the map only changes on arrival
  const reachedKey = journey.active ? journey.reachedCityIds.join('|') : null;
  const visiblePins = useMemo(() => {
    if (reachedKey === null) return filterPinsByYear(pins, activeYear);
    const reached = new Set(reachedKey.split('|'));
    if (homeCityId) reached.add(homeCityId);
    return Object.fromEntries(Object.entries(pins).filter(([id]) => reached.has(id)));
  }, [activeYear, homeCityId, reachedKey, pins]);

  const derivedCountryVisits = useMemo(
    () => deriveCountryVisitsFromPins(visiblePins, rules),
    [rules, visiblePins],
  );

  const stats = useMemo(
    () => computeAtlasStats(atlas, visiblePins, rules, homeCity),
    [atlas, homeCity, rules, visiblePins],
  );

  const fullStats = useMemo(
    () =>
      visiblePins === pins ? stats : computeAtlasStats(atlas, pins, rules, homeCity),
    [visiblePins, atlas, homeCity, pins, rules, stats],
  );

  const diff: DiffResult | null = useMemo(() => {
    if (!partnerPins) return null;
    return computeDiffStats(atlas, pins, partnerPins, rules);
  }, [atlas, partnerPins, pins, rules]);

  const activateDiffFromInput = useCallback(
    (raw: string, label?: string): { ok: boolean; error?: string } => {
      const trimmed = raw.trim();
      if (!trimmed) {
        return { ok: false, error: 'Paste a share link, hash token, or exported JSON.' };
      }

      const decoded = decodePinsFromHash(trimmed, validCountryIds);
      if (decoded) {
        if (Object.keys(decoded.pins).length === 0) {
          return { ok: false, error: 'That share link does not contain any city pins.' };
        }
        setPartnerPins(decoded.pins);
        setPartnerLabel(label?.trim() || 'Partner map');
        pushToast(`Comparing with ${label?.trim() || 'partner map'}`, 'success');
        return { ok: true };
      }

      const parsedJson = parseImportedJson(trimmed, validCountryIds);
      if (parsedJson.ok) {
        if (parsedJson.importedCount === 0) {
          return { ok: false, error: 'That JSON contains no valid pins.' };
        }
        setPartnerPins(parsedJson.pins);
        setPartnerLabel(label?.trim() || 'Imported map');
        pushToast(`Comparing with ${label?.trim() || 'imported map'}`, 'success');
        return { ok: true };
      }

      return {
        ok: false,
        error: 'Unrecognized share link or JSON. Check the copied text and try again.',
      };
    },
    [pushToast, validCountryIds],
  );

  const activateDemoPartner = useCallback(() => {
    setPartnerPins({ ...DEMO_PARTNER_PINS });
    setPartnerLabel('Demo Partner');
    pushToast('Comparing with Demo Partner', 'info');
  }, [pushToast]);

  const exitDiff = useCallback(() => {
    setPartnerPins(null);
    setPartnerLabel('');
    pushToast('Exited compare mode', 'info');
  }, [pushToast]);

  const getShareUrl = useCallback((): string => {
    const encoded = encodePinsToHash(pins, homeCityId);
    const base = `${window.location.origin}${window.location.pathname}${window.location.search}`;
    return encoded ? `${base}#m=${encoded}` : base;
  }, [homeCityId, pins]);

  const copyShareLink = useCallback(async (): Promise<boolean> => {
    const url = getShareUrl();
    const ok = await copyTextToClipboard(url);
    pushToast(
      ok ? 'Share link copied to clipboard' : 'Could not access clipboard',
      ok ? 'success' : 'error',
    );
    return ok;
  }, [getShareUrl, pushToast]);

  const exportJson = useCallback(() => {
    const payload = exportPinsToJson(pins, homeCityId, rules, displayOptions);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(payload, `atlas-193-${stamp}.json`, 'application/json');
    pushToast('Exported JSON backup', 'success');
  }, [displayOptions, homeCityId, pins, pushToast, rules]);

  const importJson = useCallback(
    (raw: string): { ok: boolean; error?: string; importedCount?: number } => {
      const parsed = parseImportedJson(raw, validCountryIds);
      if (!parsed.ok) {
        pushToast(parsed.error, 'error');
        return { ok: false, error: parsed.error };
      }
      setIsPlaying(false);
      setActiveYear(null);
      commitPins(() => parsed.pins);
      if (parsed.homeCityId !== undefined) setHomeCityId(parsed.homeCityId);
      if (parsed.rules) setRules(parsed.rules);
      if (parsed.displayOptions) setDisplayOptions(parsed.displayOptions);
      pushToast(
        parsed.migratedFromV1
          ? `Imported & upgraded ${parsed.importedCount} v1 countries`
          : `Imported ${parsed.importedCount} city pins`,
        'success',
      );
      return { ok: true, importedCount: parsed.importedCount };
    },
    [commitPins, pushToast, validCountryIds],
  );

  const exportSvg = useCallback(
    (svgElement: SVGSVGElement | null) => {
      if (!svgElement) {
        pushToast('Map canvas not ready yet', 'error');
        return;
      }
      const clone = svgElement.cloneNode(true) as SVGSVGElement;
      clone.querySelectorAll('[data-screen-only]').forEach((el) => el.remove());
      if (!clone.getAttribute('xmlns')) {
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      const xml = new XMLSerializer().serializeToString(clone);
      const stamp = new Date().toISOString().slice(0, 10);
      triggerFileDownload(xml, `atlas-193-${stamp}.svg`, 'image/svg+xml;charset=utf-8');
      pushToast('Exported vector SVG map', 'success');
    },
    [pushToast],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // An open window handles its own Escape and typing
      if (document.querySelector('dialog[open]')) return;
      const key = event.key;

      if (key === 'Escape') {
        if (zenMode) {
          setZenMode(false);
          return;
        }
        if (workbenchOpen) {
          setWorkbenchOpen(false);
          clearSelection();
          return;
        }
        return;
      }

      if (isEditableTarget(event.target)) return;

      const mod = event.ctrlKey || event.metaKey;
      if (mod && key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }

      if (mod || event.altKey) return;

      if (key === '/') {
        event.preventDefault();
        setZenMode(false);
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent('atlas:focus-search'));
        }, 0);
        return;
      }

      if (key.toLowerCase() === 'h') {
        event.preventDefault();
        toggleZenMode();
        return;
      }

      switch (key) {
        case '1':
          setActiveTool('lived');
          break;
        case '2':
          setActiveTool('explored');
          break;
        case '3':
          setActiveTool('short_stop');
          break;
        case '4':
          setActiveTool('transit');
          break;
        case '5':
          setActiveTool('wishlist');
          break;
        case '6':
          setActiveTool('erase');
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearSelection, redo, toggleZenMode, undo, workbenchOpen, zenMode]);

  return {
    atlas,
    pins,
    visiblePins,
    derivedCountryVisits,
    rules,
    theme,
    projection,
    displayOptions,
    activeTool,
    activeInsetId,
    activeInset,
    homeCityId,
    homeCity,
    showAntipode,
    workbenchOpen,
    activeTab,
    statsSubTab,
    zenMode,
    selectedCountryId,
    selectedCityId,
    clickedCoords,
    hoveredCity,
    hoverCityPoint,
    hoveredCountryId,
    hoverCountryPoint,
    focusTarget,
    stats,
    fullStats,
    diff,
    partnerPins,
    partnerLabel,
    yearRange,
    activeYear,
    isPlaying,
    journey,
    toasts,
    canUndo,
    canRedo,
    setTheme,
    setProjection,
    setActiveTool,
    setActiveInsetId,
    setWorkbenchOpen,
    setActiveTab,
    setStatsSubTab,
    setFocusTarget,
    updateRules,
    updateDisplayOptions,
    toggleAntipode,
    toggleWorkbench,
    toggleZenMode,
    openTab,
    pinCity,
    updatePin,
    removePin,
    cycleCityPin,
    dropCustomPin,
    stampInsetCity,
    selectCountryFromMap,
    selectCityFromMapOrInset,
    selectSearchCountry,
    selectSearchCity,
    clearSelection,
    handleSetHomeCity,
    goHome,
    loadSampleTraveler,
    clearAll,
    undo,
    redo,
    changeTimelineYear,
    toggleTimelinePlay,
    resetTimeline,
    scrubJourney,
    cycleJourneySpeed,
    toggleJourneyFollowCamera,
    activateDiffFromInput,
    activateDemoPartner,
    exitDiff,
    copyShareLink,
    exportJson,
    importJson,
    exportSvg,
    handleHoverCity,
    handleHoverCountry,
    onFocusComplete,
    pushToast,
  };
}
