import {
  ChildWorkflow,
  isPreparationWorkflow,
  isWorkflowFailure,
  WorkflowInfo,
  WorkflowNode,
} from '@internal/plugin-platform-common';

export interface SummaryNode extends WorkflowNode {
  logWorkflow?: ChildWorkflow;
  replaced?: boolean;
}

/**
 * The request's workflows as one main-workflow box (named after the main workflow, found by
 * its request-id label, plus related workflows with the same label) and one box
 * per resource workflow (same run_id, no request-id). Labels only.
 *
 * Undefined until a resource workflow exists: until then the main workflow is
 * all there is, and its own steps are the honest picture.
 */
export function requestWorkflowSummary(
  wf: WorkflowInfo,
  requestId: number,
): SummaryNode[] | undefined {
  const label = String(requestId);
  if (wf.requestIdLabel !== label) return undefined;
  const children = wf.childWorkflows ?? [];
  const preparation = new Set(
    children.filter(run => isPreparationWorkflow(run, requestId)),
  );
  const runs = children.filter(run => !preparation.has(run));
  if (runs.length === 0) return undefined;
  const preparationNodes = [
    ...wf.nodes,
    ...[...preparation].flatMap(run => run.nodes),
  ];
  const waiting =
    !!wf.suspendedNodes?.length ||
    preparationNodes.some(
      node => node.type === 'Suspend' && node.phase === 'Running',
    );
  const failedPreparation = [...preparation].find(run =>
    isWorkflowFailure(run.phase),
  );
  // The box stands for the main workflow, so it shows the main workflow's own
  // phase: Running while it waits on its children, Failed if it failed.
  const prepPhase = waiting
    ? 'Suspended'
    : failedPreparation?.phase ?? wf.phase ?? 'Pending';

  // A run hangs off the run that launched it. One launched by the root or by
  // a preparation workflow has no box of its own to hang off: the main workflow's.
  const boxed = new Set(runs.map(run => run.name));
  const launchedBy = (parent: string) =>
    runs.filter(run => run.parentName === parent).map(run => run.name);
  const executionNodes: SummaryNode[] = runs.map(run => ({
    id: run.name,
    name: run.name,
    type: 'Workflow',
    phase: run.phase ?? 'Pending',
    children: launchedBy(run.name),
    logWorkflow: isWorkflowFailure(run.phase) ? run : undefined,
    ...(run.replaced ? { replaced: true } : {}),
  }));
  return [
    {
      id: 'preparation',
      // The box is the main workflow, so it carries its name; folded related
      // workflows sit inside it.
      name: wf.name ?? 'Main workflow',
      type: 'Workflow',
      phase: prepPhase,
      children: runs
        .filter(run => !boxed.has(run.parentName))
        .map(run => run.name),
    },
    ...executionNodes,
  ];
}
