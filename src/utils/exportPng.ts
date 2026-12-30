import plexUrl from '../assets/fonts/ibm-plex-sans-latin-500-normal.woff2?url';
import newsreaderUrl from '../assets/fonts/newsreader-latin-opsz-normal.woff2?url';
import { ATLAS_PALETTES } from '../components/MapDefs';
import type { AtlasStats, AtlasTheme, CountingRules } from '../types/atlas';

function inlineCssVariables(svgClone: SVGSVGElement, sourceRoot: Element): void {
  const computed = window.getComputedStyle(sourceRoot);
  const resolveVar = (raw: string): string => {
    if (!raw.includes('var(')) return raw;
    return raw.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/g, (_m, name, fallback) => {
      const resolved = computed.getPropertyValue(name).trim();
      return resolved || (fallback ? fallback.trim() : '');
    });
  };

  const elements = [svgClone, ...Array.from(svgClone.querySelectorAll('*'))];
  for (const el of elements) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.value.includes('var(')) {
        el.setAttribute(attr.name, resolveVar(attr.value));
      }
    }
    const style = el.getAttribute('style');
    if (style && style.includes('var(')) {
      el.setAttribute('style', resolveVar(style));
    }
  }
}

function getSvgDimensions(svgElement: SVGSVGElement): { width: number; height: number } {
  const vb = svgElement.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) {
    return { width: vb.width, height: vb.height };
  }
  const rect = svgElement.getBoundingClientRect();
  return {
    width: Math.max(800, Math.round(rect.width || 1280)),
    height: Math.max(480, Math.round(rect.height || 720)),
  };
}

async function fontFace(family: string, url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return `@font-face{font-family:'${family}';font-weight:200 800;src:url(${data}) format('woff2')}`;
}

/** An SVG drawn as an image cannot see the page's fonts, so it has to carry its own. */
async function embedFonts(svg: SVGSVGElement): Promise<void> {
  try {
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = (
      await Promise.all([fontFace('Newsreader', newsreaderUrl), fontFace('IBM Plex Sans', plexUrl)])
    ).join('');
    svg.prepend(style);
  } catch {
    // The picture is still correct with fallback fonts
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function exportAtlasPng(
  svgElement: SVGSVGElement,
  stats: AtlasStats,
  theme: AtlasTheme,
  rules: CountingRules,
  filename?: string,
): Promise<void> {
  const palette = ATLAS_PALETTES[theme];
  const { width: srcW, height: srcH } = getSvgDimensions(svgElement);

  const targetWidth = 2400;
  const scale = targetWidth / srcW;
  const mapHeight = Math.round(srcH * scale);
  const footerHeight = 152;
  const totalHeight = mapHeight + footerHeight;

  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  clone.setAttribute('width', String(targetWidth));
  clone.setAttribute('height', String(mapHeight));
  clone.setAttribute('viewBox', `0 0 ${srcW} ${srcH}`);

  for (const anim of Array.from(clone.querySelectorAll('animate, animateTransform'))) {
    anim.remove();
  }

  inlineCssVariables(clone, document.documentElement);

  for (const el of Array.from(clone.querySelectorAll('[style]'))) {
    const style = el.getAttribute('style') ?? '';
    if (style.includes('transition')) {
      el.setAttribute('style', style.replace(/transition\s*:[^;]+;?/gi, '').trim());
    }
  }

  clone.querySelectorAll('[data-screen-only]').forEach((el) => el.remove());
  await embedFonts(clone);

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(clone);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await loadImage(blobUrl);

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = totalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context for PNG export.');
    }

    ctx.fillStyle = palette.paperBg;
    ctx.fillRect(0, 0, targetWidth, totalHeight);
    ctx.drawImage(img, 0, 0, targetWidth, mapHeight);

    // Classic atlas double-ruled footer plate
    ctx.fillStyle = palette.footerBg;
    ctx.fillRect(0, mapHeight, targetWidth, footerHeight);

    ctx.strokeStyle = palette.footerRule;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, mapHeight + 1);
    ctx.lineTo(targetWidth, mapHeight + 1);
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(72, mapHeight + 10);
    ctx.lineTo(targetWidth - 72, mapHeight + 10);
    ctx.stroke();

    const padX = 76;
    const centerY = mapHeight + footerHeight / 2 + 4;

    // Left: Title, home city & active rule flags
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.footerInk;
    ctx.font = '600 44px "Newsreader", Georgia, "Times New Roman", serif';
    ctx.fillText('ATLAS 193', padX, centerY - 2);

    const ruleParts = [
      rules.standard === 'un193' ? 'UN 193' : 'ALL TERRITORIES',
      rules.includeTransits ? 'INCL. TRANSITS' : 'EXCL. TRANSITS',
      rules.includeMicrostates ? 'INCL. MICROSTATES' : 'EXCL. MICROSTATES',
    ];
    if (stats.homeCity) {
      ruleParts.push(`HOME · ${stats.homeCity.name.toUpperCase()}`);
    }
    const ruleLine = ruleParts.join('  ·  ');
    ctx.fillStyle = palette.footerMuted;
    ctx.font = '500 17px "JetBrains Mono", ui-monospace, Consolas, monospace';
    ctx.fillText(ruleLine, padX, centerY + 32);
    const leftBlockEndX = padX + Math.max(250, ctx.measureText(ruleLine).width);

    // Right: Tabular v2 stats + date stamp
    const today = formatIsoDate(new Date());
    ctx.textAlign = 'right';

    const dateX = targetWidth - padX;
    ctx.fillStyle = palette.footerMuted;
    ctx.font = '500 16px "JetBrains Mono", ui-monospace, Consolas, monospace';
    ctx.fillText('EXPORTED', dateX, centerY - 18);
    ctx.fillStyle = palette.footerInk;
    ctx.font = '500 26px "JetBrains Mono", ui-monospace, Consolas, monospace';
    ctx.fillText(today, dateX, centerY + 18);

    const drawStatBlock = (rightX: number, label: string, value: string) => {
      ctx.strokeStyle = palette.footerRule;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(rightX + 34, mapHeight + 36);
      ctx.lineTo(rightX + 34, mapHeight + footerHeight - 28);
      ctx.stroke();

      ctx.fillStyle = palette.footerMuted;
      ctx.font = '500 16px "JetBrains Mono", ui-monospace, Consolas, monospace';
      ctx.fillText(label, rightX, centerY - 20);

      ctx.fillStyle = palette.footerInk;
      ctx.font = '600 38px "JetBrains Mono", ui-monospace, Consolas, monospace';
      ctx.fillText(value, rightX, centerY + 24);
    };

    const landRightX = dateX - 220;
    drawStatBlock(landRightX, 'HABITABLE LAND', `${stats.pctHabitableLand.toFixed(1)}%`);

    const worldRightX = landRightX - 250;
    drawStatBlock(worldRightX, 'WORLD', `${stats.pctWorld.toFixed(1)}%`);

    const countriesRightX = worldRightX - 250;
    drawStatBlock(countriesRightX, 'COUNTRIES', `${stats.countedVisited} / ${stats.totalInStandard}`);

    const citiesRightX = countriesRightX - 270;
    drawStatBlock(citiesRightX, 'CITIES PINNED', `${stats.countedCitiesCount}`);

    // Subtle city tier count swatches if horizontal room permits
    const tierSwatches = [
      { label: 'LIVED', color: palette.visited.lived, count: stats.citiesByTier.lived },
      { label: 'EXPLORED', color: palette.visited.explored, count: stats.citiesByTier.explored },
      { label: 'SHORT', color: palette.visited.short_stop, count: stats.citiesByTier.short_stop },
      { label: 'TRANSIT', color: palette.visited.transitInk, count: stats.citiesByTier.transit },
    ];
    let swatchX = leftBlockEndX + 52;
    const swatchLimitX = citiesRightX - 240;
    if (swatchLimitX - swatchX >= 320) {
      ctx.textAlign = 'left';
      for (const s of tierSwatches) {
        if (swatchX + 80 > swatchLimitX) break;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(swatchX + 8, centerY - 2, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.footerInk;
        ctx.font = '500 17px "JetBrains Mono", ui-monospace, Consolas, monospace';
        ctx.fillText(`${s.count}`, swatchX + 22, centerY + 4);
        ctx.fillStyle = palette.footerMuted;
        ctx.font = '500 11px "JetBrains Mono", ui-monospace, Consolas, monospace';
        ctx.fillText(s.label, swatchX, centerY + 26);
        swatchX += 84;
      }
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!blob) {
      throw new Error('Canvas failed to encode PNG blob.');
    }

    const dlUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = dlUrl;
    link.download = filename ?? `atlas-193-${today}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
