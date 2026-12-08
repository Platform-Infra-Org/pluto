import { useMemo, useState } from 'react';
import { discoveryApiRef, useApi } from '@backstage/core-plugin-api';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
} from '@internal/plugin-platform-ui';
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
    <AdminSubPage title="Coordinates" needsTree>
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
  const [picked, setPicked] = useState<number>();
  const selected =
    nodes.find(n => n.id === picked) ??
    all.find(r => r.node.level === 'environment')?.node ??
    all[0]?.node;
  // Opens with the branch down to the first selection expanded, the rest shut.
  const [expanded, setExpanded] = useState(
    () => new Set(selected ? pathTo(nodes, selected.id).map(n => n.id) : []),
  );
  const rows = useMemo(
    () => treeRows(nodes, filter, expanded),
    [nodes, filter, expanded],
  );
  const toggle = (id: number) =>
    setExpanded(prev => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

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
        {/* Scrolls sideways on its own; the filter above stays put. */}
        <div className="sc-coord-tree-list">
          {rows.map(({ node, depth, hasChildren }) => {
            const open = filter.trim() !== '' || expanded.has(node.id);
            return (
              <div
                key={node.id}
                className="sc-coord-row"
                style={{ paddingLeft: depth * 18 }}
              >
                {hasChildren ? (
                  <button
                    type="button"
                    className="sc-coord-caret"
                    aria-expanded={open}
                    aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name}`}
                    onClick={() => toggle(node.id)}
                  >
                    {open ? '▾' : '▸'}
                  </button>
                ) : (
                  <span className="sc-coord-caret" aria-hidden="true" />
                )}
                <button
                  type="button"
                  className="sc-coord-node"
                  aria-current={node.id === selected?.id ? 'true' : undefined}
                  onClick={() => setPicked(node.id)}
                >
                  <LevelBadge level={node.level} />
                  {node.name}
                </button>
              </div>
            );
          })}
        </div>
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
    <Card className="sc-coord-panel sc-coord-wide">
      <CardHeader
        title={`Resolved config at ${node.name}`}
        description={`${rows.length} key${
          rows.length === 1 ? '' : 's'
        } · deeper levels win`}
        action={
          node.level === 'environment' && (
            <CopyQuery nodes={nodes} node={node} />
          )
        }
      />
      <CardBody>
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
      </CardBody>
    </Card>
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
  const tokensOf = (n: NodeView) =>
    naming.find(t => t.level === n.level && t.name === n.name)?.tokens;
  const path = pathTo(nodes, node.id).filter(n => n.level !== 'root');
  // A space's token is one bare value, its domain: it gets its own line.
  // Anything shaped like the other levels' tokens stays in the table.
  const space = path.find(n => n.level === 'space');
  const domain = space && tokensOf(space);
  const hasDomain = typeof domain === 'string';
  const rows = path
    .filter(n => !(hasDomain && n === space))
    .map(n => {
      const t = tokensOf(n);
      return {
        node: n,
        tokens: (t && typeof t === 'object' ? t : {}) as Record<
          string,
          unknown
        >,
      };
    });
  const cols = [...new Set(rows.flatMap(r => Object.keys(r.tokens)))];

  return (
    <Card className="sc-coord-panel">
      <CardHeader title="Naming tokens on this path" />
      <CardBody>
        {space && (
          <div className="sc-coord-domain" role="group" aria-label="Domain">
            <span className="sc-coord-domain-label">Domain</span>
            <span className="sc-coord-domain-value">
              {hasDomain ? domain : <span className="sc-muted">none</span>}
            </span>
            <span className="sc-coord-domain-of sc-muted">
              <LevelBadge level="space" />
              space {space.name}
            </span>
          </div>
        )}
        {rows.length > 0 && (
          <div className="sc-table-wrap">
            <table className="sc-table sc-coord-table">
              <thead>
                <tr>
                  <th>Level</th>
                  <th>Name</th>
                  {cols.map(c => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.node.id}>
                    <td>
                      <span className="sc-coord-level">
                        <LevelBadge level={r.node.level} />
                        {r.node.level}
                      </span>
                    </td>
                    <td>{r.node.name}</td>
                    {cols.map(c => (
                      <td key={c}>
                        {c in r.tokens ? (
                          show(r.tokens[c])
                        ) : (
                          <span className="sc-muted">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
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
