import { useEffect, useState } from 'react';
import {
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
  LOCKED_NAV_HREFS,
  NAV_AUDIENCES,
  NavAudience,
  NavOverrides,
  publishNavOverrides,
  useNavEntries,
} from '@internal/plugin-platform-ui';
import { AdminChrome } from './AdminChrome';

const LABEL: Record<NavAudience, string> = {
  all: 'All users',
  admins: 'Admins only',
  nobody: 'Nobody',
};

/**
 * Admin settings › Sidebar visibility: who each sidebar entry is offered to.
 * Every page the app can show in the sidebar is listed, including the ones
 * hidden by default, so any of them can be brought back. Only differences from
 * the defaults are stored, so a default changed in code still reaches entries
 * nobody has touched.
 */
export function SidebarPage() {
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const entries = useNavEntries();
  const [draft, setDraft] = useState<NavOverrides>();
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle',
  );

  useEffect(() => {
    let live = true;
    (async () => {
      const base = await discovery.getBaseUrl('platform-requests');
      const res = await fetchApi.fetch(`${base}/nav-visibility`);
      if (!res.ok) throw new Error(`${res.status}`);
      const body = (await res.json()) as { overrides: NavOverrides };
      if (live) setDraft(body.overrides);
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

  const audienceOf = (href: string) =>
    draft?.[href] ?? defaultNavAudience(href);

  const choose = (href: string, audience: NavAudience) => {
    setState('idle');
    setDraft(d => {
      const next = { ...d };
      if (audience === defaultNavAudience(href)) delete next[href];
      else next[href] = audience;
      return next;
    });
  };

  const save = async (overrides: NavOverrides) => {
    setState('saving');
    try {
      const base = await discovery.getBaseUrl('platform-requests');
      const res = await fetchApi.fetch(`${base}/nav-visibility`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ overrides }),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const body = (await res.json()) as { overrides: NavOverrides };
      setDraft(body.overrides);
      publishNavOverrides(body.overrides);
      setState('saved');
    } catch {
      setState('error');
    }
  };

  return (
    <AdminChrome title="Sidebar visibility">
      <Card>
        <CardHeader
          title="Sidebar visibility"
          description="Who sees each page in the left sidebar. Hiding a page only removes its sidebar entry; the page still opens from a link."
        />
        <CardBody>
          {!draft && state !== 'error' && <p className="sc-muted">Loading…</p>}
          {draft && (
            <div className="sc-table-wrap">
              <table className="sc-table">
                <thead>
                  <tr>
                    <th>Page</th>
                    <th>Path</th>
                    <th>Shown to</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map(e => {
                    const locked = LOCKED_NAV_HREFS.includes(e.href);
                    const value = locked ? 'admins' : audienceOf(e.href);
                    const changed = !locked && e.href in draft;
                    return (
                      <tr key={e.href}>
                        <td>{e.title}</td>
                        <td className="sc-muted">{e.href}</td>
                        <td>
                          <select
                            className="sc-input"
                            aria-label={`${e.title} shown to`}
                            value={value}
                            disabled={locked}
                            onChange={ev =>
                              choose(e.href, ev.target.value as NavAudience)
                            }
                          >
                            {NAV_AUDIENCES.map(a => (
                              <option key={a} value={a}>
                                {LABEL[a]}
                                {a === defaultNavAudience(e.href)
                                  ? ' (default)'
                                  : ''}
                              </option>
                            ))}
                          </select>{' '}
                          {locked && (
                            <span className="sc-muted">always admins</span>
                          )}
                          {changed && <Badge tone="warning">changed</Badge>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {draft && (
            <div className="sc-row" style={{ marginTop: 16, gap: 8 }}>
              <Button
                className="sc-quota-save"
                onClick={() => save(draft)}
                disabled={state === 'saving'}
              >
                {state === 'saved' ? '✓ Saved' : 'Save'}
              </Button>
              <Button
                variant="outline"
                onClick={() => save({})}
                disabled={state === 'saving' || !Object.keys(draft).length}
              >
                Reset to defaults
              </Button>
            </div>
          )}
          {state === 'error' && (
            <p role="alert" className="sc-field-error">
              Could not load or save sidebar visibility. Try again.
            </p>
          )}
        </CardBody>
      </Card>
    </AdminChrome>
  );
}
