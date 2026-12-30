import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { foldText } from '../data/citiesCatalog';
import type { CityPin, WorldAtlasData } from '../types/atlas';

interface PlacesJournalProps {
  atlas: WorldAtlasData;
  pins: Record<string, CityPin>;
  onOpen: (pin: CityPin) => void;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FILTER_FROM = 12;

interface Group {
  key: string;
  title: string;
  pins: CityPin[];
}

/** Every pinned city, newest year first, with undated visits and the wishlist after them. */
export const PlacesJournal: React.FC<PlacesJournalProps> = ({ atlas, pins, onOpen }) => {
  const [filter, setFilter] = useState('');
  const all = useMemo(() => Object.values(pins), [pins]);

  const groups = useMemo<Group[]>(() => {
    const q = foldText(filter.trim());
    const matches = (pin: CityPin) =>
      !q ||
      [pin.name, atlas.byId[pin.countryId]?.name ?? '', pin.note ?? '', String(pin.year ?? '')].some(
        (field) => foldText(field).includes(q),
      );

    const byYear = new Map<number, CityPin[]>();
    const undated: CityPin[] = [];
    const wishlist: CityPin[] = [];
    for (const pin of all) {
      if (!matches(pin)) continue;
      if (pin.tier === 'wishlist') wishlist.push(pin);
      else if (pin.year === undefined) undated.push(pin);
      else byYear.set(pin.year, [...(byYear.get(pin.year) ?? []), pin]);
    }
    const byName = (a: CityPin, b: CityPin) => a.name.localeCompare(b.name);
    const byMonth = (a: CityPin, b: CityPin) => (b.month ?? 0) - (a.month ?? 0) || byName(a, b);

    const result: Group[] = [...byYear]
      .sort(([a], [b]) => b - a)
      .map(([year, list]) => ({ key: String(year), title: String(year), pins: list.sort(byMonth) }));
    if (undated.length > 0) {
      result.push({ key: 'undated', title: 'No date yet', pins: undated.sort(byName) });
    }
    if (wishlist.length > 0) {
      result.push({ key: 'wishlist', title: 'Want to go', pins: wishlist.sort(byName) });
    }
    return result;
  }, [all, atlas.byId, filter]);

  return (
    <section className="atlas-journal" aria-label="Your places">
      {all.length >= FILTER_FROM && (
        <div className="atlas-wb-search-row">
          <Search size={12} strokeWidth={1.5} aria-hidden="true" />
          <input
            type="search"
            className="atlas-input"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={`Filter your ${all.length} places by name, country, year or note`}
            aria-label="Filter your places"
          />
        </div>
      )}

      {groups.length === 0 && (
        <p className="atlas-dossier-empty">Nothing you have pinned matches “{filter.trim()}”.</p>
      )}

      {groups.map((group) => (
        <div key={group.key} className="atlas-journal__group">
          <h3 className="atlas-journal__year">
            {group.title}
            <span>{group.pins.length}</span>
          </h3>
          <ul>
            {group.pins.map((pin) => (
              <li key={pin.id}>
                <button type="button" className="atlas-journal__row" onClick={() => onOpen(pin)}>
                  <span
                    className={`atlas-tier-dot atlas-tier-dot--${pin.tier} atlas-tier-dot--counted`}
                    aria-hidden="true"
                  />
                  <span className="atlas-journal__place">
                    <strong>{pin.name}</strong> {atlas.byId[pin.countryId]?.name}
                    {pin.note && <em>{pin.note}</em>}
                  </span>
                  {pin.month && <span className="atlas-journal__month">{MONTH_NAMES[pin.month - 1]}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
};
