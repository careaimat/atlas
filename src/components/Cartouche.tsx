import React from 'react';
import { BarChart3, GitCompareArrows, History, Home } from 'lucide-react';
import type { CartoucheProps } from '../types/atlas';

function formatAreaMillions(areaKm2: number): string {
  if (areaKm2 >= 1_000_000) {
    return `${(areaKm2 / 1_000_000).toFixed(1)} M km²`;
  }
  if (areaKm2 >= 1_000) {
    return `${Math.round(areaKm2 / 1_000).toLocaleString()}k km²`;
  }
  return `${Math.round(areaKm2).toLocaleString()} km²`;
}

export const Cartouche: React.FC<CartoucheProps> = ({
  stats,
  rules,
  theme,
  isTimelineActive,
  timelineYear,
  diffActive,
  diffLabel,
  onOpenStats,
  onGoHome,
  onPickHome,
}) => {
  return (
    <aside
      className="atlas-cartouche"
      data-theme={theme}
      aria-label="Atlas summary cartouche"
    >
      <div className="atlas-cartouche__inner">
        <button
          type="button"
          className="atlas-cartouche__primary"
          onClick={onOpenStats}
          title="Open your stats"
        >
          <div className="atlas-cartouche__header">
            <h1 className="atlas-cartouche__title">ATLAS 193</h1>
            <div className="atlas-cartouche__badges">
              {isTimelineActive && timelineYear !== null && (
                <span className="atlas-cartouche__status atlas-cartouche__status--timeline">
                  <History size={10} strokeWidth={1.6} aria-hidden="true" />
                  <span>{timelineYear}</span>
                </span>
              )}
              {diffActive && (
                <span
                  className="atlas-cartouche__status atlas-cartouche__status--diff"
                  title={diffLabel ? `Comparing with ${diffLabel}` : 'Comparison active'}
                >
                  <GitCompareArrows size={10} strokeWidth={1.6} aria-hidden="true" />
                  <span>Comparing</span>
                </span>
              )}
            </div>
          </div>

          <div className="atlas-cartouche__fraction-row" aria-live="polite">
            <div className="atlas-cartouche__fraction">
              <span className="atlas-cartouche__count">{stats.countedVisited}</span>
              <span className="atlas-cartouche__slash" aria-hidden="true">/</span>
              <span className="atlas-cartouche__denom">{stats.totalInStandard}</span>
            </div>
            <span className="atlas-cartouche__cities">
              {stats.countedCitiesCount} {stats.countedCitiesCount === 1 ? 'city' : 'cities'}
            </span>
          </div>

          <div className="atlas-cartouche__bar" aria-hidden="true">
            {(['lived', 'explored', 'short_stop'] as const).map((tier) => (
              <span
                key={tier}
                className={`atlas-stacked-bar__seg--${tier}`}
                style={{ width: `${(stats.byTier[tier] / Math.max(1, stats.totalInStandard)) * 100}%` }}
              />
            ))}
          </div>

          <div className="atlas-cartouche__metrics">
            <span>
              {stats.pctHabitableLand.toFixed(1)}% of the world’s land, {formatAreaMillions(stats.totalAreaKm2)}
            </span>
          </div>
        </button>

        <div className="atlas-cartouche__home-row">
          {stats.homeCity ? (
            <button
              type="button"
              className="atlas-cartouche__home-pill"
              onClick={onGoHome}
              title={`Center map on ${stats.homeCity.name}`}
            >
              <Home size={11} strokeWidth={1.6} aria-hidden="true" />
              <span>Home: <strong>{stats.homeCity.name}</strong></span>
            </button>
          ) : (
            <button
              type="button"
              className="atlas-cartouche__home-pill atlas-cartouche__home-pill--unset"
              onClick={onPickHome}
              title="Choose your home city for distance arcs and antipode"
            >
              <Home size={11} strokeWidth={1.5} aria-hidden="true" />
              <span>Set home city</span>
            </button>
          )}
        </div>

        <div className="atlas-cartouche__footer">
          <p className="atlas-cartouche__rules">
            {rules.standard === 'un193' ? 'UN members' : 'All territories'}
            {rules.includeMicrostates ? '' : ', no microstates'}
            {rules.includeTransits ? ', transits count' : ', transits don’t count'}
          </p>

          <button
            type="button"
            className="atlas-cartouche__stats-link"
            onClick={onOpenStats}
            aria-label="Open your stats"
          >
            <BarChart3 size={12} strokeWidth={1.5} aria-hidden="true" />
            <span>Stats</span>
          </button>
        </div>
      </div>
    </aside>
  );
};

export default Cartouche;
