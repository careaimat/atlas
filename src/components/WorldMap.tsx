import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  geoDistance,
  geoEqualEarth,
  geoGraticule,
  geoInterpolate,
  geoMercator,
  geoNaturalEarth1,
  geoOrthographic,
  geoPath,
  type GeoPermissibleObjects,
  type GeoProjection,
} from 'd3-geo';
import type { LineString, MultiPoint } from 'geojson';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { CITIES_BY_COUNTRY, CITIES_BY_ID } from '../data/citiesCatalog';
import { isCountryInDenominator, isPinCounted } from '../engine/statsAndRules';
import type {
  CityPin,
  CountryFeature,
  InsetRegionDef,
  ProjectionId,
  ResolvedTransport,
  VisitTier,
  WorldMapProps,
} from '../types/atlas';
import { ATLAS_PALETTES, MAP_DEF_IDS, MapDefs, type AtlasPalette } from './MapDefs';

interface ViewTransform {
  x: number;
  y: number;
  k: number;
}

const DEFAULT_GLOBE_ROTATION: [number, number] = [-24, -22];
/** How many unpinned cities to offer on the map for the selected country. */
const SUGGESTED_CITY_LIMIT = 16;
const MOTION_SETTLE_MS = 160;
const SHALLOW_WIDTHS = [20, 12, 5];
const DRAG_THRESHOLD_PX = 4;
const PLANAR_MIN_ZOOM = 1;
const PLANAR_MAX_ZOOM = 12;
const GLOBE_MIN_ZOOM = 0.85;
const GLOBE_MAX_ZOOM = 6;

const MERCATOR_FIT_BOUNDS: MultiPoint = {
  type: 'MultiPoint',
  coordinates: [
    [-180, -58],
    [180, -58],
    [-180, 82],
    [180, 82],
  ],
};

/** Framing for the flat maps. Antarctica stays reachable by dragging but does not take up the opening view. */
const INHABITED_BOUNDS: MultiPoint = {
  type: 'MultiPoint',
  coordinates: [
    [-168, 10],
    [-170, 10],
    [0, -58],
    [0, 82],
  ],
};


const TIER_LABEL_RANK: Record<VisitTier, number> = {
  lived: 5,
  explored: 4,
  short_stop: 3,
  transit: 2,
  wishlist: 1,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeLon(lon: number): number {
  let wrapped = (((lon + 180) % 360) + 360) % 360 - 180;
  if (wrapped === -180 && lon > 0) wrapped = 180;
  return wrapped;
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

function buildAntipodeGreatCircleArc(from: [number, number], to: [number, number]): LineString {
  const deg = Math.PI / 180;
  const rad = 180 / Math.PI;
  const lon1 = from[0] * deg;
  const lat1 = from[1] * deg;

  const p1: [number, number, number] = [
    Math.cos(lat1) * Math.cos(lon1),
    Math.cos(lat1) * Math.sin(lon1),
    Math.sin(lat1),
  ];

  const ref: [number, number, number] = Math.abs(p1[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const dot = p1[0] * ref[0] + p1[1] * ref[1] + p1[2] * ref[2];
  let ux = ref[0] - dot * p1[0];
  let uy = ref[1] - dot * p1[1];
  let uz = ref[2] - dot * p1[2];
  const len = Math.hypot(ux, uy, uz) || 1;
  ux /= len;
  uy /= len;
  uz /= len;

  const coords: [number, number][] = [];
  const steps = 64;
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * Math.PI;
    const cosT = Math.cos(t);
    const sinT = Math.sin(t);
    const x = p1[0] * cosT + ux * sinT;
    const y = p1[1] * cosT + uy * sinT;
    const z = p1[2] * cosT + uz * sinT;
    if (i === 0) coords.push(from);
    else if (i === steps) coords.push(to);
    else coords.push([Math.atan2(y, x) * rad, Math.asin(clamp(z, -1, 1)) * rad]);
  }
  return { type: 'LineString', coordinates: coords };
}

function isPointOnFrontHemisphere(point: [number, number], rotation: [number, number]): boolean {
  const deg = Math.PI / 180;
  const centerLon = -rotation[0] * deg;
  const centerLat = -rotation[1] * deg;
  const lon = point[0] * deg;
  const lat = point[1] * deg;
  const cosAngle =
    Math.sin(centerLat) * Math.sin(lat) +
    Math.cos(centerLat) * Math.cos(lat) * Math.cos(lon - centerLon);
  return cosAngle > 0.01;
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

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function createPlanarProjection(
  projectionId: ProjectionId,
  width: number,
  height: number,
  padX: number,
  padY: number,
): GeoProjection {
  const extent: [[number, number], [number, number]] = [
    [padX, padY],
    [Math.max(padX + 20, width - padX), Math.max(padY + 20, height - padY)],
  ];

  if (projectionId === 'equalEarth') {
    return geoEqualEarth().rotate([-11, 0]).fitExtent(extent, INHABITED_BOUNDS);
  }
  if (projectionId === 'mercator') {
    return geoMercator()
      .clipExtent([
        [0, 0],
        [width, height],
      ])
      .fitExtent(extent, MERCATOR_FIT_BOUNDS);
  }
  return geoNaturalEarth1().rotate([-11, 0]).fitExtent(extent, INHABITED_BOUNDS);
}

/** Build bounding-box perimeter segments for an inset locator (splits cleanly across the antimeridian). */
function buildInsetLocatorSegments(bounds: [[number, number], [number, number]]): LineString[] {
  const [[minLon, minLat], [maxLon, maxLat]] = bounds;
  const buildBox = (w: number, s: number, e: number, n: number): LineString => {
    const coords: [number, number][] = [];
    const stepsLon = Math.max(4, Math.round(Math.abs(e - w) / 4));
    const stepsLat = Math.max(4, Math.round(Math.abs(n - s) / 4));
    for (let i = 0; i <= stepsLon; i += 1) coords.push([w + ((e - w) * i) / stepsLon, n]);
    for (let i = 1; i <= stepsLat; i += 1) coords.push([e, n + ((s - n) * i) / stepsLat]);
    for (let i = 1; i <= stepsLon; i += 1) coords.push([e + ((w - e) * i) / stepsLon, s]);
    for (let i = 1; i <= stepsLat; i += 1) coords.push([w, s + ((n - s) * i) / stepsLat]);
    return { type: 'LineString', coordinates: coords };
  };

  if (minLon <= maxLon) {
    return [buildBox(minLon, minLat, maxLon, maxLat)];
  }
  // Crosses antimeridian (e.g., Pacific Islands)
  return [
    buildBox(minLon, minLat, 179.9, maxLat),
    buildBox(-179.9, minLat, maxLon, maxLat),
  ];
}

function getBoundsCenter(bounds: [[number, number], [number, number]]): [number, number] {
  const [[minLon, minLat], [maxLon, maxLat]] = bounds;
  const centerLat = (minLat + maxLat) / 2;
  if (minLon <= maxLon) {
    return [(minLon + maxLon) / 2, centerLat];
  }
  const span = 360 - minLon + maxLon;
  return [normalizeLon(minLon + span / 2), centerLat];
}

function getTransportColor(transport: ResolvedTransport, palette: AtlasPalette): string {
  return palette.transport[transport];
}

function sampleLegLine(
  from: [number, number],
  to: [number, number],
  maxT: number,
  steps: number,
): LineString | null {
  if (maxT <= 0.002) return null;
  if (from[0] === to[0] && from[1] === to[1]) return null;
  const interp = geoInterpolate(from, to);
  const segCount = Math.max(2, Math.round(steps * maxT));
  const coords: [number, number][] = [];
  for (let i = 0; i <= segCount; i += 1) {
    const t = (i / segCount) * maxT;
    const pt = interp(t);
    if (Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
      coords.push(pt);
    }
  }
  return coords.length >= 2 ? { type: 'LineString', coordinates: coords } : null;
}

function getLegDashArray(
  transport: ResolvedTransport,
  strokeScale: number,
): string | undefined {
  switch (transport) {
    case 'train':
      return `${4.6 * strokeScale} ${2.5 * strokeScale}`;
    case 'car':
      return `${3.2 * strokeScale} ${2.4 * strokeScale}`;
    case 'ferry':
      return `${1.6 * strokeScale} ${2.8 * strokeScale}`;
    case 'flight':
      return undefined;
  }
}

interface CountryRenderCacheItem {
  id: string;
  country: CountryFeature;
  d: string;
}

export const WorldMap: React.FC<WorldMapProps> = ({
  atlas,
  visiblePins,
  derivedCountryVisits,
  rules,
  theme,
  projection,
  activeTool,
  displayOptions,
  diff,
  hoveredCityId,
  hoveredCountryId,
  selectedCityId,
  selectedCountryId,
  homeCity,
  showAntipode,
  antipode,
  activeInset,
  focusTarget,
  journey,
  coveredRight,
  coveredBottom,
  svgRef,
  onSelectCity,
  onCycleCityPin,
  onSelectCountry,
  onHoverCity,
  onHoverCountry,
  onFocusComplete,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 760,
  });

  const [view, setView] = useState<ViewTransform>({ x: 0, y: 0, k: 1 });
  const [globeRotation, setGlobeRotation] = useState<[number, number]>(DEFAULT_GLOBE_ROTATION);
  const [globeZoom, setGlobeZoom] = useState<number>(1);
  const [isDragging, setIsDragging] = useState(false);
  /** True while the globe turns or zooms: outlines switch to a coarse version so it stays smooth. */
  const [isMoving, setIsMoving] = useState(false);
  const settleTimerRef = useRef<number | null>(null);
  const markMoving = useCallback(() => {
    setIsMoving(true);
    if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      setIsMoving(false);
    }, MOTION_SETTLE_MS);
  }, []);
  useEffect(
    () => () => {
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    },
    [],
  );

  const animFrameRef = useRef<number | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const globeRotRef = useRef(globeRotation);
  globeRotRef.current = globeRotation;
  const globeZoomRef = useRef(globeZoom);
  globeZoomRef.current = globeZoom;

  const dragStateRef = useRef<{
    active: boolean;
    button: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    mode: 'pan' | 'spin';
    pointerCountryId: string | null;
    pointerPinId: string | null;
  } | null>(null);
  /** Fingers or pens currently down, and the last two-finger gap and midpoint. */
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; x: number; y: number } | null>(null);
  const spinVelocityRef = useRef<{ vx: number; vy: number; at: number }>({ vx: 0, vy: 0, at: 0 });

  const palette = ATLAS_PALETTES[theme];
  const isOrtho = projection === 'orthographic';

  // ResizeObserver for full-bleed responsive sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  // The sea runs to the edges of the window; panels float over it
  const marginX = 0;
  const marginY = 0;
  const innerFrame = useMemo(
    () => ({
      x: marginX,
      y: marginY,
      width: Math.max(40, size.width - marginX * 2),
      height: Math.max(40, size.height - marginY * 2),
    }),
    [size.width, size.height, marginX, marginY],
  );

  const isPortrait = size.width < size.height * 0.9;

  const globeMetrics = useMemo(() => {
    // Centre of the area that neither the panel nor the phone header covers
    const headerH = size.width < 640 ? 100 : 0;
    const cx = (size.width - coveredRight) / 2;
    const cy = headerH + (size.height - coveredBottom - headerH) / 2;
    const baseR = Math.min(size.width, size.height) * (isPortrait ? 0.47 : 0.42);
    const r = baseR * globeZoom;
    return { cx, cy, baseR, r };
  }, [size.width, size.height, globeZoom, isPortrait, coveredRight, coveredBottom]);

  const activeProjection = useMemo<GeoProjection>(() => {
    if (isOrtho) {
      return geoOrthographic()
        .clipAngle(90)
        .scale(globeMetrics.r)
        .translate([globeMetrics.cx, globeMetrics.cy])
        .rotate([globeRotation[0], globeRotation[1], 0])
        .precision(0.4);
    }
    const padX = innerFrame.x + (size.width < 640 ? 8 : 28);
    const padY = innerFrame.y + (size.width < 640 ? 8 : 40);
    return createPlanarProjection(projection, size.width, size.height, padX, padY);
  }, [
    isOrtho,
    projection,
    size.width,
    size.height,
    innerFrame.x,
    innerFrame.y,
    globeMetrics.r,
    globeMetrics.cx,
    globeMetrics.cy,
    globeRotation,
  ]);

  const pathGenerator = useMemo(() => geoPath(activeProjection), [activeProjection]);

  const spherePath = useMemo(() => {
    return pathGenerator({ type: 'Sphere' } as GeoPermissibleObjects) ?? '';
  }, [pathGenerator]);

  const graticuleMajorPath = useMemo(() => {
    return pathGenerator(geoGraticule().step([30, 30])()) ?? '';
  }, [pathGenerator]);

  const graticuleMinorPath = useMemo(() => {
    return pathGenerator(geoGraticule().step([15, 15])()) ?? '';
  }, [pathGenerator]);

  const equatorPath = useMemo(() => {
    const eq: LineString = {
      type: 'LineString',
      coordinates: Array.from({ length: 73 }, (_, i) => [-180 + i * 5, 0]),
    };
    return pathGenerator(eq) ?? '';
  }, [pathGenerator]);

  const useLite = isOrtho && isMoving;

  const borderMeshPath = useMemo(() => {
    return pathGenerator(useLite ? atlas.liteMesh : atlas.mesh) ?? '';
  }, [pathGenerator, atlas.mesh, atlas.liteMesh, useLite]);

  // At world scale the coarse outline sits hidden under the land and is far cheaper to paint
  const isZoomedIn = view.k > 1.8;
  const landPath = useMemo(
    () => pathGenerator(useLite || (!isOrtho && !isZoomedIn) ? atlas.liteLand : atlas.land) ?? '',
    [pathGenerator, atlas.land, atlas.liteLand, useLite, isOrtho, isZoomedIn],
  );

  const countryPaths = useMemo<CountryRenderCacheItem[]>(() => {
    const list: CountryRenderCacheItem[] = [];
    for (const country of atlas.countries) {
      const geometry = useLite ? country.liteGeometry : country.geometry;
      if (!geometry) continue;
      const d = pathGenerator({ type: 'Feature', properties: {}, geometry });
      if (d) {
        list.push({ id: country.id, country, d });
      }
    }
    return list;
  }, [atlas.countries, pathGenerator, useLite]);

  const diffSets = useMemo(() => {
    if (!diff) return null;
    return {
      bothCountries: new Set(diff.bothCountries),
      onlyMeCountries: new Set(diff.onlyMeCountries),
      onlyThemCountries: new Set(diff.onlyThemCountries),
      sharedWishlistCountries: new Set(diff.sharedWishlistCountries),
      bothCityIds: new Set(diff.bothCityIds),
      onlyMeCityIds: new Set(diff.onlyMeCityIds),
      onlyThemCityIds: new Set(diff.onlyThemCityIds),
      sharedWishlistCityIds: new Set(diff.sharedWishlistCityIds),
    };
  }, [diff]);

  // Latest geometry for animations, so a frame of motion never restarts the motion itself
  const latest = {
    activeProjection,
    innerFrame,
    isPortrait,
    homeCity,
    size,
    coveredRight,
    coveredBottom,
    onFocusComplete,
  };
  const latestRef = useRef(latest);
  latestRef.current = latest;

  const stopAnimation = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  const animate = useCallback(
    (duration: number, step: (eased: number) => void, onDone?: () => void) => {
      stopAnimation();
      if (prefersReducedMotion()) {
        step(1);
        onDone?.();
        return;
      }
      const startTime = performance.now();
      const tick = (now: number) => {
        const t = clamp((now - startTime) / duration, 0, 1);
        step(t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        if (t < 1) {
          animFrameRef.current = requestAnimationFrame(tick);
        } else {
          animFrameRef.current = null;
          onDone?.();
        }
      };
      animFrameRef.current = requestAnimationFrame(tick);
    },
    [stopAnimation],
  );

  /** Opening view: the whole sheet on wide screens, a readable crop on tall ones. */
  const getOpeningView = useCallback((): ViewTransform => {
    const { activeProjection: proj, innerFrame: frame, isPortrait: tall, homeCity: home } =
      latestRef.current;
    if (!tall) return { x: 0, y: 0, k: 1 };
    const top = proj([0, 80]);
    const bottom = proj([0, -56]);
    const middle = proj([home ? home.coords[0] : 20, 18]);
    if (!top || !bottom || !middle) return { x: 0, y: 0, k: 1 };
    const k = clamp((frame.height * 0.66) / Math.max(40, bottom[1] - top[1]), 1, 3);
    return {
      k,
      x: clamp(
        frame.x + frame.width / 2 - middle[0] * k,
        frame.x + frame.width - (frame.x + frame.width) * k,
        frame.x - frame.x * k,
      ),
      y: frame.y + frame.height / 2 - middle[1] * k,
    };
  }, []);

  const handleResetView = useCallback(() => {
    stopAnimation();
    const home = latestRef.current.homeCity;
    setView(getOpeningView());
    setGlobeRotation(
      home
        ? [normalizeLon(-home.coords[0]), clamp(-home.coords[1] * 0.6, -50, 50)]
        : DEFAULT_GLOBE_ROTATION,
    );
    setGlobeZoom(1);
  }, [getOpeningView, stopAnimation]);

  useEffect(() => {
    handleResetView();
  }, [projection, isPortrait, handleResetView]);

  // Fly to a country, city or region, centring it in the part of the map no panel covers
  useEffect(() => {
    if (!focusTarget) return;
    // The map is about to move away from whatever the pointer was over
    onHoverCity(null);
    onHoverCountry(null);
    const { activeProjection: proj, innerFrame: frame, coveredRight: right, coveredBottom: bottom } =
      latestRef.current;
    const freeW = Math.max(160, frame.width - right);
    const freeH = Math.max(160, frame.height - bottom);

    let targetCoord: [number, number];
    let planarTargetK = 3.2;
    let orthoTargetZoom = 1.9;

    if (focusTarget.type === 'country') {
      const country = atlas.byId[focusTarget.id];
      if (!country) {
        onFocusComplete();
        return;
      }
      const isTiny = country.isMicrostate || !country.hasGeometry;
      targetCoord = isTiny ? country.capitalCoords : country.labelPoint;
      if (isTiny) {
        planarTargetK = 7.2;
        orthoTargetZoom = 3.2;
      } else {
        const pxPerDeg = (proj.scale() * Math.PI) / 180;
        const [spanW, spanH] = country.labelSpan;
        const fit = (scale: number) =>
          Math.min(
            (freeW * 0.6) / Math.max(4, spanW * scale),
            (freeH * 0.6) / Math.max(4, spanH * scale),
          );
        planarTargetK = clamp(fit(pxPerDeg), 1.4, 7);
        orthoTargetZoom = clamp(globeZoomRef.current * fit(pxPerDeg), 1, 4.2);
      }
    } else if (focusTarget.type === 'city') {
      targetCoord = focusTarget.coords;
      planarTargetK = clamp(focusTarget.zoom ?? 5, PLANAR_MIN_ZOOM, PLANAR_MAX_ZOOM);
      orthoTargetZoom = clamp((focusTarget.zoom ?? 5) * 0.56, 1.6, 3.8);
    } else {
      const [[minLon, minLat], [maxLon, maxLat]] = focusTarget.bounds;
      targetCoord = getBoundsCenter(focusTarget.bounds);
      const p1 = proj([minLon, maxLat]);
      const p2 = proj([maxLon, minLat]);
      if (p1 && p2 && minLon <= maxLon) {
        const bw = Math.max(16, Math.abs(p2[0] - p1[0]));
        const bh = Math.max(16, Math.abs(p2[1] - p1[1]));
        planarTargetK = clamp(Math.min((freeW * 0.8) / bw, (freeH * 0.8) / bh), 1.4, 7);
      } else {
        planarTargetK = 2.6;
      }
      orthoTargetZoom = minLon > maxLon ? 1.85 : 2.5;
    }

    if (isOrtho) {
      const startRot = [...globeRotRef.current] as [number, number];
      const startZoom = globeZoomRef.current;
      let deltaLon = normalizeLon(-targetCoord[0]) - startRot[0];
      if (deltaLon > 180) deltaLon -= 360;
      if (deltaLon < -180) deltaLon += 360;
      const targetLat = clamp(-targetCoord[1], -75, 75);
      animate(
        clamp(420 + Math.abs(deltaLon) * 5, 480, 1100),
        (eased) => {
          markMoving();
          setGlobeRotation([
            normalizeLon(startRot[0] + deltaLon * eased),
            startRot[1] + (targetLat - startRot[1]) * eased,
          ]);
          setGlobeZoom(startZoom + (orthoTargetZoom - startZoom) * eased);
        },
        onFocusComplete,
      );
      return;
    }

    const pt = proj(targetCoord);
    if (!pt) {
      onFocusComplete();
      return;
    }
    const start = { ...viewRef.current };
    const targetX = frame.x + freeW / 2 - pt[0] * planarTargetK;
    const targetY = frame.y + freeH / 2 - pt[1] * planarTargetK;
    animate(
      620,
      (eased) =>
        setView({
          x: start.x + (targetX - start.x) * eased,
          y: start.y + (targetY - start.y) * eased,
          k: start.k + (planarTargetK - start.k) * eased,
        }),
      onFocusComplete,
    );
    // Runs once per target; everything that changes during the flight is read from refs
  }, [focusTarget, atlas.byId, isOrtho, animate, markMoving, onFocusComplete, onHoverCity, onHoverCountry]);

  const clampPlanarView = useCallback(
    (x: number, y: number, k: number): ViewTransform => {
      const clampedK = clamp(k, PLANAR_MIN_ZOOM, PLANAR_MAX_ZOOM);
      if (clampedK <= 1.001) return { x: 0, y: 0, k: 1 };
      const padX = size.width * 0.25;
      const padY = size.height * 0.25;
      return {
        x: clamp(x, size.width - size.width * clampedK - padX - coveredRight, padX),
        y: clamp(y, size.height - size.height * clampedK - padY - coveredBottom, padY),
        k: clampedK,
      };
    },
    [size.width, size.height, coveredRight, coveredBottom],
  );

  /** Zooms by `factor`, holding the map point under (px, py) still. */
  const zoomAt = useCallback(
    (factor: number, px: number, py: number) => {
      if (isOrtho) {
        markMoving();
        setGlobeZoom((prev) => clamp(prev * factor, GLOBE_MIN_ZOOM, GLOBE_MAX_ZOOM));
        return;
      }
      setView((prev) => {
        const nextK = clamp(prev.k * factor, PLANAR_MIN_ZOOM, PLANAR_MAX_ZOOM);
        if (nextK === prev.k) return prev;
        const ratio = nextK / prev.k;
        return clampPlanarView(px - (px - prev.x) * ratio, py - (py - prev.y) * ratio, nextK);
      });
    },
    [isOrtho, clampPlanarView, markMoving],
  );

  // React attaches wheel listeners as passive, which would let the page zoom too
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopAnimation();
      const pixels = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      // Trackpad pinches arrive as small ctrl+wheel steps and need more gain than a mouse notch
      const factor = Math.exp(-clamp(pixels, -240, 240) * (e.ctrlKey ? 0.01 : 0.0018));
      const rect = svg.getBoundingClientRect();
      zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [svgRef, stopAnimation, zoomAt]);

  const getAttrFromTarget = (target: EventTarget | null, attr: string): string | null => {
    if (!(target instanceof Element)) return null;
    const node = target.closest(`[${attr}]`);
    return node ? node.getAttribute(attr) : null;
  };

  const clientToGeoCoords = useCallback(
    (svgEl: SVGSVGElement, clientX: number, clientY: number): [number, number] | undefined => {
      if (!activeProjection.invert) return undefined;
      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return undefined;
      const sx = ((clientX - rect.left) / rect.width) * size.width;
      const sy = ((clientY - rect.top) / rect.height) * size.height;
      const projX = isOrtho ? sx : (sx - viewRef.current.x) / viewRef.current.k;
      const projY = isOrtho ? sy : (sy - viewRef.current.y) / viewRef.current.k;
      const geo = activeProjection.invert([projX, projY]);
      if (!geo || !Number.isFinite(geo[0]) || !Number.isFinite(geo[1])) return undefined;
      return [Number(geo[0].toFixed(3)), Number(geo[1].toFixed(3))];
    },
    [activeProjection, isOrtho, size.width, size.height],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.button === 2) return;
      stopAnimation();
      spinVelocityRef.current = { vx: 0, vy: 0, at: 0 };

      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointersRef.current.size === 2) {
        const [a, b] = [...pointersRef.current.values()];
        pinchRef.current = {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        };
        e.currentTarget.setPointerCapture?.(e.pointerId);
        // The second finger turns a possible tap into a gesture
        if (dragStateRef.current) dragStateRef.current.moved = true;
        return;
      }

      const pinId = getAttrFromTarget(e.target, 'data-pin-id');
      const countryId = getAttrFromTarget(e.target, 'data-country-id');

      // Pins capture click cleanly without initiating map drag
      if (pinId && e.button === 0) {
        e.stopPropagation();
        dragStateRef.current = {
          active: true,
          button: e.button,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          moved: false,
          mode: isOrtho ? 'spin' : 'pan',
          pointerCountryId: null,
          pointerPinId: pinId,
        };
        return;
      }

      e.currentTarget.setPointerCapture?.(e.pointerId);
      dragStateRef.current = {
        active: true,
        button: e.button,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
        mode: isOrtho ? 'spin' : 'pan',
        pointerCountryId: countryId,
        pointerPinId: null,
      };
    },
    [isOrtho, stopAnimation],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (pointersRef.current.has(e.pointerId)) {
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      const pinch = pinchRef.current;
      if (pinch && pointersRef.current.size >= 2) {
        const [a, b] = [...pointersRef.current.values()];
        const next = {
          dist: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)),
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        };
        const rect = e.currentTarget.getBoundingClientRect();
        zoomAt(next.dist / Math.max(12, pinch.dist), next.x - rect.left, next.y - rect.top);
        if (!isOrtho) {
          setView((prev) =>
            clampPlanarView(prev.x + next.x - pinch.x, prev.y + next.y - pinch.y, prev.k),
          );
        }
        pinchRef.current = next;
        return;
      }

      const ds = dragStateRef.current;
      if (ds && ds.active) {
        const dx = e.clientX - ds.lastX;
        const dy = e.clientY - ds.lastY;
        const totalDist = Math.hypot(e.clientX - ds.startX, e.clientY - ds.startY);
        if (totalDist > DRAG_THRESHOLD_PX && !ds.moved) {
          ds.moved = true;
          setIsDragging(true);
        }
        ds.lastX = e.clientX;
        ds.lastY = e.clientY;

        if (ds.moved && ds.mode === 'spin') {
          // One pixel of drag turns the surface under the pointer by about one pixel
          const sensitivity = 180 / (Math.PI * globeMetrics.r);
          const now = performance.now();
          const dt = Math.max(1, now - spinVelocityRef.current.at);
          spinVelocityRef.current =
            dt < 80
              ? { vx: (dx * sensitivity) / dt, vy: (dy * sensitivity) / dt, at: now }
              : { vx: 0, vy: 0, at: now };
          markMoving();
          setGlobeRotation((prev) => [
            normalizeLon(prev[0] + dx * sensitivity),
            clamp(prev[1] - dy * sensitivity, -80, 80),
          ]);
          return;
        }

        if (ds.moved && ds.mode === 'pan') {
          setView((prev) => clampPlanarView(prev.x + dx, prev.y + dy, prev.k));
          return;
        }
        return;
      }

      // Touch has no hover; showing cards there would cover the thing being tapped
      if (e.pointerType === 'touch') return;

      // Passive hover: pins take strict precedence over country polygons
      const pinId = getAttrFromTarget(e.target, 'data-pin-id');
      if (pinId) {
        const pinObj =
          visiblePins[pinId] ??
          (homeCity && homeCity.id === pinId ? homeCity : CITIES_BY_ID[pinId]);
        if (pinObj) {
          onHoverCountry(null);
          onHoverCity(pinObj, { x: e.clientX, y: e.clientY });
          return;
        }
      }

      const cid = getAttrFromTarget(e.target, 'data-country-id');
      if (hoveredCityId !== null) {
        onHoverCity(null);
      }
      if (cid) {
        onHoverCountry(cid, { x: e.clientX, y: e.clientY });
      } else if (hoveredCountryId !== null) {
        onHoverCountry(null);
      }
    },
    [
      clampPlanarView,
      visiblePins,
      homeCity,
      hoveredCityId,
      hoveredCountryId,
      onHoverCity,
      onHoverCountry,
      globeMetrics.r,
      isOrtho,
      markMoving,
      zoomAt,
    ],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      pointersRef.current.delete(e.pointerId);
      if (pinchRef.current) {
        // Lifting one finger must not fling the map or count as a tap
        if (pointersRef.current.size < 2) pinchRef.current = null;
        dragStateRef.current = null;
        setIsDragging(false);
        return;
      }

      const ds = dragStateRef.current;
      dragStateRef.current = null;
      setIsDragging(false);

      // Let the globe coast to a stop after a flick
      const { vx, vy, at } = spinVelocityRef.current;
      if (
        ds?.moved &&
        ds.mode === 'spin' &&
        performance.now() - at < 60 &&
        Math.hypot(vx, vy) > 0.02 &&
        !prefersReducedMotion()
      ) {
        let speedX = vx;
        let speedY = vy;
        let last = performance.now();
        const coast = (now: number) => {
          const dt = Math.min(40, now - last);
          last = now;
          const decay = Math.pow(0.996, dt);
          speedX *= decay;
          speedY *= decay;
          markMoving();
          setGlobeRotation((prev) => [
            normalizeLon(prev[0] + speedX * dt),
            clamp(prev[1] - speedY * dt, -80, 80),
          ]);
          animFrameRef.current =
            Math.hypot(speedX, speedY) > 0.004 ? requestAnimationFrame(coast) : null;
        };
        animFrameRef.current = requestAnimationFrame(coast);
      }

      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      if (!ds || ds.moved || ds.button !== 0) return;

      if (ds.pointerPinId) {
        const pinObj =
          visiblePins[ds.pointerPinId] ??
          (homeCity && homeCity.id === ds.pointerPinId
            ? homeCity
            : CITIES_BY_ID[ds.pointerPinId]);
        if (pinObj) onSelectCity(pinObj);
        return;
      }

      if (ds.pointerCountryId) {
        const coords = clientToGeoCoords(e.currentTarget, e.clientX, e.clientY);
        onSelectCountry(ds.pointerCountryId, coords);
      }
    },
    [visiblePins, homeCity, onSelectCity, onSelectCountry, clientToGeoCoords, markMoving],
  );

  const handlePointerLeave = useCallback(() => {
    if (!dragStateRef.current) {
      onHoverCity(null);
      onHoverCountry(null);
    }
  }, [onHoverCity, onHoverCountry]);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      const pinId = getAttrFromTarget(e.target, 'data-pin-id');
      if (!pinId) return;
      e.preventDefault();
      e.stopPropagation();
      if (visiblePins[pinId]) {
        onCycleCityPin(pinId);
      }
    },
    [visiblePins, onCycleCityPin],
  );

  // Clean 5-color political pastel land fill + optional subtle tint overlay
  const getCountryBaseAndTint = useCallback(
    (country: CountryFeature): { baseFill: string; baseOpacity: number; tintFill: string | null; tintOpacity: number } => {
      const inDenom = isCountryInDenominator(country, rules);

      if (!inDenom) {
        if (rules.standard === 'un193' && !country.isUN193) {
          return {
            baseFill: `url(#${MAP_DEF_IDS.patternExcluded})`,
            baseOpacity: 0.72,
            tintFill: null,
            tintOpacity: 0,
          };
        }
        return {
          baseFill: palette.excludedPastel,
          baseOpacity: 0.54,
          tintFill: null,
          tintOpacity: 0,
        };
      }

      const isFilled = displayOptions.showCountryTint || diffSets !== null;
      const land = isFilled ? palette.quietLand : palette.politicalPastels;
      const baseFill = land[country.colorGroup % 5];

      if (diffSets) {
        if (diffSets.bothCountries.has(country.id)) {
          return { baseFill, baseOpacity: 1, tintFill: palette.diff.both, tintOpacity: 0.78 };
        }
        if (diffSets.onlyMeCountries.has(country.id)) {
          return { baseFill, baseOpacity: 1, tintFill: palette.diff.onlyMe, tintOpacity: 0.78 };
        }
        if (diffSets.onlyThemCountries.has(country.id)) {
          return { baseFill, baseOpacity: 1, tintFill: palette.diff.onlyThem, tintOpacity: 0.78 };
        }
        if (diffSets.sharedWishlistCountries.has(country.id)) {
          return {
            baseFill,
            baseOpacity: 1,
            tintFill: palette.diff.wishlistShared,
            tintOpacity: 0.4,
          };
        }
        return { baseFill, baseOpacity: 0.9, tintFill: null, tintOpacity: 0 };
      }

      if (displayOptions.showCountryTint) {
        const derived = derivedCountryVisits[country.id];
        if (derived) {
          if (derived.tier === 'transit') {
            const pattern = rules.includeTransits
              ? MAP_DEF_IDS.patternTransitActive
              : MAP_DEF_IDS.patternTransitDim;
            return { baseFill, baseOpacity: 1, tintFill: `url(#${pattern})`, tintOpacity: 1 };
          }
          if (derived.tier === 'wishlist') {
            return {
              baseFill,
              baseOpacity: 1,
              tintFill: `url(#${MAP_DEF_IDS.patternWishlist})`,
              tintOpacity: 1,
            };
          }
          return {
            baseFill,
            baseOpacity: 1,
            tintFill: getTierColor(derived.tier, palette),
            tintOpacity: palette.visitedOpacity,
          };
        }
      }

      return { baseFill, baseOpacity: 1, tintFill: null, tintOpacity: 0 };
    },
    [rules, palette, diffSets, displayOptions.showCountryTint, derivedCountryVisits],
  );

  // Stroke and pin visual compensation across zoom levels
  const strokeScale = isOrtho ? 1 : 1 / Math.max(1, Math.pow(view.k, 0.78));
  const pinScale = isOrtho
    ? 1
    : 1 / Math.pow(Math.max(1, view.k), 0.92);
  // Small at world scale so Europe does not turn into a pile of dots, full size once zoomed in
  const pinSize = clamp(0.62 + ((isOrtho ? globeZoom : view.k) - 1) * 0.2, 0.62, 1);
  const currentZoom = isOrtho ? globeZoom : view.k;

  // Home great-circle arcs (hidden during active chronological Journey Playback)
  const homeArcs = useMemo(() => {
    if (journey.active && journey.legs.length > 0) return [];
    if (!displayOptions.showHomeArcs || !homeCity || diffSets) return [];
    const arcs: Array<{ id: string; d: string; color: string; isWishlist: boolean }> = [];
    for (const pin of Object.values(visiblePins)) {
      if (pin.id === homeCity.id) continue;
      if (pin.coords[0] === homeCity.coords[0] && pin.coords[1] === homeCity.coords[1]) continue;
      const meta = atlas.byId[pin.countryId];
      if (!meta) continue;
      const counted = isPinCounted(pin, meta, rules);
      if (!counted && pin.tier !== 'transit') continue;
      if (pin.tier === 'transit' && !rules.includeTransits) continue;
      const line: LineString = {
        type: 'LineString',
        coordinates: [homeCity.coords, pin.coords],
      };
      const d = pathGenerator(line);
      if (d) {
        arcs.push({
          id: pin.id,
          d,
          color: getTierColor(pin.tier, palette),
          isWishlist: false,
        });
      }
    }
    return arcs;
  }, [
    journey.active,
    journey.legs.length,
    displayOptions.showHomeArcs,
    homeCity,
    diffSets,
    visiblePins,
    atlas.byId,
    rules,
    pathGenerator,
    palette,
  ]);

  // Pre-sampled GeoJSON LineStrings for all journey legs (recomputed ONLY when legs array changes)
  const journeyLegGeoms = useMemo(() => {
    return journey.legs.map((leg) => ({
      index: leg.index,
      transport: leg.transport,
      line: sampleLegLine(leg.fromCoords, leg.toCoords, 1, 24),
    }));
  }, [journey.legs]);

  // Optional smooth follow camera during active playback
  useEffect(() => {
    if (!journey.active || !journey.followCamera || !journey.isPlaying || !journey.activeLeg) {
      return;
    }
    if (dragStateRef.current?.active) return;

    const leg = journey.activeLeg;
    const interp = geoInterpolate(leg.fromCoords, leg.toCoords);
    const tipGeo = interp(clamp(journey.activeLegT, 0, 1));
    if (!Number.isFinite(tipGeo[0]) || !Number.isFinite(tipGeo[1])) return;

    if (isOrtho) {
      const targetLon = normalizeLon(-tipGeo[0]);
      const targetLat = clamp(-tipGeo[1], -75, 75);
      setGlobeRotation((prev) => {
        let deltaLon = targetLon - prev[0];
        if (deltaLon > 180) deltaLon -= 360;
        if (deltaLon < -180) deltaLon += 360;
        const nextLon = normalizeLon(prev[0] + deltaLon * 0.14);
        const nextLat = prev[1] + (targetLat - prev[1]) * 0.14;
        if (Math.abs(nextLon - prev[0]) < 0.05 && Math.abs(nextLat - prev[1]) < 0.05) {
          return prev;
        }
        return [nextLon, nextLat];
      });
      return;
    }

    if (viewRef.current.k <= 1.25) return;
    const projPt = activeProjection(tipGeo);
    if (!projPt) return;
    const centerX = innerFrame.x + innerFrame.width / 2;
    const centerY = innerFrame.y + innerFrame.height / 2;
    setView((prev) => {
      const desiredX = centerX - projPt[0] * prev.k;
      const desiredY = centerY - projPt[1] * prev.k;
      const nextX = prev.x + (desiredX - prev.x) * 0.1;
      const nextY = prev.y + (desiredY - prev.y) * 0.1;
      return clampPlanarView(nextX, nextY, prev.k);
    });
  }, [
    journey.active,
    journey.followCamera,
    journey.isPlaying,
    journey.activeLeg,
    journey.activeLegT,
    isOrtho,
    activeProjection,
    innerFrame,
    clampPlanarView,
  ]);

  // Precomputed active leg + oriented craft marker + arrival pulse for 60fps playback
  const journeyRender = useMemo(() => {
    if (!journey.active || journey.legs.length === 0) return null;

    const completedCount = Math.floor(journey.progress);
    const completedPaths: Array<{
      index: number;
      transport: ResolvedTransport;
      d: string;
    }> = [];
    for (let i = 0; i < Math.min(completedCount, journeyLegGeoms.length); i += 1) {
      const g = journeyLegGeoms[i];
      if (!g.line) continue;
      const d = pathGenerator(g.line);
      if (d) {
        completedPaths.push({ index: g.index, transport: g.transport, d });
      }
    }

    let activePath: { d: string; transport: ResolvedTransport } | null = null;
    let craft: {
      x: number;
      y: number;
      deg: number;
      transport: ResolvedTransport;
    } | null = null;
    let arrivalPulse: { index: number; x: number; y: number; transport: ResolvedTransport } | null =
      null;

    const leg = journey.activeLeg;
    if (leg && journey.progress < journey.legs.length) {
      const t = clamp(journey.activeLegT, 0, 1);
      const partialLine = sampleLegLine(leg.fromCoords, leg.toCoords, t, 28);
      if (partialLine) {
        const d = pathGenerator(partialLine);
        if (d) activePath = { d, transport: leg.transport };
      }

      const interp = geoInterpolate(leg.fromCoords, leg.toCoords);
      const tipGeo = interp(t);
      const prevGeo = interp(Math.max(0, t - 0.035));
      const globeCenterGeo: [number, number] = [-globeRotation[0], -globeRotation[1]];
      const tipVisible =
        !isOrtho || geoDistance(globeCenterGeo, tipGeo) <= Math.PI / 2 - 0.01;

      if (tipVisible) {
        const p1 = activeProjection(tipGeo);
        const p0 = activeProjection(prevGeo);
        if (p1) {
          let deg = 0;
          if (p0 && (Math.abs(p1[0] - p0[0]) > 0.01 || Math.abs(p1[1] - p0[1]) > 0.01)) {
            deg = (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI;
          }
          craft = { x: p1[0], y: p1[1], deg, transport: leg.transport };
        }
      }

      if (t >= 0.85) {
        const destVisible =
          !isOrtho || geoDistance(globeCenterGeo, leg.toCoords) <= Math.PI / 2 - 0.01;
        const destPt = destVisible ? activeProjection(leg.toCoords) : null;
        if (destPt) {
          arrivalPulse = {
            index: leg.index,
            x: destPt[0],
            y: destPt[1],
            transport: leg.transport,
          };
        }
      }
    }

    return { completedPaths, activePath, craft, arrivalPulse };
  }, [journey, journeyLegGeoms, pathGenerator, activeProjection, isOrtho, globeRotation]);

  // Active Inset Locator Bounding Box on the main map
  const locatorOverlay = useMemo(() => {
    if (!activeInset) return null;
    const inset: InsetRegionDef = activeInset;
    const segments = buildInsetLocatorSegments(inset.bounds);
    const paths = segments.map((seg) => pathGenerator(seg) ?? '').filter(Boolean);
    const [[minLon, minLat], [maxLon, maxLat]] = inset.bounds;
    const labelAnchorCoord: [number, number] = [minLon, maxLat];
    const showLabel = !isOrtho || isPointOnFrontHemisphere(labelAnchorCoord, globeRotation);
    const labelPt = showLabel ? activeProjection(labelAnchorCoord) : null;
    // Also grab corner coords for crisp atlas L-brackets on non-antimeridian planar bounds
    let corners: { x0: number; y0: number; x1: number; y1: number } | null = null;
    if (!isOrtho && minLon <= maxLon) {
      const pTL = activeProjection([minLon, maxLat]);
      const pBR = activeProjection([maxLon, minLat]);
      if (pTL && pBR) {
        corners = {
          x0: Math.min(pTL[0], pBR[0]),
          y0: Math.min(pTL[1], pBR[1]),
          x1: Math.max(pTL[0], pBR[0]),
          y1: Math.max(pTL[1], pBR[1]),
        };
      }
    }
    return { inset, paths, labelPt, corners };
  }, [activeInset, pathGenerator, activeProjection, isOrtho, globeRotation]);

  // Antipode great-circle arc & marker projection
  const antipodeOverlay = useMemo(() => {
    if (!showAntipode || !antipode) return null;
    const arcGeo = buildAntipodeGreatCircleArc(antipode.homeCoords, antipode.coords);
    const arcD = pathGenerator(arcGeo) ?? '';
    const homePt = activeProjection(antipode.homeCoords);
    const antiPt = activeProjection(antipode.coords);
    const homeVisible = !isOrtho || isPointOnFrontHemisphere(antipode.homeCoords, globeRotation);
    const antiVisible = !isOrtho || isPointOnFrontHemisphere(antipode.coords, globeRotation);
    return {
      arcD,
      homePt: homeVisible ? homePt : null,
      antiPt: antiVisible ? antiPt : null,
      antiOnBack: isOrtho && !antiVisible,
    };
  }, [showAntipode, antipode, pathGenerator, activeProjection, isOrtho, globeRotation]);

  // Projected city pins (ONLY pinned cities + homeCity!)
  const projectedPins = useMemo(() => {
    const items: Array<{
      id: string;
      pin: CityPin | null;
      name: string;
      coords: [number, number];
      pt: [number, number];
      color: string;
      tier: VisitTier | 'home';
      isHome: boolean;
      isHovered: boolean;
      isSelected: boolean;
      isDimmed: boolean;
      isDiffWishlist: boolean;
      priority: number;
    }> = [];

    const seen = new Set<string>();
    const pinList = Object.values(visiblePins);

    for (const pin of pinList) {
      seen.add(pin.id);
      if (isOrtho && !isPointOnFrontHemisphere(pin.coords, globeRotation)) continue;
      const pt = activeProjection(pin.coords);
      if (!pt) continue;

      const isHome = Boolean(homeCity && homeCity.id === pin.id);
      const isHovered = hoveredCityId === pin.id;
      const isSelected = selectedCityId === pin.id;
      const isTransitDimmed = pin.tier === 'transit' && !rules.includeTransits;

      let color = getTierColor(pin.tier, palette);
      let isDiffWishlist = false;
      if (diffSets) {
        if (diffSets.bothCityIds.has(pin.id)) color = palette.diff.both;
        else if (diffSets.onlyMeCityIds.has(pin.id)) color = palette.diff.onlyMe;
        else if (diffSets.onlyThemCityIds.has(pin.id)) color = palette.diff.onlyThem;
        else if (diffSets.sharedWishlistCityIds.has(pin.id)) {
          color = palette.diff.wishlistShared;
          isDiffWishlist = true;
        }
      }

      const priority =
        (isHome ? 1000 : 0) +
        (isSelected ? 500 : 0) +
        (isHovered ? 400 : 0) +
        TIER_LABEL_RANK[pin.tier];

      items.push({
        id: pin.id,
        pin,
        name: pin.name,
        coords: pin.coords,
        pt,
        color,
        tier: pin.tier,
        isHome,
        isHovered,
        isSelected,
        isDimmed: isTransitDimmed,
        isDiffWishlist,
        priority,
      });
    }

    // Ensure Home City always renders as an unmistakable star even if unpinned or filtered by timeline
    if (homeCity && !seen.has(homeCity.id)) {
      const visibleOnGlobe = !isOrtho || isPointOnFrontHemisphere(homeCity.coords, globeRotation);
      const pt = visibleOnGlobe ? activeProjection(homeCity.coords) : null;
      if (pt) {
        items.push({
          id: homeCity.id,
          pin: null,
          name: homeCity.name,
          coords: homeCity.coords,
          pt,
          color: palette.home,
          tier: 'home',
          isHome: true,
          isHovered: hoveredCityId === homeCity.id,
          isSelected: selectedCityId === homeCity.id,
          isDimmed: false,
          isDiffWishlist: false,
          priority: 1000,
        });
      }
    }

    // Sort so high-priority pins render on top
    items.sort((a, b) => a.priority - b.priority);
    return items;
  }, [
    visiblePins,
    homeCity,
    isOrtho,
    globeRotation,
    activeProjection,
    hoveredCityId,
    selectedCityId,
    rules.includeTransits,
    palette,
    diffSets,
  ]);

  // Collision-culled city name labels (shown for Home always, or pins when zoomed >= 2.4 or toggle ON)
  const visibleLabels = useMemo(() => {
    const showAllLabels = displayOptions.showCityLabels || currentZoom >= 2.4;
    const boxes: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
    const results: Array<{
      id: string;
      text: string;
      x: number;
      y: number;
      isHome: boolean;
      isFocused: boolean;
    }> = [];

    // Highest priority first so Home / Selected / Hovered win space
    const sorted = [...projectedPins].sort((a, b) => b.priority - a.priority);
    for (const item of sorted) {
      const shouldLabel = item.isHome || item.isHovered || item.isSelected || showAllLabels;
      if (!shouldLabel) continue;

      const text = item.name;
      // Work in screen-space pixels so collision checks stay exact at every zoom
      const sx = isOrtho ? item.pt[0] : item.pt[0] * view.k + view.x;
      const sy = isOrtho ? item.pt[1] : item.pt[1] * view.k + view.y;
      if (
        sx < innerFrame.x + 8 ||
        sx > innerFrame.x + innerFrame.width - 8 ||
        sy < innerFrame.y + 8 ||
        sy > innerFrame.y + innerFrame.height - 8
      ) {
        continue;
      }

      const charW = item.isHome ? 6.4 : 6.0;
      const labelW = text.length * charW + (item.isHome ? 24 : 8);
      const labelH = item.isHome ? 18 : 14;
      const offsetX = item.isHome ? 11 : 8;
      const box = {
        x0: sx + offsetX,
        y0: sy - labelH / 2,
        x1: sx + offsetX + labelW,
        y1: sy + labelH / 2,
      };

      const collides = boxes.some(
        (b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1),
      );
      if (collides && !item.isHome && !item.isHovered && !item.isSelected) continue;

      boxes.push(box);
      results.push({
        id: item.id,
        text,
        x: item.pt[0] + (item.isHome ? 11 : 8) * pinScale,
        y: item.pt[1],
        isHome: item.isHome,
        isFocused: item.isHovered || item.isSelected,
      });
    }
    return results;
  }, [projectedPins, displayOptions.showCityLabels, currentZoom, isOrtho, view.k, view.x, view.y, innerFrame, pinScale]);

  /** Unpinned cities of the selected country, offered as small dots that can be clicked to pin. */
  const suggestedCities = useMemo(() => {
    if (!selectedCountryId || diffSets || journey.active || useLite) return [];
    const taken = projectedPins.map((p) => p.pt);
    const minGap = 26 / (isOrtho ? 1 : view.k);
    const k = isOrtho ? 1 : view.k;
    const labelW = (text: string) => text.length * 6.4 + 12;
    const placed = visibleLabels.map((l) => ({ x: l.x * k, y: l.y * k, w: labelW(l.text) }));
    const result: Array<{ id: string; name: string; pt: [number, number]; hasLabel: boolean }> = [];
    for (const city of CITIES_BY_COUNTRY[selectedCountryId] ?? []) {
      if (result.length >= SUGGESTED_CITY_LIMIT) break;
      if (visiblePins[city.id] || homeCity?.id === city.id) continue;
      if (isOrtho && !isPointOnFrontHemisphere(city.coords, globeRotation)) continue;
      const pt = activeProjection(city.coords);
      if (!pt || taken.some((t) => Math.hypot(t[0] - pt[0], t[1] - pt[1]) < minGap)) continue;
      taken.push(pt);
      const box = { x: pt[0] * k + 8, y: pt[1] * k, w: labelW(city.name) };
      const hasLabel = !placed.some(
        (b) => Math.abs(b.y - box.y) < 13 && box.x < b.x + b.w && b.x < box.x + box.w,
      );
      if (hasLabel) placed.push(box);
      result.push({ id: city.id, name: city.name, pt, hasLabel });
    }
    return result;
  }, [
    selectedCountryId,
    diffSets,
    journey.active,
    useLite,
    projectedPins,
    visibleLabels,
    visiblePins,
    homeCity,
    isOrtho,
    view.k,
    globeRotation,
    activeProjection,
  ]);

  /** Country names, shown once a country is wide enough on screen to hold its own name. */
  const countryNames = useMemo(() => {
    if (useLite) return [];
    const k = isOrtho ? 1 : view.k;
    const pxPerDeg = (activeProjection.scale() * k * Math.PI) / 180;
    const placed = visibleLabels.map((l) => {
      const w = l.text.length * 6.2 + (l.isHome ? 46 : 8);
      const x = l.x * k;
      const y = l.y * k;
      return { x0: x - 14, x1: x + w, y0: y - 9, y1: y + 9 };
    });
    const names: Array<{ id: string; text: string; x: number; y: number; size: number }> = [];
    const bySize = [...atlas.countries].sort((a, b) => b.labelSpan[0] - a.labelSpan[0]);
    for (const country of bySize) {
      if (!country.hasGeometry || country.id === selectedCountryId) continue;
      const widthPx = country.labelSpan[0] * pxPerDeg;
      const heightPx = country.labelSpan[1] * pxPerDeg;
      const fontSize = clamp((widthPx * 0.72) / (country.name.length * 0.62), 0, 15);
      if (fontSize < 9.5 || heightPx < fontSize * 1.8) continue;
      if (isOrtho) {
        const facing = geoDistance([-globeRotation[0], -globeRotation[1]], country.labelPoint);
        if (facing > 1) continue;
      }
      const pt = activeProjection(country.labelPoint);
      if (!pt) continue;
      const halfW = country.name.length * fontSize * 0.3;
      const x = pt[0] * k;
      const y = pt[1] * k;
      const box = { x0: x - halfW, x1: x + halfW, y0: y - fontSize * 0.6, y1: y + fontSize * 0.6 };
      if (placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue;
      placed.push(box);
      names.push({ id: country.id, text: country.name, x: pt[0], y: pt[1], size: fontSize / k });
    }
    return names;
  }, [useLite, isOrtho, view.k, activeProjection, visibleLabels, atlas.countries, selectedCountryId, globeRotation]);

  const handleZoomStep = useCallback(
    (factor: number) => {
      const start = isOrtho ? globeZoomRef.current : viewRef.current.k;
      let applied = 1;
      const cx = innerFrame.x + (innerFrame.width - coveredRight) / 2;
      const cy = innerFrame.y + (innerFrame.height - coveredBottom) / 2;
      if (start <= 0) return;
      animate(220, (eased) => {
        const wanted = Math.pow(factor, eased);
        zoomAt(wanted / applied, cx, cy);
        applied = wanted;
      });
    },
    [isOrtho, innerFrame, coveredRight, coveredBottom, animate, zoomAt],
  );

  // Arrow keys move the map, + and − zoom, 0 returns to the opening view
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role="radiogroup"], [role="tablist"], dialog')) return;
      if (e.key === '0') return handleResetView();
      if (e.key === '+' || e.key === '=') return handleZoomStep(1.35);
      if (e.key === '-') return handleZoomStep(1 / 1.35);
      const dx = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;
      const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
      if (!dx && !dy) return;
      e.preventDefault();
      stopAnimation();
      if (isOrtho) {
        markMoving();
        const stepDeg = 9 / globeZoomRef.current;
        setGlobeRotation((prev) => [
          normalizeLon(prev[0] + dx * stepDeg),
          clamp(prev[1] - dy * stepDeg, -80, 80),
        ]);
      } else {
        setView((prev) => clampPlanarView(prev.x + dx * 70, prev.y + dy * 70, prev.k));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleResetView, handleZoomStep, stopAnimation, markMoving, isOrtho, clampPlanarView]);

  const hoveredItem = hoveredCountryId
    ? countryPaths.find((item) => item.id === hoveredCountryId) ?? null
    : null;
  const selectedItem = selectedCountryId
    ? countryPaths.find((item) => item.id === selectedCountryId) ?? null
    : null;

  const cursorClass = isDragging
    ? 'grabbing'
    : isOrtho
      ? 'grab'
      : view.k > 1.02
        ? 'grab'
        : 'default';

  // Kept as one element so panning, hovering and replays never re-render 240 outlines
  const landStroke = isOrtho ? 1 : 1 / Math.pow(Math.max(1, Math.round(view.k * 2) / 2), 0.78);
  const countriesLayer = useMemo(
    () => (
            <g data-layer="countries">
              {countryPaths.map(({ id, country, d }) => {
                const { baseFill, baseOpacity, tintFill, tintOpacity } =
                  getCountryBaseAndTint(country);
                return (
                  <g key={id}>
                    <path
                      d={d}
                      data-country-id={id}
                      data-country-name={country.name}
                      fill={baseFill}
                      fillOpacity={baseOpacity}
                      stroke={palette.coastStroke}
                      strokeWidth={0.45 * landStroke}
                      strokeLinejoin="round"
                    />
                    {tintFill && (
                      <path
                        d={d}
                        fill={tintFill}
                        fillOpacity={tintOpacity}
                        pointerEvents="none"
                      />
                    )}
                  </g>
                );
              })}
            </g>
    ),
    [countryPaths, getCountryBaseAndTint, palette.coastStroke, landStroke],
  );

  const mapLayerTransform = isOrtho ? undefined : `translate(${view.x}, ${view.y}) scale(${view.k})`;

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: palette.paperBg,
        userSelect: 'none',
        touchAction: 'none',
      }}
    >
      <svg
        ref={svgRef}
        data-theme={theme}
        data-projection={projection}
        data-tool={activeTool}
        width="100%"
        height="100%"
        viewBox={`0 0 ${size.width} ${size.height}`}
        preserveAspectRatio="xMidYMid meet"
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          cursor: cursorClass,
          fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onContextMenu={handleContextMenu}
        role="img"
        aria-label="Atlas 193 Interactive City-Pin World Map"
      >
        <MapDefs
          theme={theme}
          rules={rules}
          isOrthographic={isOrtho}
          clipRect={innerFrame}
          clipCircle={
            isOrtho ? { cx: globeMetrics.cx, cy: globeMetrics.cy, r: globeMetrics.r } : undefined
          }
        />

        {/* Sheet paper background */}
        <rect x="0" y="0" width={size.width} height={size.height} fill={palette.paperBg} />

        {/* Planar ocean plate backdrop inside neatline */}
        {!isOrtho && (
          <rect
            x={innerFrame.x}
            y={innerFrame.y}
            width={innerFrame.width}
            height={innerFrame.height}
            fill={`url(#${MAP_DEF_IDS.oceanRadial})`}
          />
        )}

        {isOrtho && (
          <>
            <rect width={size.width} height={size.height} fill={`url(#${MAP_DEF_IDS.oceanRadial})`} />
            <circle
              cx={globeMetrics.cx}
              cy={globeMetrics.cy}
              r={globeMetrics.r * 1.24}
              fill={`url(#${MAP_DEF_IDS.globeHalo})`}
              pointerEvents="none"
            />
          </>
        )}

        <g clipPath={`url(#${MAP_DEF_IDS.frameClip})`}>
          <g transform={mapLayerTransform}>
            {/* Ocean sphere */}
            {spherePath && (
              <path
                d={spherePath}
                fill={isOrtho ? palette.oceanBg : 'none'}
                stroke={isOrtho ? palette.oceanEdge : 'none'}
                strokeWidth={isOrtho ? 1.2 : 0.7 * strokeScale}
                strokeOpacity={isOrtho ? 0.9 : 0.55}
              />
            )}

            {/* Minor graticule */}
            {graticuleMinorPath && (
              <path
                d={graticuleMinorPath}
                fill="none"
                stroke={palette.graticuleMinor}
                strokeWidth={0.45 * strokeScale}
                strokeOpacity={isOrtho ? 0.42 : 0.5}
              />
            )}

            {/* Major graticule */}
            {graticuleMajorPath && (
              <path
                d={graticuleMajorPath}
                fill="none"
                stroke={palette.graticuleMajor}
                strokeWidth={0.68 * strokeScale}
                strokeOpacity={isOrtho ? 0.65 : 0.72}
              />
            )}

            {/* Subtle dashed Equator */}
            {equatorPath && (
              <path
                d={equatorPath}
                fill="none"
                stroke={palette.neatlineInner}
                strokeWidth={0.75 * strokeScale}
                strokeDasharray={`${3.5 * strokeScale} ${3.5 * strokeScale}`}
                strokeOpacity={0.3}
              />
            )}

            {/* Shallow water: three bands hugging every coast, like the lines on an engraved chart */}
            {landPath && (
              <g pointerEvents="none" data-layer="shallows" strokeLinejoin="round" fill="none">
                {palette.shallows.map((color, i) => (
                  <path
                    key={color}
                    d={landPath}
                    stroke={color}
                    strokeWidth={SHALLOW_WIDTHS[i] * strokeScale}
                  />
                ))}
              </g>
            )}

            {/* Clean 5-color political pastel land fills */}
            {countriesLayer}

            {/* Shared interior country border mesh */}
            {borderMeshPath && (
              <path
                d={borderMeshPath}
                fill="none"
                stroke={palette.borderStroke}
                strokeWidth={0.8 * strokeScale}
                strokeOpacity={1}
                strokeLinejoin="round"
                strokeLinecap="round"
                pointerEvents="none"
              />
            )}

            {/* Selected country crisp highlight */}
            {selectedItem && (
              <path
                data-screen-only=""
                d={selectedItem.d}
                fill="none"
                stroke={palette.focusStroke}
                strokeWidth={1.85 * strokeScale}
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            {/* Hovered country subtle highlight */}
            {hoveredItem && !hoveredCityId && (
              <path
                data-screen-only=""
                d={hoveredItem.d}
                fill="#FFFFFF"
                fillOpacity={theme === 'classic' ? 0.14 : 0.08}
                stroke={palette.hoverStroke}
                strokeWidth={1.45 * strokeScale}
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            {/* Delicate curved great-circle arcs from Home City (hidden during Journey Playback) */}
            {homeArcs.length > 0 && (
              <g data-layer="home-arcs" pointerEvents="none">
                {homeArcs.map((arc) => (
                  <path
                    key={`arc-${arc.id}`}
                    d={arc.d}
                    fill="none"
                    stroke={palette.arcStroke}
                    strokeWidth={1 * strokeScale}
                    strokeOpacity={0.38}
                    strokeLinecap="round"
                  />
                ))}
              </g>
            )}

            {/* Chronological Journey Playback completed & active route tracks */}
            {journeyRender && (
              <g
                data-layer="journey-tracks"
                pointerEvents="none"
                // Its own layer, so a replay frame repaints the route and not every coastline
                style={{ willChange: 'transform' }}
              >
                {journeyRender.completedPaths.map((seg) => (
                  <path
                    key={`jdone-${seg.index}`}
                    d={seg.d}
                    fill="none"
                    stroke={getTransportColor(seg.transport, palette)}
                    strokeWidth={(seg.transport === 'flight' ? 1.55 : 1.75) * strokeScale}
                    strokeOpacity={seg.transport === 'flight' ? 0.48 : 0.78}
                    strokeDasharray={getLegDashArray(seg.transport, strokeScale)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}

                {journeyRender.activePath && (() => {
                  const color = getTransportColor(journeyRender.activePath.transport, palette);
                  return (
                    <g>
                      {/* Soft halo under-stroke */}
                      <path
                        d={journeyRender.activePath.d}
                        fill="none"
                        stroke={color}
                        strokeWidth={5.2 * strokeScale}
                        strokeOpacity="0.22"
                        strokeLinecap="round"
                      />
                      {/* Bright highlighted active leg */}
                      <path
                        d={journeyRender.activePath.d}
                        fill="none"
                        stroke={color}
                        strokeWidth={2.5 * strokeScale}
                        strokeOpacity="0.96"
                        strokeDasharray={getLegDashArray(
                          journeyRender.activePath.transport,
                          strokeScale,
                        )}
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })()}

                {/* Arrival pulse ring when approaching destination */}
                {journeyRender.arrivalPulse && (
                  <g
                    key={`arrival-${journeyRender.arrivalPulse.index}`}
                    className="atlas-arrival-pulse"
                    transform={`translate(${journeyRender.arrivalPulse.x}, ${journeyRender.arrivalPulse.y})`}
                  >
                    <circle
                      r={6 * pinScale}
                      fill="none"
                      stroke={getTransportColor(journeyRender.arrivalPulse.transport, palette)}
                      strokeWidth={2.0 * pinScale}
                      strokeOpacity="0.9"
                    >
                      <animate
                        attributeName="r"
                        from={String(4.5 * pinScale)}
                        to={String(20 * pinScale)}
                        dur="0.65s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        from="0.95"
                        to="0"
                        dur="0.65s"
                        repeatCount="indefinite"
                      />
                    </circle>
                  </g>
                )}
              </g>
            )}

            {/* Antipode great-circle arc */}
            {antipodeOverlay && antipodeOverlay.arcD && (
              <path
                d={antipodeOverlay.arcD}
                fill="none"
                stroke={palette.antipode}
                strokeWidth={1.55 * strokeScale}
                strokeDasharray={`${5 * strokeScale} ${3.5 * strokeScale}`}
                strokeOpacity={0.85}
                pointerEvents="none"
              />
            )}

            {/* Active Inset Locator Box on main map */}
            {locatorOverlay && (
              <g data-layer="inset-locator" pointerEvents="none">
                {locatorOverlay.corners && (
                  <rect
                    x={locatorOverlay.corners.x0}
                    y={locatorOverlay.corners.y0}
                    width={locatorOverlay.corners.x1 - locatorOverlay.corners.x0}
                    height={locatorOverlay.corners.y1 - locatorOverlay.corners.y0}
                    fill={palette.locatorBg}
                    fillOpacity="0.06"
                  />
                )}
                {locatorOverlay.paths.map((d, idx) => (
                  <path
                    key={`loc-${idx}`}
                    d={d}
                    fill="none"
                    stroke={palette.locatorStroke}
                    strokeWidth={1.35 * strokeScale}
                    strokeDasharray={`${4.5 * strokeScale} ${3 * strokeScale}`}
                    strokeOpacity="0.92"
                    filter={`url(#${MAP_DEF_IDS.locatorGlow})`}
                  />
                ))}
                {locatorOverlay.corners && (() => {
                  const { x0, y0, x1, y1 } = locatorOverlay.corners;
                  const tick = 7 * strokeScale;
                  return (
                    <g stroke={palette.locatorStroke} strokeWidth={2.0 * strokeScale} fill="none">
                      <polyline points={`${x0},${y0 + tick} ${x0},${y0} ${x0 + tick},${y0}`} />
                      <polyline points={`${x1 - tick},${y0} ${x1},${y0} ${x1},${y0 + tick}`} />
                      <polyline points={`${x0},${y1 - tick} ${x0},${y1} ${x0 + tick},${y1}`} />
                      <polyline points={`${x1 - tick},${y1} ${x1},${y1} ${x1},${y1 - tick}`} />
                    </g>
                  );
                })()}
                {locatorOverlay.labelPt && (
                  <g
                    transform={`translate(${locatorOverlay.labelPt[0]}, ${locatorOverlay.labelPt[1] - 6 * strokeScale})`}
                  >
                    <text
                      x="0"
                      y="0"
                      fill={palette.locatorStroke}
                      fontSize={8.5 * strokeScale}
                      fontFamily="'JetBrains Mono', monospace"
                      fontWeight="600"
                      letterSpacing="0.08em"
                      paintOrder="stroke"
                      stroke={palette.labelHalo}
                      strokeWidth={2.8 * strokeScale}
                      strokeLinejoin="round"
                    >
                      {locatorOverlay.inset.shortLabel.toUpperCase()}
                    </text>
                  </g>
                )}
              </g>
            )}

            <g data-layer="country-names" pointerEvents="none">
              {countryNames.map((n) => {
                const tier = displayOptions.showCountryTint && !diffSets
                  ? derivedCountryVisits[n.id]?.tier
                  : undefined;
                const onFill = tier === 'lived' || tier === 'explored' || tier === 'short_stop';
                return (
                  <text
                    key={n.id}
                    x={n.x}
                    y={n.y + n.size * 0.34}
                    fontSize={n.size}
                    textAnchor="middle"
                    fontFamily="Newsreader, Georgia, serif"
                    fontWeight="500"
                    letterSpacing="0.03em"
                    fill={onFill ? palette.labelOnVisited : palette.labelInk}
                    fillOpacity={onFill ? 1 : 0.82}
                    paintOrder="stroke"
                    stroke={onFill && tier ? getTierColor(tier, palette) : 'none'}
                    strokeOpacity={0.75}
                    strokeWidth={n.size * 0.22}
                    strokeLinejoin="round"
                  >
                    {n.text}
                  </text>
                );
              })}
            </g>

            {/* Cities of the selected country, one click from being pinned */}
            <g data-layer="suggested-cities" data-screen-only="">
              {suggestedCities.map(({ id, name, pt, hasLabel }) => {
                const isHot = hoveredCityId === id || selectedCityId === id;
                return (
                  <g
                    key={id}
                    transform={`translate(${pt[0]}, ${pt[1]})`}
                    data-pin-id={id}
                    style={{ cursor: 'pointer' }}
                  >
                    <circle r={13 * pinScale} fill="transparent" />
                    <circle
                      r={(isHot ? 5 : 3.4) * pinScale}
                      fill={palette.pinHalo}
                      stroke={palette.focusStroke}
                      strokeWidth={1.4 * pinScale}
                    />
                    {(hasLabel || isHot) && (
                    <text
                      x={8 * pinScale}
                      y={3.2 * pinScale}
                      fontSize={12 * pinScale}
                      fontFamily="'IBM Plex Sans', system-ui, sans-serif"
                      fontWeight={isHot ? 600 : 400}
                      fill={palette.labelInk}
                      paintOrder="stroke"
                      stroke={palette.labelHalo}
                      strokeWidth={2.8 * pinScale}
                      strokeLinejoin="round"
                    >
                      {name}
                    </text>
                    )}
                  </g>
                );
              })}
            </g>

            {/* City Pins Layer (ONLY pinned cities + Home City!) */}
            <g data-layer="city-pins">
              {projectedPins.map((item) => {
                const { id, pt, color, tier, isHome, isHovered, isSelected, isDimmed } = item;
                const boost = isSelected ? 1.28 : isHovered ? 1.18 : 1;
                const baseR =
                  (tier === 'lived' ? 5.2 : tier === 'explored' ? 4.7 : tier === 'short_stop' ? 4.2 : 4.0) *
                  pinScale *
                  pinSize *
                  boost;

                return (
                  <g
                    key={id}
                    transform={`translate(${pt[0]}, ${pt[1]})`}
                    data-pin-id={id}
                    style={{ cursor: 'pointer' }}
                  >
                    {/* Generous invisible hit target for easy click/hover */}
                    <circle
                      r={Math.max(10 * pinScale, baseR * 2.1)}
                      fill="transparent"
                      data-pin-id={id}
                    />

                    {/* Selection / Hover focus ring */}
                    {(isHovered || isSelected) && !isHome && (
                      <circle
                        r={baseR + 3.4 * pinScale}
                        fill="none"
                        stroke={palette.hoverStroke}
                        strokeWidth={1.3 * pinScale}
                        strokeOpacity="0.8"
                        pointerEvents="none"
                      />
                    )}

                    {isHome ? (
                      <g filter={`url(#${MAP_DEF_IDS.homeGlow})`} pointerEvents="none">
                        <circle
                          r={9.5 * pinScale * boost}
                          fill="none"
                          stroke={palette.homeAccent}
                          strokeWidth={1.25 * pinScale}
                          strokeDasharray={`${2.4 * pinScale} ${1.8 * pinScale}`}
                          strokeOpacity="0.9"
                        />
                        <circle
                          r={6.4 * pinScale * boost}
                          fill={palette.pinHalo}
                          stroke={palette.home}
                          strokeWidth={1.8 * pinScale}
                        />
                        <polygon
                          points={starPoints(0, 0, 5.2 * pinScale * boost, 2.3 * pinScale * boost)}
                          fill={palette.home}
                        />
                      </g>
                    ) : tier === 'wishlist' ? (
                      <g
                        transform="rotate(45)"
                        filter={useLite ? undefined : `url(#${MAP_DEF_IDS.pinShadow})`}
                        pointerEvents="none"
                      >
                        <rect
                          x={-baseR * 0.88}
                          y={-baseR * 0.88}
                          width={baseR * 1.76}
                          height={baseR * 1.76}
                          fill={palette.pinHalo}
                          stroke={color}
                          strokeWidth={1.8 * pinScale}
                          rx={0.8 * pinScale}
                        />
                        <rect
                          x={-baseR * 0.36}
                          y={-baseR * 0.36}
                          width={baseR * 0.72}
                          height={baseR * 0.72}
                          fill={color}
                          fillOpacity="0.78"
                        />
                      </g>
                    ) : tier === 'transit' ? (
                      <g opacity={isDimmed ? 0.45 : 1} pointerEvents="none">
                        <circle
                          r={baseR}
                          fill={palette.pinHalo}
                          fillOpacity="0.88"
                          stroke={color}
                          strokeWidth={1.85 * pinScale}
                          strokeDasharray={
                            isDimmed ? `${1.8 * pinScale} ${1.6 * pinScale}` : undefined
                          }
                        />
                        <circle r={baseR * 0.34} fill={color} fillOpacity={isDimmed ? 0.45 : 0.9} />
                      </g>
                    ) : (
                      <g filter={useLite ? undefined : `url(#${MAP_DEF_IDS.pinShadow})`} pointerEvents="none">
                        <circle
                          r={baseR}
                          fill={color}
                          stroke={palette.pinHalo}
                          strokeWidth={1.7 * pinScale * pinSize}
                        />
                        {tier === 'lived' && (
                          <circle
                            r={baseR * 0.38}
                            fill={palette.pinHalo}
                            fillOpacity="0.92"
                          />
                        )}
                      </g>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Collision-culled City Name Labels */}
            <g data-layer="city-labels" pointerEvents="none">
              {visibleLabels.map((lbl) =>
                lbl.isHome ? (
                  <g key={`lbl-${lbl.id}`} transform={`translate(${lbl.x}, ${lbl.y})`}>
                    <text
                      x="0"
                      y={3.2 * pinScale}
                      fontSize={12.5 * pinScale}
                      fontFamily="'IBM Plex Sans', system-ui, sans-serif"
                      fontWeight="600"
                      fill={palette.home}
                      paintOrder="stroke"
                      stroke={palette.labelHalo}
                      strokeWidth={3.4 * pinScale}
                      strokeLinejoin="round"
                    >
                      {lbl.text}
                    </text>
                  </g>
                ) : (
                  <text
                    key={`lbl-${lbl.id}`}
                    x={lbl.x}
                    y={lbl.y + 3 * pinScale}
                    fontSize={(lbl.isFocused ? 12.5 : 11.5) * pinScale}
                    fontFamily="'IBM Plex Sans', system-ui, sans-serif"
                    fontWeight={lbl.isFocused ? 600 : 500}
                    fill={palette.labelInk}
                    paintOrder="stroke"
                    stroke={palette.labelHalo}
                    strokeWidth={2.8 * pinScale}
                    strokeLinejoin="round"
                  >
                    {lbl.text}
                  </text>
                ),
              )}
            </g>

            {/* Oriented Moving Craft SVG Marker during Journey Playback */}
            {journeyRender?.craft && (() => {
              const { x, y, deg, transport } = journeyRender.craft;
              const craftColor = getTransportColor(transport, palette);
              const s = pinScale * 1.15;
              return (
                <g
                  data-layer="journey-craft"
                  pointerEvents="none"
                  transform={`translate(${x}, ${y}) rotate(${deg.toFixed(1)}) scale(${s.toFixed(3)})`}
                  filter={`url(#${MAP_DEF_IDS.craftGlow})`}
                >
                  {transport === 'flight' ? (
                    <path
                      d="M 10,0 L 3,-1.6 L -1.5,-8 L -3.8,-8 L -1.5,-1.6 L -6.8,-1.1 L -8.6,-3.8 L -10,-3.8 L -9,0 L -10,3.8 L -8.6,3.8 L -6.8,1.1 L -1.5,1.6 L -3.8,8 L -1.5,8 L 3,1.6 Z"
                      fill={craftColor}
                      stroke={palette.pinHalo}
                      strokeWidth="1.7"
                      strokeLinejoin="round"
                      paintOrder="stroke"
                    />
                  ) : transport === 'ferry' ? (
                    <path
                      d="M 9,0 L 2,4.6 L -8.2,4.2 L -5.6,0 L -8.2,-4.2 L 2,-4.6 Z"
                      fill={craftColor}
                      stroke={palette.pinHalo}
                      strokeWidth="1.7"
                      strokeLinejoin="round"
                      paintOrder="stroke"
                    />
                  ) : (
                    <path
                      d="M 9,0 L -2.2,5.6 L -7.6,5.6 L -4.2,0 L -7.6,-5.6 L -2.2,-5.6 Z"
                      fill={craftColor}
                      stroke={palette.pinHalo}
                      strokeWidth="1.7"
                      strokeLinejoin="round"
                      paintOrder="stroke"
                    />
                  )}
                </g>
              );
            })()}

            {/* Antipode surveyor reticle */}
            {antipodeOverlay && antipodeOverlay.antiPt && (
              <g
                data-layer="antipode"
                pointerEvents="none"
                transform={`translate(${antipodeOverlay.antiPt[0]}, ${antipodeOverlay.antiPt[1]})`}
                filter={`url(#${MAP_DEF_IDS.antipodeGlow})`}
              >
                <circle
                  r={10.5 * strokeScale}
                  fill="none"
                  stroke={palette.antipode}
                  strokeWidth={1.25 * strokeScale}
                  strokeOpacity="0.92"
                />
                <circle
                  r={4.2 * strokeScale}
                  fill="none"
                  stroke={palette.antipode}
                  strokeWidth={1.4 * strokeScale}
                />
                <circle r={1.8 * strokeScale} fill={palette.antipode} />
                <line
                  x1={-15.5 * strokeScale}
                  y1="0"
                  x2={-6.5 * strokeScale}
                  y2="0"
                  stroke={palette.antipode}
                  strokeWidth={1.25 * strokeScale}
                />
                <line
                  x1={6.5 * strokeScale}
                  y1="0"
                  x2={15.5 * strokeScale}
                  y2="0"
                  stroke={palette.antipode}
                  strokeWidth={1.25 * strokeScale}
                />
                <line
                  x1="0"
                  y1={-15.5 * strokeScale}
                  x2="0"
                  y2={-6.5 * strokeScale}
                  stroke={palette.antipode}
                  strokeWidth={1.25 * strokeScale}
                />
                <line
                  x1="0"
                  y1={6.5 * strokeScale}
                  x2="0"
                  y2={15.5 * strokeScale}
                  stroke={palette.antipode}
                  strokeWidth={1.25 * strokeScale}
                />
              </g>
            )}
          </g>

          {/* Subtle globe limb shading */}
          {isOrtho && (
            <circle
              cx={globeMetrics.cx}
              cy={globeMetrics.cy}
              r={globeMetrics.r}
              fill={`url(#${MAP_DEF_IDS.globeShade})`}
              pointerEvents="none"
            />
          )}
        </g>

        {/* Orthographic edge & far-hemisphere antipode pill */}
        {isOrtho && (
          <g pointerEvents="none">
            {antipodeOverlay?.antiOnBack && (() => {
              const hintY = diff
                ? Math.max(134, globeMetrics.cy - globeMetrics.r + 30)
                : Math.max(84, globeMetrics.cy - globeMetrics.r + 30);
              const pillW = 304;
              const pillH = 22;
              return (
                <g transform={`translate(${globeMetrics.cx}, ${hintY})`}>
                  <rect
                    x={-pillW / 2}
                    y={-pillH / 2}
                    width={pillW}
                    height={pillH}
                    rx={pillH / 2}
                    fill={palette.paperBg}
                    fillOpacity="0.9"
                    stroke={palette.antipode}
                    strokeOpacity="0.48"
                    strokeWidth="0.9"
                  />
                  <text
                    x="0"
                    y="3.5"
                    textAnchor="middle"
                    fill={palette.antipode}
                    fontSize="10"
                    fontFamily="'JetBrains Mono', monospace"
                    letterSpacing="0.06em"
                  >
                    Antipode is on the far side. Drag to turn the globe
                  </text>
                </g>
              );
            })()}
          </g>
        )}

      </svg>

      {/* Compact floating zoom pill outside SVG so exports stay pure cartography */}
      <div
        className="atlas-zoom-controls"
        role="group"
        aria-label="Map zoom controls"
        style={{
          position: 'absolute',
          ...(size.width < 640
            ? { right: 8, bottom: coveredBottom > 0 ? coveredBottom + 8 : 164, flexDirection: 'row' }
            : {
                right: 18 + coveredRight,
                top: '50%',
                transform: 'translateY(-50%)',
                flexDirection: 'column',
              }),
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          padding: 3,
          borderRadius: 999,
          border: 'none',
          backgroundColor:
            theme === 'classic'
              ? 'rgba(252, 251, 248, 0.94)'
              : theme === 'blueprint'
                ? 'rgba(11, 31, 51, 0.88)'
                : 'rgba(19, 25, 31, 0.88)',
          backdropFilter: 'blur(8px)',
          boxShadow: '0 8px 28px rgba(12, 32, 44, 0.18)',
          zIndex: 12,
        }}
      >
        <button
          type="button"
          onClick={() => handleZoomStep(1.35)}
          title="Zoom in"
          aria-label="Zoom in"
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: 'none',
            background: 'transparent',
            color: palette.footerInk,
            display: 'grid',
            placeItems: 'center',
            cursor: 'pointer',
          }}
        >
          <Plus size={14} strokeWidth={2} />
        </button>
        <span
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 9,
            color: palette.labelInk,
            letterSpacing: '0.02em',
            lineHeight: 1,
            padding: '2px 0',
          }}
        >
          {currentZoom.toFixed(1)}×
        </span>
        <button
          type="button"
          onClick={() => handleZoomStep(1 / 1.35)}
          title="Zoom out"
          aria-label="Zoom out"
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: 'none',
            background: 'transparent',
            color: palette.footerInk,
            display: 'grid',
            placeItems: 'center',
            cursor: 'pointer',
          }}
        >
          <Minus size={14} strokeWidth={2} />
        </button>
        <div
          style={{
            width: 16,
            height: 1,
            backgroundColor: `${palette.neatlineInner}44`,
            margin: '1px 0',
          }}
        />
        <button
          type="button"
          onClick={handleResetView}
          title="Reset view (0)"
          aria-label="Reset map view"
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: 'none',
            background: 'transparent',
            color: palette.footerInk,
            display: 'grid',
            placeItems: 'center',
            cursor: 'pointer',
          }}
        >
          <Maximize2 size={12} strokeWidth={2} />
        </button>
      </div>
    </div>
  );
};

export default WorldMap;
