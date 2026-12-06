import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '@backstage/core-plugin-api';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  JsonTree,
  Page,
  PageHeader,
  TEMPLE,
} from '@internal/plugin-platform-ui';
import { buildTree, resolvedAt, TreeNode } from '../adminTree';
import {
  NamingView,
  NodeView,
  platformConfigApiRef,
} from '../platformConfigApi';

type Data = { nodes: NodeView[]; naming: NamingView[]; projects: string[] };

const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function TreeLevel({
  nodes,
  depth,
  open,
  selected,
  onPick,
}: {
  nodes: TreeNode[];
  depth: number;
  open: Set<number>;
  selected?: number;
  onPick: (n: TreeNode) => void;
}) {
  return (
    <ul className="sc-coord-tree">
      {nodes.map(n => {
        const branch = n.children.length > 0;
        const expanded = open.has(n.id);
        return (
          <li key={n.id}>
            <button
              type="button"
              className="sc-coord-node"
              style={{ paddingLeft: 8 + depth * 18 }}
              aria-expanded={branch ? expanded : undefined}
              aria-current={selected === n.id ? 'true' : undefined}
              onClick={() => onPick(n)}
            >
              <span className="sc-coord-caret" aria-hidden="true">
                {branch ? (expanded ? 'v' : '>') : ''}
              </span>
              <span className="sc-coord-level">{n.level}</span>
              <span>{n.name}</span>
            </button>
            {branch && expanded && (
              <TreeLevel
                nodes={n.children}
                depth={depth + 1}
                open={open}
                selected={selected}
                onPick={onPick}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function NodeDetails({ data, node }: { data: Data; node: NodeView }) {
  const rows = resolvedAt(data.nodes, node.id);
  const tokens = data.naming.find(
    t => t.level === node.level && t.name === node.name,
  )?.tokens;
  return (
    <>
      <div className="sc-coord-section">
        <h3>Resolved config</h3>
        {rows.length ? (
          <div className="sc-table-wrap">
            <table className="sc-table">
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
                    <td>{r.key}</td>
                    <td>{show(r.value)}</td>
                    <td>
                      <span className="sc-row">
                        {r.from}
                        {r.overridden && (
                          <Badge tone="warning">overrides</Badge>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sc-muted">Nothing set on this path.</div>
        )}
      </div>
      <div className="sc-coord-section">
        <h3>Own config</h3>
        {Object.keys(node.config).length ? (
          <JsonTree data={node.config as never} />
        ) : (
          <div className="sc-muted">None — everything here is inherited.</div>
        )}
      </div>
      <div className="sc-coord-section">
        <h3>Naming tokens</h3>
        {tokens === undefined ? (
          <div className="sc-muted">None for this {node.level}.</div>
        ) : (
          <code>{show(tokens)}</code>
        )}
      </div>
    </>
  );
}

/**
 * Admin → Coordinates: the config API's tree, read-only. Shown in the nav to
 * platform admins only (navVisibility.ts); the data itself is no secret — any
 * signed-in user can read it from /api/config.
 */
export function AdminPage() {
  const api = useApi(platformConfigApiRef);
  const [data, setData] = useState<Data>();
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<number>();

  useEffect(() => {
    let live = true;
    Promise.all([api.getNodes(), api.getProjects()])
      .then(([{ nodes, naming }, projects]) => {
        if (live) setData({ nodes, naming, projects });
      })
      .catch(e => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [api]);

  const tree = useMemo(() => buildTree(data?.nodes ?? []), [data]);
  const count = (level: string) =>
    data?.nodes.filter(n => n.level === level).length ?? 0;
  const node = data?.nodes.find(n => n.id === selected);

  const pick = (n: TreeNode) => {
    setSelected(n.id);
    if (!n.children.length) return;
    setOpen(prev => {
      const next = new Set(prev);
      if (next.has(n.id)) next.delete(n.id);
      else next.add(n.id);
      return next;
    });
  };

  return (
    <Page>
      <PageHeader
        title="Admin"
        subtitle={
          data
            ? [
                plural(count('space'), 'space'),
                plural(count('island'), 'island'),
                plural(count('environment'), 'environment'),
                plural(data.projects.length, 'project'),
              ].join(' · ')
            : 'Infrastructure coordinates, as the config API serves them'
        }
      />
      {error && (
        <Card>
          <CardBody>
            <Badge tone="destructive">Could not load the config API</Badge>{' '}
            <span className="sc-muted">{error}</span>
          </CardBody>
        </Card>
      )}
      {data && !data.nodes.length && (
        <Card>
          <CardBody>
            <EmptyState
              sprite={TEMPLE}
              title="No coordinates loaded yet"
              hint='Pluto imports them once from config-api — see "Migrate from config-api" in the docs.'
            />
          </CardBody>
        </Card>
      )}
      {data && data.nodes.length > 0 && (
        <div className="sc-grid-2">
          <Card>
            <CardHeader
              title="Coordinates"
              description="space › network › region › island › environment"
            />
            <CardBody>
              <TreeLevel
                nodes={tree}
                depth={0}
                open={open}
                selected={selected}
                onPick={pick}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title={node ? `${node.level} · ${node.name}` : 'Details'}
              description={
                node
                  ? 'What a caller resolving to this point gets from /api/config/config'
                  : undefined
              }
            />
            <CardBody>
              {node ? (
                <NodeDetails data={data} node={node} />
              ) : (
                <div className="sc-muted">
                  Pick a node to see its config and naming tokens.
                </div>
              )}
            </CardBody>
          </Card>
          <Card className="sc-span-2">
            <CardHeader
              title="Projects"
              description="The catalog's groups — the project coordinate accepts these"
            />
            <CardBody>
              <div className="sc-coord-projects">
                {data.projects.map(p => (
                  <Link key={p} to={`/catalog/default/group/${p}`}>
                    {p}
                  </Link>
                ))}
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </Page>
  );
}
