import { useMemo, useState } from 'react';
import { discoveryApiRef, useApi } from '@backstage/core-plugin-api';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  formatCount,
  usePlutoLanguage,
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
  const { t } = usePlutoLanguage();
  return (
    <span className="sc-coord-badge" data-level={level} title={t(level)}>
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
  const { isHebrew, t } = usePlutoLanguage();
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
      <nav aria-label={t('Coordinate tree')} className="sc-card sc-coord-tree">
        <label htmlFor="coord-filter" className="sc-coord-label">
          {t('Filter')}
        </label>
        <input
          id="coord-filter"
          className="sc-input"
          placeholder={t('Name…')}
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
                style={{ paddingInlineStart: depth * 18 }}
              >
                {hasChildren ? (
                  <button
                    type="button"
                    className="sc-coord-caret"
                    aria-expanded={open}
                    aria-label={
                      isHebrew
                        ? `${open ? 'כיווץ' : 'הרחבת'} ${node.name}`
                        : `${open ? 'Collapse' : 'Expand'} ${node.name}`
                    }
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
                  <bdi dir="ltr" translate="no">
                    {node.name}
                  </bdi>
                </button>
              </div>
            );
          })}
        </div>
        {!rows.length && <div className="sc-muted">{t('Nothing matches.')}</div>}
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
  const { isHebrew, locale, t } = usePlutoLanguage();
  const rows = resolvedAt(nodes, node.id);
  const keyCount = formatCount(
    rows.length,
    isHebrew,
    { enOne: 'key', enMany: 'keys', heOne: 'מפתח אחד', heMany: 'מפתחות' },
    locale,
  );
  return (
    <Card className="sc-coord-panel">
      <CardHeader
        title={t('Resolved config at {name}', { name: node.name })}
        description={`${keyCount} · ${t('deeper levels win')}`}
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
                  <th>{t('Key')}</th>
                  <th>{t('Value')}</th>
                  <th>{t('Set at')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.key}>
                    <td className="sc-mono">
                      <bdi dir="ltr" translate="no">
                        {r.key}
                      </bdi>
                    </td>
                    <td>
                      <b>
                        <bdi dir="ltr" translate="no">
                          {show(r.value)}
                        </bdi>
                      </b>
                      {r.replaced && (
                        <>
                          {' '}
                          <s className="sc-muted">
                            <bdi dir="ltr" translate="no">
                              {show(r.replaced.value)}
                            </bdi>
                          </s>
                        </>
                      )}
                    </td>
                    <td className={r.replaced ? 'sc-coord-over' : 'sc-muted'}>
                      {t(r.from)}
                      {r.replaced &&
                        ` · ${t('overrides {from}', { from: t(r.replaced.from) })}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sc-muted">{t('Nothing set on this path.')}</div>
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
  const { t } = usePlutoLanguage();
  const tokensOf = (n: NodeView) =>
    naming.find(item => item.level === n.level && item.name === n.name)?.tokens;
  const path = pathTo(nodes, node.id).filter(n => n.level !== 'root');
  // A space's token is one bare value, its domain: it gets its own line.
  // Anything shaped like the other levels' tokens stays in the table.
  const space = path.find(n => n.level === 'space');
  const domain = space && tokensOf(space);
  const hasDomain = typeof domain === 'string';
  const rows = path
    .filter(n => !(hasDomain && n === space))
    .map(n => {
      const tokens = tokensOf(n);
      return {
        node: n,
        tokens: (tokens && typeof tokens === 'object' ? tokens : {}) as Record<
          string,
          unknown
        >,
      };
    });
  const cols = [...new Set(rows.flatMap(r => Object.keys(r.tokens)))];

  return (
    <Card className="sc-coord-panel">
      <CardHeader title={t('Naming tokens on this path')} />
      <CardBody>
        {space && (
          <div
            className="sc-coord-domain"
            role="group"
            aria-label={t('Domain')}
          >
            <span className="sc-coord-domain-label">{t('Domain')}</span>
            <span className="sc-coord-domain-value">
              {hasDomain ? (
                <bdi dir="ltr" translate="no">
                  {domain}
                </bdi>
              ) : (
                <span className="sc-muted">{t('none')}</span>
              )}
            </span>
            <span className="sc-coord-domain-of sc-muted">
              <LevelBadge level="space" />
              {t('space')}{' '}
              <bdi dir="ltr" translate="no">
                {space.name}
              </bdi>
            </span>
          </div>
        )}
        {rows.length > 0 && (
          <div className="sc-table-wrap">
            <table className="sc-table sc-coord-table">
              <thead>
                <tr>
                  <th>{t('Level')}</th>
                  <th>{t('Name')}</th>
                  {cols.map(c => (
                    <th key={c}>
                      <bdi dir="ltr" translate="no">
                        {c}
                      </bdi>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.node.id}>
                    <td>
                      <span className="sc-coord-level">
                        <LevelBadge level={r.node.level} />
                        {t(r.node.level)}
                      </span>
                    </td>
                    <td>
                      <bdi dir="ltr" translate="no">
                        {r.node.name}
                      </bdi>
                    </td>
                    {cols.map(c => (
                      <td key={c}>
                        {c in r.tokens ? (
                          <bdi dir="ltr" translate="no">
                            {show(r.tokens[c])}
                          </bdi>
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
  const { t } = usePlutoLanguage();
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
      {t(copied ? 'Copied' : 'Copy API query')}
    </Button>
  );
}
