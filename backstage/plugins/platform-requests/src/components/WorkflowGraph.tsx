import { CSSProperties, useEffect, useRef, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  formatCount,
  handlePositions,
  layout,
  NODE_H,
  STARFIELD,
  STAR_WIDE,
  translateWorkflowPhase,
  type Direction,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import { IconButton, Tab, Tabs, Tooltip, Typography } from '@material-ui/core';
import CloseIcon from '@material-ui/icons/Close';
import {
  ChildWorkflow,
  isWorkflowFailure,
  Request,
} from '@internal/plugin-platform-common';
import { requestsApiRef, WorkflowInfo, WorkflowNode } from '../api';
import { nodeLabel } from '../nodeLabel';
import { requestWorkflowSummary, SummaryNode } from '../workflowSummary';
import { WorkflowLogsPanel } from './WorkflowLogsPanel';
import { NodeAction, RetryKind, WorkflowNodeMenu } from './WorkflowNodeMenu';

const PHASE_COLOR: Record<string, string> = {
  Succeeded: 'hsl(var(--sc-success))',
  /* Not an Argo phase — see displayPhase. Yellow, matching the request badge. */
  Suspended: 'hsl(var(--sc-warning))',
  Running: 'hsl(var(--sc-primary))',
  Pending: 'hsl(var(--sc-muted-fg))',
  Failed: 'hsl(var(--sc-destructive))',
  Error: 'hsl(var(--sc-destructive))',
  Skipped: 'hsl(var(--sc-muted-fg))',
};

type LogTabs = {
  active?: string;
  entries: { workflow: ChildWorkflow; revision: number }[];
};

/**
 * The phase to show, which is not always the phase Argo reports.
 *
 * Argo has no Suspended phase: a suspend step that is waiting reports
 * `type: 'Suspend'` with `phase: 'Running'` — identical to a container step
 * that is busy. Colouring by phase alone paints the one node that needs a human
 * the same as every node that needs nothing.
 */
export function displayPhase(n: WorkflowNode): string | undefined {
  return n.type === 'Suspend' && n.phase === 'Running' ? 'Suspended' : n.phase;
}

/** One line of a node label: never wraps, ends in an ellipsis at the box edge. */
const LINE: CSSProperties = {
  // Explicit, because `.sc, .sc *` in styles.ts colours every descendant and a
  // direct rule beats inheriting the node's own colour. The stylesheet now
  // carries a matching rule for the whole canvas; this keeps the component
  // readable on its own rather than relying on that at a distance.
  color: 'inherit',
  display: 'block',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

/**
 * What clicking a node offers. A failed child: its pod logs, and its retry for
 * an admin. The main workflow's node (its box, or the root step when there
 * are no children): its retry for an admin once the main workflow has failed.
 * The main retry follows the main workflow's own phase, which is what the
 * main node shows unless a waiting gate or a failed preparation run overrides it.
 */
export function nodeActions(
  node: SummaryNode,
  main: { name?: string; phase?: string },
  isAdmin: boolean,
): NodeAction[] {
  const actions: NodeAction[] = [];
  if (node.logWorkflow) {
    actions.push('logs');
    if (isAdmin) actions.push('retry-child');
  }
  const isMain = node.id === 'preparation' || node.id === main.name;
  if (isMain && isAdmin && isWorkflowFailure(main.phase)) {
    actions.push('retry-main');
  }
  return actions;
}

export function workflowGraphNodes(wf: WorkflowInfo): WorkflowNode[] {
  if (!wf.name || !wf.childWorkflows?.length) return wf.nodes;

  const nodeId = (workflow: string, id: string) => `${workflow}/node/${id}`;
  const workflowId = (workflow: string) => `${workflow}/workflow`;
  const graph = new Map<string, WorkflowNode>();
  const runs = [
    { name: wf.name, phase: wf.phase, nodes: wf.nodes },
    ...wf.childWorkflows,
  ];

  for (const run of runs) {
    const targets = new Set(run.nodes.flatMap(node => node.children));
    graph.set(workflowId(run.name), {
      id: workflowId(run.name),
      name: run.name,
      type: 'Workflow',
      phase: run.phase ?? 'Pending',
      children: run.nodes
        .filter(node => !targets.has(node.id))
        .map(node => nodeId(run.name, node.id)),
    });
    for (const node of run.nodes) {
      const id = nodeId(run.name, node.id);
      graph.set(id, {
        ...node,
        id,
        children: node.children.map(child => nodeId(run.name, child)),
      });
    }
  }
  for (const child of wf.childWorkflows) {
    const launchNode = child.parentNodeId
      ? graph.get(nodeId(child.parentName, child.parentNodeId))
      : undefined;
    const parent = launchNode ?? graph.get(workflowId(child.parentName));
    parent?.children.push(workflowId(child.name));
  }
  return [...graph.values()];
}

function toFlow(
  graph: SummaryNode[],
  direction: Direction,
  actionsFor: (n: SummaryNode) => NodeAction[],
  onNodeClick: (n: SummaryNode, anchor: HTMLElement) => void,
  compact: boolean,
  isHebrew: boolean,
  t: (english: string) => string,
): { nodes: Node[]; edges: Edge[] } {
  const byId = new Map(graph.map(n => [n.id, n]));
  const edges: Edge[] = graph.flatMap(n =>
    n.children
      .filter(c => byId.has(c))
      .map(c => ({
        id: `${n.id}->${c}`,
        source: n.id,
        target: c,
        animated: true,
        style:
          byId.get(c)?.type === 'Workflow'
            ? { strokeDasharray: '5 4' }
            : undefined,
      })),
  );
  const pos = new Map(layout(graph, edges, direction).map(p => [p.id, p]));
  // Handles follow the layout direction: with React Flow's defaults every
  // edge leaves the bottom and enters the top, so a left-to-right graph has
  // its lines looping around the boxes instead of running between them.
  const handles = handlePositions(direction);
  const nodes: Node[] = graph.map(n => {
    const phase = displayPhase(n);
    const phaseLabel = phase ? translateWorkflowPhase(phase, isHebrew) : '';
    const actions = actionsFor(n);
    const status =
      phase === 'Suspended' && compact ? t('Awaiting approval') : phaseLabel;
    const workflowName =
      n.name === 'Main workflow' ? t('Main workflow') : n.name;
    const logsLabel = isHebrew
      ? `צפייה ב־Pod Logs עבור ${n.name}`
      : `View pod logs for ${n.name}`;
    const actionsLabel = isHebrew
      ? `פעולות עבור ${n.name}`
      : `Actions for ${n.name}`;
    const label = (
      <>
        <span style={LINE}>
          {n.type === 'Workflow' ? workflowName : nodeLabel(n.name)}
        </span>
        <span style={{ ...LINE, opacity: 0.75 }}>
          {n.type === 'Workflow' && !compact
            ? `${t('Workflow')} · ${phaseLabel}`
            : status}
          {n.replaced && ` · ${t('replaced')}`}
          {actions.includes('logs') && ` · ${t('View pod logs')}`}
          {actions.includes('retry-main') && ` · ${t('Retry main')}`}
        </span>
      </>
    );
    return {
      id: n.id,
      className: actions.length ? 'sc-workflow-failed-node' : undefined,
      position: pos.get(n.id) ?? { x: 0, y: 0 },
      data: {
        // The untruncated name stays reachable on hover: for a loop iteration
        // the payload nodeLabel drops is exactly what tells you *which item*
        // failed.
        // `color: inherit` is load-bearing, not tidiness. The canvas is dark in
        // both themes, and the node below sets its own light text — but that is
        // an *inline* style on the node, which this span only inherits while
        // nothing targets it directly. `.sc, .sc * { color: hsl(var(--sc-fg)) }`
        // targets every descendant, and a direct rule beats inheritance, so in
        // light mode the span took the page's dark text and vanished into the
        // node. Wrapping a plain string in an element is what exposed it.
        label: actions.length ? (
          <Tooltip
            title={n.name}
            placement="top"
            classes={{ tooltip: 'sc-workflow-node-tooltip' }}
          >
            <button
              type="button"
              className="nodrag nopan sc-workflow-node-log-button"
              aria-label={
                actions.length === 1 && actions[0] === 'logs'
                  ? logsLabel
                  : actionsLabel
              }
              onClick={event => onNodeClick(n, event.currentTarget)}
            >
              {label}
            </button>
          </Tooltip>
        ) : (
          // Two block lines, each clipped on its own, rather than one string
          // with a newline. A single string wraps when it is wider than the
          // box, so a long name became three lines in a box sized for two and
          // the last one was sliced through the middle. `nowrap` makes each
          // line exactly one line; `ellipsis` ends it at the box edge instead
          // of painting past it.
          <span
            title={n.name}
            style={{ color: 'inherit', display: 'block', width: '100%' }}
          >
            {label}
          </span>
        ),
      },
      style: {
        // A waiting step is the one thing on this canvas someone must act on,
        // so it gets a thicker edge as well as the colour.
        border: `${phase === 'Suspended' ? 3 : 1.5}px solid ${
          PHASE_COLOR[phase ?? 'Pending'] ?? 'hsl(var(--sc-muted-fg))'
        }`,
        background: n.type === 'Workflow' ? '#292940' : '#17171f',
        // Superseded by a retry of its launching step: still a record (phase
        // and logs intact), just visually behind the run that replaced it.
        opacity: n.replaced ? 0.55 : undefined,
        color: '#e7e7ef',
        borderRadius: 8,
        // The box is sized for two supporting-text lines (16px line-height),
        // 8px of vertical padding, and about 3px of border inside NODE_H (44).
        padding: '4px 8px',
        fontSize: 'var(--sc-type-support-size)',
        lineHeight: 'var(--sc-type-support-line)',
        // 160 of the 180 dagre reserves (NODE_W), so ~25% more of the name is
        // visible than at 128 while the gap to the next node stays generous.
        width: 160,
        height: NODE_H,
        // The backstop. Each line already clips itself, so nothing should
        // reach this — which is exactly why it stays.
        overflow: 'hidden',
      },
      ...handles,
    };
  });
  return { nodes, edges };
}

export function WorkflowGraph({
  id,
  live,
  isAdmin,
  direction,
  onRequestChanged,
}: {
  id: number;
  live: boolean;
  isAdmin: boolean;
  /** A main-workflow retry moves the request; the page shows the new state. */
  onRequestChanged?: (request: Request) => void;
  /** Owned by the page, so its control can sit in the card header. */
  direction: Direction;
}) {
  const api = useApi(requestsApiRef);
  const [wf, setWf] = useState<WorkflowInfo>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [logTabs, setLogTabs] = useState<LogTabs>({ entries: [] });
  const logsSection = useRef<HTMLElement>(null);
  const [lastRetryAt, setLastRetryAt] = useState(0);
  const [menu, setMenu] = useState<{
    anchor: HTMLElement;
    node: SummaryNode;
    actions: NodeAction[];
  }>();
  const [retrySaid, setRetrySaid] = useState<string>();
  const openLogs = (workflow: ChildWorkflow) => {
    setLogTabs(previous => {
      const entry = previous.entries.find(
        tab => tab.workflow.name === workflow.name,
      );
      const next = { workflow, revision: (entry?.revision ?? 0) + 1 };
      return {
        active: workflow.name,
        entries: entry
          ? previous.entries.map(tab => (tab === entry ? next : tab))
          : [...previous.entries, next],
      };
    });
  };
  const closeActiveLogs = () => {
    setLogTabs(previous => {
      const index = previous.entries.findIndex(
        tab => tab.workflow.name === previous.active,
      );
      const entries = previous.entries.filter(
        tab => tab.workflow.name !== previous.active,
      );
      return {
        entries,
        active: entries[Math.min(index, entries.length - 1)]?.workflow.name,
      };
    });
  };
  useEffect(() => {
    logsSection.current
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ?.focus();
  }, [logTabs.active]);

  const afterRetry = (name: string, phase?: string) => {
    setWf(
      previous =>
        previous && {
          ...previous,
          childWorkflows: previous.childWorkflows?.map(run =>
            run.name === name
              ? { ...run, phase: phase || 'Pending', nodes: [] }
              : run,
          ),
        },
    );
    setLastRetryAt(Date.now());
  };

  const { isHebrew, locale, t } = usePlutoLanguage();
  // Every outcome names the workflow, so nobody wonders which one restarted.
  const retry = async (kind: RetryKind, name: string) => {
    setMenu(undefined);
    const kindHe = kind === 'main' ? 'הראשי' : 'המשנה';
    setRetrySaid(
      isHebrew
        ? `מפעיל מחדש את תהליך העבודה ${kindHe} ${name}…`
        : `Retrying ${kind} workflow ${name}…`,
    );
    try {
      if (kind === 'main') {
        const res = await api.retryMainWorkflow(id);
        onRequestChanged?.(res.request);
        setLastRetryAt(Date.now());
      } else {
        const { phase } = await api.retryResourceWorkflow(id, name);
        afterRetry(name, phase);
      }
      setRetrySaid(
        isHebrew
          ? `נשלחה ל־Argo בקשה להפעלה מחדש של תהליך העבודה ${kindHe} ${name}.`
          : `Retry of ${kind} workflow ${name} requested in Argo.`,
      );
    } catch (e) {
      setRetrySaid(
        isHebrew
          ? `הפעלה מחדש של תהליך העבודה ${kindHe} ${name} נכשלה: ${e}`
          : `Could not retry ${kind} workflow ${name}: ${e}`,
      );
    }
  };

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let childrenRunning = false;
    const tick = async () => {
      try {
        const next = await api.getWorkflow(id);
        if (stop) return;
        if (!next.childWorkflowsUnavailable) {
          childrenRunning = (next.childWorkflows ?? []).some(
            child =>
              !child.phase ||
              child.phase === 'Pending' ||
              child.phase === 'Running',
          );
        }
        setWf(previous =>
          next.childWorkflowsUnavailable
            ? { ...next, childWorkflows: previous?.childWorkflows }
            : next,
        );
        setLoadFailed(false);
      } catch {
        if (stop) return;
        setLoadFailed(true);
      }
      if (live || childrenRunning || Date.now() - lastRetryAt < 15_000) {
        timer = setTimeout(tick, 3000);
      }
    };
    void tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [api, id, live, lastRetryAt]);

  const summary = wf && requestWorkflowSummary(wf, id);
  const graph = summary ?? (wf ? workflowGraphNodes(wf) : []);
  if (graph.length === 0) {
    const emptyMessage = wf ? t('No workflow nodes yet.') : t('Loading…');
    return (
      <Typography variant="body2" color="textSecondary">
        {loadFailed || wf?.childWorkflowsUnavailable
          ? t('Could not load the workflow graph from Argo.')
          : emptyMessage}
      </Typography>
    );
  }
  const main = { name: wf?.name, phase: wf?.phase };
  const actionsFor = (n: SummaryNode) => nodeActions(n, main, isAdmin);
  const onNodeClick = (n: SummaryNode, anchor: HTMLElement) => {
    const actions = actionsFor(n);
    // Logs alone need no menu: open them, as a click always has.
    if (actions.length === 1 && actions[0] === 'logs' && n.logWorkflow) {
      openLogs(n.logWorkflow);
    } else if (actions.length) {
      setMenu({ anchor, node: n, actions });
    }
  };
  const { nodes, edges } = toFlow(
    graph,
    direction,
    actionsFor,
    onNodeClick,
    Boolean(summary),
    isHebrew,
    t,
  );
  const childCount = wf?.childWorkflows?.length ?? 0;
  const fullHeight = childCount > 0 ? 480 : 300;
  const height = summary
    ? Math.min(480, Math.max(180, summary.length * 68))
    : fullHeight;
  const retryable = new Set(
    wf?.childWorkflows
      ?.filter(run => isWorkflowFailure(run.phase))
      .map(run => run.name),
  );
  return (
    <>
      {!summary && childCount > 0 && (
        <Typography variant="body2" color="textSecondary">
          {formatCount(
            childCount,
            isHebrew,
            {
              enOne: 'child workflow',
              enMany: 'child workflows',
              heOne: 'תהליך משנה אחד',
              heMany: 'תהליכי משנה',
            },
            locale,
          )}
        </Typography>
      )}
      {(loadFailed || wf?.childWorkflowsUnavailable) && (
        <Typography role="status" variant="body2" color="textSecondary">
          {loadFailed
            ? t('Could not refresh the workflow graph.')
            : t('Could not refresh child workflows.')}
        </Typography>
      )}
      {retrySaid && (
        <Typography role="status" variant="body2" color="textSecondary">
          {retrySaid}
        </Typography>
      )}
      {menu && (
        <WorkflowNodeMenu
          anchorEl={menu.anchor}
          // The main node is the real workflow; a step node names only itself.
          workflow={
            menu.actions.includes('retry-main')
              ? main.name ?? ''
              : menu.node.name
          }
          actions={menu.actions}
          onLogs={() => {
            if (menu.node.logWorkflow) openLogs(menu.node.logWorkflow);
            setMenu(undefined);
          }}
          onRetry={kind =>
            retry(kind, kind === 'main' ? main.name ?? '' : menu.node.name)
          }
          onClose={() => setMenu(undefined)}
        />
      )}
      <div className="sc-graph-canvas" dir="ltr" style={{ height }}>
        <ReactFlow
          key={summary?.length}
          nodes={nodes}
          edges={edges}
          fitView
          fitViewOptions={{ maxZoom: 1, padding: 0.25 }}
          minZoom={childCount > 0 ? 0.1 : 0.4}
          maxZoom={1.25}
          proOptions={{ hideAttribution: true }}
        >
          {/* Two layers at different spacings: one grid of identical dots reads as
            graph paper, and at equal spacing the layers moire into a single grid.
            Both pan and zoom with the canvas, which a CSS background would not.
            Distinct ids are required — without them React Flow reuses one SVG
            pattern and only the last layer renders. */}
          <Background
            id="stars-dim"
            variant={BackgroundVariant.Dots}
            gap={STARFIELD.gap}
            size={STARFIELD.dimSize}
            color={STARFIELD.starDim}
          />
          <Background
            id="stars-bright"
            variant={BackgroundVariant.Dots}
            gap={STAR_WIDE}
            size={STARFIELD.size}
            color={STARFIELD.star}
          />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      {logTabs.active && (
        <section
          ref={logsSection}
          aria-label={t('Workflow pod logs')}
          className="sc-workflow-logs"
        >
          <div className="sc-workflow-logs-tabs">
            <Tabs
              aria-label={t('Pod log tabs')}
              value={logTabs.active}
              onChange={(_, active: string) =>
                setLogTabs(previous => ({ ...previous, active }))
              }
              variant="scrollable"
              scrollButtons="auto"
              className="sc-workflow-logs-tablist"
            >
              {logTabs.entries.map(({ workflow }) => (
                <Tab
                  key={workflow.name}
                  id={`workflow-log-tab-${id}-${workflow.name}`}
                  aria-controls={`workflow-log-panel-${id}-${workflow.name}`}
                  value={workflow.name}
                  label={
                    <span className="sc-workflow-logs-tab-label">
                      <bdi dir="ltr" translate="no">
                        {workflow.name}
                      </bdi>
                    </span>
                  }
                />
              ))}
            </Tabs>
            <IconButton
              aria-label={t('Close log tab')}
              title={t('Close log tab')}
              size="small"
              onClick={closeActiveLogs}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </div>
          {logTabs.entries.map(({ workflow, revision }) => (
            <div
              key={workflow.name}
              role="tabpanel"
              id={`workflow-log-panel-${id}-${workflow.name}`}
              aria-labelledby={`workflow-log-tab-${id}-${workflow.name}`}
              hidden={logTabs.active !== workflow.name}
            >
              <WorkflowLogsPanel
                key={revision}
                requestId={id}
                workflow={workflow}
                onRetry={
                  isAdmin && retryable.has(workflow.name)
                    ? () => retry('child', workflow.name)
                    : undefined
                }
              />
            </div>
          ))}
        </section>
      )}
    </>
  );
}
