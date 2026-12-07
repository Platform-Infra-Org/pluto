import { useMemo, useState } from 'react';
import { discoveryApiRef, useApi } from '@backstage/core-plugin-api';
import { Button } from '@internal/plugin-platform-ui';
import { pathTo, resolvedAt, treeRows } from '../../adminTree';
import { NamingView, NodeView } from '../../platformConfigApi';
import { AdminSubPage } from './AdminChrome';

export const show = (v: unknown) =>
  typeof v === 'string' ? v : JSON.stringify(v);

const LETTER: Record<string, string> = {
  space: 'S',
  network: 'N',
  region: 'R',
  island: 'I',
  environment: 'E',
};

/** The level as a letter badge; the level's name stays readable as its title. */
function LevelBadge({ level }: { level: string }) {
  return (
    <span className="sc-coord-badge" data-level={level} title={level}>
      {LETTER[level]}
    </span>
  );
}

export function CoordinatesPage() {
  return (
    <AdminSubPage
      title="Coordinates"
      subtitle="Pick a place in the tree to see what /api/config/config resolves to there."
      needsTree
    >
      {({ nodes, naming }) => <Coordinates nodes={nodes} naming={naming} />}
    </AdminSubPage>
  );
}

function Coordinates({
  nodes,
  naming,
}: {
  nodes: NodeView[];
  naming: NamingView[];
}) {
  const [filter, setFilter] = useState('');
  const all = useMemo(() => treeRows(nodes, ''), [nodes]);
  const rows = useMemo(() => treeRows(nodes, filter), [nodes, filter]);
  const [picked, setPicked] = useState<number>();
  const selected =
    nodes.find(n => n.id === picked) ??
    all.find(r => r.node.level === 'environment')?.node ??
    all[0]?.node;

  return (
    <div className="sc-coord">
      <nav aria-label="Coordinate tree" className="sc-card sc-coord-tree">
        <label htmlFor="coord-filter" className="sc-coord-label">
          Filter
        </label>
        <input
          id="coord-filter"
          className="sc-input"
          placeholder="Name…"
          value={filter}
          onChange={e => setFilter(e.target.value)}
        />
        {rows.map(({ node, depth }) => (
          <button
            key={node.id}
            type="button"
            className="sc-coord-node"
            style={{ paddingLeft: 10 + depth * 16 }}
            aria-current={node.id === selected?.id ? 'true' : undefined}
            onClick={() => setPicked(node.id)}
          >
            <LevelBadge level={node.level} />
            {node.name}
          </button>
        ))}
        {!rows.length && <div className="sc-muted">Nothing matches.</div>}
      </nav>
      {selected && (
        <div className="sc-coord-main">
          <Resolved nodes={nodes} node={selected} />
          <Naming nodes={nodes} naming={naming} node={selected} />
        </div>
      )}
    </div>
  );
}

function Resolved({ nodes, node }: { nodes: NodeView[]; node: NodeView }) {
  const rows = resolvedAt(nodes, node.id);
  return (
    <section className="sc-card sc-coord-panel sc-coord-wide">
      <div className="sc-coord-panel-head">
        <div>
          <h2>Resolved config at {node.name}</h2>
          <p className="sc-muted">
            {rows.length} key{rows.length === 1 ? '' : 's'} · deeper levels win
          </p>
        </div>
        {node.level === 'environment' && (
          <CopyQuery nodes={nodes} node={node} />
        )}
      </div>
      {rows.length ? (
        <div className="sc-table-wrap">
          <table className="sc-table sc-coord-table">
            <thead>
              <tr>
                <th>Key</th>
                <th>Value</th>
                <th>Set at</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key}>
                  <td className="sc-mono">{r.key}</td>
                  <td>
                    <b>{show(r.value)}</b>
                    {r.replaced && (
                      <>
                        {' '}
                        <s className="sc-muted">{show(r.replaced.value)}</s>
                      </>
                    )}
                  </td>
                  <td className={r.replaced ? 'sc-coord-over' : 'sc-muted'}>
                    {r.from}
                    {r.replaced && ` · overrides ${r.replaced.from}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="sc-muted">Nothing set on this path.</div>
      )}
    </section>
  );
}

function Naming({
  nodes,
  naming,
  node,
}: {
  nodes: NodeView[];
  naming: NamingView[];
  node: NodeView;
}) {
  const path = pathTo(nodes, node.id).filter(n => n.level !== 'root');
  const tokens = path.map(
    n => naming.find(t => t.level === n.level && t.name === n.name)?.tokens,
  );
  // Columns: every token key on the path (a space's tokens are a bare string).
  const cols = [
    ...new Set(
      tokens.flatMap(t =>
        t && typeof t === 'object' ? Object.keys(t as object) : [],
      ),
    ),
  ];
  return (
    <section className="sc-card sc-coord-panel">
      <div className="sc-coord-panel-head">
        <h2>Naming tokens on this path</h2>
      </div>
      <div className="sc-table-wrap">
        <table className="sc-table sc-coord-table">
          <thead>
            <tr>
              <th>Level</th>
              {cols.map(c => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {path.map((n, i) => {
              const t = tokens[i];
              return (
                <tr key={n.id}>
                  <td>{n.level}</td>
                  {t === undefined || typeof t !== 'object' ? (
                    <td colSpan={Math.max(cols.length, 1)}>
                      {t === undefined ? '—' : show(t)}
                    </td>
                  ) : (
                    cols.map(c => (
                      <td key={c}>
                        {show((t as Record<string, unknown>)[c] ?? '—')}
                      </td>
                    ))
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The query that returns this table from the API; the project is the caller's. */
function CopyQuery({ nodes, node }: { nodes: NodeView[]; node: NodeView }) {
  const discovery = useApi(discoveryApiRef);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const q = new URLSearchParams();
    for (const n of pathTo(nodes, node.id)) {
      if (n.level !== 'root') q.set(n.level, n.name);
    }
    q.set('project', '');
    const base = await discovery.getBaseUrl('config');
    await navigator.clipboard.writeText(`${base}/config?${q}`);
    setCopied(true);
  };
  return (
    <Button variant="outline" size="sm" onClick={copy}>
      {copied ? 'Copied' : 'Copy API query'}
    </Button>
  );
}
