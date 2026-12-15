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
  LOCKED_NAV_HREFS,
  NAV_AUDIENCES,
  NavAudience,
  NavEntry,
  navItemVisible,
  NavSettings,
  orderNavItems,
  publishNavSettings,
  useNavEntries,
} from '@internal/plugin-platform-ui';
import { AdminChrome } from './AdminChrome';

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
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const config = useApi(configApiRef);
  const grafana = isGrafanaConfigured(config);
  const entries = useNavEntries();
  const [draft, setDraft] = useState<NavSettings>();
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle',
  );
  const [preview, setPreview] = useState(false);
  const [dragged, setDragged] = useState<string>();
  const drawer = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const base = await discovery.getBaseUrl('platform-requests');
      const res = await fetchApi.fetch(`${base}/nav-visibility`);
      if (!res.ok) throw new Error(`${res.status}`);
      const body = (await res.json()) as Partial<NavSettings>;
      if (live)
        setDraft({ overrides: body.overrides ?? {}, order: body.order ?? [] });
    })().catch(() => live && setState('error'));
    return () => {
      live = false;
    };
  }, [discovery, fetchApi]);

  useEffect(() => {
    if (state !== 'saved') return undefined;
    const t = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(t);
  }, [state]);

  useEffect(() => {
    if (!preview) return undefined;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setPreview(false);
    };
    // Move focus into the drawer, so Tab and screen readers start there.
    drawer.current?.focus();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview]);

  // Pages that cannot show whatever is picked (Dashboard without Grafana)
  // are left out: a row for them would only confuse reordering.
  const offered = entries.filter(e =>
    navItemVisible(e.href, true, grafana, { [e.href]: 'all' }),
  );
  const ordered = draft ? orderNavItems(offered, draft.order) : [];
  const audienceOf = (href: string): NavAudience =>
    LOCKED_NAV_HREFS.includes(href)
      ? 'admins'
      : draft?.overrides[href] ?? defaultNavAudience(href);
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
  const move = (href: string, target: string) =>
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

  const movable = shown.filter(e => !LOCKED_NAV_HREFS.includes(e.href));
  const onGripKey = (e: KeyboardEvent, href: string) => {
    const i = movable.findIndex(m => m.href === href);
    const step: Record<string, number> = { ArrowUp: -1, ArrowDown: 1 };
    const next = step[e.key] ? movable[i + step[e.key]] : undefined;
    if (!next) return;
    e.preventDefault();
    move(href, next.href);
  };

  const save = async (settings: NavSettings) => {
    setState('saving');
    try {
      const base = await discovery.getBaseUrl('platform-requests');
      const res = await fetchApi.fetch(`${base}/nav-visibility`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const body = (await res.json()) as NavSettings;
      setDraft(body);
      publishNavSettings(body);
      setState('saved');
    } catch {
      setState('error');
    }
  };

  const row = (e: NavEntry) => {
    const locked = LOCKED_NAV_HREFS.includes(e.href);
    const audience = audienceOf(e.href);
    const changed = !locked && !!draft && e.href in draft.overrides;
    const canMove = !locked && audience !== 'nobody';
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
            aria-label={`Move ${e.title} (up and down arrow keys)`}
            title="Drag to reorder"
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
            {e.title}
            {changed && <Badge tone="warning">changed</Badge>}
          </span>
          <span className="sc-navset-path">
            {e.href}
            {locked ? ' · always last' : ''}
          </span>
        </span>
        <span
          className="sc-seg"
          role="group"
          aria-label={`${e.title} shown to`}
        >
          {NAV_AUDIENCES.map(a => (
            <button
              key={a}
              type="button"
              aria-pressed={audience === a}
              className={audience === a ? `on on-${a}` : ''}
              disabled={locked}
              title={a === defaultNavAudience(e.href) ? 'Default' : undefined}
              onClick={() => choose(e.href, a)}
            >
              {LABEL[a]}
            </button>
          ))}
        </span>
      </li>
    );
  };

  const previewNav = (title: string, isAdmin: boolean) => (
    <div className="sc-navset-pv">
      <div className="sc-navset-pv-title">{title}</div>
      <ul className="sc-navset-pv-list" aria-label={`${title} sidebar`}>
        {ordered
          .filter(e =>
            navItemVisible(e.href, isAdmin, grafana, draft?.overrides),
          )
          .map(e => (
            <li key={e.href}>
              <span aria-hidden="true">{e.icon}</span>
              {e.title}
            </li>
          ))}
      </ul>
    </div>
  );

  return (
    <AdminChrome title="Sidebar visibility">
      <Card>
        <CardHeader
          title="Sidebar visibility"
          description="Drag to reorder. Pick who sees each page. Hidden pages still open from a link."
          action={
            draft && (
              <Button
                variant="outline"
                aria-expanded={preview}
                aria-controls="sc-navset-preview"
                onClick={() => setPreview(true)}
              >
                Preview
              </Button>
            )
          }
        />
        <CardBody>
          {!draft && state !== 'error' && <p className="sc-muted">Loading…</p>}
          {draft && (
            <>
              <div className="sc-navset-k">In the sidebar · in this order</div>
              <ul className="sc-navset-list">{shown.map(row)}</ul>
              {hidden.length > 0 && (
                <>
                  <div className="sc-navset-k">Hidden</div>
                  <ul className="sc-navset-list">{hidden.map(row)}</ul>
                </>
              )}
              <div className="sc-navset-actions">
                <Button
                  variant="outline"
                  onClick={() => save({ overrides: {}, order: [] })}
                  disabled={
                    state === 'saving' ||
                    (!Object.keys(draft.overrides).length &&
                      !draft.order.length)
                  }
                >
                  Reset to defaults
                </Button>
                <Button
                  className="sc-quota-save"
                  onClick={() => save(draft)}
                  disabled={state === 'saving'}
                >
                  {state === 'saved' ? '✓ Saved' : 'Save'}
                </Button>
              </div>
            </>
          )}
          {state === 'error' && (
            <p role="alert" className="sc-field-error">
              Could not load or save sidebar visibility. Try again.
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
            ref={drawer}
            tabIndex={-1}
            aria-label="Sidebar preview"
          >
            <div className="sc-drawer-h">
              <span className="sc-card-title">Preview</span>
              <Button
                variant="ghost"
                aria-label="Close preview"
                onClick={() => setPreview(false)}
              >
                ✕
              </Button>
            </div>
            <div className="sc-navset-pvs">
              {previewNav('Everyone else', false)}
              {previewNav('Admins', true)}
            </div>
            <p className="sc-muted">
              Unsaved changes show here too. Nothing changes for anyone until
              you save.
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
