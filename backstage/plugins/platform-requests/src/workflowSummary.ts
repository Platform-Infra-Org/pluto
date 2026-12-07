import {
  ChildWorkflow,
  isGenericLaunchStep,
  isPreparationWorkflow,
  isWorkflowFailure,
  WorkflowInfo,
  WorkflowNode,
} from '@internal/plugin-platform-common';

export interface SummaryNode extends WorkflowNode {
  logWorkflow?: ChildWorkflow;
}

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
  let prepPhase = wf.phase ?? 'Pending';
  if (waiting) prepPhase = 'Suspended';
  else if (failedPreparation?.phase) prepPhase = failedPreparation.phase;
  else if (runs.length > 0) prepPhase = 'Succeeded';

  const executionNodes: SummaryNode[] = runs.map(run => ({
    id: run.name,
    name: run.name,
    type: 'Workflow',
    phase: run.phase ?? 'Pending',
    children: [],
    logWorkflow: isWorkflowFailure(run.phase) ? run : undefined,
  }));
  const expectsExecution =
    wf.runId ||
    preparation.size > 0 ||
    preparationNodes.some(node => isGenericLaunchStep(node.name));
  if (!executionNodes.length && expectsExecution) {
    executionNodes.push({
      id: 'resource-operation',
      name: 'Resource operation',
      type: 'Workflow',
      phase: 'Pending',
      children: [],
    });
  }
  return [
    {
      id: 'preparation',
      name: 'Preparation',
      type: 'Workflow',
      phase: prepPhase,
      children: executionNodes.map(run => run.id),
    },
    ...executionNodes,
  ];
}
