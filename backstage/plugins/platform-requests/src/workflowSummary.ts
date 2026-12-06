import {
  ChildWorkflow,
  isWorkflowFailure,
  WorkflowInfo,
  WorkflowNode,
} from '@internal/plugin-platform-common';

export interface SummaryNode extends WorkflowNode {
  logWorkflow?: ChildWorkflow;
}

export function massProvisioningNodes(
  wf: WorkflowInfo,
): SummaryNode[] | undefined {
  const name = wf.name ?? '';
  const isMassCreate = name.startsWith('mass-create-');
  if (
    !isMassCreate &&
    !wf.nodes.some(node => /^mass-run-generic-workflow(?:\(|$)/.test(node.name))
  ) {
    return undefined;
  }

  // The mass template wraps the resource workflow. Its generated suffix can
  // differ from the resource run when the dispatcher launches several items.
  const resourcePrefix =
    name.match(/^mass-(create-.+)-[a-z0-9]{5}$/)?.[1] ?? name.slice(5);
  const children = wf.childWorkflows ?? [];
  const nodesByRun = new Map([
    [name, wf.nodes] as const,
    ...children.map(run => [run.name, run.nodes] as const),
  ]);
  const runs = children.filter(run => {
    const launcher = nodesByRun
      .get(run.parentName)
      ?.find(node => node.id === run.parentNodeId);
    if (launcher && /^generic-workflow(?:\(|$)/.test(launcher.name))
      return true;
    if (!isMassCreate) return run.name.startsWith('create-');
    return (
      run.name === resourcePrefix || run.name.startsWith(`${resourcePrefix}-`)
    );
  });
  const waiting =
    !!wf.suspendedNodes?.length ||
    wf.nodes.some(node => node.type === 'Suspend' && node.phase === 'Running');
  let prepPhase = wf.phase ?? 'Pending';
  if (waiting) prepPhase = 'Suspended';
  else if (runs.length > 0) prepPhase = 'Succeeded';

  const creationNodes: SummaryNode[] = runs.map(run => ({
    id: run.name,
    name: run.name,
    type: 'Workflow',
    phase: run.phase ?? 'Pending',
    children: [],
    logWorkflow: isWorkflowFailure(run.phase) ? run : undefined,
  }));
  if (!creationNodes.length) {
    creationNodes.push({
      id: 'resource-creation',
      name: 'Resource creation',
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
      children: creationNodes.map(run => run.id),
    },
    ...creationNodes,
  ];
}
