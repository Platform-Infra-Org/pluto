import { useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  STARFIELD,
  STAR_WIDE,
} from '@internal/plugin-platform-ui';
import { Level, NodeView } from '../../platformConfigApi';
import { topologyLayout } from '../../topologyLayout';
import { AdminSubPage } from './AdminChrome';
import { NodeDetails } from './NodeDetails';

/** The kind badge OpenShift puts beside every name: one letter per level. */
const BADGE: Record<Level, string> = {
  root: '*',
  space: 'S',
  network: 'N',
  region: 'R',
  island: 'I',
  environment: 'E',
};

type Data = { node: NodeView };

function Badge({ level }: { level: Level }) {
  return (
    <span className="sc-topo-badge" data-level={level} title={level}>
      {BADGE[level]}
    </span>
  );
}

/** Space / network / region / island: a group drawn around its children. */
function GroupNode({ data, selected }: NodeProps<Node<Data>>) {
  return (
    <div className={`sc-topo-group${selected ? ' is-selected' : ''}`}>
      <span className="sc-topo-group-label">
        <Badge level={data.node.level} />
        {data.node.name}
      </span>
    </div>
  );
}

/** Environment: the circle, with the name pill underneath. */
function EnvNode({ data, selected }: NodeProps<Node<Data>>) {
  return (
    <div className={`sc-topo-env${selected ? ' is-selected' : ''}`}>
      <div className="sc-topo-env-circle" aria-hidden="true">
        {data.node.name.slice(0, 3).toUpperCase()}
      </div>
      <span className="sc-topo-env-label">
        <Badge level="environment" />
        {data.node.name}
      </span>
    </div>
  );
}

const nodeTypes = { group: GroupNode, env: EnvNode };

/**
 * The coordinate tree as an OpenShift-style topology: spaces, networks,
 * regions and islands are groups nested inside one another, environments are
 * the nodes inside them, and a click opens the details drawer. Read-only:
 * nodes cannot be dragged, so the picture always says what the data says.
 */
export function TopologyPage() {
  const [selected, setSelected] = useState<number>();
  return (
    <AdminSubPage
      title="Coordinates topology"
      subtitle="space › network › region › island › environment — click anything for its config"
      needsTree
    >
      {data => (
        <Topology data={data} selected={selected} onSelect={setSelected} />
      )}
    </AdminSubPage>
  );
}

function Topology({
  data,
  selected,
  onSelect,
}: {
  data: {
    nodes: NodeView[];
    naming: { level: string; name: string; tokens: unknown }[];
  };
  selected?: number;
  onSelect: (id?: number) => void;
}) {
  const flowNodes = useMemo<Node<Data>[]>(
    () =>
      topologyLayout(data.nodes).map(b => ({
        id: b.id,
        type: b.node.level === 'environment' ? 'env' : 'group',
        parentId: b.parentId,
        extent: b.parentId ? ('parent' as const) : undefined,
        position: { x: b.x, y: b.y },
        style: { width: b.w, height: b.h },
        data: { node: b.node },
        selected: b.node.id === selected,
        draggable: false,
        // Groups sit under their children; React Flow orders by zIndex.
        zIndex: b.node.level === 'environment' ? 10 : 0,
      })),
    [data.nodes, selected],
  );
  const node = data.nodes.find(n => n.id === selected);

  return (
    <div className="sc-topo">
      <div className="sc-topo-canvas sc-graph-canvas">
        <ReactFlow
          nodes={flowNodes}
          edges={[]}
          nodeTypes={nodeTypes}
          onNodeClick={(_e, n) => onSelect(Number(n.id))}
          onPaneClick={() => onSelect(undefined)}
          nodesConnectable={false}
          fitView
          minZoom={0.2}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
        >
          {/* The same two-layer starfield as the other graphs; distinct ids,
              or React Flow reuses one pattern and only the last renders. */}
          <Background
            id="topo-stars-dim"
            variant={BackgroundVariant.Dots}
            gap={STARFIELD.gap}
            size={STARFIELD.dimSize}
            color={STARFIELD.starDim}
          />
          <Background
            id="topo-stars-bright"
            variant={BackgroundVariant.Dots}
            gap={STAR_WIDE}
            size={STARFIELD.size}
            color={STARFIELD.star}
          />
          <Controls showInteractive={false} position="bottom-left" />
        </ReactFlow>
      </div>
      {node && (
        <Card className="sc-topo-drawer">
          <CardHeader
            title={
              <span className="sc-row">
                <Badge level={node.level} />
                {node.name}
              </span>
            }
            description={`${node.level} — what /api/config/config resolves to here`}
            action={
              <Button
                variant="ghost"
                size="sm"
                aria-label="Close details"
                onClick={() => onSelect(undefined)}
              >
                ✕
              </Button>
            }
          />
          <CardBody>
            <NodeDetails nodes={data.nodes} naming={data.naming} node={node} />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
