import React, { useMemo } from 'react';
import { geoGraticule, geoMercator, geoPath } from 'd3-geo';
import type { MultiPoint } from 'geojson';
import { Maximize2, X } from 'lucide-react';
import { CITIES_BY_ID } from '../data/citiesCatalog';
import { isCountryInDenominator } from '../engine/statsAndRules';
import type {
  CityCatalogEntry,
  CityPin,
  InsetMapBoxProps,
  InsetRegionId,
  VisitTier,
} from '../types/atlas';
import { ATLAS_PALETTES, type AtlasPalette } from './MapDefs';

const SVG_W = 340;
const SVG_H = 228;
const FRAME_PAD = 12;

function normalizeLon(lon: number): number {
  let wrapped = (((lon + 180) % 360) + 360) % 360 - 180;
  if (wrapped === -180 && lon > 0) wrapped = 180;
  return wrapped;
}

function isCoordInBounds(
  coords: [number, number],
  bounds: [[number, number], [number, number]],
): boolean {
  const [lon, lat] = coords;
  const [[minLon, minLat], [maxLon, maxLat]] = bounds;
  if (lat < minLat - 1.5 || lat > maxLat + 1.5) return false;
  if (minLon <= maxLon) {
    return lon >= minLon - 1.5 && lon <= maxLon + 1.5;
  }
  // Antimeridian crossing (e.g. Pacific)
  return lon >= minLon - 1.5 || lon <= maxLon + 1.5;
}

function getTierColor(tier: VisitTier, palette: AtlasPalette): string {
  switch (tier) {
    case 'lived':
      return palette.visited.lived;
    case 'explored':
      return palette.visited.explored;
    case 'short_stop':
      return palette.visited.short_stop;
    case 'transit':
      return palette.visited.transitInk;
    case 'wishlist':
      return palette.visited.wishlistInk;
  }
}

function starPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(2)},${(cy + Math.sin(angle) * r).toFixed(2)}`);
  }
  return pts.join(' ');
}

interface PlacedCityNode {
  id: string;
  name: string;
  coords: [number, number];
  px: number;
  py: number;
  lx: number;
  ly: number;
  anchor: 'start' | 'end' | 'middle';
  needsLeader: boolean;
  pin: CityPin | null;
  catalogEntry: CityCatalogEntry | null;
  isHome: boolean;
  isSelected: boolean;
  isHovered: boolean;
}

/** Deterministic light label relaxation so dense island/microstate clusters read cleanly with leader lines. */
function relaxLabels(nodes: PlacedCityNode[]): void {
  const minX = FRAME_PAD + 6;
  const maxX = SVG_W - FRAME_PAD - 6;
  const minY = FRAME_PAD + 12;
  const maxY = SVG_H - FRAME_PAD - 6;

  // Initial subtle radial push away from center for clustered nodes
  const cx = SVG_W / 2;
  const cy = SVG_H / 2;
  for (const n of nodes) {
    const dx = n.px - cx;
    const dy = n.py - cy;
    n.anchor = dx < -18 ? 'end' : dx > 18 ? 'start' : 'middle';
    n.lx = n.px + (n.anchor === 'end' ? -8 : n.anchor === 'start' ? 8 : 0);
    n.ly = n.py + (dy > 12 ? 12 : -7);
  }

  const labelW = (n: PlacedCityNode) => n.name.length * 5.2 + 8;
  const labelH = 11.5;

  for (let iter = 0; iter < 18; iter += 1) {
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i];
        const b = nodes[j];
        const ax = a.anchor === 'end' ? a.lx - labelW(a) : a.anchor === 'middle' ? a.lx - labelW(a) / 2 : a.lx;
        const bx = b.anchor === 'end' ? b.lx - labelW(b) : b.anchor === 'middle' ? b.lx - labelW(b) / 2 : b.lx;
        const overlapX = Math.min(ax + labelW(a), bx + labelW(b)) - Math.max(ax, bx);
        const overlapY = Math.min(a.ly + 2, b.ly + 2) - Math.max(a.ly - labelH, b.ly - labelH);
        if (overlapX > 0 && overlapY > 0) {
          const pushY = (overlapY / 2 + 1.5) * (a.ly <= b.ly ? -1 : 1);
          a.ly += pushY;
          b.ly -= pushY;
        }
      }
    }
    for (const n of nodes) {
      const half = n.anchor === 'middle' ? labelW(n) / 2 : 0;
      const rightPad = n.anchor === 'start' ? labelW(n) : half;
      const leftPad = n.anchor === 'end' ? labelW(n) : half;
      n.lx = Math.max(minX + leftPad, Math.min(maxX - rightPad, n.lx));
      n.ly = Math.max(minY, Math.min(maxY, n.ly));
    }
  }

  for (const n of nodes) {
    const dist = Math.hypot(n.lx - n.px, n.ly - n.py);
    n.needsLeader = dist > 14;
  }
}

export const InsetMapBox: React.FC<InsetMapBoxProps> = ({
  atlas,
  inset,
  allInsets,
  pins,
  rules,
  theme,
  homeCityId,
  selectedCityId,
  hoveredCityId,
  activeTool,
  onSelectInset,
  onClose,
  onZoomMainToInset,
  onSelectCity,
  onStampCity,
  onHoverCity,
}) => {
  const palette = ATLAS_PALETTES[theme];
  const clipId = `atlas-inset-clip-${inset.id}`;
  const gradId = `atlas-inset-ocean-${inset.id}`;

  const projection = useMemo(() => {
    const [[minLon, minLat], [maxLon, maxLat]] = inset.bounds;
    const crosses = minLon > maxLon;
    const proj = geoMercator();
    if (crosses) {
      const span = 360 - minLon + maxLon;
      const midLon = normalizeLon(minLon + span / 2);
      proj.rotate([-midLon, 0, 0]);
    }
    const fitPoints: MultiPoint = {
      type: 'MultiPoint',
      coordinates: [
        [minLon, minLat],
        [maxLon, minLat],
        [maxLon, maxLat],
        [minLon, maxLat],
      ],
    };
    proj.fitExtent(
      [
        [FRAME_PAD + 8, FRAME_PAD + 8],
        [SVG_W - FRAME_PAD - 8, SVG_H - FRAME_PAD - 8],
      ],
      fitPoints,
    );
    return proj;
  }, [inset.bounds]);

  const pathGenerator = useMemo(() => geoPath(projection), [projection]);

  const graticulePath = useMemo(() => {
    return pathGenerator(geoGraticule().step([5, 5])()) ?? '';
  }, [pathGenerator]);

  const countryShapes = useMemo(() => {
    return atlas.countries
      .filter((c) => c.hasGeometry && c.geometry)
      .map((c) => {
        const d = pathGenerator({
          type: 'Feature',
          properties: {},
          geometry: c.geometry!,
        });
        return d ? { country: c, d } : null;
      })
      .filter(Boolean) as Array<{ country: (typeof atlas.countries)[number]; d: string }>;
  }, [atlas.countries, pathGenerator]);

  const borderMeshPath = useMemo(() => pathGenerator(atlas.mesh) ?? '', [pathGenerator, atlas.mesh]);

  // Combine ALL pins inside bounds + unpinned featuredCityIds from this inset
  const placedNodes = useMemo<PlacedCityNode[]>(() => {
    const map = new Map<string, PlacedCityNode>();

    const addNode = (
      id: string,
      name: string,
      coords: [number, number],
      pin: CityPin | null,
      catalogEntry: CityCatalogEntry | null,
    ) => {
      if (map.has(id)) return;
      if (!isCoordInBounds(coords, inset.bounds)) return;
      const pt = projection(coords);
      if (!pt) return;
      if (
        pt[0] < FRAME_PAD + 3 ||
        pt[0] > SVG_W - FRAME_PAD - 3 ||
        pt[1] < FRAME_PAD + 3 ||
        pt[1] > SVG_H - FRAME_PAD - 3
      ) {
        return;
      }
      map.set(id, {
        id,
        name,
        coords,
        px: pt[0],
        py: pt[1],
        lx: pt[0],
        ly: pt[1],
        anchor: 'start',
        needsLeader: false,
        pin,
        catalogEntry,
        isHome: homeCityId === id,
        isSelected: selectedCityId === id,
        isHovered: hoveredCityId === id,
      });
    };

    // Pinned cities first (always show user's own pins inside the region)
    for (const pin of Object.values(pins)) {
      const cat = pin.cityId ? CITIES_BY_ID[pin.cityId] ?? null : null;
      addNode(pin.id, pin.name, pin.coords, pin, cat);
    }

    // Featured cities from the inset definition (unpinned subtle dots)
    for (const cid of inset.featuredCityIds ?? []) {
      const entry = CITIES_BY_ID[cid];
      if (!entry) continue;
      addNode(entry.id, entry.name, entry.coords, pins[entry.id] ?? null, entry);
    }

    const list = Array.from(map.values()).slice(0, 18);
    relaxLabels(list);
    return list;
  }, [pins, inset, projection, homeCityId, selectedCityId, hoveredCityId]);

  const pinnedInRegionCount = useMemo(
    () => placedNodes.filter((n) => Boolean(n.pin)).length,
    [placedNodes],
  );

  const handleCityClick = (node: PlacedCityNode) => {
    if (node.pin) {
      onSelectCity(node.pin);
    } else if (node.catalogEntry) {
      onStampCity(node.catalogEntry);
    }
  };

  return (
    <aside
      className="atlas-inset-box"
      aria-label={`${inset.label} zoomed inset map`}
      data-tool={activeTool}
    >
      <div className="atlas-inset-box__header">
        <select
          className="atlas-inset-box__select"
          aria-label="Choose regional inset"
          value={inset.id}
          onChange={(e) => onSelectInset(e.target.value as InsetRegionId)}
        >
          {allInsets.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        <div className="atlas-inset-box__actions">
          <button
            type="button"
            className="atlas-inset-box__btn"
            onClick={() => onZoomMainToInset(inset)}
            title="Zoom main map to this region"
            aria-label="Zoom main map to region"
          >
            <Maximize2 size={12} strokeWidth={1.75} />
            <span>Zoom</span>
          </button>
          <button
            type="button"
            className="atlas-inset-box__btn atlas-inset-box__btn--icon"
            onClick={onClose}
            title="Close inset map"
            aria-label="Close inset map"
          >
            <X size={13} strokeWidth={1.9} />
          </button>
        </div>
      </div>

      <div className="atlas-inset-box__canvas">
        <svg
          className="atlas-inset-box__svg"
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`${inset.label} cartographic detail plate`}
        >
          <defs>
            <clipPath id={clipId}>
              <rect
                x={FRAME_PAD}
                y={FRAME_PAD}
                width={SVG_W - FRAME_PAD * 2}
                height={SVG_H - FRAME_PAD * 2}
              />
            </clipPath>
            <radialGradient id={gradId} cx="50%" cy="50%" r="72%">
              <stop offset="0%" stopColor={palette.oceanBg} />
              <stop offset="100%" stopColor={palette.oceanDeep} />
            </radialGradient>
          </defs>

          {/* Outer matte */}
          <rect x="0" y="0" width={SVG_W} height={SVG_H} fill={palette.paperBg} />

          {/* Framed ocean plate */}
          <rect
            x={FRAME_PAD}
            y={FRAME_PAD}
            width={SVG_W - FRAME_PAD * 2}
            height={SVG_H - FRAME_PAD * 2}
            fill={`url(#${gradId})`}
          />

          <g clipPath={`url(#${clipId})`}>
            {/* Faint graticule */}
            {graticulePath && (
              <path
                d={graticulePath}
                fill="none"
                stroke={palette.graticuleMajor}
                strokeWidth="0.55"
                strokeOpacity="0.48"
              />
            )}

            {/* 5-color political pastel land masses */}
            {countryShapes.map(({ country, d }) => {
              const inDenom = isCountryInDenominator(country, rules);
              return (
                <path
                  key={country.id}
                  d={d}
                  fill={inDenom ? palette.politicalPastels[country.colorGroup % 5] : palette.excludedPastel}
                  fillOpacity={inDenom ? 1 : 0.65}
                  stroke={palette.coastStroke}
                  strokeWidth="0.6"
                  strokeLinejoin="round"
                />
              );
            })}

            {/* Crisp interior borders */}
            {borderMeshPath && (
              <path
                d={borderMeshPath}
                fill="none"
                stroke={palette.borderStroke}
                strokeWidth="0.72"
                strokeOpacity="0.58"
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            {/* Cartographic leader lines for dense island / microstate clusters */}
            <g pointerEvents="none">
              {placedNodes.map((node) =>
                node.needsLeader ? (
                  <line
                    key={`ldr-${node.id}`}
                    x1={node.px}
                    y1={node.py}
                    x2={node.lx + (node.anchor === 'end' ? 2 : node.anchor === 'start' ? -2 : 0)}
                    y2={node.ly - 2.5}
                    stroke={node.pin ? getTierColor(node.pin.tier, palette) : palette.neatlineInner}
                    strokeWidth="0.7"
                    strokeOpacity="0.62"
                    strokeDasharray={node.pin ? undefined : '1.5 1.5'}
                  />
                ) : null,
              )}
            </g>

            {/* Interactive city pins & featured dots */}
            {placedNodes.map((node) => {
              const color = node.pin ? getTierColor(node.pin.tier, palette) : palette.neatlineInner;
              const isDimmed = Boolean(node.pin && node.pin.tier === 'transit' && !rules.includeTransits);
              const payload = node.pin ?? node.catalogEntry;
              const activeBoost = node.isSelected ? 1.25 : node.isHovered ? 1.18 : 1;

              return (
                <g
                  key={`pt-${node.id}`}
                  transform={`translate(${node.px}, ${node.py})`}
                  style={{ cursor: 'pointer' }}
                  onPointerEnter={(e) => {
                    if (payload) onHoverCity(payload, { x: e.clientX, y: e.clientY });
                  }}
                  onPointerMove={(e) => {
                    if (payload) onHoverCity(payload, { x: e.clientX, y: e.clientY });
                  }}
                  onPointerLeave={() => onHoverCity(null)}
                  onClick={() => handleCityClick(node)}
                >
                  <circle r={9.5} fill="transparent" />

                  {(node.isHovered || node.isSelected) && !node.isHome && (
                    <circle
                      r={7.5 * activeBoost}
                      fill="none"
                      stroke={palette.hoverStroke}
                      strokeWidth="1.2"
                      strokeOpacity="0.82"
                    />
                  )}

                  {node.isHome ? (
                    <>
                      <circle
                        r={8.2 * activeBoost}
                        fill="none"
                        stroke={palette.homeAccent}
                        strokeWidth="1.15"
                        strokeDasharray="2.2 1.6"
                      />
                      <circle
                        r={5.8 * activeBoost}
                        fill={palette.pinHalo}
                        stroke={palette.home}
                        strokeWidth="1.6"
                      />
                      <polygon
                        points={starPoints(0, 0, 4.6 * activeBoost, 2.0 * activeBoost)}
                        fill={palette.home}
                      />
                    </>
                  ) : node.pin ? (
                    node.pin.tier === 'wishlist' ? (
                      <g transform="rotate(45)">
                        <rect
                          x={-3.8 * activeBoost}
                          y={-3.8 * activeBoost}
                          width={7.6 * activeBoost}
                          height={7.6 * activeBoost}
                          fill={palette.pinHalo}
                          stroke={color}
                          strokeWidth="1.6"
                          rx="0.6"
                        />
                        <rect
                          x={-1.5 * activeBoost}
                          y={-1.5 * activeBoost}
                          width={3 * activeBoost}
                          height={3 * activeBoost}
                          fill={color}
                        />
                      </g>
                    ) : node.pin.tier === 'transit' ? (
                      <g opacity={isDimmed ? 0.45 : 1}>
                        <circle
                          r={4.2 * activeBoost}
                          fill={palette.pinHalo}
                          stroke={color}
                          strokeWidth="1.6"
                          strokeDasharray={isDimmed ? '1.6 1.5' : undefined}
                        />
                        <circle r={1.5 * activeBoost} fill={color} />
                      </g>
                    ) : (
                      <circle
                        r={4.5 * activeBoost}
                        fill={color}
                        stroke={palette.pinHalo}
                        strokeWidth="1.5"
                      />
                    )
                  ) : (
                    /* Subtle clickable dot for unpinned featured city */
                    <circle
                      r={2.8 * activeBoost}
                      fill={palette.pinHalo}
                      stroke={palette.neatlineOuter}
                      strokeWidth="1.15"
                      fillOpacity="0.88"
                    />
                  )}
                </g>
              );
            })}

            {/* Legible city labels */}
            <g pointerEvents="none">
              {placedNodes.map((node) => (
                <text
                  key={`lbl-${node.id}`}
                  x={node.lx}
                  y={node.ly}
                  textAnchor={node.anchor}
                  fontSize={node.isHome || node.isSelected || node.isHovered ? 8.6 : 7.8}
                  fontFamily={
                    node.isHome
                      ? "'JetBrains Mono', monospace"
                      : "'IBM Plex Sans', system-ui, sans-serif"
                  }
                  fontWeight={node.isHome || node.pin || node.isHovered ? 600 : 400}
                  fill={node.isHome ? palette.home : node.pin ? palette.labelInk : palette.footerMuted}
                  paintOrder="stroke"
                  stroke={palette.labelHalo}
                  strokeWidth="2.6"
                  strokeLinejoin="round"
                >
                  {node.name}
                </text>
              ))}
            </g>
          </g>

          {/* Classic double neatline frame */}
          <rect
            x={FRAME_PAD}
            y={FRAME_PAD}
            width={SVG_W - FRAME_PAD * 2}
            height={SVG_H - FRAME_PAD * 2}
            fill="none"
            stroke={palette.neatlineInner}
            strokeWidth="0.9"
          />
          <rect
            x={FRAME_PAD - 3.5}
            y={FRAME_PAD - 3.5}
            width={SVG_W - (FRAME_PAD - 3.5) * 2}
            height={SVG_H - (FRAME_PAD - 3.5) * 2}
            fill="none"
            stroke={palette.neatlineOuter}
            strokeWidth="1.25"
            strokeOpacity="0.8"
          />
        </svg>
      </div>

      <div className="atlas-inset-box__footer">
        <span className="atlas-inset-box__hint">
          Click dot to pin · Hover for photo
        </span>
        <span className="atlas-inset-box__count">
          {pinnedInRegionCount}/{placedNodes.length} pinned
        </span>
      </div>
    </aside>
  );
};

export default InsetMapBox;
