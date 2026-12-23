import { PLUTO_ARTWORK } from './plutoArtwork';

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

/** The larger brand illustration used by Home and maintenance. */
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
