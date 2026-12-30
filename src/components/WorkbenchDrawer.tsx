import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Car,
  Check,
  Compass,
  Crosshair,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  GitCompareArrows,
  Home,
  Image as ImageIcon,
  Layers,
  Link2,
  MapPin,
  Plane,
  Plus,
  Search,
  Ship,
  Sparkles,
  TrainFront,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CityCatalogEntry,
  CityPin,
  StatsSubTab,
  TransportMode,
  VisitTier,
  WorkbenchDrawerProps,
  WorkbenchTab,
} from '../types/atlas';
import {
  CITIES_BY_COUNTRY,
  CITIES_BY_ID,
  CITIES_CATALOG,
  foldText,
  formatCoords,
  getHaversineKm,
} from '../data/citiesCatalog';
import { INSET_REGIONS } from '../data/insetsCatalog';
import {
  buildGoogleMapsUrl,
  buildOsmEmbedUrl,
  buildOsmLinkUrl,
  fetchCityPhoto,
} from '../utils/cityPhotoService';
import { PlacesJournal } from './PlacesJournal';
import { TravelRecord } from './TravelRecord';
import { encodePinsToHash } from '../engine/urlCodec';

const TIER_META: Array<{ id: VisitTier; label: string }> = [
  { id: 'lived', label: 'Lived' },
  { id: 'explored', label: 'Explored' },
  { id: 'short_stop', label: 'Short stop' },
  { id: 'transit', label: 'Transit' },
  { id: 'wishlist', label: 'Wishlist' },
];

const WORKBENCH_TABS: Array<{ id: WorkbenchTab; label: string; icon: React.ReactNode }> = [
  { id: 'explore', label: 'Places', icon: <Compass size={13} strokeWidth={1.5} aria-hidden="true" /> },
  { id: 'stats', label: 'Stats', icon: <BarChart3 size={13} strokeWidth={1.5} aria-hidden="true" /> },
  { id: 'compare', label: 'Compare', icon: <GitCompareArrows size={13} strokeWidth={1.5} aria-hidden="true" /> },
  { id: 'atlas', label: 'Options', icon: <Layers size={13} strokeWidth={1.5} aria-hidden="true" /> },
];

const STATS_SUBTABS: Array<{ id: StatsSubTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'regions', label: 'Regions' },
  { id: 'extremes', label: 'Extremes' },
];

/** Cities listed before "Show all", enough for a glance at the biggest places. */
const CITY_LIST_START = 30;

const MONTHS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Jan' },
  { value: 2, label: 'Feb' },
  { value: 3, label: 'Mar' },
  { value: 4, label: 'Apr' },
  { value: 5, label: 'May' },
  { value: 6, label: 'Jun' },
  { value: 7, label: 'Jul' },
  { value: 8, label: 'Aug' },
  { value: 9, label: 'Sep' },
  { value: 10, label: 'Oct' },
  { value: 11, label: 'Nov' },
  { value: 12, label: 'Dec' },
];

const SHORTCUTS: Array<[string, string]> = [
  ['/', 'Search'],
  ['Arrows', 'Move the map'],
  ['+  −', 'Zoom'],
  ['0', 'Back to the whole map'],
  ['1 to 6', 'Choose a pin type'],
  ['Ctrl Z', 'Undo'],
  ['H', 'Hide the controls'],
  ['Esc', 'Close the panel'],
];

const TRANSPORT_OPTIONS: Array<{ id: TransportMode; label: string; icon?: React.ReactNode }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'flight', label: 'Flight', icon: <Plane size={11} strokeWidth={1.6} aria-hidden="true" /> },
  { id: 'train', label: 'Train', icon: <TrainFront size={11} strokeWidth={1.6} aria-hidden="true" /> },
  { id: 'car', label: 'Car', icon: <Car size={11} strokeWidth={1.6} aria-hidden="true" /> },
  { id: 'ferry', label: 'Ferry', icon: <Ship size={11} strokeWidth={1.6} aria-hidden="true" /> },
];

function formatAreaMillions(areaKm2: number): string {
  if (areaKm2 >= 1_000_000) return `${(areaKm2 / 1_000_000).toFixed(1)} M km²`;
  if (areaKm2 >= 1_000) return `${Math.round(areaKm2 / 1_000).toLocaleString()}k km²`;
  return `${Math.round(areaKm2).toLocaleString()} km²`;
}

function CityPhotoHeader({
  city,
  photoUrlOverride,
}: {
  city: CityPin | CityCatalogEntry;
  photoUrlOverride?: string;
}) {
  const [fetchedUrl, setFetchedUrl] = useState<string | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const explicit = photoUrlOverride?.trim() || null;

  useEffect(() => {
    setImgLoaded(false);
    setImgFailed(false);
    setFetchedUrl(null);
    if (explicit) return;

    let cancelled = false;
    fetchCityPhoto(city.wikiTitle, city.name, city.coords).then((res) => {
      if (!cancelled && res.imageUrl) {
        setFetchedUrl(res.imageUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [city.id, city.wikiTitle, city.name, explicit]);

  const activeUrl = !imgFailed ? explicit || fetchedUrl : null;

  return (
    <div className="atlas-wb-photo">
      <div className="atlas-wb-photo__fallback" aria-hidden="true">
        <svg viewBox="0 0 360 128" preserveAspectRatio="xMidYMid slice" className="atlas-wb-photo__svg">
          <defs>
            <pattern id="wb-photo-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="360" height="128" fill="url(#wb-photo-grid)" />
          <line x1="180" y1="0" x2="180" y2="128" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.8" />
          <line x1="0" y1="64" x2="360" y2="64" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.8" />
          <circle cx="180" cy="64" r="22" fill="none" stroke="currentColor" strokeOpacity="0.32" strokeDasharray="3 4" />
          <circle cx="180" cy="64" r="4" fill="var(--accent)" />
        </svg>
        <span className="atlas-wb-photo__coords atlas-mono">{formatCoords(city.coords)}</span>
      </div>
      {activeUrl && (
        <img
          src={activeUrl}
          alt={city.name}
          className={`atlas-wb-photo__img ${imgLoaded ? 'atlas-wb-photo__img--loaded' : ''}`}
          referrerPolicy="no-referrer"
          onLoad={() => setImgLoaded(true)}
          onError={() => {
            setImgFailed(true);
            setImgLoaded(false);
          }}
        />
      )}
    </div>
  );
}

export const WorkbenchDrawer: React.FC<WorkbenchDrawerProps> = ({
  open,
  activeTab,
  statsSubTab,
  atlas,
  pins,
  visiblePins,
  derivedCountryVisits,
  stats,
  rules,
  displayOptions,
  activeInsetId,
  homeCityId,
  showAntipode,
  selectedCountryId,
  selectedCityId,
  clickedCoords,
  activeTool,
  partnerPins,
  partnerLabel,
  diff,
  onClose,
  onChangeTab,
  onChangeStatsSubTab,
  onSelectCountry,
  onSelectCity,
  onClearSelection,
  onPinCity,
  onUpdatePin,
  onRemovePin,
  onDropCustomPin,
  onSetHomeCity,
  onToggleAntipode,
  onUpdateRules,
  onUpdateDisplayOptions,
  onSelectInset,
  onFocusTarget,
  onApplyPartnerHashOrJson,
  onLoadDemoPartner,
  onClearDiff,
  onLoadSample,
  onClearAll,
  onExportJson,
  onImportJson,
  journeyLegs,
  onOpenPoster,
  onExportPng,
  onExportSvg,
  onCopyShareLink,
}) => {
  // Home city inline picker
  const [homePickerOpen, setHomePickerOpen] = useState(false);
  const [homeQuery, setHomeQuery] = useState('');

  // Explore country city filter & custom pin form
  const [countryCityFilter, setCountryCityFilter] = useState('');
  const [showAllCities, setShowAllCities] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customLat, setCustomLat] = useState('');
  const [customLon, setCustomLon] = useState('');

  // Selected city draft fields
  const [editYear, setEditYear] = useState('');
  const [editMonth, setEditMonth] = useState('');
  const [editTransport, setEditTransport] = useState<TransportMode>('auto');
  const [editNote, setEditNote] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState('');

  // Stats tier mode toggle (cities vs countries)
  const [tierViewMode, setTierViewMode] = useState<'cities' | 'countries'>('cities');

  // Compare tab state
  const [partnerInput, setPartnerInput] = useState('');
  const [partnerNameInput, setPartnerNameInput] = useState('');
  const [compareError, setCompareError] = useState<string | null>(null);
  const [copiedMine, setCopiedMine] = useState(false);

  // Atlas tab state
  const [copiedAtlasLink, setCopiedAtlasLink] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeHomeCity: CityPin | CityCatalogEntry | null = useMemo(() => {
    if (!homeCityId) return null;
    return pins[homeCityId] ?? CITIES_BY_ID[homeCityId] ?? null;
  }, [homeCityId, pins]);

  const selectedCityObj: CityPin | CityCatalogEntry | null = useMemo(() => {
    if (!selectedCityId) return null;
    return pins[selectedCityId] ?? CITIES_BY_ID[selectedCityId] ?? null;
  }, [selectedCityId, pins]);

  const selectedCityPin: CityPin | undefined = selectedCityId ? pins[selectedCityId] : undefined;

  const selectedCountry = useMemo(() => {
    if (selectedCountryId && atlas.byId[selectedCountryId]) return atlas.byId[selectedCountryId];
    if (selectedCityObj && atlas.byId[selectedCityObj.countryId]) return atlas.byId[selectedCityObj.countryId];
    return null;
  }, [selectedCountryId, selectedCityObj, atlas.byId]);

  // Sync draft editor when selected city changes
  useEffect(() => {
    setEditYear(selectedCityPin?.year ? String(selectedCityPin.year) : '');
    setEditMonth(selectedCityPin?.month ? String(selectedCityPin.month) : '');
    setEditTransport(selectedCityPin?.transport ?? 'auto');
    setEditNote(selectedCityPin?.note ?? '');
    setEditPhotoUrl(selectedCityPin?.photoUrl ?? '');
  }, [
    selectedCityId,
    selectedCityPin?.year,
    selectedCityPin?.month,
    selectedCityPin?.transport,
    selectedCityPin?.note,
    selectedCityPin?.photoUrl,
  ]);

  // Sync custom pin coordinates when country or clickedCoords changes
  useEffect(() => {
    const src = clickedCoords ?? selectedCountry?.centroid ?? null;
    if (src) {
      setCustomLon(src[0].toFixed(2));
      setCustomLat(src[1].toFixed(2));
    } else {
      setCustomLon('');
      setCustomLat('');
    }
    setCountryCityFilter('');
    setShowAllCities(false);
  }, [selectedCountry?.id, clickedCoords]);

  const shareUrl = useMemo(() => {
    const hash = encodePinsToHash(pins, homeCityId);
    if (typeof window === 'undefined') return `#m=${hash}`;
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}#m=${hash}`;
  }, [pins, homeCityId]);

  const homePickerResults = useMemo(() => {
    const q = foldText(homeQuery.trim());
    const list: Array<CityPin | CityCatalogEntry> = [];
    const seen = new Set<string>();
    for (const p of Object.values(pins)) {
      if (p.isCustom) {
        if (!q || foldText(p.name).includes(q)) {
          list.push(p);
          seen.add(p.id);
        }
      }
    }
    for (const c of CITIES_CATALOG) {
      if (seen.has(c.id)) continue;
      if (!q) {
        if (c.isCapital) list.push(c);
      } else {
        const country = atlas.byId[c.countryId];
        if (
          foldText(c.name).includes(q) ||
          (country && foldText(country.name).includes(q))
        ) {
          list.push(c);
        }
      }
      if (list.length >= 14) break;
    }
    return list;
  }, [homeQuery, pins, atlas.byId]);

  const countryCitiesList = useMemo(() => {
    if (!selectedCountry) return [];
    const catalog = CITIES_BY_COUNTRY[selectedCountry.id] ?? [];
    const customInCountry = Object.values(pins).filter(
      (p) => p.isCustom && p.countryId === selectedCountry.id,
    );
    const merged: Array<{ kind: 'catalog'; city: CityCatalogEntry; pin?: CityPin } | { kind: 'custom'; pin: CityPin }> = [
      ...customInCountry.map((pin) => ({ kind: 'custom' as const, pin })),
      ...catalog.map((city) => ({ kind: 'catalog' as const, city, pin: pins[city.id] })),
    ];
    const q = foldText(countryCityFilter.trim());
    if (!q) return merged;
    return merged.filter((entry) => {
      const name = entry.kind === 'custom' ? entry.pin.name : entry.city.name;
      return foldText(name).includes(q);
    });
  }, [selectedCountry, pins, countryCityFilter]);

  const shownCities =
    showAllCities || countryCityFilter.trim()
      ? countryCitiesList
      : countryCitiesList.filter((entry, i) => i < CITY_LIST_START || entry.pin);

  const sharedWishlistCities = useMemo(() => {
    if (!diff) return [];
    return diff.sharedWishlistCityIds
      .map((id): CityPin | CityCatalogEntry | undefined => pins[id] ?? partnerPins?.[id] ?? CITIES_BY_ID[id])
      .filter((c): c is CityPin | CityCatalogEntry => Boolean(c));
  }, [diff, pins, partnerPins]);

  const sharedWishlistCountries = useMemo(() => {
    if (!diff) return [];
    return diff.sharedWishlistCountries
      .map((id) => atlas.byId[id])
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [diff, atlas.byId]);

  const isDiffActive = Boolean(diff && partnerPins);
  const totalTierCities = TIER_META.reduce((s, t) => s + stats.citiesByTier[t.id], 0);
  const totalTierCountries = TIER_META.reduce((s, t) => s + stats.byTier[t.id], 0);
  const tzSet = new Set(stats.timeZones);
  const tzSlots = Array.from({ length: 27 }, (_, i) => i - 12);
  const hasAnyPins = Object.keys(pins).length > 0;
  const visiblePinCount = Object.keys(visiblePins).length;

  const handleSaveCityEdits = (nextTier?: VisitTier, nextTransport?: TransportMode, nextMonth?: string) => {
    if (!selectedCityObj) return;
    const targetTier = nextTier ?? selectedCityPin?.tier ?? (activeTool === 'erase' ? 'explored' : activeTool);
    const parsedYear = editYear.trim() ? Number(editYear.trim()) : undefined;
    const validYear =
      parsedYear !== undefined && Number.isFinite(parsedYear) && parsedYear >= 1900 && parsedYear <= 2100
        ? Math.round(parsedYear)
        : undefined;
    const rawMonth = nextMonth !== undefined ? nextMonth : editMonth;
    const parsedMonth = rawMonth.trim() ? Number(rawMonth.trim()) : undefined;
    const validMonth =
      parsedMonth !== undefined && Number.isFinite(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
        ? Math.round(parsedMonth)
        : undefined;
    const resolvedTransport = nextTransport ?? editTransport;
    const cleanTransport = resolvedTransport === 'auto' ? undefined : resolvedTransport;
    const cleanNote = editNote.trim().slice(0, 80);
    const cleanPhoto = editPhotoUrl.trim();

    if (selectedCityPin) {
      onUpdatePin(selectedCityPin.id, {
        tier: targetTier,
        year: validYear,
        month: validMonth,
        transport: cleanTransport,
        note: cleanNote || undefined,
        photoUrl: cleanPhoto || undefined,
      });
    } else if (!('isCustom' in selectedCityObj && selectedCityObj.isCustom)) {
      onPinCity(selectedCityObj as CityCatalogEntry, targetTier);
      if (validYear !== undefined || validMonth !== undefined || cleanTransport || cleanNote || cleanPhoto) {
        onUpdatePin(selectedCityObj.id, {
          year: validYear,
          month: validMonth,
          transport: cleanTransport,
          note: cleanNote || undefined,
          photoUrl: cleanPhoto || undefined,
        });
      }
    }
  };

  const handleDropCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCountry || !customName.trim()) return;
    const lon = Number(customLon);
    const lat = Number(customLat);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
    onDropCustomPin({
      name: customName.trim().slice(0, 48),
      countryId: selectedCountry.id,
      coords: [Math.max(-180, Math.min(180, lon)), Math.max(-85, Math.min(85, lat))],
      tier: activeTool === 'erase' ? 'explored' : activeTool,
    });
    setCustomName('');
  };

  const handleCopyMine = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedMine(true);
      window.setTimeout(() => setCopiedMine(false), 2200);
    } catch {
      setCopiedMine(false);
    }
  };

  const handleCopyAtlas = async () => {
    const ok = await onCopyShareLink();
    if (ok) {
      setCopiedAtlasLink(true);
      window.setTimeout(() => setCopiedAtlasLink(false), 2200);
    }
  };

  const handleCompareSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = partnerInput.trim();
    if (!trimmed) {
      setCompareError('Paste a share link, #m= hash, or JSON export first.');
      return;
    }
    const res = onApplyPartnerHashOrJson(trimmed, partnerNameInput.trim() || undefined);
    if (res.ok) {
      setCompareError(null);
      setPartnerInput('');
    } else {
      setCompareError(res.error ?? 'Could not parse that link or JSON.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportJson(content);
      if (res.ok) {
        setImportFeedback({ kind: 'ok', text: `Imported ${res.importedCount ?? 0} pins.` });
      } else {
        setImportFeedback({ kind: 'err', text: res.error ?? 'Import failed.' });
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 3800);
      return;
    }
    onClearAll();
    setConfirmClear(false);
  };

  const isSelectedCityHome = Boolean(selectedCityObj && homeCityId === selectedCityObj.id);
  const selectedCityDistKm =
    selectedCityObj && activeHomeCity && !isSelectedCityHome
      ? getHaversineKm(activeHomeCity.coords, selectedCityObj.coords)
      : null;

  return (
    <>
      {/* Persistent top-center Diff Banner whenever comparing */}
      {isDiffActive && diff && (
        <div className="atlas-diff-banner" role="region" aria-label="Comparison summary banner">
          <div className="atlas-diff-banner__top">
            <span className="atlas-diff-banner__label">
              <GitCompareArrows size={13} strokeWidth={1.5} aria-hidden="true" />
              <span>vs {partnerLabel || 'Partner'}</span>
            </span>

            <div className="atlas-diff-banner__legend">
              <span className="atlas-diff-chip">
                <span className="atlas-diff-swatch atlas-diff-swatch--both" aria-hidden="true" />
                <span>Both</span>
                <strong className="atlas-mono">{diff.bothCountries.length}</strong>
              </span>
              <span className="atlas-diff-chip">
                <span className="atlas-diff-swatch atlas-diff-swatch--me" aria-hidden="true" />
                <span>Me</span>
                <strong className="atlas-mono">{diff.onlyMeCountries.length}</strong>
              </span>
              <span className="atlas-diff-chip">
                <span className="atlas-diff-swatch atlas-diff-swatch--them" aria-hidden="true" />
                <span>Them</span>
                <strong className="atlas-mono">{diff.onlyThemCountries.length}</strong>
              </span>
              <span className="atlas-diff-chip">
                <span>Cities</span>
                <strong className="atlas-mono">{diff.bothCityIds.length}</strong>
              </span>
            </div>

            <button
              type="button"
              className="atlas-diff-banner__exit"
              onClick={onClearDiff}
              aria-label="Exit comparison mode"
            >
              <X size={12} strokeWidth={1.6} aria-hidden="true" />
              <span>Exit</span>
            </button>
          </div>

          {(sharedWishlistCities.length > 0 || sharedWishlistCountries.length > 0) && (
            <div className="atlas-diff-banner__shared">
              <span className="atlas-diff-banner__shared-label">Shared wishlist:</span>
              {sharedWishlistCities.slice(0, 4).map((city) => (
                <button
                  key={city.id}
                  type="button"
                  className="atlas-diff-banner__pick"
                  onClick={() => onFocusTarget({ type: 'city', coords: city.coords, zoom: 5 })}
                >
                  <MapPin size={10} strokeWidth={1.6} aria-hidden="true" />
                  <span>{city.name}</span>
                </button>
              ))}
              {sharedWishlistCities.length === 0 &&
                sharedWishlistCountries.slice(0, 3).map((co) => (
                  <button
                    key={co.id}
                    type="button"
                    className="atlas-diff-banner__pick"
                    onClick={() => onFocusTarget({ type: 'country', id: co.id })}
                  >
                    <MapPin size={10} strokeWidth={1.6} aria-hidden="true" />
                    <span>{co.name}</span>
                  </button>
                ))}
            </div>
          )}
        </div>
      )}

      {open && (
        <aside
          className="atlas-workbench"
          role="dialog"
          aria-modal="false"
          aria-label="Your atlas"
        >
          {/* Unified 4-Tab Bar */}
          <div className="atlas-wb-header">
            <div className="atlas-wb-tabs" role="tablist" aria-label="Workbench sections">
              {WORKBENCH_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`atlas-wb-tab ${active ? 'atlas-wb-tab--active' : ''}`}
                    onClick={() => onChangeTab(tab.id)}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="atlas-icon-btn atlas-icon-btn--xs"
              onClick={onClose}
              title="Close panel (Esc)"
              aria-label="Close panel"
            >
              <X size={15} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          <div className="atlas-wb-body">
            {/* ==================== TAB 1: EXPLORE ==================== */}
            {activeTab === 'explore' && (
              <div className="atlas-wb-pane">
                {!selectedCityObj && !selectedCountry && (
                <section className="atlas-wb-home-bar">
                  {activeHomeCity && !homePickerOpen ? (
                    <div className="atlas-wb-home-current">
                      <div className="atlas-wb-home-current__info">
                        <Home size={13} strokeWidth={1.6} className="atlas-wb-home-icon" aria-hidden="true" />
                        <div>
                          <span className="atlas-wb-home-label">Home</span>
                          <span className="atlas-wb-home-name">
                            {activeHomeCity.name}
                            {atlas.byId[activeHomeCity.countryId]
                              ? `, ${atlas.byId[activeHomeCity.countryId].iso2}`
                              : ''}
                          </span>
                        </div>
                      </div>
                      <div className="atlas-wb-home-actions">
                        <button
                          type="button"
                          className="atlas-btn atlas-btn--sm"
                          onClick={() =>
                            onFocusTarget({ type: 'city', coords: activeHomeCity.coords, zoom: 4.5 })
                          }
                        >
                          Fly
                        </button>
                        <button
                          type="button"
                          className="atlas-btn atlas-btn--sm"
                          onClick={() => {
                            setHomePickerOpen(true);
                            setHomeQuery('');
                          }}
                        >
                          Change
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="atlas-wb-home-picker">
                      <div className="atlas-wb-home-picker__head">
                        <span className="atlas-wb-home-label">
                          <Home size={11} strokeWidth={1.6} aria-hidden="true" />
                          <span>{activeHomeCity ? 'Change home city' : 'Set your home city'}</span>
                        </span>
                        {activeHomeCity && (
                          <button
                            type="button"
                            className="atlas-link-btn"
                            onClick={() => setHomePickerOpen(false)}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                      <div className="atlas-wb-search-row">
                        <Search size={12} strokeWidth={1.5} aria-hidden="true" />
                        <input
                          type="text"
                          className="atlas-input"
                          value={homeQuery}
                          onChange={(e) => setHomeQuery(e.target.value)}
                          placeholder="Search Madrid, Tokyo, New York…"
                          aria-label="Search home city"
                        />
                      </div>
                      <div className="atlas-wb-home-list">
                        {homePickerResults.map((c) => {
                          const co = atlas.byId[c.countryId];
                          return (
                            <button
                              key={c.id}
                              type="button"
                              className={`atlas-wb-home-opt ${
                                homeCityId === c.id ? 'atlas-wb-home-opt--active' : ''
                              }`}
                              onClick={() => {
                                onSetHomeCity(c);
                                setHomePickerOpen(false);
                                setHomeQuery('');
                              }}
                            >
                              <span>{c.name}</span>
                              <span className="atlas-wb-home-opt__meta">{co?.name ?? ''}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
                )}

                {/* CITY INSPECTOR */}
                {selectedCityObj ? (
                  <section className="atlas-wb-city-inspector">
                    {selectedCountry && (
                      <button
                        type="button"
                        className="atlas-wb-back-btn"
                        onClick={() => onSelectCountry(selectedCountry.id)}
                      >
                        <ArrowLeft size={12} strokeWidth={1.6} aria-hidden="true" />
                        <span>Back to {selectedCountry.name}</span>
                      </button>
                    )}

                    <CityPhotoHeader
                      city={selectedCityObj}
                      photoUrlOverride={editPhotoUrl || selectedCityPin?.photoUrl}
                    />

                    <div className="atlas-wb-city-head">
                      <div>
                        <h2 className="atlas-wb-city-name atlas-serif">{selectedCityObj.name}</h2>
                        <div className="atlas-wb-city-sub">
                          <span>{selectedCountry?.name ?? 'Territory'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="atlas-mono">{formatCoords(selectedCityObj.coords)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="atlas-icon-btn atlas-icon-btn--xs"
                        onClick={() =>
                          onFocusTarget({ type: 'city', coords: selectedCityObj.coords, zoom: 6 })
                        }
                        title="Center on city"
                        aria-label="Center map on city"
                      >
                        <Crosshair size={13} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </div>

                    {selectedCityDistKm !== null && activeHomeCity && (
                      <div className="atlas-wb-dist-pill atlas-mono">
                        {selectedCityDistKm.toLocaleString()} km from {activeHomeCity.name}
                      </div>
                    )}

                    {/* Tier selector */}
                    <div className="atlas-wb-tier-pills" role="radiogroup" aria-label="Pin visit tier">
                      {TIER_META.map((opt) => {
                        const active = selectedCityPin?.tier === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            className={`atlas-wb-tier-btn ${active ? 'atlas-wb-tier-btn--active' : ''}`}
                            onClick={() => handleSaveCityEdits(opt.id)}
                          >
                            <span
                              className={`atlas-tier-dot atlas-tier-dot--${opt.id} atlas-tier-dot--counted`}
                              aria-hidden="true"
                            />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                      {selectedCityPin && (
                        <button
                          type="button"
                          className="atlas-wb-tier-btn atlas-wb-tier-btn--remove"
                          onClick={() => onRemovePin(selectedCityPin.id)}
                        >
                          Remove pin
                        </button>
                      )}
                    </div>

                    {/* Year + Month + Set as home */}
                    <div className="atlas-wb-field-row atlas-wb-field-row--date">
                      <label className="atlas-wb-field atlas-wb-field--year">
                        <span>Year</span>
                        <input
                          type="number"
                          className="atlas-input atlas-mono"
                          min={1900}
                          max={2100}
                          value={editYear}
                          onChange={(e) => setEditYear(e.target.value)}
                          onBlur={() => selectedCityPin && handleSaveCityEdits()}
                          placeholder="2024"
                        />
                      </label>
                      <label className="atlas-wb-field atlas-wb-field--month">
                        <span>Month</span>
                        <select
                          className="atlas-select"
                          value={editMonth}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditMonth(val);
                            if (selectedCityPin) handleSaveCityEdits(undefined, undefined, val);
                          }}
                          aria-label="Visit month"
                        >
                          <option value="">—</option>
                          {MONTHS.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className={`atlas-btn atlas-btn--sm atlas-wb-set-home ${
                          isSelectedCityHome ? 'atlas-btn--primary' : ''
                        }`}
                        onClick={() => onSetHomeCity(isSelectedCityHome ? null : selectedCityObj)}
                        aria-pressed={isSelectedCityHome}
                      >
                        <Home size={12} strokeWidth={1.5} aria-hidden="true" />
                        <span>{isSelectedCityHome ? 'Home' : 'Set as home'}</span>
                      </button>
                    </div>

                    <div className="atlas-wb-field">
                      <span>Arrived by</span>
                      <div className="atlas-wb-transport-pills" role="radiogroup" aria-label="Arrival transport mode">
                        {TRANSPORT_OPTIONS.map((opt) => {
                          const active = editTransport === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className={`atlas-wb-transport-btn ${
                                active ? 'atlas-wb-transport-btn--active' : ''
                              }`}
                              onClick={() => {
                                setEditTransport(opt.id);
                                if (selectedCityPin) handleSaveCityEdits(undefined, opt.id);
                              }}
                            >
                              {opt.icon}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="atlas-wb-field">
                      <span>Note</span>
                      <input
                        type="text"
                        className="atlas-input"
                        maxLength={80}
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        onBlur={() => selectedCityPin && handleSaveCityEdits()}
                        placeholder="One line to remember it by"
                      />
                    </label>

                    <label className="atlas-wb-field">
                      <span>Photo link</span>
                      <input
                        type="url"
                        className="atlas-input atlas-mono"
                        value={editPhotoUrl}
                        onChange={(e) => setEditPhotoUrl(e.target.value)}
                        onBlur={() => selectedCityPin && handleSaveCityEdits()}
                        placeholder="Optional https:// photo URL"
                      />
                    </label>

                    <button
                      type="button"
                      className="atlas-btn atlas-btn--primary"
                      onClick={() => handleSaveCityEdits()}
                    >
                      <Check size={13} strokeWidth={1.6} aria-hidden="true" />
                      <span>{selectedCityPin ? 'Save details' : 'Pin city'}</span>
                    </button>

                    {/* Integrated Street Map (OpenStreetMap) */}
                    <div className="atlas-wb-osm">
                      <div className="atlas-wb-osm__head">
                        <span className="atlas-wb-osm__title">Street map</span>
                        <div className="atlas-wb-osm__links">
                          <a
                            href={buildGoogleMapsUrl(selectedCityObj.coords, selectedCityObj.name)}
                            target="_blank"
                            rel="noreferrer"
                            className="atlas-wb-ext-link"
                          >
                            <span>Google</span>
                            <ExternalLink size={10} strokeWidth={1.5} aria-hidden="true" />
                          </a>
                          <a
                            href={buildOsmLinkUrl(selectedCityObj.coords)}
                            target="_blank"
                            rel="noreferrer"
                            className="atlas-wb-ext-link"
                          >
                            <span>OSM</span>
                            <ExternalLink size={10} strokeWidth={1.5} aria-hidden="true" />
                          </a>
                        </div>
                      </div>
                      <div className="atlas-wb-osm__frame">
                        <iframe
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          title={`OpenStreetMap of ${selectedCityObj.name}`}
                          src={buildOsmEmbedUrl(selectedCityObj.coords, 0.14)}
                          className="atlas-wb-osm__iframe"
                        />
                      </div>
                    </div>
                  </section>
                ) : selectedCountry ? (
                  /* COUNTRY CITY PICKER */
                  <section className="atlas-wb-country">
                    <button type="button" className="atlas-wb-back-btn" onClick={onClearSelection}>
                      <ArrowLeft size={12} strokeWidth={1.6} aria-hidden="true" />
                      <span>All places</span>
                    </button>
                    <div className="atlas-wb-country__head">
                      <div>
                        <div className="atlas-wb-country__eyebrow">
                          <span className="atlas-wb-iso atlas-mono">{selectedCountry.iso2}</span>
                          <span>{selectedCountry.continent}</span>
                          <span className="atlas-wb-tag">
                            {selectedCountry.isUN193 ? 'UN 193' : 'Territory'}
                          </span>
                        </div>
                        <h2 className="atlas-wb-country__name atlas-serif">{selectedCountry.name}</h2>
                        <div className="atlas-wb-country__sub">
                          Capital: {selectedCountry.capital}
                          {derivedCountryVisits[selectedCountry.id] && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="atlas-wb-country__status">
                                {TIER_META.find((t) => t.id === derivedCountryVisits[selectedCountry.id].tier)?.label}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="atlas-wb-country__btns">
                        <button
                          type="button"
                          className="atlas-btn atlas-btn--sm"
                          onClick={() => onFocusTarget({ type: 'country', id: selectedCountry.id })}
                        >
                          Zoom
                        </button>
                      </div>
                    </div>

                    <div className="atlas-wb-search-row">
                      <Search size={12} strokeWidth={1.5} aria-hidden="true" />
                      <input
                        type="text"
                        className="atlas-input"
                        value={countryCityFilter}
                        onChange={(e) => setCountryCityFilter(e.target.value)}
                        placeholder={`Filter cities in ${selectedCountry.name}…`}
                        aria-label="Filter cities in country"
                      />
                    </div>

                    <div className="atlas-wb-city-list">
                      {countryCitiesList.length === 0 ? (
                        <p className="atlas-dossier-empty">No city by that name. Add it by hand below.</p>
                      ) : (
                        shownCities.map((entry) => {
                          if (entry.kind === 'custom') {
                            return (
                              <div key={entry.pin.id} className="atlas-wb-city-row atlas-wb-city-row--pinned">
                                <button
                                  type="button"
                                  className="atlas-wb-city-row__main"
                                  onClick={() => onSelectCity(entry.pin)}
                                >
                                  <span
                                    className={`atlas-tier-dot atlas-tier-dot--${entry.pin.tier} atlas-tier-dot--counted`}
                                    aria-hidden="true"
                                  />
                                  <span className="atlas-wb-city-row__name">{entry.pin.name}</span>
                                  <span className="atlas-wb-city-row__badge">Custom</span>
                                </button>
                                <button
                                  type="button"
                                  className="atlas-btn atlas-btn--sm atlas-wb-city-row__act"
                                  onClick={() => onRemovePin(entry.pin.id)}
                                >
                                  Remove
                                </button>
                              </div>
                            );
                          }

                          const { city, pin } = entry;
                          return (
                            <div
                              key={city.id}
                              className={`atlas-wb-city-row ${pin ? 'atlas-wb-city-row--pinned' : ''}`}
                            >
                              <button
                                type="button"
                                className="atlas-wb-city-row__main"
                                onClick={() => onSelectCity(pin ?? city)}
                              >
                                <span
                                  className={`atlas-tier-dot ${
                                    pin ? `atlas-tier-dot--${pin.tier} atlas-tier-dot--counted` : 'atlas-tier-dot--none'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="atlas-wb-city-row__name">{city.name}</span>
                                {city.isCapital && <span className="atlas-wb-city-row__badge">Capital</span>}
                                {homeCityId === city.id && <span className="atlas-wb-city-row__badge">Home</span>}
                              </button>
                              <button
                                type="button"
                                className={`atlas-btn atlas-btn--sm atlas-wb-city-row__act ${
                                  pin ? 'atlas-wb-city-row__act--remove' : ''
                                }`}
                                onClick={() => {
                                  if (pin && activeTool === 'erase') {
                                    onRemovePin(pin.id);
                                  } else if (pin && pin.tier === activeTool) {
                                    onRemovePin(pin.id);
                                  } else {
                                    onPinCity(city, activeTool === 'erase' ? undefined : activeTool);
                                  }
                                }}
                              >
                                {pin && (activeTool === 'erase' || pin.tier === activeTool) ? 'Remove' : pin ? 'Update' : 'Pin'}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                    {countryCitiesList.length > shownCities.length && (
                      <button type="button" className="atlas-link-btn" onClick={() => setShowAllCities(true)}>
                        Show all {countryCitiesList.length} cities
                      </button>
                    )}

                    {/* Somewhere not listed */}
                    <form className="atlas-wb-custom-pin" onSubmit={handleDropCustomSubmit}>
                      <div className="atlas-dossier-section__head">
                        <h3 className="atlas-dossier-section__title">Somewhere not listed</h3>
                        <span className="atlas-dossier-section__meta atlas-mono">
                          {clickedCoords ? 'Where you clicked' : 'Middle of the country'}
                        </span>
                      </div>
                      <input
                        type="text"
                        className="atlas-input"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder="Town, island or landmark"
                        maxLength={48}
                        required
                      />
                      <div className="atlas-wb-coord-row">
                        <input
                          type="number"
                          step="0.01"
                          className="atlas-input atlas-mono"
                          value={customLat}
                          onChange={(e) => setCustomLat(e.target.value)}
                          placeholder="Lat"
                          aria-label="Custom pin latitude"
                        />
                        <input
                          type="number"
                          step="0.01"
                          className="atlas-input atlas-mono"
                          value={customLon}
                          onChange={(e) => setCustomLon(e.target.value)}
                          placeholder="Lon"
                          aria-label="Custom pin longitude"
                        />
                        <button type="submit" className="atlas-btn atlas-btn--primary atlas-btn--sm">
                          <Plus size={12} strokeWidth={1.6} aria-hidden="true" />
                          <span>Add pin</span>
                        </button>
                      </div>
                    </form>
                  </section>
                ) : (
                  hasAnyPins ? (
                    <PlacesJournal
                      atlas={atlas}
                      pins={pins}
                      onOpen={(pin) => {
                        onSelectCity(pin);
                        onFocusTarget({ type: 'city', coords: pin.coords, zoom: 5 });
                      }}
                    />
                  ) : (
                    <div className="atlas-wb-empty-explore">
                      <p>Your places will be listed here. Pick a country on the map to see its cities, then pin the ones you know.</p>
                    </div>
                  )
                )}

                {!selectedCityObj && !selectedCountry && (
                <section className="atlas-dossier-section">
                  <div className="atlas-dossier-section__head">
                    <h3 className="atlas-dossier-section__title">Jump to a region</h3>
                  </div>
                  <div className="atlas-wb-insets-grid">
                    {INSET_REGIONS.map((region) => {
                      const isActive = activeInsetId === region.id;
                      return (
                        <div key={region.id} className={`atlas-wb-inset-card ${isActive ? 'atlas-wb-inset-card--active' : ''}`}>
                          <button
                            type="button"
                            className="atlas-wb-inset-card__zoom"
                            onClick={() => onFocusTarget({ type: 'bounds', bounds: region.bounds })}
                            title={`Fly main map to ${region.label}`}
                          >
                            {region.shortLabel}
                          </button>
                          <button
                            type="button"
                            className={`atlas-wb-inset-card__toggle ${isActive ? 'atlas-wb-inset-card__toggle--on' : ''}`}
                            onClick={() => onSelectInset(isActive ? null : region.id)}
                            title={isActive ? `Close ${region.shortLabel} inset` : `Open ${region.shortLabel} inset box`}
                            aria-pressed={isActive}
                          >
                            {isActive ? 'Close inset' : 'Inset'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
                )}
              </div>
            )}

            {/* ==================== TAB 2: STATS ==================== */}
            {activeTab === 'stats' && (
              <div className="atlas-wb-pane">
                <div className="atlas-segmented atlas-wb-subtabs" role="tablist" aria-label="Statistics sections">
                  {STATS_SUBTABS.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      role="tab"
                      aria-selected={statsSubTab === sub.id}
                      className={`atlas-segmented__btn ${
                        statsSubTab === sub.id ? 'atlas-segmented__btn--active' : ''
                      }`}
                      onClick={() => onChangeStatsSubTab(sub.id)}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>

                {statsSubTab === 'overview' && (
                  <>
                    <div className="atlas-wb-hero-metrics">
                      <div className="atlas-wb-hero-card">
                        <span className="atlas-wb-hero-card__val atlas-serif">{stats.countedCitiesCount}</span>
                        <span className="atlas-wb-hero-card__label">Cities</span>
                      </div>
                      <div className="atlas-wb-hero-card">
                        <span className="atlas-wb-hero-card__val atlas-serif">
                          {stats.countedVisited}
                          <small>/{stats.totalInStandard}</small>
                        </span>
                        <span className="atlas-wb-hero-card__label">Countries</span>
                      </div>
                      <div className="atlas-wb-hero-card">
                        <span className="atlas-wb-hero-card__val atlas-serif">
                          {stats.pctHabitableLand.toFixed(1)}%
                        </span>
                        <span className="atlas-wb-hero-card__label">Land</span>
                      </div>
                    </div>

                    <TravelRecord atlas={atlas} pins={pins} rules={rules} legs={journeyLegs} />

                    <section className="atlas-dossier-section">
                      <div className="atlas-dossier-section__head">
                        <h3 className="atlas-dossier-section__title">What counts</h3>
                      </div>
                      <div className="atlas-segmented" role="group" aria-label="Counting standard">
                        <button
                          type="button"
                          className={`atlas-segmented__btn ${rules.standard === 'un193' ? 'atlas-segmented__btn--active' : ''}`}
                          onClick={() => onUpdateRules({ standard: 'un193' })}
                        >
                          UN 193
                        </button>
                        <button
                          type="button"
                          className={`atlas-segmented__btn ${rules.standard === 'all' ? 'atlas-segmented__btn--active' : ''}`}
                          onClick={() => onUpdateRules({ standard: 'all' })}
                        >
                          All territories
                        </button>
                      </div>
                      <div className="atlas-rule-toggles">
                        <button
                          type="button"
                          className={`atlas-toggle-pill ${rules.includeTransits ? 'atlas-toggle-pill--active' : ''}`}
                          onClick={() => onUpdateRules({ includeTransits: !rules.includeTransits })}
                          aria-pressed={rules.includeTransits}
                        >
                          <span className="atlas-toggle-pill__dot" aria-hidden="true" />
                          <span>Count transits</span>
                        </button>
                        <button
                          type="button"
                          className={`atlas-toggle-pill ${rules.includeMicrostates ? 'atlas-toggle-pill--active' : ''}`}
                          onClick={() => onUpdateRules({ includeMicrostates: !rules.includeMicrostates })}
                          aria-pressed={rules.includeMicrostates}
                        >
                          <span className="atlas-toggle-pill__dot" aria-hidden="true" />
                          <span>Count microstates</span>
                        </button>
                      </div>
                    </section>

                    <section className="atlas-dossier-section">
                      <div className="atlas-dossier-section__head">
                        <h3 className="atlas-dossier-section__title">Land area</h3>
                        <span className="atlas-dossier-section__meta atlas-mono">
                          {formatAreaMillions(stats.totalAreaKm2)}
                        </span>
                      </div>
                      <div className="atlas-progress-bar atlas-progress-bar--thick">
                        <div
                          className="atlas-progress-bar__fill"
                          style={{ width: `${Math.min(100, stats.pctHabitableLand)}%` }}
                        />
                      </div>
                      <p className="atlas-dossier-note">
                        Real surface area. To see countries at their true relative size, switch the map to Equal Earth.
                      </p>
                    </section>

                    <section className="atlas-dossier-section">
                      <div className="atlas-dossier-section__head">
                        <h3 className="atlas-dossier-section__title">Kinds of visit</h3>
                        <div className="atlas-wb-mini-switch">
                          <button
                            type="button"
                            className={`atlas-wb-mini-btn ${tierViewMode === 'cities' ? 'atlas-wb-mini-btn--active' : ''}`}
                            onClick={() => setTierViewMode('cities')}
                          >
                            Cities
                          </button>
                          <button
                            type="button"
                            className={`atlas-wb-mini-btn ${tierViewMode === 'countries' ? 'atlas-wb-mini-btn--active' : ''}`}
                            onClick={() => setTierViewMode('countries')}
                          >
                            Countries
                          </button>
                        </div>
                      </div>

                      {(() => {
                        const source = tierViewMode === 'cities' ? stats.citiesByTier : stats.byTier;
                        const total = tierViewMode === 'cities' ? totalTierCities : totalTierCountries;
                        return (
                          <>
                            <div className="atlas-stacked-bar" aria-hidden="true">
                              {total === 0 ? (
                                <div className="atlas-stacked-bar__empty" />
                              ) : (
                                TIER_META.map((t) => {
                                  const v = source[t.id];
                                  if (!v) return null;
                                  return (
                                    <div
                                      key={t.id}
                                      className={`atlas-stacked-bar__seg atlas-stacked-bar__seg--${t.id}`}
                                      style={{ width: `${(v / total) * 100}%` }}
                                    />
                                  );
                                })
                              )}
                            </div>
                            <div className="atlas-tier-grid">
                              {TIER_META.map((t) => (
                                <div key={t.id} className="atlas-tier-stat">
                                  <span
                                    className={`atlas-tier-dot atlas-tier-dot--${t.id} atlas-tier-dot--counted`}
                                    aria-hidden="true"
                                  />
                                  <span className="atlas-tier-stat__label">{t.label}</span>
                                  <span className="atlas-tier-stat__val atlas-mono">
                                    {source[t.id]}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </>
                        );
                      })()}
                    </section>
                  </>
                )}

                {statsSubTab === 'regions' && (
                  <>
                    <section className="atlas-dossier-section">
                      <div className="atlas-dossier-section__head">
                        <h3 className="atlas-dossier-section__title">By continent</h3>
                        <span className="atlas-dossier-section__meta atlas-mono">
                          {visiblePinCount} shown
                        </span>
                      </div>
                      <div className="atlas-continents">
                        {stats.byContinent.map((c) => (
                          <div key={c.continent} className="atlas-continent-row">
                            <div className="atlas-continent-row__top">
                              <span className="atlas-continent-row__name">{c.continent}</span>
                              <span className="atlas-continent-row__vals atlas-mono">
                                {c.visited}/{c.total}
                                <span className="atlas-continent-row__pct"> ({Math.round(c.pct)}%)</span>
                              </span>
                            </div>
                            <div className="atlas-progress-bar">
                              <div
                                className="atlas-progress-bar__fill"
                                style={{ width: `${Math.min(100, c.pct)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    <div className="atlas-pair-metrics">
                      <div className="atlas-pair-metric">
                        <span className="atlas-pair-metric__val atlas-serif">{stats.landlockedCount}</span>
                        <span className="atlas-pair-metric__label">Landlocked</span>
                      </div>
                      <div className="atlas-pair-metric">
                        <span className="atlas-pair-metric__val atlas-serif">{stats.islandCount}</span>
                        <span className="atlas-pair-metric__label">Island nations</span>
                      </div>
                    </div>

                    <section className="atlas-dossier-section">
                      <div className="atlas-dossier-section__head">
                        <h3 className="atlas-dossier-section__title">Unvisited, next to places you know</h3>
                        <span className="atlas-dossier-section__meta atlas-mono">
                          {stats.missingEnclaves.length}
                        </span>
                      </div>
                      {stats.missingEnclaves.length === 0 ? (
                        <p className="atlas-dossier-empty">
                          Visit two neighbours of the same country and it will show up here.
                        </p>
                      ) : (
                        <ul className="atlas-enclave-list">
                          {stats.missingEnclaves.slice(0, 14).map((enclave) => (
                            <li key={enclave.countryId} className="atlas-enclave-item">
                              <button
                                type="button"
                                className="atlas-enclave-item__fly"
                                onClick={() => {
                                  onSelectCountry(enclave.countryId);
                                  onChangeTab('explore');
                                  onFocusTarget({ type: 'country', id: enclave.countryId });
                                }}
                              >
                                <MapPin size={12} strokeWidth={1.5} aria-hidden="true" />
                                <span className="atlas-enclave-item__name">{enclave.name}</span>
                                <span className="atlas-enclave-item__ratio atlas-mono">
                                  {enclave.visitedNeighborCount}/{enclave.totalNeighborCount} borders
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </>
                )}

                {statsSubTab === 'extremes' && (
                  <>
                    <section className="atlas-dossier-section">
                      <div className="atlas-dossier-section__head">
                        <h3 className="atlas-dossier-section__title">Furthest points</h3>
                      </div>
                      <div className="atlas-extremes-grid">
                        {(
                          [
                            { key: 'north', label: 'North', entry: stats.extremes.north, fmt: (v: number) => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? 'N' : 'S'}` },
                            { key: 'south', label: 'South', entry: stats.extremes.south, fmt: (v: number) => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? 'N' : 'S'}` },
                            { key: 'east', label: 'East', entry: stats.extremes.east, fmt: (v: number) => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? 'E' : 'W'}` },
                            { key: 'west', label: 'West', entry: stats.extremes.west, fmt: (v: number) => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? 'E' : 'W'}` },
                          ] as const
                        ).map(({ key, label, entry, fmt }) => (
                          <button
                            key={key}
                            type="button"
                            className="atlas-extreme-card"
                            disabled={!entry}
                            onClick={() =>
                              entry && onFocusTarget({ type: 'city', coords: entry.coords, zoom: 5 })
                            }
                          >
                            <span className="atlas-extreme-card__dir">{label}</span>
                            <span className="atlas-extreme-card__name">{entry ? entry.name : '—'}</span>
                            <span className="atlas-extreme-card__coord atlas-mono">
                              {entry ? fmt(entry.value) : '—'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>

                    <section className="atlas-dossier-section">
                      <div className="atlas-dossier-section__head">
                        <h3 className="atlas-dossier-section__title">Distance from home</h3>
                      </div>
                      {!activeHomeCity ? (
                        <p className="atlas-dossier-empty">
                          Set a home city under Places to measure distances.
                        </p>
                      ) : (
                        <div className="atlas-pair-metrics">
                          <button
                            type="button"
                            className="atlas-pair-metric atlas-pair-metric--btn"
                            disabled={!stats.farthestFromHome}
                            onClick={() =>
                              stats.farthestFromHome &&
                              onFocusTarget({
                                type: 'city',
                                coords: stats.farthestFromHome.coords,
                                zoom: 5,
                              })
                            }
                          >
                            <span className="atlas-pair-metric__val atlas-serif">
                              {stats.farthestFromHome
                                ? `${stats.farthestFromHome.distanceKm.toLocaleString()}`
                                : '—'}
                            </span>
                            <span className="atlas-pair-metric__label">
                              {stats.farthestFromHome
                                ? `Farthest: ${stats.farthestFromHome.cityName} (km)`
                                : 'Farthest City (km)'}
                            </span>
                          </button>
                          <div className="atlas-pair-metric">
                            <span className="atlas-pair-metric__val atlas-serif">
                              {stats.totalHomeArcKm.toLocaleString()}
                            </span>
                            <span className="atlas-pair-metric__label">All distances added up (km)</span>
                          </div>
                        </div>
                      )}
                    </section>

                    <section className="atlas-dossier-section">
                      <div className="atlas-coverage-row">
                        <span className="atlas-coverage-row__label">Hemispheres</span>
                        <div className="atlas-hemi-badges">
                          {(['north', 'south', 'east', 'west'] as const).map((h) => (
                            <span
                              key={h}
                              className={`atlas-hemi-badge ${stats.hemispheres[h] ? 'atlas-hemi-badge--on' : ''}`}
                            >
                              {h[0].toUpperCase()}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="atlas-coverage-row">
                        <span className="atlas-coverage-row__label">Time zones</span>
                        <span className="atlas-mono atlas-coverage-row__val">{stats.timeZones.length} / 27</span>
                      </div>
                      <div className="atlas-tz-bar" aria-label="Visited UTC offset span">
                        {tzSlots.map((tz) => (
                          <span
                            key={tz}
                            className={`atlas-tz-bar__cell ${tzSet.has(tz) ? 'atlas-tz-bar__cell--on' : ''}`}
                            title={`UTC${tz >= 0 ? `+${tz}` : tz}`}
                          />
                        ))}
                      </div>
                      <div className="atlas-tz-labels atlas-mono">
                        <span>−12</span>
                        <span>0</span>
                        <span>+14</span>
                      </div>
                    </section>

                    <section className="atlas-dossier-section">
                      <div className="atlas-dossier-section__head">
                        <h3 className="atlas-dossier-section__title">
                          <Compass size={13} strokeWidth={1.5} aria-hidden="true" />
                          <span>Opposite side of the Earth</span>
                        </h3>
                        <button
                          type="button"
                          className={`atlas-toggle-pill atlas-toggle-pill--sm ${
                            showAntipode ? 'atlas-toggle-pill--active' : ''
                          }`}
                          onClick={onToggleAntipode}
                          disabled={!activeHomeCity}
                          aria-pressed={showAntipode}
                        >
                          <Crosshair size={11} strokeWidth={1.5} aria-hidden="true" />
                          <span>{showAntipode ? 'Hide' : 'Show'}</span>
                        </button>
                      </div>
                      {stats.antipode ? (
                        <div className="atlas-antipode-readout">
                          <div className="atlas-antipode-readout__coords atlas-mono">
                            {formatCoords(stats.antipode.coords)}
                          </div>
                          {stats.antipode.isLand && stats.antipode.targetCountryId ? (
                            <button
                              type="button"
                              className="atlas-antipode-readout__target"
                              onClick={() =>
                                onFocusTarget({
                                  type: 'city',
                                  coords: stats.antipode!.coords,
                                  zoom: 4,
                                })
                              }
                            >
                              <span>
                                Opposite {stats.antipode.homeCityName || stats.antipode.homeName}:{' '}
                                <strong>{stats.antipode.targetName}</strong>
                              </span>
                              {stats.antipode.isVisited && (
                                <span className="atlas-mini-badge atlas-mini-badge--ok">Visited</span>
                              )}
                            </button>
                          ) : (
                            <div className="atlas-antipode-readout__ocean">
                              Open ocean opposite {stats.antipode.homeCityName || stats.antipode.homeName}
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="atlas-dossier-empty">Set a home city under Places to find the spot directly opposite.</p>
                      )}
                    </section>
                  </>
                )}
              </div>
            )}

            {/* ==================== TAB 3: COMPARE ==================== */}
            {activeTab === 'compare' && (
              <div className="atlas-wb-pane">
                <p className="atlas-dossier-note">
                  See where your map and a friend’s overlap. Swap share links; no accounts needed.
                </p>

                <div className="atlas-modal__block">
                  <label className="atlas-modal__label" htmlFor="atlas-wb-share-url">
                    1. Send them your link
                  </label>
                  <div className="atlas-copy-row">
                    <input
                      id="atlas-wb-share-url"
                      type="text"
                      readOnly
                      className="atlas-input atlas-mono"
                      value={shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <button type="button" className="atlas-btn atlas-btn--primary" onClick={handleCopyMine}>
                      {copiedMine ? (
                        <Check size={13} strokeWidth={1.6} aria-hidden="true" />
                      ) : (
                        <Link2 size={13} strokeWidth={1.5} aria-hidden="true" />
                      )}
                      <span>{copiedMine ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <form className="atlas-modal__block" onSubmit={handleCompareSubmit}>
                  <label className="atlas-modal__label" htmlFor="atlas-wb-partner-label">
                    2. Paste theirs
                  </label>
                  <input
                    id="atlas-wb-partner-label"
                    type="text"
                    className="atlas-input"
                    value={partnerNameInput}
                    onChange={(e) => setPartnerNameInput(e.target.value)}
                    placeholder="Their name (optional)"
                    maxLength={32}
                  />
                  <textarea
                    className="atlas-textarea atlas-mono"
                    rows={3}
                    value={partnerInput}
                    onChange={(e) => {
                      setPartnerInput(e.target.value);
                      if (compareError) setCompareError(null);
                    }}
                    placeholder="Paste their share link or backup file text"
                  />
                  {compareError && (
                    <p className="atlas-inline-feedback atlas-inline-feedback--err" role="alert">
                      {compareError}
                    </p>
                  )}
                  <div className="atlas-modal__actions">
                    <button type="submit" className="atlas-btn atlas-btn--primary">
                      <GitCompareArrows size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Compare maps</span>
                    </button>
                    <button type="button" className="atlas-btn" onClick={onLoadDemoPartner}>
                      <Sparkles size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Try an example</span>
                    </button>
                  </div>
                </form>

                {isDiffActive && diff && (
                  <div className="atlas-modal__active-diff">
                    <div className="atlas-modal__active-head">
                      <span>Active: vs {partnerLabel || 'Partner'}</span>
                      <button type="button" className="atlas-btn atlas-btn--sm" onClick={onClearDiff}>
                        Stop comparing
                      </button>
                    </div>

                    <div className="atlas-wb-compare-subtitle">Countries ({rules.standard === 'un193' ? 'UN 193' : 'All'})</div>
                    <div className="atlas-diff-summary-grid">
                      <div className="atlas-diff-summary-cell">
                        <span className="atlas-diff-swatch atlas-diff-swatch--both" aria-hidden="true" />
                        <span>Both</span>
                        <strong className="atlas-mono">{diff.bothCountries.length}</strong>
                      </div>
                      <div className="atlas-diff-summary-cell">
                        <span className="atlas-diff-swatch atlas-diff-swatch--me" aria-hidden="true" />
                        <span>Only me</span>
                        <strong className="atlas-mono">{diff.onlyMeCountries.length}</strong>
                      </div>
                      <div className="atlas-diff-summary-cell">
                        <span className="atlas-diff-swatch atlas-diff-swatch--them" aria-hidden="true" />
                        <span>Only them</span>
                        <strong className="atlas-mono">{diff.onlyThemCountries.length}</strong>
                      </div>
                      <div className="atlas-diff-summary-cell">
                        <span className="atlas-diff-swatch atlas-diff-swatch--neither" aria-hidden="true" />
                        <span>Neither</span>
                        <strong className="atlas-mono">{diff.neitherCountries.length}</strong>
                      </div>
                    </div>

                    <div className="atlas-wb-compare-subtitle">Cities</div>
                    <div className="atlas-diff-summary-grid atlas-diff-summary-grid--3">
                      <div className="atlas-diff-summary-cell">
                        <span className="atlas-diff-swatch atlas-diff-swatch--both" aria-hidden="true" />
                        <span>Both</span>
                        <strong className="atlas-mono">{diff.bothCityIds.length}</strong>
                      </div>
                      <div className="atlas-diff-summary-cell">
                        <span className="atlas-diff-swatch atlas-diff-swatch--me" aria-hidden="true" />
                        <span>Me</span>
                        <strong className="atlas-mono">{diff.onlyMeCityIds.length}</strong>
                      </div>
                      <div className="atlas-diff-summary-cell">
                        <span className="atlas-diff-swatch atlas-diff-swatch--them" aria-hidden="true" />
                        <span>Them</span>
                        <strong className="atlas-mono">{diff.onlyThemCityIds.length}</strong>
                      </div>
                    </div>

                    {(sharedWishlistCities.length > 0 || sharedWishlistCountries.length > 0) && (
                      <div className="atlas-modal__shared-list">
                        <span className="atlas-modal__sublabel">Shared wishlist</span>
                        <div className="atlas-modal__chips">
                          {sharedWishlistCities.map((city) => (
                            <button
                              key={city.id}
                              type="button"
                              className="atlas-modal__chip"
                              onClick={() => onFocusTarget({ type: 'city', coords: city.coords, zoom: 5 })}
                            >
                              {city.name}
                            </button>
                          ))}
                          {sharedWishlistCities.length === 0 &&
                            sharedWishlistCountries.map((co) => (
                              <button
                                key={co.id}
                                type="button"
                                className="atlas-modal__chip"
                                onClick={() => onFocusTarget({ type: 'country', id: co.id })}
                              >
                                {co.name}
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ==================== TAB 4: ATLAS ==================== */}
            {activeTab === 'atlas' && (
              <div className="atlas-wb-pane">
                <section className="atlas-dossier-section">
                  <div className="atlas-dossier-section__head">
                    <h3 className="atlas-dossier-section__title">On the map</h3>
                  </div>
                  <div className="atlas-wb-display-toggles">
                    <button
                      type="button"
                      className={`atlas-toggle-pill ${displayOptions.showHomeArcs ? 'atlas-toggle-pill--active' : ''}`}
                      onClick={() => onUpdateDisplayOptions({ showHomeArcs: !displayOptions.showHomeArcs })}
                      aria-pressed={displayOptions.showHomeArcs}
                    >
                      <span className="atlas-toggle-pill__dot" aria-hidden="true" />
                      <span>Lines from home to each city</span>
                    </button>
                    <button
                      type="button"
                      className={`atlas-toggle-pill ${displayOptions.showCountryTint ? 'atlas-toggle-pill--active' : ''}`}
                      onClick={() =>
                        onUpdateDisplayOptions({ showCountryTint: !displayOptions.showCountryTint })
                      }
                      aria-pressed={displayOptions.showCountryTint}
                    >
                      <span className="atlas-toggle-pill__dot" aria-hidden="true" />
                      <span>Fill in countries I have visited</span>
                    </button>
                    <button
                      type="button"
                      className={`atlas-toggle-pill ${displayOptions.showCityLabels ? 'atlas-toggle-pill--active' : ''}`}
                      onClick={() =>
                        onUpdateDisplayOptions({ showCityLabels: !displayOptions.showCityLabels })
                      }
                      aria-pressed={displayOptions.showCityLabels}
                    >
                      <span className="atlas-toggle-pill__dot" aria-hidden="true" />
                      <span>City names at every zoom</span>
                    </button>
                  </div>
                </section>

                <section className="atlas-dossier-section">
                  <div className="atlas-dossier-section__head">
                    <h3 className="atlas-dossier-section__title">Inset map</h3>
                  </div>
                  <select
                    className="atlas-select"
                    value={activeInsetId ?? ''}
                    onChange={(e) =>
                      onSelectInset((e.target.value || null) as typeof activeInsetId)
                    }
                    aria-label="Choose active zoom inset region"
                  >
                    <option value="">None</option>
                    {INSET_REGIONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </section>

                <section className="atlas-dossier-section atlas-dossier-section--actions">
                  <div className="atlas-dossier-section__head">
                    <h3 className="atlas-dossier-section__title">Save and share</h3>
                  </div>

                  <div className="atlas-action-grid">
                    <button type="button" className="atlas-btn atlas-btn--primary" onClick={handleCopyAtlas}>
                      {copiedAtlasLink ? (
                        <Check size={13} strokeWidth={1.6} aria-hidden="true" />
                      ) : (
                        <Link2 size={13} strokeWidth={1.5} aria-hidden="true" />
                      )}
                      <span>{copiedAtlasLink ? 'Link copied' : 'Copy share link'}</span>
                    </button>

                    <button type="button" className="atlas-btn" onClick={onOpenPoster}>
                      <ImageIcon size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Make a poster</span>
                    </button>

                    <button type="button" className="atlas-btn" onClick={onExportPng}>
                      <ImageIcon size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Save view as PNG</span>
                    </button>

                    <button type="button" className="atlas-btn" onClick={onExportSvg}>
                      <FileCode2 size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Save view as SVG</span>
                    </button>

                    <button type="button" className="atlas-btn" onClick={onExportJson}>
                      <FileJson size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Save backup file</span>
                    </button>

                    <button
                      type="button"
                      className="atlas-btn"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Restore backup</span>
                    </button>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="atlas-visually-hidden"
                    onChange={handleFileChange}
                    aria-label="Choose a backup file"
                  />

                  {importFeedback && (
                    <div
                      className={`atlas-inline-feedback ${
                        importFeedback.kind === 'ok'
                          ? 'atlas-inline-feedback--ok'
                          : 'atlas-inline-feedback--err'
                      }`}
                      role="status"
                    >
                      <Download size={12} strokeWidth={1.5} aria-hidden="true" />
                      <span>{importFeedback.text}</span>
                    </div>
                  )}

                  {!hasAnyPins && (
                    <button type="button" className="atlas-btn" onClick={onLoadSample}>
                      <Sparkles size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Show an example map</span>
                    </button>
                  )}

                  {hasAnyPins && (
                    <button
                      type="button"
                      className={`atlas-btn atlas-btn--danger ${confirmClear ? 'atlas-btn--danger-confirm' : ''}`}
                      onClick={handleClearClick}
                    >
                      <Trash2 size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>{confirmClear ? 'Click again to clear all pins' : 'Clear the map'}</span>
                    </button>
                  )}
                </section>

                <section className="atlas-dossier-section atlas-shortcuts">
                  <h3 className="atlas-dossier-section__title">Keyboard</h3>
                  <dl>
                    {SHORTCUTS.map(([keys, action]) => (
                      <div key={action}>
                        <dt><kbd>{keys}</kbd></dt>
                        <dd>{action}</dd>
                      </div>
                    ))}
                  </dl>
                </section>

                <p className="atlas-dossier-note">
                  Your map is saved in this browser only. Save a backup file now and then, or before
                  switching devices. City list from{' '}
                  <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>{' '}
                  (CC BY 4.0). Outlines from Natural Earth.
                </p>
              </div>
            )}
          </div>
        </aside>
      )}
    </>
  );
};

export default WorkbenchDrawer;
