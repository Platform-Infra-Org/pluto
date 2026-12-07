import { WorkflowInfo } from '@internal/plugin-platform-common';
import { requestWorkflowSummary } from './workflowSummary';

const summarize = (workflow: WorkflowInfo) =>
  requestWorkflowSummary(workflow, 42);

const root: WorkflowInfo = {
  name: 'orchestrator-hp96w',
  requestIdLabel: '42',
  runId: 'test-run',
  phase: 'Running',
  nodes: [
    {
      id: 'combine',
      name: 'combine-metadata-and-spec',
      children: ['dispatch'],
    },
    { id: 'dispatch', name: 'run-dispatcher(0)', children: ['approval'] },
    {
      id: 'approval',
      name: 'AWAIT APPROVAL',
      type: 'Suspend',
      phase: 'Running',
      children: [],
    },
  ],
};

it('collapses preparation and shows creation pending while awaiting approval', () => {
  expect(summarize(root)).toMatchObject([
    {
      name: 'Preparation',
      phase: 'Suspended',
      children: ['resource-operation'],
    },
    { name: 'Resource operation', phase: 'Pending' },
  ]);
});

it('folds the generic launcher into preparation and exposes logs for the failed resource workflow', () => {
  const resource = {
    name: 'create-linux-virtual-machine-hp96w',
    parentName: root.name!,
    phase: 'Failed',
    nodes: [
      { id: 'vm', name: 'create', type: 'Pod', phase: 'Failed', children: [] },
    ],
  };
  const generic = {
    name: 'generic-workflow-hp96w',
    parentName: root.name!,
    phase: 'Running',
    nodes: [],
  };
  const prepared = {
    ...root,
    nodes: root.nodes.filter(node => node.id !== 'approval'),
  };

  expect(summarize({ ...prepared, childWorkflows: [generic] })).toMatchObject([
    { phase: 'Running' },
    { phase: 'Pending' },
  ]);
  expect(
    summarize({
      ...prepared,
      phase: 'Failed',
      childWorkflows: [generic, resource],
    }),
  ).toMatchObject([
    { name: 'Preparation', phase: 'Succeeded', children: [resource.name] },
    { name: resource.name, phase: 'Failed', logWorkflow: resource },
  ]);
});

it('keeps a separate operation box for every related kind and resource in a batch', () => {
  const children = [
    'create-linux-virtual-machine-a1b2c',
    'delete-linux-virtual-machine-z9y8x',
    'retire-windows-virtual-machine-hp96w',
    'resize-postgresql-9mb4p',
  ].map(name => ({
    name,
    phase: 'Succeeded',
    parentName: root.name!,
    nodes: [],
  }));
  const summary = summarize({
    ...root,
    nodes: [],
    childWorkflows: children,
  });
  expect(summary?.slice(1).map(node => node.name)).toEqual(
    children.map(run => run.name),
  );
});

it('recognizes a custom resource workflow linked to the generic launch step', () => {
  const launcher = {
    name: 'generic-workflow-hp96w',
    parentName: root.name!,
    nodes: [{ id: 'launch', name: 'generic-workflow(0)', children: [] }],
  };
  const resource = {
    name: 'provision-custom-resource-9mb4p',
    phase: 'Failed',
    parentName: launcher.name,
    parentNodeId: 'launch',
    nodes: [],
  };
  expect(
    summarize({
      ...root,
      nodes: [],
      childWorkflows: [launcher, resource],
    }),
  ).toMatchObject([
    { name: 'Preparation', children: [resource.name] },
    { name: resource.name, logWorkflow: resource },
  ]);
});

it('uses the matching request label rather than the workflow name', () => {
  const workflow = { name: 'mass-create-vm', nodes: [] };
  expect(summarize(workflow)).toBeUndefined();
  expect(summarize({ ...workflow, requestIdLabel: '99' })).toBeUndefined();
  expect(summarize({ ...workflow, requestIdLabel: '42' })).toMatchObject([
    { name: 'Preparation', children: [] },
  ]);
});

it('folds another preparation workflow with the same request ID into the first box', () => {
  expect(
    summarize({
      ...root,
      nodes: [],
      childWorkflows: [
        {
          name: 'capacity-planner',
          requestIdLabel: '42',
          parentName: root.name!,
          phase: 'Failed',
          nodes: [],
        },
        {
          name: 'delete-vm-2',
          parentName: root.name!,
          phase: 'Running',
          nodes: [],
        },
      ],
    }),
  ).toMatchObject([
    { name: 'Preparation', phase: 'Failed', children: ['delete-vm-2'] },
    { name: 'delete-vm-2', phase: 'Running' },
  ]);
});

it('nests a workflow under the run that launched it and keeps a replaced run visible', () => {
  const run = (name: string, parentName: string, phase: string) => ({
    name,
    parentName,
    parentNodeId: 'launch',
    phase,
    nodes: [],
  });
  const database = run('database', root.name!, 'Succeeded');
  const cache = run('cache', root.name!, 'Succeeded');
  const retried = { ...run('migrations-old', 'database', 'Failed'), replaced: true };
  const current = run('migrations-new', 'database', 'Succeeded');

  const summary = summarize({
    ...root,
    nodes: [],
    childWorkflows: [database, cache, retried, current],
  });
  expect(summary).toMatchObject([
    { name: 'Preparation', children: ['database', 'cache'] },
    { name: 'database', children: ['migrations-old', 'migrations-new'] },
    { name: 'cache', children: [] },
    // The record keeps its phase and its logs; the retry is decoration.
    { name: 'migrations-old', phase: 'Failed', replaced: true, logWorkflow: retried },
    { name: 'migrations-new', phase: 'Succeeded' },
  ]);
  expect(summary?.[4].replaced).toBeUndefined();
});
