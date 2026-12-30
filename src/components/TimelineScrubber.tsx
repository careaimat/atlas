import React from 'react';
import { Car, Navigation, Pause, Plane, RotateCcw, Play, Ship, TrainFront } from 'lucide-react';
import type { ResolvedTransport, TimelineScrubberProps } from '../types/atlas';

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function TransportIcon({ mode }: { mode: ResolvedTransport }) {
  if (mode === 'train') return <TrainFront size={13} strokeWidth={1.6} aria-hidden="true" />;
  if (mode === 'car') return <Car size={13} strokeWidth={1.6} aria-hidden="true" />;
  if (mode === 'ferry') return <Ship size={13} strokeWidth={1.6} aria-hidden="true" />;
  return <Plane size={13} strokeWidth={1.6} aria-hidden="true" />;
}

function formatLegDate(year: number, month?: number): string {
  if (typeof month === 'number' && month >= 1 && month <= 12) {
    return `${MONTH_SHORT[month - 1]} ${year}`;
  }
  return String(year);
}

export const TimelineScrubber: React.FC<TimelineScrubberProps> = ({
  minYear,
  maxYear,
  availableYears,
  currentYear,
  isPlaying,
  citiesAtYear,
  totalCities,
  countriesAtYear,
  journey,
  onChangeYear,
  onTogglePlay,
  onReset,
  onScrubJourney,
  onCycleSpeed,
  onToggleFollowCamera,
}) => {
  const hasJourney = journey.legs.length > 0;
  const hasYearRange = availableYears.length > 0 && Number.isFinite(minYear) && Number.isFinite(maxYear);

  if (!hasJourney && !hasYearRange) {
    return null;
  }

  const singleYear = minYear === maxYear;
  const isFiltered = journey.active || currentYear !== null;
  const activeLeg = journey.active ? journey.activeLeg : null;
  const playingNow = journey.active ? journey.isPlaying : isPlaying;
  const readoutYear = activeLeg ? activeLeg.year : currentYear;

  return (
    <div className="atlas-timeline-wrap" role="region" aria-label="Travel journey replay bar">
      {activeLeg && (
        <div className={`atlas-journey-caption atlas-journey-caption--${activeLeg.transport}`} aria-live="polite">
          <span className="atlas-journey-caption__mode">
            <TransportIcon mode={activeLeg.transport} />
          </span>
          <span className="atlas-journey-caption__route">
            <strong>{activeLeg.fromName}</strong>
            <span className="atlas-journey-caption__arrow" aria-hidden="true">→</span>
            <strong>{activeLeg.toName}</strong>
          </span>
          <span className="atlas-journey-caption__sep" aria-hidden="true">·</span>
          <span className="atlas-journey-caption__meta atlas-mono">
            {formatLegDate(activeLeg.year, activeLeg.month)}
          </span>
          <span className="atlas-journey-caption__sep" aria-hidden="true">·</span>
          <span className="atlas-journey-caption__meta atlas-mono">
            {activeLeg.distanceKm.toLocaleString()} km
          </span>
          <span className="atlas-journey-caption__sep atlas-journey-caption__sep--wide" aria-hidden="true">·</span>
          <span className="atlas-journey-caption__leg atlas-mono">
            Leg {activeLeg.index + 1}/{journey.legs.length} · {Math.round(journey.distanceTraveledKm).toLocaleString()} km
          </span>
        </div>
      )}

      <div className="atlas-timeline">
        <button
          type="button"
          className={`atlas-timeline__play ${playingNow ? 'atlas-timeline__play--active' : ''}`}
          onClick={onTogglePlay}
          disabled={!hasJourney && singleYear}
          aria-label={playingNow ? 'Pause journey replay' : 'Play journey replay'}
          title={playingNow ? 'Pause' : hasJourney ? 'Replay journey chronologically' : 'Play year-by-year'}
        >
          {playingNow ? (
            <Pause size={13} strokeWidth={1.6} aria-hidden="true" />
          ) : (
            <Play size={13} strokeWidth={1.6} aria-hidden="true" />
          )}
        </button>

        <div className="atlas-timeline__track-wrap">
          <span className="atlas-timeline__bound atlas-mono">{minYear}</span>
          {hasJourney ? (
            <input
              type="range"
              className="atlas-timeline__slider"
              min={0}
              max={journey.legs.length}
              step={0.05}
              value={journey.active ? journey.progress : journey.legs.length}
              onChange={(e) => onScrubJourney(Number(e.target.value))}
              aria-label="Journey leg progress"
            />
          ) : (
            <input
              type="range"
              className="atlas-timeline__slider"
              min={minYear}
              max={singleYear ? minYear + 1 : maxYear}
              step={1}
              value={currentYear ?? maxYear}
              disabled={singleYear}
              onChange={(e) => onChangeYear(Number(e.target.value))}
              aria-label="Timeline year"
            />
          )}
          <span className="atlas-timeline__bound atlas-mono">{maxYear}</span>
        </div>

        {hasJourney && (
          <div className="atlas-timeline__journey-ctrls">
            <button
              type="button"
              className="atlas-timeline__speed atlas-mono"
              onClick={onCycleSpeed}
              title="Playback speed"
              aria-label={`Playback speed ${journey.speed}x`}
            >
              {journey.speed}×
            </button>
            <button
              type="button"
              className={`atlas-timeline__follow ${journey.followCamera ? 'atlas-timeline__follow--active' : ''}`}
              onClick={onToggleFollowCamera}
              title={journey.followCamera ? 'Following craft on map' : 'Follow craft on map'}
              aria-label="Toggle follow camera"
              aria-pressed={journey.followCamera}
            >
              <Navigation size={12} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="atlas-timeline__readout">
          <span className="atlas-timeline__year atlas-mono">
            {readoutYear !== null ? (journey.active ? readoutYear : `≤ ${readoutYear}`) : 'All years'}
          </span>
          <span className="atlas-timeline__count atlas-mono" title="Cities and countries reached">
            {citiesAtYear} of {totalCities} cities, {countriesAtYear} {countriesAtYear === 1 ? 'country' : 'countries'}
          </span>
        </div>

        {isFiltered && (
          <button
            type="button"
            className="atlas-timeline__reset"
            onClick={onReset}
            title="Show all years and exit replay"
            aria-label="Reset timeline to all years"
          >
            <RotateCcw size={12} strokeWidth={1.6} aria-hidden="true" />
            <span>All</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default TimelineScrubber;
