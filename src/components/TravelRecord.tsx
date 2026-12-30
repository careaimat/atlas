import React, { useMemo, useState } from 'react';
import { computeTravelYears } from '../engine/statsAndRules';
import type { CityPin, CountingRules, JourneyLeg, WorldAtlasData } from '../types/atlas';

interface TravelRecordProps {
  atlas: WorldAtlasData;
  pins: Record<string, CityPin>;
  rules: CountingRules;
  legs: JourneyLeg[];
}

const EQUATOR_KM = 40_075;
const MIN_YEARS_TO_CHART = 2;

/** Year-by-year chart and route totals. Needs dated pins, and says so when there are none. */
export const TravelRecord: React.FC<TravelRecordProps> = ({ atlas, pins, rules, legs }) => {
  const years = useMemo(() => computeTravelYears(atlas, pins, rules), [atlas, pins, rules]);
  const [picked, setPicked] = useState<number | null>(null);

  if (years.length < MIN_YEARS_TO_CHART) {
    return (
      <section className="atlas-dossier-section">
        <h3 className="atlas-dossier-section__title">Year by year</h3>
        <p className="atlas-dossier-empty">
          Add a year to cities from at least two different years and your travel history appears here.
        </p>
      </section>
    );
  }

  const busiest = years.reduce((best, y) => (y.cities > best.cities ? y : best));
  const shown = years.find((y) => y.year === picked) ?? busiest;
  const totalKm = legs.length > 0 ? legs[legs.length - 1].cumulativeKm : 0;
  const longest = legs.reduce<JourneyLeg | null>(
    (best, leg) => (!best || leg.distanceKm > best.distanceKm ? leg : best),
    null,
  );

  return (
    <section className="atlas-dossier-section">
      <h3 className="atlas-dossier-section__title">Cities visited each year</h3>
      <div className="atlas-years" role="group" aria-label="Choose a year">
        {years.map((y) => (
          <button
            key={y.year}
            type="button"
            className={`atlas-years__col ${y.year === shown.year ? 'atlas-years__col--on' : ''}`}
            aria-pressed={y.year === shown.year}
            aria-label={`${y.year}: ${y.cities} ${y.cities === 1 ? 'city' : 'cities'}`}
            onClick={() => setPicked(y.year)}
          >
            <span className="atlas-years__val">{y.cities || ''}</span>
            <span className="atlas-years__bar" style={{ height: `${(y.cities / busiest.cities) * 72}px` }} />
            <span className="atlas-years__label">
              {years.length > 8 ? `’${String(y.year).slice(2)}` : y.year}
            </span>
          </button>
        ))}
      </div>
      <p className="atlas-dossier-note" aria-live="polite">
        <strong>{shown.year}.</strong>{' '}
        {shown.newCountries.length > 0
          ? `First time in ${shown.newCountries.join(', ')}.`
          : shown.cities > 0
            ? 'No new countries, only familiar ones.'
            : 'No visits recorded.'}
      </p>

      {longest && (
        <dl className="atlas-route-facts">
          <div>
            <dt>Route in date order</dt>
            <dd>
              {totalKm.toLocaleString()} km
              <small>{(totalKm / EQUATOR_KM).toFixed(1)} times around the equator</small>
            </dd>
          </div>
          <div>
            <dt>Longest single leg</dt>
            <dd>
              {longest.distanceKm.toLocaleString()} km
              <small>
                {longest.fromName} to {longest.toName}, {longest.year}
              </small>
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
};
