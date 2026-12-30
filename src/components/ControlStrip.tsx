import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  EyeOff,
  GitCompareArrows,
  Globe,
  Image as ImageIcon,
  Map as MapIcon,
  MapPin,
  Moon,
  PanelRightOpen,
  Redo2,
  Search,
  Sparkles,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import type {
  AtlasTheme,
  CityCatalogEntry,
  CityPin,
  ControlStripProps,
  CountryFeature,
  ProjectionId,
} from '../types/atlas';
import { CITIES_CATALOG, foldText } from '../data/citiesCatalog';

const PROJECTIONS: Array<{ id: ProjectionId; label: string; shortLabel: string }> = [
  { id: 'naturalEarth', label: 'Natural Earth', shortLabel: 'Natural' },
  { id: 'equalEarth', label: 'Equal Earth', shortLabel: 'Equal' },
  { id: 'mercator', label: 'Mercator', shortLabel: 'Mercator' },
  { id: 'orthographic', label: '3D Globe', shortLabel: 'Globe' },
];

const THEMES: Array<{ id: AtlasTheme; label: string }> = [
  { id: 'classic', label: 'Classic' },
  { id: 'blueprint', label: 'Blueprint' },
  { id: 'night', label: 'Night' },
];

type SearchResult =
  | { kind: 'city'; key: string; city: CityPin | CityCatalogEntry; pin?: CityPin; country?: CountryFeature }
  | { kind: 'country'; key: string; country: CountryFeature; pinnedCount: number };

function ThemeIcon({ theme }: { theme: AtlasTheme }) {
  if (theme === 'blueprint') return <Sparkles size={13} strokeWidth={1.5} aria-hidden="true" />;
  if (theme === 'night') return <Moon size={13} strokeWidth={1.5} aria-hidden="true" />;
  return <Sun size={13} strokeWidth={1.5} aria-hidden="true" />;
}

export const ControlStrip: React.FC<ControlStripProps> = ({
  atlas,
  pins,
  theme,
  projection,
  workbenchOpen,
  diffActive,
  zenMode,
  canUndo,
  canRedo,
  onSelectSearchCountry,
  onSelectSearchCity,
  onChangeTheme,
  onChangeProjection,
  onOpenTab,
  onToggleWorkbench,
  onToggleZenMode,
  onOpenPoster,
  onUndo,
  onRedo,
}) => {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [projOpen, setProjOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleFocusEvent = () => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener('atlas:focus-search', handleFocusEvent);
    return () => window.removeEventListener('atlas:focus-search', handleFocusEvent);
  }, []);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (stripRef.current && !stripRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
        setProjOpen(false);
        setThemeOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const pinnedCountByCountry = useMemo(() => {
    const map: Record<string, number> = {};
    for (const pin of Object.values(pins)) {
      map[pin.countryId] = (map[pin.countryId] ?? 0) + 1;
    }
    return map;
  }, [pins]);

  const searchResults = useMemo<SearchResult[]>(() => {
    const q = foldText(query.trim());
    if (!q) return [];

    const cityExact: SearchResult[] = [];
    const cityPartial: SearchResult[] = [];
    const countryExact: SearchResult[] = [];
    const countryPartial: SearchResult[] = [];
    const seenCityIds = new Set<string>();

    // Custom pins first so user-added towns are always searchable
    for (const pin of Object.values(pins)) {
      if (!pin.isCustom) continue;
      const nameLower = foldText(pin.name);
      const country = atlas.byId[pin.countryId];
      if (nameLower.startsWith(q)) {
        cityExact.push({ kind: 'city', key: `c-${pin.id}`, city: pin, pin, country });
        seenCityIds.add(pin.id);
      } else if (nameLower.includes(q)) {
        cityPartial.push({ kind: 'city', key: `c-${pin.id}`, city: pin, pin, country });
        seenCityIds.add(pin.id);
      }
    }

    // Curated cities catalog
    for (const city of CITIES_CATALOG) {
      if (seenCityIds.has(city.id)) continue;
      const nameLower = foldText(city.name);
      const country = atlas.byId[city.countryId];
      const pin = pins[city.id];
      if (nameLower.startsWith(q)) {
        cityExact.push({ kind: 'city', key: `cat-${city.id}`, city, pin, country });
      } else if (
        nameLower.includes(q) ||
        (city.region && city.region.toLowerCase().includes(q))
      ) {
        cityPartial.push({ kind: 'city', key: `cat-${city.id}`, city, pin, country });
      }
    }

    // Countries
    for (const country of atlas.countries) {
      const nameLower = foldText(country.name);
      const isoLower = country.iso2.toLowerCase();
      const pinnedCount = pinnedCountByCountry[country.id] ?? 0;
      if (isoLower === q || nameLower.startsWith(q)) {
        countryExact.push({ kind: 'country', key: `co-${country.id}`, country, pinnedCount });
      } else if (nameLower.includes(q) || country.continent.toLowerCase().includes(q)) {
        countryPartial.push({ kind: 'country', key: `co-${country.id}`, country, pinnedCount });
      }
    }

    const bySize = (a: SearchResult, b: SearchResult) => {
      const size = (r: SearchResult) =>
        r.kind === 'city' && 'populationK' in r.city ? (r.city.populationK ?? 1e6) : 1e6;
      return size(b) - size(a);
    };
    cityExact.sort(bySize);
    cityPartial.sort(bySize);

    return [
      ...cityExact.slice(0, 5),
      ...countryExact.slice(0, 4),
      ...cityPartial.slice(0, 4),
      ...countryPartial.slice(0, 3),
    ].slice(0, 9);
  }, [atlas.byId, atlas.countries, pins, pinnedCountByCountry, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleChooseResult = (item: SearchResult) => {
    if (item.kind === 'city') {
      onSelectSearchCity(item.city);
    } else {
      onSelectSearchCountry(item.country.id);
    }
    setQuery('');
    setSearchFocused(false);
    searchInputRef.current?.blur();
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setSearchFocused(false);
      setQuery('');
      searchInputRef.current?.blur();
      return;
    }
    if (searchResults.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = searchResults[activeIndex] ?? searchResults[0];
      if (chosen) handleChooseResult(chosen);
    }
  };

  const currentProjection = PROJECTIONS.find((p) => p.id === projection) ?? PROJECTIONS[0];
  const currentTheme = THEMES.find((t) => t.id === theme) ?? THEMES[0];
  const showDropdown = searchFocused && query.trim().length > 0;

  return (
    <div ref={stripRef} className="atlas-control-strip" role="toolbar" aria-label="Atlas controls">
      <div className="atlas-search">
        <div className={`atlas-search__field ${searchFocused ? 'atlas-search__field--focus' : ''}`}>
          <Search size={13} strokeWidth={1.5} className="atlas-search__icon" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="text"
            className="atlas-search__input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => {
              setSearchFocused(true);
              setProjOpen(false);
              setThemeOpen(false);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search places"
            aria-label="Search cities and countries"
            autoComplete="off"
            spellCheck={false}
          />
          {query ? (
            <button
              type="button"
              className="atlas-search__clear"
              onClick={() => {
                setQuery('');
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={12} strokeWidth={1.6} aria-hidden="true" />
            </button>
          ) : (
            <kbd className="atlas-search__kbd" aria-hidden="true">/</kbd>
          )}
        </div>

        {showDropdown && (
          <div className="atlas-search__dropdown" role="listbox" aria-label="Search results">
            {searchResults.length === 0 ? (
              <div className="atlas-search__empty">No match. Pick the country on the map to add a place by hand.</div>
            ) : (
              searchResults.map((item, idx) => {
                const isActive = idx === activeIndex;
                if (item.kind === 'city') {
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`atlas-search__option ${isActive ? 'atlas-search__option--active' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleChooseResult(item)}
                    >
                      {item.pin ? (
                        <span
                          className={`atlas-tier-dot atlas-tier-dot--${item.pin.tier} atlas-tier-dot--counted`}
                          aria-hidden="true"
                        />
                      ) : (
                        <MapPin size={11} strokeWidth={1.5} className="atlas-search__pin-icon" aria-hidden="true" />
                      )}
                      <span className="atlas-search__name">{item.city.name}</span>
                      <span className="atlas-search__meta">
                        <span className="atlas-search__continent">
                          {item.country?.name ?? 'City'}
                        </span>
                      </span>
                    </button>
                  );
                }

                return (
                  <button
                    key={item.key}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    className={`atlas-search__option ${isActive ? 'atlas-search__option--active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleChooseResult(item)}
                  >
                    <span className="atlas-search__iso atlas-mono">{item.country.iso2}</span>
                    <span className="atlas-search__name">{item.country.name}</span>
                    <span className="atlas-search__meta">
                      {item.pinnedCount > 0 && (
                        <span className="atlas-search__tag atlas-mono">{item.pinnedCount} pinned</span>
                      )}
                      {!item.country.isUN193 && (
                        <span className="atlas-search__tag">Non-UN</span>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      <div className="atlas-control-group">
        <div className="atlas-dropdown">
          <button
            type="button"
            className={`atlas-ctrl-btn ${projOpen ? 'atlas-ctrl-btn--active' : ''}`}
            onClick={() => {
              setProjOpen((v) => !v);
              setThemeOpen(false);
            }}
            aria-expanded={projOpen}
            aria-haspopup="menu"
            title="Change map projection"
          >
            {projection === 'orthographic' ? (
              <Globe size={13} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <MapIcon size={13} strokeWidth={1.5} aria-hidden="true" />
            )}
            <span className="atlas-ctrl-btn__label">{currentProjection.shortLabel}</span>
            <ChevronDown size={11} strokeWidth={1.5} aria-hidden="true" />
          </button>

          {projOpen && (
            <div className="atlas-menu" role="menu" aria-label="Map projections">
              {PROJECTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={projection === p.id}
                  className={`atlas-menu__item ${projection === p.id ? 'atlas-menu__item--active' : ''}`}
                  onClick={() => {
                    onChangeProjection(p.id);
                    setProjOpen(false);
                  }}
                >
                  <span>{p.label}</span>
                  {p.id === 'equalEarth' && <span className="atlas-menu__hint">True area</span>}
                  {p.id === 'orthographic' && <span className="atlas-menu__hint">Drag</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="atlas-dropdown">
          <button
            type="button"
            className={`atlas-ctrl-btn ${themeOpen ? 'atlas-ctrl-btn--active' : ''}`}
            onClick={() => {
              setThemeOpen((v) => !v);
              setProjOpen(false);
            }}
            aria-expanded={themeOpen}
            aria-haspopup="menu"
            title="Switch atlas theme"
          >
            <ThemeIcon theme={theme} />
            <span className="atlas-ctrl-btn__label">{currentTheme.label}</span>
            <ChevronDown size={11} strokeWidth={1.5} aria-hidden="true" />
          </button>

          {themeOpen && (
            <div className="atlas-menu" role="menu" aria-label="Atlas themes">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={theme === t.id}
                  className={`atlas-menu__item ${theme === t.id ? 'atlas-menu__item--active' : ''}`}
                  onClick={() => {
                    onChangeTheme(t.id);
                    setThemeOpen(false);
                  }}
                >
                  <ThemeIcon theme={t.id} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="atlas-ctrl-divider" aria-hidden="true" />

        <button
          type="button"
          className="atlas-ctrl-btn atlas-ctrl-btn--icon"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 size={14} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="atlas-ctrl-btn atlas-ctrl-btn--icon"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          <Redo2 size={14} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <span className="atlas-ctrl-divider" aria-hidden="true" />

        {diffActive && (
          <button
            type="button"
            className="atlas-ctrl-btn atlas-ctrl-btn--accent"
            onClick={() => onOpenTab('compare')}
            title="View active comparison"
            aria-label="Open Compare tab"
          >
            <GitCompareArrows size={13} strokeWidth={1.5} aria-hidden="true" />
            <span className="atlas-ctrl-btn__label">Compare</span>
          </button>
        )}

        <button
          type="button"
          className="atlas-ctrl-btn"
          onClick={onOpenPoster}
          title="Make a poster of your map"
          aria-label="Make a poster"
        >
          <ImageIcon size={14} strokeWidth={1.5} aria-hidden="true" />
          <span className="atlas-ctrl-btn__label">Poster</span>
        </button>

        <button
          type="button"
          className={`atlas-ctrl-btn ${workbenchOpen ? 'atlas-ctrl-btn--active' : ''}`}
          onClick={onToggleWorkbench}
          title={workbenchOpen ? 'Close panel' : 'Open your places'}
          aria-pressed={workbenchOpen}
          aria-label="My places"
        >
          <PanelRightOpen size={13} strokeWidth={1.5} aria-hidden="true" />
          <span className="atlas-ctrl-btn__label">My places</span>
        </button>

        <button
          type="button"
          className={`atlas-ctrl-btn atlas-ctrl-btn--icon ${zenMode ? 'atlas-ctrl-btn--active' : ''}`}
          onClick={onToggleZenMode}
          title="Hide interface (H)"
          aria-label="Hide interface"
          aria-pressed={zenMode}
        >
          <EyeOff size={14} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default ControlStrip;
