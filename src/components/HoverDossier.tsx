import React from 'react';
import type { HoverDossierProps, VisitTier } from '../types/atlas';

const TIER_LABELS: Record<VisitTier, string> = {
  lived: 'Lived',
  explored: 'Explored',
  short_stop: 'Short stop',
  transit: 'Transit',
  wishlist: 'Wishlist',
};

const DIFF_LABELS: Record<NonNullable<HoverDossierProps['diffStatus']>, string> = {
  both: 'Both',
  onlyMe: 'Only you',
  onlyThem: 'Only partner',
  neither: 'Neither',
};

export const HoverDossier: React.FC<HoverDossierProps> = ({
  country,
  pinnedCountInCountry,
  derivedVisit,
  isCounted,
  rules,
  position,
  diffStatus,
}) => {
  if (!country || !position) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const cardW = 240;
  const cardH = 104;
  const offset = 16;

  let left = position.x + offset;
  let top = position.y + offset;
  if (left + cardW > vw - 12) {
    left = Math.max(12, position.x - cardW - offset);
  }
  if (top + cardH > vh - 12) {
    top = Math.max(12, position.y - cardH - offset);
  }

  const excludedByRule =
    (rules.standard === 'un193' && !country.isUN193) ||
    (!rules.includeMicrostates && country.isMicrostate) ||
    (!rules.includeTransits && derivedVisit?.tier === 'transit');

  return (
    <div
      className="atlas-hover-dossier"
      style={{ left: `${left}px`, top: `${top}px` }}
      role="tooltip"
      aria-live="off"
    >
      <div className="atlas-hover-dossier__header">
        <span className="atlas-hover-dossier__iso atlas-mono">{country.iso2}</span>
        <span className="atlas-hover-dossier__name">{country.name}</span>
        <span className={`atlas-hover-dossier__badge ${country.isUN193 ? 'atlas-hover-dossier__badge--un' : ''}`}>
          {country.isUN193 ? 'UN 193' : 'Territory'}
        </span>
      </div>

      <div className="atlas-hover-dossier__sub">
        <span className="atlas-hover-dossier__capital">{country.capital}</span>
        <span aria-hidden="true">·</span>
        <span>{country.continent}</span>
      </div>

      <div className="atlas-hover-dossier__status">
        {derivedVisit ? (
          <>
            <span
              className={`atlas-tier-dot atlas-tier-dot--${derivedVisit.tier} ${
                isCounted ? 'atlas-tier-dot--counted' : ''
              }`}
              aria-hidden="true"
            />
            <span className="atlas-hover-dossier__tier">{TIER_LABELS[derivedVisit.tier]}</span>
            <span className="atlas-hover-dossier__year atlas-mono">
              {pinnedCountInCountry} {pinnedCountInCountry === 1 ? 'city' : 'cities'}
            </span>
            {excludedByRule && derivedVisit.tier !== 'wishlist' && (
              <span className="atlas-hover-dossier__note-flag">Excluded</span>
            )}
          </>
        ) : (
          <>
            <span className="atlas-tier-dot atlas-tier-dot--none" aria-hidden="true" />
            <span className="atlas-hover-dossier__unvisited">No pins yet</span>
          </>
        )}

        {diffStatus && (
          <span className={`atlas-diff-pill atlas-diff-pill--${diffStatus}`}>
            {DIFF_LABELS[diffStatus]}
          </span>
        )}
      </div>

      <div className="atlas-hover-dossier__cta">Click to explore cities</div>
    </div>
  );
};

export default HoverDossier;
