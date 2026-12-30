import React, { useEffect, useState } from 'react';
import { Home, MapPin } from 'lucide-react';
import type { CityHoverCardProps, VisitTier } from '../types/atlas';
import { formatCoords } from '../data/citiesCatalog';
import { fetchCityPhoto } from '../utils/cityPhotoService';

const TIER_LABELS: Record<VisitTier, string> = {
  lived: 'Lived',
  explored: 'Explored',
  short_stop: 'Short stop',
  transit: 'Transit',
  wishlist: 'Wishlist',
};

function ProceduralVignette({ coords }: { coords: [number, number] }) {
  return (
    <div className="atlas-city-card__fallback" aria-hidden="true">
      <svg viewBox="0 0 268 126" className="atlas-city-card__vignette" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="city-card-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width="268" height="126" fill="url(#city-card-grid)" />
        <ellipse cx="134" cy="63" rx="88" ry="44" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="3 4" strokeWidth="0.9" />
        <line x1="134" y1="8" x2="134" y2="118" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.8" />
        <line x1="14" y1="63" x2="254" y2="63" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.8" />
        <circle cx="134" cy="63" r="16" fill="none" stroke="currentColor" strokeOpacity="0.34" strokeWidth="1" />
        <circle cx="134" cy="63" r="3.5" fill="var(--accent)" />
      </svg>
      <span className="atlas-city-card__fallback-coords atlas-mono">{formatCoords(coords)}</span>
    </div>
  );
}

export const CityHoverCard: React.FC<CityHoverCardProps> = ({
  city,
  country,
  pin,
  isHome,
  distanceFromHomeKm,
  homeCityName,
  position,
  isCounted,
}) => {
  const [fetchedUrl, setFetchedUrl] = useState<string | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const explicitPhoto = pin?.photoUrl?.trim() || null;
  const targetWiki = city?.wikiTitle;
  const targetName = city?.name;
  const targetCoords = city?.coords;
  const cityId = city?.id;

  useEffect(() => {
    setImgLoaded(false);
    setImgFailed(false);
    setFetchedUrl(null);
    if (!cityId || explicitPhoto) return;

    let cancelled = false;
    fetchCityPhoto(targetWiki, targetName, targetCoords).then((res) => {
      if (!cancelled && res.imageUrl) {
        setFetchedUrl(res.imageUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cityId, explicitPhoto, targetWiki, targetName, targetCoords]);

  if (!city || !position) return null;

  const photoUrl = !imgFailed ? explicitPhoto || fetchedUrl : null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const cardW = 268;
  const cardH = pin?.note ? 324 : 288;
  const offset = 16;

  let left = position.x + offset;
  let top = position.y + offset;
  if (left + cardW > vw - 14) {
    left = Math.max(14, position.x - cardW - offset);
  }
  if (top + cardH > vh - 14) {
    top = position.y - cardH - offset;
  }
  left = Math.max(14, Math.min(vw - cardW - 14, left));
  top = Math.max(14, Math.min(vh - cardH - 14, top));

  return (
    <div
      className="atlas-city-card"
      style={{ left: `${left}px`, top: `${top}px` }}
      role="tooltip"
      aria-live="off"
    >
      <div className="atlas-city-card__media">
        <ProceduralVignette coords={city.coords} />
        {photoUrl && (
          <img
            src={photoUrl}
            alt=""
            className={`atlas-city-card__img ${imgLoaded ? 'atlas-city-card__img--loaded' : ''}`}
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={() => {
              setImgFailed(true);
              setImgLoaded(false);
            }}
          />
        )}
        {isHome && (
          <span className="atlas-city-card__home-badge">
            <Home size={10} strokeWidth={1.7} aria-hidden="true" />
            <span>Home</span>
          </span>
        )}
      </div>

      <div className="atlas-city-card__body">
        <div className="atlas-city-card__title-row">
          <h3 className="atlas-city-card__name atlas-serif">{city.name}</h3>
          {country && (
            <span className="atlas-city-card__iso atlas-mono">{country.iso2}</span>
          )}
        </div>
        <div className="atlas-city-card__country">
          <span>{country?.name ?? 'Territory'}</span>
          {country && (
            <>
              <span aria-hidden="true">·</span>
              <span>{country.continent}</span>
            </>
          )}
        </div>

        <div className="atlas-city-card__status">
          {pin ? (
            <>
              <span
                className={`atlas-tier-dot atlas-tier-dot--${pin.tier} ${
                  isCounted ? 'atlas-tier-dot--counted' : ''
                }`}
                aria-hidden="true"
              />
              <span className="atlas-city-card__tier">{TIER_LABELS[pin.tier]}</span>
              {pin.year && <span className="atlas-city-card__year atlas-mono">{pin.year}</span>}
            </>
          ) : (
            <>
              <MapPin size={11} strokeWidth={1.6} aria-hidden="true" />
              <span className="atlas-city-card__unpinned">Unpinned · Click to pin</span>
            </>
          )}
        </div>

        {pin?.note && (
          <p className="atlas-city-card__note">&ldquo;{pin.note}&rdquo;</p>
        )}

        <div
          className="atlas-city-card__foot"
          style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '2px' }}
        >
          {distanceFromHomeKm !== null && !isHome && (
            <span className="atlas-city-card__dist atlas-mono">
              {distanceFromHomeKm.toLocaleString()} km from {homeCityName || 'Home'}
            </span>
          )}
          <span className="atlas-city-card__hint">Click for street map &amp; edit</span>
        </div>
      </div>
    </div>
  );
};

export default CityHoverCard;
