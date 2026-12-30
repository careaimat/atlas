import React, { useEffect, useRef, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import type { AtlasTheme } from '../types/atlas';
import {
  drawPoster,
  POSTER_SIZES,
  type PosterFormat,
  type PosterMap,
  type PosterSpec,
} from '../utils/drawPoster';

type PosterStudioProps = Omit<PosterSpec, 'format' | 'map' | 'title' | 'showCountries'> & {
  onClose: () => void;
  onError: (message: string) => void;
};

const FORMATS: Array<{ id: PosterFormat; label: string }> = [
  { id: 'portrait', label: 'Print, 4:5' },
  { id: 'wide', label: 'Wide, 3:2' },
  { id: 'story', label: 'Phone story' },
];
const MAPS: Array<{ id: PosterMap; label: string }> = [
  { id: 'flat', label: 'Flat map' },
  { id: 'globe', label: 'Globe' },
];
const THEMES: Array<{ id: AtlasTheme; label: string }> = [
  { id: 'classic', label: 'Classic' },
  { id: 'blueprint', label: 'Blueprint' },
  { id: 'night', label: 'Night' },
];

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="atlas-poster__field">
      <legend>{label}</legend>
      <div className="atlas-segmented">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            className={`atlas-segmented__btn ${value === o.id ? 'atlas-segmented__btn--active' : ''}`}
            onClick={() => onChange(o.id)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function canvasToFile(canvas: HTMLCanvasElement): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(new File([blob], 'atlas-193-poster.png', { type: 'image/png' }));
      else reject(new Error('Poster could not be encoded.'));
    }, 'image/png');
  });
}

const canShareFiles =
  typeof navigator.canShare === 'function' &&
  navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] });

const PosterStudio: React.FC<PosterStudioProps> = ({ onClose, onError, theme: appTheme, ...data }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [format, setFormat] = useState<PosterFormat>('portrait');
  const [map, setMap] = useState<PosterMap>('flat');
  const [theme, setTheme] = useState<AtlasTheme>(appTheme);
  const [title, setTitle] = useState('Everywhere I have been');
  const [showCountries, setShowCountries] = useState(true);
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
    // Canvas text silently falls back unless the fonts have been loaded first
    Promise.all(['500 40px Newsreader', '400 40px Newsreader', '500 40px "IBM Plex Sans"', '400 40px "IBM Plex Sans"'].map((f) => document.fonts.load(f)))
      .catch(() => undefined)
      .then(() => setFontsReady(true));
  }, []);

  const { atlas, pins, visits, stats, rules, homeCity } = data;
  useEffect(() => {
    if (!canvasRef.current || !fontsReady) return;
    drawPoster(canvasRef.current, {
      format, map, theme, title, showCountries, atlas, pins, visits, stats, rules, homeCity,
    });
  }, [fontsReady, format, map, theme, title, showCountries, atlas, pins, visits, stats, rules, homeCity]);

  const download = async () => {
    try {
      const file = await canvasToFile(canvasRef.current!);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      onError('The poster could not be saved. Try the phone story size, which is smaller.');
    }
  };

  const share = async () => {
    try {
      await navigator.share({ files: [await canvasToFile(canvasRef.current!)] });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') onError('Sharing failed. Download the poster instead.');
    }
  };

  const { width, height } = POSTER_SIZES[format];

  return (
    <dialog
      ref={dialogRef}
      className="atlas-poster"
      aria-labelledby="atlas-poster-title"
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && dialogRef.current?.close()}
    >
      <div className="atlas-poster__layout">
        <div className="atlas-poster__preview">
          <canvas
            ref={canvasRef}
            style={{ aspectRatio: `${width} / ${height}` }}
            role="img"
            aria-label={`Poster preview: ${title}`}
          />
        </div>
        <div className="atlas-poster__controls">
          <div className="atlas-poster__head">
            <h2 id="atlas-poster-title" className="atlas-serif">Make a poster</h2>
            <button
              type="button"
              className="atlas-icon-btn"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close poster maker"
            >
              <X size={16} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
          <label className="atlas-poster__field">
            <span>Title</span>
            <input
              type="text"
              className="atlas-input"
              value={title}
              maxLength={60}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <Choice label="Size" options={FORMATS} value={format} onChange={setFormat} />
          <Choice label="Map" options={MAPS} value={map} onChange={setMap} />
          <Choice label="Colours" options={THEMES} value={theme} onChange={setTheme} />
          <label className="atlas-poster__check">
            <input
              type="checkbox"
              checked={showCountries}
              onChange={(e) => setShowCountries(e.target.checked)}
            />
            <span>List the countries</span>
          </label>
          <div className="atlas-poster__actions">
            <button type="button" className="atlas-btn atlas-btn--primary" onClick={download}>
              <Download size={14} strokeWidth={1.6} aria-hidden="true" />
              <span>Download PNG</span>
            </button>
            {canShareFiles && (
              <button type="button" className="atlas-btn" onClick={share}>
                <Share2 size={14} strokeWidth={1.6} aria-hidden="true" />
                <span>Share</span>
              </button>
            )}
          </div>
          <p className="atlas-dossier-note">{width} × {height} pixels</p>
        </div>
      </div>
    </dialog>
  );
};

export default PosterStudio;
