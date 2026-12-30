import { Eye } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrushLegend } from './components/BrushLegend';
import { Cartouche } from './components/Cartouche';
import { CityHoverCard } from './components/CityHoverCard';
import { ControlStrip } from './components/ControlStrip';
import { HoverDossier } from './components/HoverDossier';
import { InsetMapBox } from './components/InsetMapBox';
import { TimelineScrubber } from './components/TimelineScrubber';
import { WorkbenchDrawer } from './components/WorkbenchDrawer';
import { WorldMap } from './components/WorldMap';
import { getHaversineKm } from './data/citiesCatalog';
import { INSET_REGIONS } from './data/insetsCatalog';
import { isCountryCounted, isPinCounted } from './engine/statsAndRules';
import { useAtlasState } from './hooks/useAtlasState';
import type { InsetRegionDef } from './types/atlas';
import { exportAtlasPng } from './utils/exportPng';

const PosterStudio = lazy(() => import('./components/PosterStudio'));

/** Matches the panel sizes in atlas.css: a side panel on wide screens, a bottom sheet on narrow ones. */
const SHEET_BREAKPOINT = 760;
const PANEL_WIDTH = 416;
const SHEET_SHARE = 0.58;

function useWindowSize(): { width: number; height: number } {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

export function App() {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const state = useAtlasState();
  const windowSize = useWindowSize();
  const [posterOpen, setPosterOpen] = useState(false);

  const {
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
  } = state;

  // Hover city card details
  const hoveredCityPin = hoveredCity ? visiblePins[hoveredCity.id] ?? pins[hoveredCity.id] : undefined;
  const hoveredCityCountry = hoveredCity ? atlas.byId[hoveredCity.countryId] ?? null : null;
  const hoveredCityIsHome = Boolean(hoveredCity && homeCity && hoveredCity.id === homeCity.id);
  const hoveredCityIsCounted =
    hoveredCityPin && hoveredCityCountry
      ? isPinCounted(hoveredCityPin, hoveredCityCountry, rules)
      : false;
  const hoveredCityDistanceKm =
    hoveredCity && homeCity && hoveredCity.id !== homeCity.id
      ? getHaversineKm(homeCity.coords, hoveredCity.coords)
      : null;

  // Hover country dossier (suppressed whenever hovering a city pin!)
  const hoveredCountry =
    !hoveredCity && hoveredCountryId ? atlas.byId[hoveredCountryId] ?? null : null;
  const hoveredDerivedVisit = hoveredCountry ? derivedCountryVisits[hoveredCountry.id] : undefined;
  const hoveredCountryIsCounted = hoveredCountry
    ? isCountryCounted(hoveredCountry, hoveredDerivedVisit, rules)
    : false;
  const hoveredPinnedCount = useMemo(() => {
    if (!hoveredCountry) return 0;
    let count = 0;
    for (const pin of Object.values(visiblePins)) {
      if (pin.countryId === hoveredCountry.id) count += 1;
    }
    return count;
  }, [hoveredCountry, visiblePins]);

  const hoveredDiffStatus = useMemo(() => {
    if (!diff || !hoveredCountry) return null;
    if (diff.bothCountries.includes(hoveredCountry.id)) return 'both' as const;
    if (diff.onlyMeCountries.includes(hoveredCountry.id)) return 'onlyMe' as const;
    if (diff.onlyThemCountries.includes(hoveredCountry.id)) return 'onlyThem' as const;
    return 'neither' as const;
  }, [diff, hoveredCountry]);

  const handleExportPng = useCallback(async () => {
    const svgEl = svgRef.current;
    if (!svgEl) {
      state.pushToast('Map canvas not ready yet', 'error');
      return;
    }
    try {
      await exportAtlasPng(svgEl, stats, theme, rules);
      state.pushToast('Downloaded PNG atlas snapshot', 'success');
    } catch {
      state.pushToast('Failed to export PNG snapshot', 'error');
    }
  }, [rules, state, stats, theme]);

  const handleExportSvg = useCallback(() => {
    state.exportSvg(svgRef.current);
  }, [state]);

  const handleZoomMainToInset = useCallback(
    (inset: InsetRegionDef) => {
      state.setFocusTarget({ type: 'bounds', bounds: inset.bounds });
    },
    [state],
  );

  const handleOpenPoster = useCallback(() => {
    if (stats.countedCitiesCount === 0) {
      state.pushToast('Pin a city you have been to first, then make your poster', 'info');
      return;
    }
    setPosterOpen(true);
  }, [state, stats.countedCitiesCount]);

  const isSheet = windowSize.width <= SHEET_BREAKPOINT;
  const coveredRight = workbenchOpen && !isSheet ? PANEL_WIDTH : 0;
  const coveredBottom = workbenchOpen && isSheet ? Math.round(windowSize.height * SHEET_SHARE) : 0;

  const handleOpenStats = useCallback(() => {
    state.openTab('stats');
  }, [state]);

  const handlePickHome = useCallback(() => {
    state.openTab('explore');
  }, [state]);

  const handleChangeInset = useCallback(
    (id: InsetRegionDef['id']) => {
      state.setActiveInsetId(id);
    },
    [state],
  );

  return (
    <div
      className={`atlas-root ${zenMode ? 'atlas-root--zen' : ''} ${workbenchOpen ? 'atlas-root--panel' : ''}`}
      data-theme={theme}
    >
      <div className="atlas-map-stage">
        <WorldMap
          atlas={atlas}
          pins={pins}
          visiblePins={visiblePins}
          derivedCountryVisits={derivedCountryVisits}
          rules={rules}
          theme={theme}
          projection={projection}
          activeTool={activeTool}
          displayOptions={displayOptions}
          diff={diff}
          hoveredCityId={hoveredCity?.id ?? null}
          hoveredCountryId={hoveredCountryId}
          selectedCityId={selectedCityId}
          selectedCountryId={selectedCountryId}
          homeCity={homeCity}
          showAntipode={showAntipode}
          antipode={stats.antipode}
          activeInset={activeInset}
          focusTarget={focusTarget}
          journey={journey}
          coveredRight={coveredRight}
          coveredBottom={coveredBottom}
          svgRef={svgRef}
          onSelectCity={state.selectCityFromMapOrInset}
          onCycleCityPin={state.cycleCityPin}
          onSelectCountry={state.selectCountryFromMap}
          onHoverCity={state.handleHoverCity}
          onHoverCountry={state.handleHoverCountry}
          onFocusComplete={state.onFocusComplete}
        />
      </div>

      {zenMode ? (
        <button
          type="button"
          className="atlas-zen-restore"
          onClick={state.toggleZenMode}
          aria-label="Show interface"
          title="Show interface (H or Esc)"
        >
          <Eye size={13} strokeWidth={1.6} aria-hidden="true" />
          <span>Show controls</span>
          <kbd className="atlas-mono">H</kbd>
        </button>
      ) : (
        <div className="atlas-overlay">
          <div className="atlas-slot atlas-slot--top-left">
            <Cartouche
              stats={stats}
              rules={rules}
              theme={theme}
              isTimelineActive={activeYear !== null || journey.active}
              timelineYear={journey.active && journey.activeLeg ? journey.activeLeg.year : activeYear}
              diffActive={diff !== null}
              diffLabel={partnerLabel || null}
              onOpenStats={handleOpenStats}
              onGoHome={state.goHome}
              onPickHome={handlePickHome}
            />
          </div>

          <div className="atlas-slot atlas-slot--top-right">
            <ControlStrip
              atlas={atlas}
              pins={pins}
              theme={theme}
              projection={projection}
              workbenchOpen={workbenchOpen}
              activeTab={activeTab}
              diffActive={diff !== null}
              zenMode={zenMode}
              canUndo={canUndo}
              canRedo={canRedo}
              onSelectSearchCountry={state.selectSearchCountry}
              onSelectSearchCity={state.selectSearchCity}
              onChangeTheme={state.setTheme}
              onChangeProjection={state.setProjection}
              onOpenTab={state.openTab}
              onToggleWorkbench={state.toggleWorkbench}
              onToggleZenMode={state.toggleZenMode}
              onOpenPoster={handleOpenPoster}
              onUndo={state.undo}
              onRedo={state.redo}
            />
          </div>

          <div className="atlas-slot atlas-slot--bottom-left">
            <BrushLegend
              activeTool={activeTool}
              citiesByTier={stats.citiesByTier}
              rules={rules}
              diffActive={diff !== null}
              onSelectTool={state.setActiveTool}
            />
          </div>

          {yearRange ? (
            <div className="atlas-slot atlas-slot--bottom-center">
              <TimelineScrubber
                minYear={yearRange.min}
                maxYear={yearRange.max}
                availableYears={yearRange.years}
                currentYear={activeYear}
                isPlaying={isPlaying}
                citiesAtYear={stats.countedCitiesCount}
                totalCities={fullStats.countedCitiesCount}
                countriesAtYear={stats.countedVisited}
                journey={journey}
                onChangeYear={state.changeTimelineYear}
                onTogglePlay={state.toggleTimelinePlay}
                onReset={state.resetTimeline}
                onScrubJourney={state.scrubJourney}
                onCycleSpeed={state.cycleJourneySpeed}
                onToggleFollowCamera={state.toggleJourneyFollowCamera}
              />
            </div>
          ) : Object.keys(pins).length === 0 ? (
            <div className="atlas-slot atlas-slot--bottom-center">
              <div className="atlas-empty-cta" role="region" aria-label="Getting started">
                <p>Where have you been? Pick a country on the map, or search for a city.</p>
                <button type="button" className="atlas-link-btn" onClick={state.loadSampleTraveler}>
                  Show me an example
                </button>
              </div>
            </div>
          ) : null}

          {activeInset && !workbenchOpen && (
            <div className="atlas-slot atlas-slot--bottom-right">
              <InsetMapBox
                atlas={atlas}
                inset={activeInset}
                allInsets={INSET_REGIONS}
                pins={visiblePins}
                rules={rules}
                theme={theme}
                homeCityId={homeCityId}
                selectedCityId={selectedCityId}
                hoveredCityId={hoveredCity?.id ?? null}
                activeTool={activeTool}
                onSelectInset={handleChangeInset}
                onClose={() => state.setActiveInsetId(null)}
                onZoomMainToInset={handleZoomMainToInset}
                onSelectCity={state.selectCityFromMapOrInset}
                onStampCity={state.stampInsetCity}
                onHoverCity={state.handleHoverCity}
              />
            </div>
          )}

          <WorkbenchDrawer
            open={workbenchOpen}
            activeTab={activeTab}
            statsSubTab={statsSubTab}
            atlas={atlas}
            pins={pins}
            visiblePins={visiblePins}
            derivedCountryVisits={derivedCountryVisits}
            stats={stats}
            rules={rules}
            displayOptions={displayOptions}
            activeInsetId={activeInsetId}
            homeCityId={homeCityId}
            showAntipode={showAntipode}
            selectedCountryId={selectedCountryId}
            selectedCityId={selectedCityId}
            clickedCoords={clickedCoords}
            activeTool={activeTool}
            partnerPins={partnerPins}
            partnerLabel={partnerLabel}
            diff={diff}
            onClose={() => {
              state.setWorkbenchOpen(false);
              state.clearSelection();
            }}
            onChangeTab={state.setActiveTab}
            onChangeStatsSubTab={state.setStatsSubTab}
            onSelectCountry={(id) => state.selectCountryFromMap(id)}
            onSelectCity={state.selectCityFromMapOrInset}
            onClearSelection={state.clearSelection}
            onPinCity={state.pinCity}
            onUpdatePin={state.updatePin}
            onRemovePin={state.removePin}
            onDropCustomPin={state.dropCustomPin}
            onSetHomeCity={state.handleSetHomeCity}
            onToggleAntipode={state.toggleAntipode}
            onUpdateRules={state.updateRules}
            onUpdateDisplayOptions={state.updateDisplayOptions}
            onSelectInset={state.setActiveInsetId}
            onFocusTarget={state.setFocusTarget}
            onApplyPartnerHashOrJson={state.activateDiffFromInput}
            onLoadDemoPartner={state.activateDemoPartner}
            onClearDiff={state.exitDiff}
            onLoadSample={state.loadSampleTraveler}
            onClearAll={state.clearAll}
            onExportJson={state.exportJson}
            onImportJson={state.importJson}
            journeyLegs={journey.legs}
            onOpenPoster={handleOpenPoster}
            onExportPng={handleExportPng}
            onExportSvg={handleExportSvg}
            onCopyShareLink={state.copyShareLink}
          />

          <CityHoverCard
            city={hoveredCity}
            country={hoveredCityCountry}
            pin={hoveredCityPin}
            isHome={hoveredCityIsHome}
            distanceFromHomeKm={hoveredCityDistanceKm}
            homeCityName={homeCity?.name ?? null}
            position={hoveredCity?.id === selectedCityId ? null : hoverCityPoint}
            isCounted={hoveredCityIsCounted}
          />

          <HoverDossier
            country={hoveredCountry}
            pinnedCountInCountry={hoveredPinnedCount}
            derivedVisit={hoveredDerivedVisit}
            isCounted={hoveredCountryIsCounted}
            rules={rules}
            position={hoverCountryPoint}
            diffStatus={hoveredDiffStatus}
          />

          {toasts.length > 0 && (
            <div className="atlas-toast-stack" role="status" aria-live="polite">
              {toasts.map((toast) => (
                <div
                  key={toast.id}
                  className={`atlas-toast atlas-toast--${toast.tone}`}
                >
                  {toast.message}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {posterOpen && (
        <Suspense fallback={null}>
          <PosterStudio
            atlas={atlas}
            pins={pins}
            visits={derivedCountryVisits}
            stats={fullStats}
            rules={rules}
            homeCity={homeCity}
            theme={theme}
            onClose={() => setPosterOpen(false)}
            onError={(message) => state.pushToast(message, 'error')}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
