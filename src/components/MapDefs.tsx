import React from 'react';
import type { AtlasTheme, CountingRules } from '../types/atlas';

export interface AtlasPalette {
  paperBg: string;
  oceanBg: string;
  oceanEdge: string;
  oceanDeep: string;
  /** Water next to land, from the widest band to the one touching the shore. */
  shallows: [string, string, string];
  /** Glow around the globe. */
  atmosphere: string;
  graticuleMajor: string;
  graticuleMinor: string;
  neatlineOuter: string;
  neatlineInner: string;
  labelInk: string;
  labelHalo: string;
  borderStroke: string;
  coastStroke: string;
  hoverStroke: string;
  focusStroke: string;
  politicalPastels: [string, string, string, string, string];
  /** Land colours while visited countries are filled in, quiet enough for the fills to stand out. */
  quietLand: [string, string, string, string, string];
  visitedOpacity: number;
  /** Country names over filled land. */
  labelOnVisited: string;
  excludedPastel: string;
  visited: {
    lived: string;
    explored: string;
    short_stop: string;
    transitInk: string;
    transitBg: string;
    wishlistInk: string;
    wishlistBg: string;
  };
  diff: {
    both: string;
    onlyMe: string;
    onlyThem: string;
    neither: string;
    wishlistShared: string;
  };
  antipode: string;
  home: string;
  homeAccent: string;
  pinHalo: string;
  arcStroke: string;
  locatorStroke: string;
  locatorBg: string;
  transport: {
    flight: string;
    train: string;
    car: string;
    ferry: string;
  };
  capitalStar: string;
  capitalHalo: string;
  microRing: string;
  footerBg: string;
  footerInk: string;
  footerMuted: string;
  footerRule: string;
  vignetteOpacity: number;
}

export const ATLAS_PALETTES: Record<AtlasTheme, AtlasPalette> = {
  classic: {
    paperBg: '#B3CFDA',
    oceanBg: '#B3CFDA',
    oceanEdge: '#8DB0BF',
    oceanDeep: '#8FB5C5',
    shallows: ['#BDD7E0', '#C9E0E6', '#D8EAEC'],
    atmosphere: '#FFFFFF',
    graticuleMajor: '#9DBECB',
    graticuleMinor: '#A8C7D3',
    neatlineOuter: '#2A3E4C',
    neatlineInner: '#6E8796',
    labelInk: '#4B5856',
    labelHalo: '#FBFAF6',
    borderStroke: '#C9BFAA',
    coastStroke: '#8FA7A8',
    hoverStroke: '#1A2934',
    focusStroke: '#9E3A26',
    politicalPastels: ['#F4E9D8', '#E3EBD9', '#EBDDE0', '#E6E3EE', '#F1ECCF'],
    quietLand: ['#F7F3EA', '#F5F0E5', '#F8F5ED', '#F3EEE2', '#F6F2E8'],
    visitedOpacity: 0.92,
    labelOnVisited: '#FFFDF8',
    excludedPastel: '#E6E6DF',
    visited: {
      lived: '#BF4330',
      explored: '#2E7D62',
      short_stop: '#E0A033',
      transitInk: '#4E6371',
      transitBg: '#E4ECEF',
      wishlistInk: '#8A6D4B',
      wishlistBg: '#F6F0E6',
    },
    diff: {
      both: '#2E6F5E',
      onlyMe: '#B85334',
      onlyThem: '#3A6FA3',
      neither: '#E7EBED',
      wishlistShared: '#D19F38',
    },
    antipode: '#9E3A26',
    home: '#A93822',
    homeAccent: '#D9A03C',
    pinHalo: '#FFFDF8',
    arcStroke: '#7A3B2E',
    locatorStroke: '#9E3A26',
    locatorBg: '#9E3A26',
    transport: {
      flight: '#9E3A26',
      train: '#B56B1E',
      car: '#8C5E2A',
      ferry: '#255C7E',
    },
    capitalStar: '#18242C',
    capitalHalo: '#FFFDF8',
    microRing: '#2A3E4C',
    footerBg: '#FBFAF6',
    footerInk: '#1D2D38',
    footerMuted: '#586B78',
    footerRule: '#C7BFA9',
    vignetteOpacity: 0.42,
  },
  blueprint: {
    paperBg: '#0D2B47',
    oceanBg: '#0D2B47',
    oceanEdge: '#2F6189',
    oceanDeep: '#071D33',
    shallows: ['#113452', '#163F60', '#1D4C70'],
    atmosphere: '#6FB7E8',
    graticuleMajor: '#1C4567',
    graticuleMinor: '#153A59',
    neatlineOuter: '#A7CBE6',
    neatlineInner: '#4A7BA3',
    labelInk: '#CFE3F2',
    labelHalo: '#0B2035',
    borderStroke: '#0F3150',
    coastStroke: '#4D83AB',
    hoverStroke: '#FFFFFF',
    focusStroke: '#F0B660',
    politicalPastels: ['#1B3F5E', '#1F4668', '#173754', '#234C70', '#1C4161'],
    quietLand: ['#2A587C', '#2D5C81', '#275376', '#2F5F85', '#2B5A7E'],
    visitedOpacity: 0.95,
    labelOnVisited: '#FFFFFF',
    excludedPastel: '#132D46',
    visited: {
      lived: '#EE7558',
      explored: '#35A284',
      short_stop: '#EDB64F',
      transitInk: '#93BCD9',
      transitBg: '#163652',
      wishlistInk: '#A7CBE6',
      wishlistBg: '#173A58',
    },
    diff: {
      both: '#3DA688',
      onlyMe: '#E06D53',
      onlyThem: '#5BA9E8',
      neither: '#15324D',
      wishlistShared: '#E0B454',
    },
    antipode: '#F08A6E',
    home: '#E88358',
    homeAccent: '#F3C469',
    pinHalo: '#0B2035',
    arcStroke: '#F0BC57',
    locatorStroke: '#F0B660',
    locatorBg: '#F0B660',
    transport: {
      flight: '#F0B660',
      train: '#E07A5F',
      car: '#D4A44A',
      ferry: '#5EB6E5',
    },
    capitalStar: '#FFFFFF',
    capitalHalo: '#0F2942',
    microRing: '#A7CBE6',
    footerBg: '#0A2239',
    footerInk: '#E7F3FC',
    footerMuted: '#88B3D6',
    footerRule: '#2B577D',
    vignetteOpacity: 0.55,
  },
  night: {
    paperBg: '#10171F',
    oceanBg: '#10171F',
    oceanEdge: '#2C3A47',
    oceanDeep: '#090D12',
    shallows: ['#141D26', '#19242E', '#202D38'],
    atmosphere: '#5C7F9E',
    graticuleMajor: '#1E2934',
    graticuleMinor: '#18222B',
    neatlineOuter: '#8B98A6',
    neatlineInner: '#3D4854',
    labelInk: '#C9D1D8',
    labelHalo: '#0D1218',
    borderStroke: '#151D25',
    coastStroke: '#4C5A67',
    hoverStroke: '#F5EFE5',
    focusStroke: '#E8775F',
    politicalPastels: ['#20272F', '#242C31', '#27242C', '#1E262E', '#252A27'],
    quietLand: ['#303B46', '#333E49', '#2D3842', '#35414D', '#313C47'],
    visitedOpacity: 0.95,
    labelOnVisited: '#FFFFFF',
    excludedPastel: '#171D23',
    visited: {
      lived: '#DD5E48',
      explored: '#2F9A7B',
      short_stop: '#D9A23C',
      transitInk: '#8798A8',
      transitBg: '#1B222A',
      wishlistInk: '#B39C7B',
      wishlistBg: '#20242A',
    },
    diff: {
      both: '#3E997F',
      onlyMe: '#D95B43',
      onlyThem: '#5A97CC',
      neither: '#1B2229',
      wishlistShared: '#D4A54D',
    },
    antipode: '#E8775F',
    home: '#DF694B',
    homeAccent: '#EAB656',
    pinHalo: '#0D1218',
    arcStroke: '#E3B45C',
    locatorStroke: '#E8775F',
    locatorBg: '#E8775F',
    transport: {
      flight: '#E8775F',
      train: '#E5A94C',
      car: '#C9973E',
      ferry: '#4DA6CC',
    },
    capitalStar: '#F5EFE5',
    capitalHalo: '#11161C',
    microRing: '#B0BAC4',
    footerBg: '#0E141B',
    footerInk: '#EDE8DE',
    footerMuted: '#8B98A6',
    footerRule: '#2C3640',
    vignetteOpacity: 0.6,
  },
};

export const MAP_DEF_IDS = {
  oceanRadial: 'atlas-ocean-radial',
  insetOceanRadial: 'atlas-inset-ocean-radial',
  globeShade: 'atlas-globe-shade',
  globeHalo: 'atlas-globe-halo',
  paperGrain: 'atlas-paper-grain',
  patternTransitActive: 'atlas-pat-transit-active',
  patternTransitDim: 'atlas-pat-transit-dim',
  patternWishlist: 'atlas-pat-wishlist',
  patternWishlistShared: 'atlas-pat-wishlist-shared',
  patternExcluded: 'atlas-pat-excluded',
  pinShadow: 'atlas-pin-shadow',
  homeGlow: 'atlas-home-glow',
  craftGlow: 'atlas-craft-glow',
  locatorGlow: 'atlas-locator-glow',
  microHalo: 'atlas-micro-halo',
  antipodeGlow: 'atlas-antipode-glow',
  frameClip: 'atlas-frame-clip',
} as const;

export interface MapDefsProps {
  theme: AtlasTheme;
  rules: CountingRules;
  isOrthographic: boolean;
  clipRect?: { x: number; y: number; width: number; height: number };
  clipCircle?: { cx: number; cy: number; r: number };
}

export const MapDefs: React.FC<MapDefsProps> = ({
  theme,
  rules,
  isOrthographic,
  clipRect,
  clipCircle,
}) => {
  const p = ATLAS_PALETTES[theme];
  const transitStrokeOpacity = rules.includeTransits ? 0.85 : 0.34;
  const transitBgOpacity = rules.includeTransits ? 1 : 0.52;

  return (
    <defs>
      {/* Subtle ocean radial gradient for planar maps */}
      <radialGradient id={MAP_DEF_IDS.oceanRadial} cx="50%" cy="46%" r="78%">
        <stop offset="0%" stopColor={p.oceanBg} stopOpacity="1" />
        <stop offset="45%" stopColor={p.oceanBg} stopOpacity="1" />
        <stop offset="100%" stopColor={p.oceanDeep} stopOpacity="1" />
      </radialGradient>

      {/* Richer coastal vignette gradient for zoomed InsetMapBox plates */}
      <radialGradient id={MAP_DEF_IDS.insetOceanRadial} cx="50%" cy="50%" r="72%">
        <stop offset="0%" stopColor={p.oceanBg} stopOpacity="1" />
        <stop offset="76%" stopColor={p.oceanBg} stopOpacity="1" />
        <stop offset="100%" stopColor={p.oceanDeep} stopOpacity="1" />
      </radialGradient>

      {/* Light from the upper left, falling off to a dark far edge */}
      <radialGradient id={MAP_DEF_IDS.globeShade} cx="36%" cy="30%" r="74%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity={theme === 'classic' ? 0.26 : 0.12} />
        <stop offset="42%" stopColor="#FFFFFF" stopOpacity="0" />
        <stop offset="72%" stopColor="#04121C" stopOpacity={theme === 'classic' ? 0.08 : 0.2} />
        <stop offset="100%" stopColor="#04121C" stopOpacity={theme === 'classic' ? 0.42 : 0.5} />
      </radialGradient>
      <radialGradient id={MAP_DEF_IDS.globeHalo} cx="50%" cy="50%" r="50%">
        <stop offset="80%" stopColor={p.atmosphere} stopOpacity={theme === 'classic' ? 0.75 : 0.42} />
        <stop offset="87%" stopColor={p.atmosphere} stopOpacity={theme === 'classic' ? 0.3 : 0.14} />
        <stop offset="100%" stopColor={p.atmosphere} stopOpacity="0" />
      </radialGradient>

      {/* Lightweight subtle paper grain */}
      <filter id={MAP_DEF_IDS.paperGrain} x="0%" y="0%" width="100%" height="100%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.72"
          numOctaves={2}
          seed={7}
          result="noise"
        />
        <feColorMatrix
          type="matrix"
          values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.03 0"
          in="noise"
          result="tinted"
        />
        <feComposite in="tinted" in2="SourceGraphic" operator="over" />
      </filter>

      {/* Crisp soft shadow under city pins */}
      <filter id={MAP_DEF_IDS.pinShadow} x="-80%" y="-80%" width="260%" height="260%">
        <feDropShadow
          dx="0"
          dy="1"
          stdDeviation="1.4"
          floodColor="#000000"
          floodOpacity={theme === 'classic' ? 0.28 : 0.52}
        />
      </filter>

      {/* Warm compass glow for Home City star */}
      <filter id={MAP_DEF_IDS.homeGlow} x="-120%" y="-120%" width="340%" height="340%">
        <feGaussianBlur stdDeviation="2.6" result="blur" />
        <feFlood floodColor={p.homeAccent} floodOpacity={theme === 'classic' ? 0.55 : 0.7} result="col" />
        <feComposite in="col" in2="blur" operator="in" result="glow" />
        <feMerge>
          <feMergeNode in="glow" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>

      {/* Crisp subtle shadow/glow for Journey Playback moving craft */}
      <filter id={MAP_DEF_IDS.craftGlow} x="-120%" y="-120%" width="340%" height="340%">
        <feDropShadow
          dx="0"
          dy="1"
          stdDeviation="1.8"
          floodColor="#000000"
          floodOpacity={theme === 'classic' ? 0.34 : 0.65}
        />
      </filter>

      {/* Active Transit hatch pattern */}
      <pattern
        id={MAP_DEF_IDS.patternTransitActive}
        width="7"
        height="7"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(42)"
      >
        <rect width="7" height="7" fill={p.visited.transitBg} fillOpacity={transitBgOpacity} />
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="7"
          stroke={p.visited.transitInk}
          strokeWidth="1.9"
          strokeOpacity={transitStrokeOpacity}
        />
      </pattern>

      {/* Excluded Transit pattern: visibly dimmed dashed hatch */}
      <pattern
        id={MAP_DEF_IDS.patternTransitDim}
        width="9"
        height="9"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(42)"
      >
        <rect width="9" height="9" fill={p.excludedPastel} fillOpacity="0.55" />
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="9"
          stroke={p.visited.transitInk}
          strokeWidth="1.15"
          strokeDasharray="2.2 2.4"
          strokeOpacity="0.4"
        />
      </pattern>

      {/* Wishlist delicate diagonal wash */}
      <pattern
        id={MAP_DEF_IDS.patternWishlist}
        width="8"
        height="8"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(-35)"
      >
        <rect width="8" height="8" fill={p.visited.wishlistBg} />
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="8"
          stroke={p.visited.wishlistInk}
          strokeWidth="1.05"
          strokeOpacity="0.55"
        />
      </pattern>

      {/* Diff mode shared wishlist highlight */}
      <pattern
        id={MAP_DEF_IDS.patternWishlistShared}
        width="8"
        height="8"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(-40)"
      >
        <rect width="8" height="8" fill={p.diff.neither} />
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="8"
          stroke={p.diff.wishlistShared}
          strokeWidth="2.1"
          strokeOpacity="0.72"
        />
      </pattern>

      {/* Subtle hatch for non-UN territories when UN193 standard is active */}
      <pattern
        id={MAP_DEF_IDS.patternExcluded}
        width="6"
        height="6"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width="6" height="6" fill={p.excludedPastel} />
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="6"
          stroke={p.coastStroke}
          strokeWidth="0.6"
          strokeOpacity="0.16"
        />
      </pattern>

      {/* Active inset locator subtle glow */}
      <filter id={MAP_DEF_IDS.locatorGlow} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>

      {/* Micro / hover halo filter */}
      <filter id={MAP_DEF_IDS.microHalo} x="-80%" y="-80%" width="260%" height="260%">
        <feGaussianBlur stdDeviation="2.2" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>

      {/* Antipode precision reticle glow */}
      <filter id={MAP_DEF_IDS.antipodeGlow} x="-100%" y="-100%" width="300%" height="300%">
        <feGaussianBlur stdDeviation="1.8" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>

      {/* Viewport clipping path (inner neatline frame or globe sphere) */}
      <clipPath id={MAP_DEF_IDS.frameClip}>
        {isOrthographic && clipCircle ? (
          <circle cx={clipCircle.cx} cy={clipCircle.cy} r={clipCircle.r} />
        ) : clipRect ? (
          <rect
            x={clipRect.x}
            y={clipRect.y}
            width={Math.max(1, clipRect.width)}
            height={Math.max(1, clipRect.height)}
            rx="1"
          />
        ) : (
          <rect x="0" y="0" width="1200" height="720" />
        )}
      </clipPath>
    </defs>
  );
};
