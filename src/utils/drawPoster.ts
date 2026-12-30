import {
  geoEqualEarth,
  geoGraticule,
  geoOrthographic,
  geoNaturalEarth1,
  geoPath,
  type GeoPermissibleObjects,
  type GeoProjection,
} from 'd3-geo';
import type { MultiPoint } from 'geojson';
import { ATLAS_PALETTES } from '../components/MapDefs';
import { isPinCounted } from '../engine/statsAndRules';
import type {
  AtlasStats,
  AtlasTheme,
  CityCatalogEntry,
  CityPin,
  CountingRules,
  CountryVisit,
  WorldAtlasData,
} from '../types/atlas';

export type PosterFormat = 'portrait' | 'wide' | 'story';
export type PosterMap = 'flat' | 'globe';

export const POSTER_SIZES: Record<PosterFormat, { width: number; height: number }> = {
  portrait: { width: 2400, height: 3000 },
  wide: { width: 3000, height: 2000 },
  story: { width: 1440, height: 2560 },
};

export interface PosterSpec {
  format: PosterFormat;
  map: PosterMap;
  theme: AtlasTheme;
  title: string;
  showCountries: boolean;
  atlas: WorldAtlasData;
  pins: Record<string, CityPin>;
  visits: Record<string, CountryVisit>;
  stats: AtlasStats;
  rules: CountingRules;
  homeCity: CityPin | CityCatalogEntry | null;
}

const SERIF = 'Newsreader, Georgia, serif';
const SANS = '"IBM Plex Sans", system-ui, sans-serif';

/** Everything people live on; leaves out the empty polar bands so the land prints larger. */
const INHABITED: MultiPoint = {
  type: 'MultiPoint',
  coordinates: [
    [-168, 10],
    [180, 10],
    [0, -56],
    [0, 80],
  ],
};

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Largest size at which `text` fits the box, or the smallest allowed one. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: (size: number) => string,
  box: { width: number; height: number },
  range: { max: number; min: number },
  leading: number,
): { size: number; lines: string[] } {
  for (let size = range.max; size > range.min; size -= 2) {
    ctx.font = font(size);
    const lines = wrapText(ctx, text, box.width);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (lines.length * size * leading <= box.height && widest <= box.width) return { size, lines };
  }
  ctx.font = font(range.min);
  return { size: range.min, lines: wrapText(ctx, text, box.width) };
}

function describeTrip(spec: PosterSpec): string {
  const { stats, pins, atlas, rules } = spec;
  const years = Object.values(pins)
    .filter((p) => isPinCounted(p, atlas.byId[p.countryId], rules) && p.year !== undefined)
    .map((p) => p.year as number);
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const visited = `${count(stats.countedVisited, 'country', 'countries')}, ${count(stats.countedCitiesCount, 'city', 'cities')}`;
  if (years.length === 0) return visited;
  const from = Math.min(...years);
  const to = Math.max(...years);
  return from === to ? `${visited}, ${from}` : `${visited}, ${from} to ${to}`;
}

/** Visited countries in the order they were first reached, undated ones last. */
function listCountries(spec: PosterSpec): string[] {
  return spec.atlas.countries
    .filter((c) => {
      const pinned = Object.values(spec.pins).some(
        (p) => p.countryId === c.id && isPinCounted(p, c, spec.rules),
      );
      return pinned;
    })
    .sort(
      (a, b) =>
        (spec.visits[a.id]?.year ?? 9999) - (spec.visits[b.id]?.year ?? 9999) ||
        a.name.localeCompare(b.name),
    )
    .map((c) => c.name);
}

function drawMap(
  ctx: CanvasRenderingContext2D,
  spec: PosterSpec,
  box: { x: number; y: number; width: number; height: number },
): void {
  const p = ATLAS_PALETTES[spec.theme];
  const isGlobe = spec.map === 'globe';
  let projection: GeoProjection;

  if (isGlobe) {
    const [lon, lat] = spec.homeCity?.coords ?? [24, 22];
    projection = geoOrthographic()
      .rotate([-lon, -lat * 0.6, 0])
      .clipAngle(90)
      .scale(Math.min(box.width, box.height) / 2)
      .translate([box.x + box.width / 2, box.y + box.height / 2]);
  } else {
    projection = (spec.format === 'wide' ? geoEqualEarth() : geoNaturalEarth1())
      .rotate([-11, 0])
      .fitExtent(
        [
          [box.x + 24, box.y + 24],
          [box.x + box.width - 24, box.y + box.height - 24],
        ],
        INHABITED,
      );
  }

  const path = geoPath(projection, ctx);
  const unit = Math.min(box.width, box.height * 1.6) / 1000;
  const trace = (shape: GeoPermissibleObjects) => {
    ctx.beginPath();
    path(shape);
  };

  ctx.save();
  if (!isGlobe) {
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.clip();
    ctx.fillStyle = p.oceanBg;
    ctx.fill();
  } else {
    trace({ type: 'Sphere' });
    ctx.clip();
    ctx.fillStyle = p.oceanBg;
    ctx.fill();
  }

  trace(geoGraticule().step([15, 15])());
  ctx.strokeStyle = p.graticuleMinor;
  ctx.lineWidth = unit * 0.8;
  ctx.stroke();

  ctx.lineJoin = 'round';
  trace(spec.atlas.land);
  [22, 13, 5].forEach((bandWidth, i) => {
    ctx.strokeStyle = p.shallows[i];
    ctx.lineWidth = unit * bandWidth;
    ctx.stroke();
  });

  for (const country of spec.atlas.countries) {
    if (!country.geometry || (!isGlobe && country.continent === 'Antarctica')) continue;
    trace({ type: 'Feature', properties: {}, geometry: country.geometry });
    ctx.fillStyle = p.quietLand[country.colorGroup % 5];
    ctx.fill();
    const tier = spec.visits[country.id]?.tier;
    if (tier === 'lived' || tier === 'explored' || tier === 'short_stop') {
      ctx.globalAlpha = p.visitedOpacity;
      ctx.fillStyle = p.visited[tier];
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = p.coastStroke;
    ctx.lineWidth = unit * 0.55;
    ctx.stroke();
  }

  trace(spec.atlas.mesh);
  ctx.strokeStyle = p.borderStroke;
  ctx.lineWidth = unit * 0.9;
  ctx.stroke();

  const center = isGlobe ? projection.invert?.(projection.translate()) : null;
  for (const pin of Object.values(spec.pins)) {
    if (!isPinCounted(pin, spec.atlas.byId[pin.countryId], spec.rules)) continue;
    if (center && !isFacing(center as [number, number], pin.coords)) continue;
    const at = projection(pin.coords);
    if (!at) continue;
    const isHome = spec.homeCity?.id === pin.id;
    ctx.beginPath();
    ctx.arc(at[0], at[1], unit * (isHome ? 6 : 3.4), 0, Math.PI * 2);
    ctx.fillStyle = isHome ? p.home : p.pinHalo;
    ctx.fill();
    ctx.strokeStyle = isHome ? p.pinHalo : p.capitalStar;
    ctx.lineWidth = unit * (isHome ? 2.2 : 1);
    ctx.stroke();
  }
  ctx.restore();

  if (isGlobe) {
    const [cx, cy] = projection.translate();
    const r = projection.scale();
    const light = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, 0, cx - r * 0.1, cy - r * 0.12, r * 1.2);
    light.addColorStop(0, `rgba(255, 255, 255, ${spec.theme === 'classic' ? 0.24 : 0.09})`);
    light.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
    light.addColorStop(1, 'rgba(4, 18, 28, 0.42)');
    trace({ type: 'Sphere' });
    ctx.fillStyle = light;
    ctx.fill();
  }
}

function isFacing(center: [number, number], point: [number, number]): boolean {
  const r = Math.PI / 180;
  return (
    Math.sin(center[1] * r) * Math.sin(point[1] * r) +
      Math.cos(center[1] * r) * Math.cos(point[1] * r) * Math.cos((point[0] - center[0]) * r) >
    0.02
  );
}

export function drawPoster(canvas: HTMLCanvasElement, spec: PosterSpec): void {
  const { width, height } = POSTER_SIZES[spec.format];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the poster.');

  const p = ATLAS_PALETTES[spec.theme];
  const margin = Math.round(Math.min(width, height) * 0.055);
  const inner = width - margin * 2;
  ctx.fillStyle = p.footerBg;
  ctx.fillRect(0, 0, width, height);

  const countries = spec.showCountries ? listCountries(spec) : [];
  const mapHeight =
    spec.map === 'globe'
      ? spec.format === 'wide'
        ? height - margin * 2
        : Math.min(inner, height * (countries.length > 0 ? 0.56 : 0.66))
      : Math.min(inner * (spec.format === 'story' ? 0.72 : 0.62), height * (spec.format === 'wide' && countries.length > 0 ? 0.6 : 0.66));

  // A globe on a wide sheet sits beside the words; everything else stacks
  const isBeside = spec.format === 'wide' && spec.map === 'globe';
  const mapBox = isBeside
    ? { x: width - margin - mapHeight, y: margin, width: mapHeight, height: mapHeight }
    : { x: margin, y: margin, width: inner, height: mapHeight };
  drawMap(ctx, spec, mapBox);

  const text = isBeside
    ? { x: margin, width: inner - mapHeight - margin, top: margin, bottom: height - margin }
    : { x: margin, width: inner, top: mapBox.y + mapHeight, bottom: height - margin };
  const footerSize = Math.round(width * (isBeside ? 0.011 : 0.0135));
  const available = text.bottom - text.top - footerSize * 2.6;

  // Under a wide map there is more width than height, so the list goes in a second column
  const isSplit = spec.format === 'wide' && !isBeside && countries.length > 0;
  const columnGap = Math.round(width * 0.04);
  const titleWidth = isSplit ? (text.width - columnGap) * 0.48 : text.width;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const title = fitText(
    ctx,
    spec.title.trim() || ' ',
    (size) => `500 ${size}px ${SERIF}`,
    { width: titleWidth, height: available * (isSplit ? 0.7 : countries.length > 0 ? 0.42 : 0.62) },
    { max: Math.round(width * (spec.format === 'wide' ? 0.066 : 0.105)), min: 40 },
    1.02,
  );
  let y = text.top + title.size * (isBeside ? 0.8 : 1.25);
  ctx.fillStyle = p.footerInk;
  ctx.font = `500 ${title.size}px ${SERIF}`;
  for (const line of title.lines) {
    ctx.fillText(line, text.x, y);
    y += title.size * 1.02;
  }

  const summary = fitText(
    ctx,
    describeTrip(spec),
    (size) => `500 ${size}px ${SANS}`,
    { width: titleWidth, height: title.size },
    { max: Math.round(title.size * 0.3), min: 24 },
    1.25,
  );
  y += summary.size * 0.9 - title.size * 0.45;
  ctx.fillStyle = p.focusStroke;
  ctx.font = `500 ${summary.size}px ${SANS}`;
  for (const line of summary.lines) {
    ctx.fillText(line, text.x, y);
    y += summary.size * 1.25;
  }

  if (countries.length > 0) {
    const column = isSplit
      ? { x: text.x + titleWidth + columnGap, width: text.width - titleWidth - columnGap }
      : { x: text.x, width: text.width };
    y = isSplit ? text.top + title.size * 0.45 : y + summary.size * 0.7;
    const listing = fitText(
      ctx,
      `${countries.map((c) => c.replace(/ /g, '\u00a0')).join(', ')}.`,
      (size) => `400 ${size}px ${SERIF}`,
      { width: column.width, height: text.bottom - footerSize * 2.6 - y },
      { max: Math.round(summary.size * 1.05), min: 22 },
      1.36,
    );
    ctx.fillStyle = p.footerInk;
    ctx.font = `400 ${listing.size}px ${SERIF}`;
    for (const line of listing.lines) {
      y += listing.size * 0.3;
      ctx.fillText(line, column.x, y + listing.size * 0.7);
      y += listing.size * 1.06;
    }
  }

  ctx.fillStyle = p.footerMuted;
  ctx.font = `400 ${footerSize}px ${SANS}`;
  ctx.fillText('Atlas 193', text.x, text.bottom);
  if (spec.homeCity) {
    ctx.textAlign = 'right';
    ctx.fillText(`Home: ${spec.homeCity.name}`, text.x + text.width, text.bottom);
  }
}
