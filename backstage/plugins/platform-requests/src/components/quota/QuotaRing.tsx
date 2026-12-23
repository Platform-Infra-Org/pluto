import { useEffect, useState } from 'react';
import { usePlutoLanguage } from '@internal/plugin-platform-ui';

const SIZE = 170;
const STROKE = 16;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

const FILL_MS = 600;
const FILL_STEPS = 18;

/**
 * Fill progress, 0 → 1, for the arc and the number together. Stepped like all
 * motion here (equal 33ms ticks), but each tick covers less ground than the
 * last, along an ease-out curve: it starts fast and settles into its value,
 * the way chart libraries animate a donut, instead of moving at one speed and
 * stopping dead. Without matchMedia (tests) or with reduced motion, it is
 * simply full.
 */
export function useFillProgress(): number {
  const animate =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
  const [p, setP] = useState(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) return undefined;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const step = Math.min(
        Math.floor(((now - start) / FILL_MS) * FILL_STEPS),
        FILL_STEPS,
      );
      const t = step / FILL_STEPS;
      setP(1 - (1 - t) ** 3); // ease-out cubic
      if (step < FILL_STEPS) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animate]);
  return p;
}

/**
 * One usage ring. `used === null` means usage has never been synced: the ring
 * stays an empty track and says so, rather than drawing a "0 used" that would
 * read as a fact.
 */
export function QuotaRing({
  label,
  unit,
  used,
  limit,
}: {
  label: string;
  unit: string;
  used: number | null;
  limit: number;
}) {
  const { isHebrew, locale, t } = usePlutoLanguage();
  const { format: fmt } = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    useGrouping: false,
  });
  const known = used !== null;
  const share = known && limit > 0 ? Math.min(used / limit, 1) : 0;
  const p = useFillProgress();
  // The number counts up with the arc; whole numbers until it lands.
  let shown = fmt(limit);
  if (known) shown = p < 1 ? fmt(Math.round(used * p)) : fmt(used);
  const labelText = t(label);
  let aria = isHebrew
    ? `מכסה של ${fmt(limit)} ${unit}, אין נתוני שימוש`
    : `limit ${fmt(limit)} ${unit}, usage unknown`;
  if (known) {
    aria = isHebrew
      ? `שימוש של ${fmt(used)} מתוך ${fmt(limit)} ${unit}`
      : `${fmt(used)} of ${fmt(limit)} ${unit} used`;
  }
  const unknownLimitLabel = isHebrew ? (
    <>
      מכסה (
      <bdi dir="ltr" translate="no">
        {unit}
      </bdi>
      )
    </>
  ) : (
    `${unit} ${t('Limit').toLowerCase()}`
  );
  return (
    <figure className="sc-quota-ring">
      <figcaption className="sc-quota-ring-label">{labelText}</figcaption>
      <div className="sc-quota-ring-dial">
        <svg
          role="img"
          aria-label={aria}
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
        >
          <circle
            className="sc-quota-ring-track"
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            strokeWidth={STROKE}
          />
          {share > 0 && (
            <circle
              className="sc-quota-ring-arc"
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={R}
              strokeWidth={STROKE}
              strokeDasharray={`${share * C * p} ${C}`}
              transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
            />
          )}
        </svg>
        <div className="sc-quota-ring-centre" aria-hidden="true">
          <b>
            <bdi dir="ltr">{shown}</bdi>
          </b>
          <span>
            {known ? (
              <>
                {t('of')}{' '}
                <bdi dir="ltr" translate="no">
                  {fmt(limit)} {unit}
                </bdi>
              </>
            ) : (
              unknownLimitLabel
            )}
          </span>
        </div>
      </div>
      {known ? (
        <ul className="sc-quota-legend">
          <li>
            <span className="sc-quota-key sc-quota-key-used" />
            {t('Used')}:{' '}
            <bdi dir="ltr" translate="no">
              {fmt(used)} {unit}
            </bdi>
          </li>
          <li>
            <span className="sc-quota-key" />
            {t('Available')}:{' '}
            <bdi dir="ltr" translate="no">
              {fmt(Math.max(limit - used, 0))} {unit}
            </bdi>
          </li>
        </ul>
      ) : (
        <div className="sc-quota-legend sc-muted">
          {isHebrew ? t('Usage not synced yet') : 'usage not synced yet'}
        </div>
      )}
    </figure>
  );
}
