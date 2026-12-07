import { Badge, JsonTree } from '@internal/plugin-platform-ui';
import { resolvedAt } from '../../adminTree';
import { NamingView, NodeView } from '../../platformConfigApi';

export const show = (v: unknown) =>
  typeof v === 'string' ? v : JSON.stringify(v);

/** What a caller resolving to `node` gets, and where each value comes from. */
export function NodeDetails({
  nodes,
  naming,
  node,
}: {
  nodes: NodeView[];
  naming: NamingView[];
  node: NodeView;
}) {
  const rows = resolvedAt(nodes, node.id);
  const tokens = naming.find(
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
