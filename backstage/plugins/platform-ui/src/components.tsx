import {
  ButtonHTMLAttributes,
  forwardRef,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { PlutoIcon } from './PlutoMark';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import CloseIcon from '@material-ui/icons/Close';
import InfoOutlinedIcon from '@material-ui/icons/InfoOutlined';
import { ENGLISH_INFO_TERMS, usePlutoLanguage } from './language';
import {
  Sprite,
  SPRITE_SIZE,
  spriteRects,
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
  title,
  hint,
}: {
  sprite: Sprite;
  title?: string;
  hint: string;
}) {
  const { t } = usePlutoLanguage();
  return (
    <div className="sc-empty">
      <PixelSprite sprite={sprite} className="sc-state-ic" />
      <div className="sc-empty-title">{title ?? t('No data')}</div>
      <div className="sc-empty-hint">{hint}</div>
    </div>
  );
}

/**
 * The app icon, in every mark tile: sidebar, sign-in and the assistant.
 * `app.branding.mark` replaces it with an image drawn over the same tile: the
 * image keeps its own colors where it is opaque, and its transparent areas
 * show the tile, which follows the color picker.
 *
 * Without that config it is Pluto with Hades' bident (`PlutoIcon`), the same
 * mark as the home page's Pluto tile; the bident follows the picked colour.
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
  return <PlutoIcon className={className} />;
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
  className = '',
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Right-aligned affordance on the title row — a link or a small button. */
  action?: ReactNode;
  /** Use h3 only when the card is nested below another section heading. */
  as?: 'h2' | 'h3';
  className?: string;
}) {
  return (
    <div className={`sc-card-h ${className}`.trim()}>
      <div className="sc-card-hrow">
        <Heading className="sc-card-title">{title}</Heading>
        {action && <div className="sc-card-action">{action}</div>}
      </div>
      {description && <div className="sc-card-desc">{description}</div>}
    </div>
  );
}

export function CardBody({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`sc-card-b ${className}`.trim()}>{children}</div>;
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
export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: Variant;
    size?: 'sm';
  }
>(function Button(
  { variant = 'primary', size, type = 'button', className = '', ...props },
  ref,
) {
  const v: Record<Variant, string> = {
    primary: 'sc-btn-primary',
    outline: 'sc-btn-outline',
    ghost: 'sc-btn-ghost',
    destructive: 'sc-btn-destructive',
  };
  return (
    <button
      ref={ref}
      type={type}
      className={`sc-btn ${v[variant]} ${
        size === 'sm' ? 'sc-btn-sm' : ''
      } ${className}`.trim()}
      {...props}
    />
  );
});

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

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { controlSize?: 'sm' }
>(function Input({ className = '', controlSize, ...rest }, ref) {
  return (
    <input
      ref={ref}
      {...rest}
      className={`sc-input ${
        controlSize === 'sm' ? 'sc-input-sm' : ''
      } ${className}`.trim()}
    />
  );
});

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & { mono?: boolean }
>(function Textarea(
  { className = '', rows = 4, mono = false, spellCheck, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      {...rest}
      rows={rows}
      className={`sc-input sc-textarea ${
        mono ? 'sc-textarea-mono' : ''
      } ${className}`.trim()}
      spellCheck={spellCheck ?? (mono ? false : undefined)}
    />
  );
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { controlSize?: 'sm' }
>(function Select({ className = '', controlSize, ...rest }, ref) {
  return (
    <select
      ref={ref}
      {...rest}
      className={`sc-select ${
        controlSize === 'sm' ? 'sc-select-sm' : ''
      } ${className}`.trim()}
    />
  );
});

export const Checkbox = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
    label: ReactNode;
    description?: ReactNode;
  }
>(function Checkbox({ label, description, className = '', ...rest }, ref) {
  return (
    <label className={`sc-checkbox ${className}`.trim()}>
      <input ref={ref} type="checkbox" {...rest} />
      <span className="sc-checkbox-copy">
        <span>{label}</span>
        {description && <span className="sc-field-hint">{description}</span>}
      </span>
    </label>
  );
});

export function InlineError({
  children,
  id,
  className = '',
}: {
  children: ReactNode;
  id?: string;
  className?: string;
}) {
  if (!children) return null;
  return (
    <p
      id={id}
      role="alert"
      className={`sc-field-error ${className}`.trim()}
    >
      {children}
    </p>
  );
}

export function Field({
  label,
  children,
  htmlFor,
  required = false,
  hint,
  error,
  className = '',
}: {
  label: ReactNode;
  children:
    | ReactNode
    | ((ids: {
        id: string;
        describedBy?: string;
        invalid: boolean;
      }) => ReactNode);
  htmlFor?: string;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
}) {
  const autoId = useId();
  const id = htmlFor ?? autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`sc-field ${className}`.trim()}>
      <label className="sc-label" htmlFor={id}>
        {label}
        {required && (
          <span className="sc-required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {typeof children === 'function'
        ? children({ id, describedBy, invalid: Boolean(error) })
        : children}
      {hint && (
        <div id={hintId} className="sc-field-hint">
          {hint}
        </div>
      )}
      {error && <InlineError id={errorId}>{error}</InlineError>}
    </div>
  );
}

export function Fieldset({
  legend,
  hint,
  error,
  required = false,
  className = '',
  children,
}: {
  legend: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className={`sc-fieldset ${className}`.trim()}>
      <legend className="sc-label">
        {legend}
        {required && (
          <span className="sc-required" aria-hidden="true">
            *
          </span>
        )}
      </legend>
      {hint && <div className="sc-field-hint sc-fieldset-hint">{hint}</div>}
      {children}
      {error && <InlineError>{error}</InlineError>}
    </fieldset>
  );
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  disableClose = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  disableClose?: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const disableCloseRef = useRef(disableClose);
  disableCloseRef.current = disableClose;
  const { t } = usePlutoLanguage();
  const handleClose = () => {
    if (!disableCloseRef.current) onCloseRef.current();
  };

  // Depend ONLY on `open` so parent re-renders (e.g. typing in an input inside
  // the dialog, polling, or toggling `busy`) never tear down and re-run focus
  // management or yank focus back to the first field.
  useEffect(() => {
    if (!open) return undefined;
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const dialogEl = dialogRef.current;
    if (dialogEl && !dialogEl.contains(document.activeElement)) {
      const firstFocusable =
        dialogEl.querySelector<HTMLElement>(
          'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [data-autofocus]',
        ) ?? dialogEl;
      firstFocusable.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (!disableCloseRef.current) onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && dialogEl) {
        const focusables = Array.from(
          dialogEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter(
          el => el.offsetParent !== null || el === document.activeElement,
        );
        if (focusables.length === 0) {
          event.preventDefault();
          dialogEl.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!dialogEl.contains(document.activeElement)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey) {
          if (
            document.activeElement === first ||
            document.activeElement === dialogEl
          ) {
            event.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;
  const sizeClass =
    size === 'sm' ? 'sc-dialog-sm' : size === 'lg' ? 'sc-dialog-lg' : '';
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
        tabIndex={-1}
        disabled={disableClose}
        onClick={handleClose}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`sc-dialog ${sizeClass}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="sc-dialog-h">
          <h2 id={titleId} className="sc-dialog-title">
            {title}
          </h2>
          <button
            type="button"
            className="sc-dialog-close"
            aria-label={t('Close dialog')}
            disabled={disableClose}
            onClick={handleClose}
          >
            <CloseIcon aria-hidden="true" fontSize="small" />
          </button>
        </div>
        <div className="sc-dialog-b">{children}</div>
        {footer && <div className="sc-dialog-f">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
