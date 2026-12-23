import { PLUTO_ARTWORK } from './plutoArtwork';
import { PLUTO_PHOTO } from './plutoPhoto';

/** The built-in mark travels inside the app bundle. */
export const PLUTO_ICON_SRC = PLUTO_ARTWORK;

/** The shared app mark inherits the accent of its enclosing brand tile. */
export function PlutoIcon({ className }: { className?: string }) {
  return (
    <img
      className={className ? `sc-pluto-icon ${className}` : 'sc-pluto-icon'}
      src={PLUTO_ICON_SRC}
      alt=""
      aria-hidden="true"
    />
  );
}

/** The larger sculpted brand illustration used by maintenance. */
export function PlutoMark({ decorative = false }: { decorative?: boolean }) {
  return (
    <div className="sc-pluto">
      <img
        className="sc-pluto-disc sc-pluto-icon"
        src={PLUTO_ICON_SRC}
        alt={decorative ? '' : 'Pluto'}
        aria-hidden={decorative || undefined}
      />
    </div>
  );
}

/** Hades' bident on the original 120 × 120 Home illustration. */
const BIDENT_PATH =
  'M61.2 12.8 L66.0 50.6 L68.8 64.7 L71.8 74.0 L56.1 91.0 L55.7 92.1 L59.9 96.7 L60.3 96.5 L64.3 91.9 L63.7 90.4 L62.0 88.7 L66.7 83.4 L71.6 87.0 L76.2 91.4 L59.9 108.0 L43.8 91.2 L64.8 73.2 L62.9 64.2 L61.6 50.6 L61.0 35.4 L61.2 21.8 L60.9 21.4 Z M58.6 12.0 L59.0 12.4 L59.1 28.8 L58.4 51.5 L57.1 64.2 L55.2 72.3 L55.2 73.2 L57.8 75.5 L57.8 76.1 L53.3 79.5 L48.2 73.6 L50.5 67.9 L53.7 53.4 L56.7 31.3 Z';

/** The original decorative Home artwork, independent of the app logo. */
export function PlutoHomeIllustration() {
  return (
    <div className="sc-pluto-home" aria-hidden="true">
      <img className="sc-pluto-disc" src={PLUTO_PHOTO} alt="" />
      <svg
        className="sc-pluto-glyph"
        viewBox="0 0 120 120"
        aria-hidden="true"
        focusable="false"
      >
        <path d={BIDENT_PATH} />
      </svg>
    </div>
  );
}
