import { DragEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  defaultNavAudience,
  isGrafanaConfigured,
  isQuotaEnabled,
  LOCKED_NAV_HREFS,
  NAV_AUDIENCES,
  NavAudience,
  NavEntry,
  navItemVisible,
  NavSettings,
  orderNavItems,
  publishNavSettings,
  useNavEntries,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import { AdminChrome } from './AdminChrome';

const NO_DEFAULTS: NavSettings = { overrides: {}, order: [] };

/**
 * The hrefs that moved from `before` to `after`: everything outside the
 * largest set kept in the same relative order. Dragging one page marks that
 * page, not every page it pushed down a slot. A one-step swap could be either
 * page, so the ones in `dragged` (moved this session) are marked first.
 */
export function movedHrefs(
  before: string[],
  after: string[],
  dragged: Set<string> = new Set(),
): Set<string> {
  const pos = after.map(h => before.indexOf(h));
  // Heaviest increasing subsequence of `pos`, O(n²): a sidebar is short.
  // Each kept page weighs 1000, a dragged one 999, so ties drop dragged ones.
  const weight = after.map((h): number => (dragged.has(h) ? 999 : 1000));
  const best = [...weight];
  const prev = pos.map(() => -1);
  pos.forEach((p, i) => {
    for (let j = 0; j < i; j++)
      if (pos[j] < p && best[j] + weight[i] > best[i]) {
        best[i] = best[j] + weight[i];
        prev[i] = j;
      }
  });
  const kept = new Set<string>();
  for (let i = best.indexOf(Math.max(0, ...best)); i !== -1; i = prev[i])
    kept.add(after[i]);
  return new Set(after.filter(h => !kept.has(h)));
}

const same = (a: NavSettings, b: NavSettings) =>
  JSON.stringify([a.order, Object.entries(a.overrides).sort()]) ===
  JSON.stringify([b.order, Object.entries(b.overrides).sort()]);

const LABEL: Record<NavAudience, string> = {
  all: 'All users',
  admins: 'Admins only',
  nobody: 'Nobody',
};

/**
 * Admin settings › Sidebar visibility: who each sidebar entry is offered to,
 * and in what order. Every page the app can show in the sidebar is listed,
 * including the ones hidden by default, so any of them can be brought back.
 * Only audience differences from the defaults are stored, so a default changed
 * in code still reaches entries nobody has touched. The order is stored whole.
 */
export function SidebarPage() {
  const { isHebrew, t } = usePlutoLanguage();
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const config = useApi(configApiRef);
  const features = {
    grafana: isGrafanaConfigured(config),
    quota: isQuotaEnabled(config),
  };
  const entries = useNavEntries();
  const [draft, setDraft] = useState<NavSettings>();
  const [savedSnapshot, setSavedSnapshot] = useState<NavSettings>();
  // The admin-set default, if any ("Set as new default"); else the built-in.
  const [defaults, setDefaults] = useState<NavSettings | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle',
  );
  const [preview, setPreview] = useState(false);
  const [dragged, setDragged] = useState<string>();
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const drawer = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const base = await discovery.getBaseUrl('platform-requests');
      const res = await fetchApi.fetch(`${base}/nav-visibility`);
      if (!res.ok) throw new Error(`${res.status}`);
      const body = (await res.json()) as Partial<NavSettings> & {
        defaults?: NavSettings | null;
      };
      if (!live) return;
      const loaded = {
        overrides: body.overrides ?? {},
        order: body.order ?? [],
      };
      setDraft(loaded);
      setSavedSnapshot(loaded);
      setDefaults(body.defaults ?? null);
    })().catch(() => live && setState('error'));
    return () => {
      live = false;
    };
  }, [discovery, fetchApi]);

  useEffect(() => {
    if (state !== 'saved') return undefined;
    const timeout = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timeout);
  }, [state]);

  useEffect(() => {
    if (!preview) return undefined;
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const drawerEl = drawer.current;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreview(false);
        return;
      }
      if (e.key === 'Tab' && drawerEl) {
        const focusables = Array.from(
          drawerEl.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) {
          e.preventDefault();
          drawerEl.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!drawerEl.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && (document.activeElement === first || document.activeElement === drawerEl)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    // Move focus into the drawer, so Tab and screen readers start there.
    drawerEl?.focus();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [preview]);

  // Pages that cannot show whatever is picked (Dashboard without Grafana,
  // Quota with quotas off)
  // are left out: a row for them would only confuse reordering.
  const offered = entries.filter(e =>
    navItemVisible(e.href, true, features, { [e.href]: 'all' }),
  );
  const ordered = draft ? orderNavItems(offered, draft.order) : [];
  const audienceOf = (href: string): NavAudience =>
    LOCKED_NAV_HREFS.includes(href)
      ? 'admins'
      : draft?.overrides[href] ?? defaultNavAudience(href);
  const baseline = defaults ?? NO_DEFAULTS;
  const defaultAudienceOf = (href: string): NavAudience =>
    baseline.overrides[href] ?? defaultNavAudience(href);
  const unlocked = (list: NavEntry[]) =>
    list.map(e => e.href).filter(h => !LOCKED_NAV_HREFS.includes(h));
  const moved = movedHrefs(
    unlocked(orderNavItems(offered, baseline.order)),
    unlocked(ordered),
    touched,
  );
  const atDefault = !draft || same(draft, baseline);
  const normalizeForCompare = (s: NavSettings): NavSettings => ({
    overrides: s.overrides,
    order: unlocked(orderNavItems(offered, s.order)),
  });
  const hasUnsavedChanges = Boolean(
    draft &&
      savedSnapshot &&
      !same(normalizeForCompare(draft), normalizeForCompare(savedSnapshot)),
  );
  const shown = ordered.filter(e => audienceOf(e.href) !== 'nobody');
  const hidden = ordered.filter(e => audienceOf(e.href) === 'nobody');

  const edit = (fn: (d: NavSettings) => NavSettings) => {
    setState('idle');
    setDraft(d => d && fn(d));
  };

  const choose = (href: string, audience: NavAudience) =>
    edit(d => {
      const overrides = { ...d.overrides };
      if (audience === defaultNavAudience(href)) delete overrides[href];
      else overrides[href] = audience;
      return { ...d, overrides };
    });

  // Moves `href` to where `target` is, in the full order (hidden pages
  // included, so they come back where they were).
  const move = (href: string, target: string) => {
    setTouched(current => new Set(current).add(href));
    edit(d => {
      const hrefs = orderNavItems(offered, d.order)
        .map(e => e.href)
        .filter(h => !LOCKED_NAV_HREFS.includes(h));
      const from = hrefs.indexOf(href);
      const to = hrefs.indexOf(target);
      if (from === -1 || to === -1 || from === to) return d;
      hrefs.splice(to, 0, ...hrefs.splice(from, 1));
      return { ...d, order: hrefs };
    });
  };

  const movable = shown.filter(e => !LOCKED_NAV_HREFS.includes(e.href));
  const onGripKey = (e: KeyboardEvent, href: string) => {
    const i = movable.findIndex(m => m.href === href);
    const step: Record<string, number> = { ArrowUp: -1, ArrowDown: 1 };
    const next = step[e.key] ? movable[i + step[e.key]] : undefined;
    if (!next) return;
    e.preventDefault();
    move(href, next.href);
  };

  const save = async (
    settings: NavSettings & { defaults?: NavSettings | null },
  ) => {
    setState('saving');
    try {
      const base = await discovery.getBaseUrl('platform-requests');
      const res = await fetchApi.fetch(`${base}/nav-visibility`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const body = (await res.json()) as NavSettings & {
        defaults: NavSettings | null;
      };
      const current = { overrides: body.overrides, order: body.order };
      setDraft(current);
      setSavedSnapshot(current);
      setDefaults(body.defaults ?? null);
      publishNavSettings(current);
      setState('saved');
    } catch {
      setState('error');
    }
  };

  const row = (e: NavEntry) => {
    const locked = LOCKED_NAV_HREFS.includes(e.href);
    const audience = audienceOf(e.href);
    const visibilityChanged =
      !locked && !!draft && audience !== defaultAudienceOf(e.href);
    const locationChanged = moved.has(e.href);
    const canMove = !locked && audience !== 'nobody';
    const entryTitle = t(e.title);
    const dragProps = canMove
      ? {
          draggable: true,
          onDragStart: (ev: DragEvent) => {
            ev.dataTransfer.effectAllowed = 'move';
            setDragged(e.href);
          },
          onDragOver: (ev: DragEvent) => {
            if (!dragged) return;
            ev.preventDefault();
            if (dragged !== e.href) move(dragged, e.href);
          },
          onDragEnd: () => setDragged(undefined),
        }
      : {};
    return (
      <li
        key={e.href}
        className={`sc-navset-row${locked ? ' locked' : ''}${
          audience === 'nobody' ? ' off' : ''
        }${dragged === e.href ? ' dragging' : ''}`}
        {...dragProps}
      >
        {canMove ? (
          <button
            type="button"
            className="sc-navset-grip"
            aria-label={
              isHebrew
                ? `הזזת ${entryTitle} (מקשי חצים למעלה ולמטה)`
                : `Move ${entryTitle} (up and down arrow keys)`
            }
            title={t('Drag to reorder')}
            onKeyDown={ev => onGripKey(ev, e.href)}
          >
            <GripIcon />
          </button>
        ) : (
          <span className="sc-navset-grip" aria-hidden="true" />
        )}
        <span className="sc-navset-ic" aria-hidden="true">
          {e.icon}
        </span>
        <span className="sc-navset-name">
          <span className="sc-navset-title">
            {entryTitle}
            {locationChanged && (
              <Badge tone="warning">{t('location changed')}</Badge>
            )}
            {visibilityChanged && (
              <Badge tone="warning">{t('visibility changed')}</Badge>
            )}
          </span>
          <span className="sc-navset-path">
            <bdi dir="ltr" translate="no">
              {e.href}
            </bdi>
            {locked ? ` · ${t('always last')}` : ''}
          </span>
        </span>
        <span
          className="sc-seg"
          role="group"
          aria-label={
            isHebrew ? `מי רואה את ${entryTitle}` : `${entryTitle} shown to`
          }
        >
          {NAV_AUDIENCES.map(a => (
            <button
              key={a}
              type="button"
              aria-pressed={audience === a}
              className={audience === a ? `on on-${a}` : ''}
              disabled={locked}
              title={
                a === defaultAudienceOf(e.href) ? t('Default') : undefined
              }
              onClick={() => choose(e.href, a)}
            >
              {t(LABEL[a])}
            </button>
          ))}
        </span>
      </li>
    );
  };

  const previewNav = (title: string, isAdmin: boolean) => (
    <div className="sc-navset-pv">
      <div className="sc-navset-pv-title">{title}</div>
      <ul
        className="sc-navset-pv-list"
        aria-label={isHebrew ? `סרגל צד: ${title}` : `${title} sidebar`}
      >
        {ordered
          .filter(e =>
            navItemVisible(e.href, isAdmin, features, draft?.overrides),
          )
          .map(e => (
            <li key={e.href}>
              <span aria-hidden="true">{e.icon}</span>
              {t(e.title)}
            </li>
          ))}
      </ul>
    </div>
  );

  return (
    <AdminChrome title="Sidebar visibility">
      <Card>
        <CardHeader
          title={t('Sidebar visibility')}
          description={t(
            'Drag to reorder. Pick who sees each page. Hidden pages still open from a link.',
          )}
          action={
            draft && (
              <Button
                variant="outline"
                aria-expanded={preview}
                aria-controls="sc-navset-preview"
                onClick={() => setPreview(true)}
              >
                {t('Preview')}
              </Button>
            )
          }
        />
        <CardBody>
          {!draft && state !== 'error' && (
            <p className="sc-muted">{t('Loading…')}</p>
          )}
          {draft && (
            <>
              <div className="sc-navset-k">
                {t('In the sidebar · in this order')}
              </div>
              <ul className="sc-navset-list">{shown.map(row)}</ul>
              {hidden.length > 0 && (
                <>
                  <div className="sc-navset-k">{t('Hidden')}</div>
                  <ul className="sc-navset-list">{hidden.map(row)}</ul>
                </>
              )}
              <div className="sc-navset-actions">
                {hasUnsavedChanges && (
                  <Badge tone="warning">{t('Unsaved changes')}</Badge>
                )}
                <Button
                  variant="outline"
                  onClick={() => save(baseline)}
                  disabled={state === 'saving' || atDefault}
                >
                  {t('Reset to defaults')}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => save({ ...draft, defaults: draft })}
                  disabled={state === 'saving' || atDefault}
                  title={t(
                    'Save this layout and make it what Reset returns to',
                  )}
                >
                  {t('Set as new default')}
                </Button>
                <Button
                  className="sc-quota-save"
                  onClick={() => save(draft)}
                  disabled={state === 'saving'}
                >
                  {t(state === 'saved' ? '✓ Saved' : 'Save')}
                </Button>
              </div>
            </>
          )}
          {state === 'error' && (
            <p role="alert" className="sc-field-error">
              {t('Could not load or save sidebar visibility. Try again.')}
            </p>
          )}
        </CardBody>
      </Card>
      {preview && draft && (
        <>
          <div
            className="sc-drawer-backdrop"
            aria-hidden="true"
            onClick={() => setPreview(false)}
          />
          <aside
            id="sc-navset-preview"
            className="sc sc-drawer"
            role="dialog"
            aria-modal="true"
            ref={drawer}
            tabIndex={-1}
            aria-label={t('Sidebar preview')}
          >
            <div className="sc-drawer-h">
              <span className="sc-card-title">{t('Preview')}</span>
              <Button
                variant="ghost"
                aria-label={t('Close preview')}
                onClick={() => setPreview(false)}
              >
                ✕
              </Button>
            </div>
            <div className="sc-navset-pvs">
              {previewNav(t('Everyone else'), false)}
              {previewNav(t('Admins'), true)}
            </div>
            <p className="sc-muted">
              {t(
                'Unsaved changes show here too. Nothing changes for anyone until you save.',
              )}
            </p>
          </aside>
        </>
      )}
    </AdminChrome>
  );
}

function GripIcon() {
  return (
    <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor">
      {[3, 9, 15].map(y =>
        [3, 9].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />),
      )}
    </svg>
  );
}
