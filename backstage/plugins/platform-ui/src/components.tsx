import {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  useEffect,
  useId,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import InfoOutlinedIcon from '@material-ui/icons/InfoOutlined';
import { ENGLISH_INFO_TERMS, usePlutoLanguage } from './language';
import {
  Sprite,
  SPRITE_SIZE,
  spriteRects,
  TEMPLE,
  POTION,
  RUPEE,
  CREEP_A,
  CREEP_B,
  SMALL_SPRITE_SIZE,
  STAR,
} from './sprites';

/**
 * Renders a pixel grid as SVG rects. `shape-rendering: crispEdges` is what keeps
 * the edges hard at every size — without it the browser antialiases the pixels
 * back into a smooth shape.
 */
export function PixelSprite({
  sprite,
  className,
}: {
  sprite: Sprite;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${SPRITE_SIZE} ${SPRITE_SIZE}`}
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {spriteRects(sprite).map(r => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
      ))}
    </svg>
  );
}

/**
 * A potion whose liquid is a given colour: the glass in the current text
 * colour, the contents in `liquid`.
 *
 * Two passes over one sprite grid rather than two sprites, so the glass and
 * what is inside it can never drift out of alignment.
 */
export function PixelPotion({
  liquid,
  className,
  sprite = POTION,
}: {
  liquid: string;
  className?: string;
  sprite?: Sprite;
}) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${SPRITE_SIZE} ${SPRITE_SIZE}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <g fill={liquid}>
        {spriteRects(sprite, '~').map(r => (
          <rect
            key={`l-${r.x}-${r.y}`}
            x={r.x}
            y={r.y}
            width={r.w}
            height={1}
          />
        ))}
      </g>
      <g fill="currentColor">
        {spriteRects(sprite, '#').map(r => (
          <rect
            key={`g-${r.x}-${r.y}`}
            x={r.x}
            y={r.y}
            width={r.w}
            height={1}
          />
        ))}
      </g>
    </svg>
  );
}

/** A sparkle, for decoration that has to actually look like a star. */
export function PixelStar({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${SMALL_SPRITE_SIZE} ${SMALL_SPRITE_SIZE}`}
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {spriteRects(STAR).map(r => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
      ))}
    </svg>
  );
}

/** The rupee beside the experience bar: accent fill, ink facets. */
export function PixelRupee({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${SPRITE_SIZE} ${SPRITE_SIZE}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="hsl(var(--sc-primary))">
        {spriteRects(RUPEE, '~').map(r => (
          <rect
            key={`f-${r.x}-${r.y}`}
            x={r.x}
            y={r.y}
            width={r.w}
            height={1}
          />
        ))}
      </g>
      <g fill="currentColor">
        {spriteRects(RUPEE, '#').map(r => (
          <rect
            key={`e-${r.x}-${r.y}`}
            x={r.x}
            y={r.y}
            width={r.w}
            height={1}
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * One creature, both run frames stacked.
 *
 * Both frames are always rendered and CSS shows one at a time: swapping them
 * in React would re-render three sprites every 200ms for pure decoration.
 */
export function PixelCreep({ className }: { className?: string }) {
  const frame = (sprite: Sprite, cls: string) => (
    <svg
      className={cls}
      viewBox={`0 0 ${SMALL_SPRITE_SIZE} ${SMALL_SPRITE_SIZE}`}
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {spriteRects(sprite).map(r => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
      ))}
    </svg>
  );
  return (
    <span className={className} aria-hidden="true">
      {frame(CREEP_A, 'sc-creep-a')}
      {frame(CREEP_B, 'sc-creep-b')}
    </span>
  );
}

/**
 * An empty list, framed as a panel rather than left as a stray sentence.
 *
 * The hint is the part that earns its place: a heading saying NO DATA tells
 * someone what they can already see, while the hint says what would put
 * something here. The sprite is decorative and bobs under the motion rules.
 */
export function EmptyState({
  sprite,
  title = 'No data',
  hint,
}: {
  sprite: Sprite;
  title?: string;
  hint: string;
}) {
  return (
    <div className="sc-empty">
      <PixelSprite sprite={sprite} className="sc-state-ic" />
      <div className="sc-empty-title">{title}</div>
      <div className="sc-empty-hint">{hint}</div>
    </div>
  );
}

/**
 * The Platform logo glyph. `app.branding.mark` replaces it with an image drawn
 * over the same tile: the image keeps its own colors where it is opaque, and
 * its transparent areas show the tile, which follows the color picker.
 *
 * Without that config it falls back to the built-in glyph — an ancient Greek
 * temple facade (pediment, columns, stylobate), the temple resting on its
 * raised platform — which uses `currentColor`, so it inherits whatever color
 * the surrounding mark tile sets.
 *
 * See TechDocs → How-to → *Change the logo, favicon and title*.
 */
export function PlatformMark({ className }: { className?: string }) {
  const mark = useApi(configApiRef).getOptionalString('app.branding.mark');
  if (mark) {
    // Decorative: every tile that renders the mark is inside a link or heading
    // that already names the product.
    return <img className={className} src={mark} alt="" aria-hidden="true" />;
  }
  return <PixelSprite sprite={TEMPLE} className={className} />;
}

/**
 * The page frame. In Hebrew a translated page mirrors right-to-left; `ltr`
 * keeps a page that is not translated (Admin settings) left-to-right, where
 * mirrored English and code-like values read badly.
 */
export function Page({
  children,
  ltr = false,
}: {
  children: ReactNode;
  ltr?: boolean;
}) {
  const { isHebrew } = usePlutoLanguage();
  return (
    <div
      className="sc sc-page"
      lang={isHebrew ? 'he' : 'en'}
      dir={isHebrew && !ltr ? 'rtl' : 'ltr'}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="sc-header">
      <div>
        <h1 className="sc-h1">{title}</h1>
        {subtitle && <div className="sc-sub">{subtitle}</div>}
      </div>
      {actions && <div className="sc-row">{actions}</div>}
    </div>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`sc-card ${className}`}>{children}</div>;
}

export function CardHeader({
  title,
  description,
  action,
  as: Heading = 'h2',
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Right-aligned affordance on the title row — a link or a small button. */
  action?: ReactNode;
  /** Use h3 only when the card is nested below another section heading. */
  as?: 'h2' | 'h3';
}) {
  return (
    <div className="sc-card-h">
      <div className="sc-card-hrow">
        <Heading className="sc-card-title">{title}</Heading>
        {action && <div className="sc-card-action">{action}</div>}
      </div>
      {description && <div className="sc-card-desc">{description}</div>}
    </div>
  );
}

export function CardBody({ children }: { children: ReactNode }) {
  return <div className="sc-card-b">{children}</div>;
}

export function InfoTooltip({ term }: { term: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { t } = usePlutoLanguage();
  return (
    <span
      className="sc-term-info"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={event =>
        setOpen(
          event.currentTarget
            .querySelector('button')
            ?.matches(':focus-visible') ?? false,
        )
      }
    >
      <button
        type="button"
        aria-label={`${t('English term')}: ${term}`}
        aria-describedby={id}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            setOpen(false);
          }
        }}
        onFocus={() => setOpen(true)}
      >
        <InfoOutlinedIcon aria-hidden="true" fontSize="small" />
      </button>
      <span id={id} role="tooltip" className="sc-term-tooltip" hidden={!open}>
        <bdi dir="ltr" translate="no">
          {term}
        </bdi>
      </span>
    </span>
  );
}

export function TermWithInfo({ term }: { term: string }) {
  const { isHebrew, t } = usePlutoLanguage();
  return (
    <span className="sc-term">
      {t(term)}
      {isHebrew && ENGLISH_INFO_TERMS.has(term) && <InfoTooltip term={term} />}
    </span>
  );
}

type Variant = 'primary' | 'outline' | 'ghost' | 'destructive';
export function Button({
  variant = 'primary',
  size,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'sm';
}) {
  const v: Record<Variant, string> = {
    primary: 'sc-btn-primary',
    outline: 'sc-btn-outline',
    ghost: 'sc-btn-ghost',
    destructive: 'sc-btn-destructive',
  };
  return (
    <button
      className={`sc-btn ${v[variant]} ${
        size === 'sm' ? 'sc-btn-sm' : ''
      } ${className}`}
      {...props}
    />
  );
}

type Tone = 'muted' | 'primary' | 'success' | 'warning' | 'destructive';
export function Badge({
  tone = 'muted',
  dot,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={`sc-badge sc-badge-${tone}`}>
      {dot && <span className="sc-dot" />}
      {children}
    </span>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  const { className = '', ...rest } = props;
  return <input {...rest} className={`sc-input ${className}`.trim()} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className = '', rows = 5, ...rest } = props;
  return (
    <textarea
      {...rest}
      rows={rows}
      className={`sc-input sc-textarea ${className}`.trim()}
      spellCheck={false}
    />
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const { className = '', ...rest } = props;
  return <select {...rest} className={`sc-select ${className}`.trim()} />;
}

export function Field({
  label,
  children,
  htmlFor,
}: {
  label: ReactNode;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="sc-field">
      <label className="sc-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
    </div>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const titleId = useId();
  const { t } = usePlutoLanguage();
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);
  if (!open || typeof document === 'undefined') return null;
  // Portal to <body> so the overlay escapes any ancestor stacking context
  // (e.g. the React Flow graph card) instead of rendering behind it.
  return createPortal(
    // The backdrop is a real button so pointer and keyboard users can dismiss
    // the dialog; Escape remains available for keyboard users as well.
    <div className="sc sc-overlay">
      <button
        type="button"
        className="sc-overlay-backdrop"
        aria-label={t('Close dialog')}
        onClick={onClose}
      />
      <div
        className="sc-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div id={titleId} className="sc-dialog-h">
          {title}
        </div>
        <div className="sc-dialog-b">{children}</div>
        {footer && <div className="sc-dialog-f">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
