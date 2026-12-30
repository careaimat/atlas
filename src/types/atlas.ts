import type { Geometry, MultiLineString, MultiPolygon } from 'geojson';
import type { RefObject } from 'react';

export type VisitTier = 'lived' | 'explored' | 'short_stop' | 'transit' | 'wishlist';
export type BrushTool = VisitTier | 'erase';
export type AtlasTheme = 'classic' | 'blueprint' | 'night';
export type ProjectionId = 'naturalEarth' | 'equalEarth' | 'mercator' | 'orthographic';
export type CountingStandard = 'un193' | 'all';
export type Continent =
  | 'Africa'
  | 'Asia'
  | 'Europe'
  | 'North America'
  | 'South America'
  | 'Oceania'
  | 'Antarctica';

export type MicrostateGroupId = 'europe' | 'caribbean' | 'gulf_indian' | 'pacific';

export type InsetRegionId =
  | 'caribbean'
  | 'europe'
  | 'mediterranean'
  | 'se_asia'
  | 'gulf'
  | 'pacific'
  | 'east_asia'
  | 'ne_americas';

export type WorkbenchTab = 'explore' | 'stats' | 'compare' | 'atlas';
export type StatsSubTab = 'overview' | 'regions' | 'extremes';
export type TransportMode = 'auto' | 'flight' | 'train' | 'car' | 'ferry';
export type ResolvedTransport = 'flight' | 'train' | 'car' | 'ferry';
export type JourneySpeed = 1 | 2 | 4 | 8;

export interface CountryVisit {
  tier: VisitTier;
  year?: number;
  note?: string;
}

export interface CountingRules {
  standard: CountingStandard;
  includeTransits: boolean;
  includeMicrostates: boolean;
}

export interface MapDisplayOptions {
  showHomeArcs: boolean;
  showCountryTint: boolean;
  showCityLabels: boolean;
}

export interface CountryMeta {
  /** Normalized unique ID: 3-digit ISO numeric string (e.g. "250") or deterministic alpha code (e.g. "XKX"). */
  id: string;
  /** 2-letter display code (ISO 3166-1 alpha-2 where available, or short regional code). */
  iso2: string;
  name: string;
  capital: string;
  /** [longitude, latitude] in decimal degrees. */
  capitalCoords: [number, number];
  continent: Continent;
  areaKm2: number;
  isUN193: boolean;
  isMicrostate: boolean;
  isIsland: boolean;
  isLandlocked: boolean;
  /** Distinct representative UTC offsets. */
  utcOffsets: number[];
}

export interface CountryFeature extends CountryMeta {
  geometry: Geometry | null;
  /** 0..4 political pastel color group assigned via DSATUR graph coloring over border adjacency. */
  colorGroup: number;
  /** [longitude, latitude] */
  centroid: [number, number];
  /** [[minLon, minLat], [maxLon, maxLat]] */
  bounds: [[number, number], [number, number]];
  hasGeometry: boolean;
  /** Middle of the largest landmass, so overseas territories never pull labels or zooms out to sea. */
  labelPoint: [number, number];
  /** Width and height in degrees of that landmass, width already corrected for latitude. */
  labelSpan: [number, number];
  /** Coarse outline drawn only while the globe is turning. */
  liteGeometry: Geometry | null;
  loupeGroup?: MicrostateGroupId;
}

export interface MicrostateLoupeGroup {
  id: MicrostateGroupId;
  label: string;
  shortLabel: string;
  countryIds: string[];
}

export interface CityCatalogEntry {
  id: string;
  name: string;
  countryId: string;
  /** [longitude, latitude] in decimal degrees. */
  coords: [number, number];
  isCapital?: boolean;
  wikiTitle?: string;
  region?: string;
  /** Population in thousands; only set for gazetteer cities. */
  populationK?: number;
}

export interface CityPin {
  /** Stable pin ID: matches catalog city `id` for curated cities, or `custom-...` for user-dropped pins. */
  id: string;
  /** Present when linked to a curated `CityCatalogEntry`. */
  cityId?: string;
  name: string;
  countryId: string;
  /** [longitude, latitude] in decimal degrees. */
  coords: [number, number];
  tier: VisitTier;
  year?: number;
  /** Optional visit month in 1..12 for finer chronological journey ordering. */
  month?: number;
  /** Optional travel mode override for inbound journey leg. */
  transport?: TransportMode;
  note?: string;
  photoUrl?: string;
  wikiTitle?: string;
  isCustom?: boolean;
}

export interface JourneyLeg {
  index: number;
  fromCityId: string;
  fromName: string;
  fromCountryId: string;
  fromCoords: [number, number];
  toCityId: string;
  toName: string;
  toCountryId: string;
  toCoords: [number, number];
  year: number;
  month?: number;
  distanceKm: number;
  cumulativeKm: number;
  transport: ResolvedTransport;
}

export interface JourneyPlaybackState {
  active: boolean;
  isPlaying: boolean;
  legs: JourneyLeg[];
  /** Continuous position in [0, legs.length]. */
  progress: number;
  speed: JourneySpeed;
  followCamera: boolean;
  activeLeg: JourneyLeg | null;
  /** Fraction in [0, 1] within activeLeg. */
  activeLegT: number;
  reachedCityIds: string[];
  distanceTraveledKm: number;
  totalDistanceKm: number;
}

export interface InsetRegionDef {
  id: InsetRegionId;
  label: string;
  shortLabel: string;
  /** [[minLon, minLat], [maxLon, maxLat]] */
  bounds: [[number, number], [number, number]];
  /** [longitude, latitude] */
  center: [number, number];
  zoom: number;
  featuredCityIds?: string[];
}

export type FocusTarget =
  | { type: 'country'; id: string }
  | { type: 'city'; coords: [number, number]; zoom?: number }
  | { type: 'bounds'; bounds: [[number, number], [number, number]] };

export interface WorldAtlasData {
  countries: CountryFeature[];
  byId: Record<string, CountryFeature>;
  /** Symmetric border adjacency list keyed by normalized country ID. */
  adjacency: Record<string, string[]>;
  loupeGroups: MicrostateLoupeGroup[];
  /** Interior country border mesh from topojson-client for crisp hairline rendering. */
  mesh: MultiLineString;
  liteMesh: MultiLineString;
  /** All land merged into one shape, for the bands of shallow water along the coast. */
  land: MultiPolygon;
  liteLand: MultiPolygon;
  totalHabitableLandKm2: number;
}

export interface ContinentStat {
  continent: Continent;
  visited: number;
  total: number;
  pct: number;
  areaKm2: number;
}

export interface MissingEnclave {
  countryId: string;
  name: string;
  continent: Continent;
  visitedNeighborCount: number;
  totalNeighborCount: number;
  visitedNeighborIds: string[];
}

export interface ExtremeEntry {
  countryId: string;
  cityId?: string;
  name: string;
  /** Latitude for north/south, longitude for east/west. */
  value: number;
  coords: [number, number];
}

export interface FarthestFromHome {
  cityId: string;
  cityName: string;
  countryId: string;
  distanceKm: number;
  coords: [number, number];
}

export interface AntipodeInfo {
  homeCountryId: string;
  homeName: string;
  homeCityId?: string;
  homeCityName?: string;
  homeCoords: [number, number];
  /** Exact antipodal [longitude, latitude]. */
  coords: [number, number];
  /** Country whose polygon contains the antipode point, or null if open ocean. */
  targetCountryId: string | null;
  targetName: string | null;
  isLand: boolean;
  isVisited: boolean;
}

export interface HemisphereCoverage {
  north: boolean;
  south: boolean;
  east: boolean;
  west: boolean;
}

export interface AtlasStats {
  /** Count of derived visited countries matching active counting rules. */
  countedVisited: number;
  totalInStandard: number;
  pctWorld: number;
  totalAreaKm2: number;
  pctHabitableLand: number;
  /** Country counts per visit tier (derived from highest-priority pin in each country). */
  byTier: Record<VisitTier, number>;
  /** City pin counts. */
  pinnedCitiesCount: number;
  countedCitiesCount: number;
  citiesByTier: Record<VisitTier, number>;
  homeCity: CityPin | CityCatalogEntry | null;
  farthestFromHome: FarthestFromHome | null;
  totalHomeArcKm: number;
  byContinent: ContinentStat[];
  missingEnclaves: MissingEnclave[];
  extremes: {
    north: ExtremeEntry | null;
    south: ExtremeEntry | null;
    east: ExtremeEntry | null;
    west: ExtremeEntry | null;
  };
  hemispheres: HemisphereCoverage;
  timeZones: number[];
  landlockedCount: number;
  islandCount: number;
  antipode: AntipodeInfo | null;
}

export interface DiffResult {
  bothCountries: string[];
  onlyMeCountries: string[];
  onlyThemCountries: string[];
  neitherCountries: string[];
  sharedWishlistCountries: string[];
  bothCityIds: string[];
  onlyMeCityIds: string[];
  onlyThemCityIds: string[];
  sharedWishlistCityIds: string[];
}

/** Legacy v1 persistence format kept for seamless migration to v2. */
export interface PersistedAtlasState {
  version: 1;
  visits: Record<string, CountryVisit>;
  rules: CountingRules;
  theme: AtlasTheme;
  projection: ProjectionId;
  homeCountryId: string | null;
  showAntipode: boolean;
  updatedAt: string;
}

export interface PersistedAtlasStateV2 {
  version: 2;
  pins: Record<string, CityPin>;
  homeCityId: string | null;
  rules: CountingRules;
  theme: AtlasTheme;
  projection: ProjectionId;
  displayOptions: MapDisplayOptions;
  activeInsetId: InsetRegionId | null;
  showAntipode: boolean;
  updatedAt: string;
}

/** Legacy v1 JSON export payload kept for seamless import migration. */
export interface ExportPayload {
  app: 'atlas-193';
  version: 1;
  exportedAt: string;
  visits: Record<string, CountryVisit>;
  rules?: CountingRules;
  homeCountryId?: string | null;
}

export interface ExportPayloadV2 {
  app: 'atlas-193';
  version: 2;
  exportedAt: string;
  pins: Record<string, CityPin>;
  homeCityId?: string | null;
  rules?: CountingRules;
  displayOptions?: MapDisplayOptions;
}

export interface WorldMapProps {
  atlas: WorldAtlasData;
  pins: Record<string, CityPin>;
  visiblePins: Record<string, CityPin>;
  derivedCountryVisits: Record<string, CountryVisit>;
  rules: CountingRules;
  theme: AtlasTheme;
  projection: ProjectionId;
  activeTool: BrushTool;
  displayOptions: MapDisplayOptions;
  diff: DiffResult | null;
  hoveredCityId: string | null;
  hoveredCountryId: string | null;
  selectedCityId: string | null;
  selectedCountryId: string | null;
  homeCity: CityPin | CityCatalogEntry | null;
  showAntipode: boolean;
  antipode: AntipodeInfo | null;
  activeInset: InsetRegionDef | null;
  focusTarget: FocusTarget | null;
  journey: JourneyPlaybackState;
  /** Space covered by the open panel, kept clear when the map centres on something. */
  coveredRight: number;
  coveredBottom: number;
  svgRef: RefObject<SVGSVGElement | null>;
  onSelectCity: (city: CityPin | CityCatalogEntry) => void;
  onCycleCityPin: (cityId: string) => void;
  onSelectCountry: (id: string, clickedCoords?: [number, number]) => void;
  onHoverCity: (city: CityPin | CityCatalogEntry | null, point?: { x: number; y: number }) => void;
  onHoverCountry: (id: string | null, point?: { x: number; y: number }) => void;
  onFocusComplete: () => void;
}

export interface InsetMapBoxProps {
  atlas: WorldAtlasData;
  inset: InsetRegionDef;
  allInsets: InsetRegionDef[];
  pins: Record<string, CityPin>;
  rules: CountingRules;
  theme: AtlasTheme;
  homeCityId: string | null;
  selectedCityId: string | null;
  hoveredCityId: string | null;
  activeTool: BrushTool;
  onSelectInset: (id: InsetRegionId) => void;
  onClose: () => void;
  onZoomMainToInset: (inset: InsetRegionDef) => void;
  onSelectCity: (city: CityPin | CityCatalogEntry) => void;
  onStampCity: (city: CityCatalogEntry) => void;
  onHoverCity: (city: CityPin | CityCatalogEntry | null, point?: { x: number; y: number }) => void;
}

export interface CityHoverCardProps {
  city: CityPin | CityCatalogEntry | null;
  country: CountryFeature | null;
  pin: CityPin | undefined;
  isHome: boolean;
  distanceFromHomeKm: number | null;
  homeCityName: string | null;
  position: { x: number; y: number } | null;
  isCounted: boolean;
}

export interface HoverDossierProps {
  country: CountryFeature | null;
  pinnedCountInCountry: number;
  derivedVisit: CountryVisit | undefined;
  isCounted: boolean;
  rules: CountingRules;
  position: { x: number; y: number } | null;
  diffStatus?: 'both' | 'onlyMe' | 'onlyThem' | 'neither' | null;
}

export interface WorkbenchDrawerProps {
  open: boolean;
  activeTab: WorkbenchTab;
  statsSubTab: StatsSubTab;
  atlas: WorldAtlasData;
  pins: Record<string, CityPin>;
  visiblePins: Record<string, CityPin>;
  derivedCountryVisits: Record<string, CountryVisit>;
  stats: AtlasStats;
  rules: CountingRules;
  displayOptions: MapDisplayOptions;
  activeInsetId: InsetRegionId | null;
  homeCityId: string | null;
  showAntipode: boolean;
  selectedCountryId: string | null;
  selectedCityId: string | null;
  clickedCoords: [number, number] | null;
  activeTool: BrushTool;
  partnerPins: Record<string, CityPin> | null;
  partnerLabel: string;
  diff: DiffResult | null;
  onClose: () => void;
  onChangeTab: (tab: WorkbenchTab) => void;
  onChangeStatsSubTab: (sub: StatsSubTab) => void;
  onSelectCountry: (id: string) => void;
  onSelectCity: (city: CityPin | CityCatalogEntry) => void;
  onClearSelection: () => void;
  onPinCity: (city: CityCatalogEntry, tier?: VisitTier) => void;
  onUpdatePin: (pinId: string, patch: Partial<Omit<CityPin, 'id'>>) => void;
  onRemovePin: (pinId: string) => void;
  onDropCustomPin: (payload: {
    name: string;
    countryId: string;
    coords: [number, number];
    tier: VisitTier;
    year?: number;
    note?: string;
  }) => void;
  onSetHomeCity: (city: CityPin | CityCatalogEntry | null) => void;
  onToggleAntipode: () => void;
  onUpdateRules: (patch: Partial<CountingRules>) => void;
  onUpdateDisplayOptions: (patch: Partial<MapDisplayOptions>) => void;
  onSelectInset: (id: InsetRegionId | null) => void;
  onFocusTarget: (target: FocusTarget) => void;
  onApplyPartnerHashOrJson: (raw: string, label?: string) => { ok: boolean; error?: string };
  onLoadDemoPartner: () => void;
  onClearDiff: () => void;
  onLoadSample: () => void;
  onClearAll: () => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => { ok: boolean; error?: string; importedCount?: number };
  journeyLegs: JourneyLeg[];
  onOpenPoster: () => void;
  onExportPng: () => void;
  onExportSvg: () => void;
  onCopyShareLink: () => Promise<boolean>;
}

export interface ControlStripProps {
  atlas: WorldAtlasData;
  pins: Record<string, CityPin>;
  theme: AtlasTheme;
  projection: ProjectionId;
  workbenchOpen: boolean;
  activeTab: WorkbenchTab;
  diffActive: boolean;
  zenMode: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onSelectSearchCountry: (id: string) => void;
  onSelectSearchCity: (city: CityPin | CityCatalogEntry) => void;
  onChangeTheme: (theme: AtlasTheme) => void;
  onChangeProjection: (projection: ProjectionId) => void;
  onOpenTab: (tab: WorkbenchTab) => void;
  onToggleWorkbench: () => void;
  onToggleZenMode: () => void;
  onOpenPoster: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export interface CartoucheProps {
  stats: AtlasStats;
  rules: CountingRules;
  theme: AtlasTheme;
  isTimelineActive: boolean;
  timelineYear: number | null;
  diffActive: boolean;
  diffLabel?: string | null;
  onOpenStats: () => void;
  onGoHome: () => void;
  onPickHome: () => void;
}

export interface BrushLegendProps {
  activeTool: BrushTool;
  citiesByTier: Record<VisitTier, number>;
  rules: CountingRules;
  diffActive: boolean;
  onSelectTool: (tool: BrushTool) => void;
}

export interface TimelineScrubberProps {
  minYear: number;
  maxYear: number;
  availableYears: number[];
  currentYear: number | null;
  isPlaying: boolean;
  citiesAtYear: number;
  totalCities: number;
  countriesAtYear: number;
  journey: JourneyPlaybackState;
  onChangeYear: (year: number | null) => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onScrubJourney: (progress: number) => void;
  onCycleSpeed: () => void;
  onToggleFollowCamera: () => void;
}
