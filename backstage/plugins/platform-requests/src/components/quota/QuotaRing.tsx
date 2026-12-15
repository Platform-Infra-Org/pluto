const SIZE = 170;
const STROKE = 16;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

/** At most one decimal, no trailing zero: 14, 2.5. */
const fmt = (n: number) => String(Math.round(n * 10) / 10);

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
  const known = used !== null;
  const share = known && limit > 0 ? Math.min(used / limit, 1) : 0;
  const aria = known
    ? `${fmt(used)} of ${fmt(limit)} ${unit} used`
    : `limit ${fmt(limit)} ${unit}, usage unknown`;
  return (
    <figure className="sc-quota-ring">
      <figcaption className="sc-quota-ring-label">{label}</figcaption>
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
              strokeDasharray={`${share * C} ${C}`}
              // The fill animation (styles.ts) grows the arc from 0 to here.
              style={{ ['--sc-ring-c' as string]: C }}
              transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
            />
          )}
        </svg>
        <div className="sc-quota-ring-centre" aria-hidden="true">
          <b>{fmt(known ? used : limit)}</b>
          <span>{known ? `of ${fmt(limit)} ${unit}` : `${unit} limit`}</span>
        </div>
      </div>
      {known ? (
        <ul className="sc-quota-legend">
          <li>
            <span className="sc-quota-key sc-quota-key-used" />
            Used {fmt(used)} {unit}
          </li>
          <li>
            <span className="sc-quota-key" />
            Available {fmt(Math.max(limit - used, 0))} {unit}
          </li>
        </ul>
      ) : (
        <div className="sc-quota-legend sc-muted">usage not synced yet</div>
      )}
    </figure>
  );
}
