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

it('shows the main workflow itself until a resource workflow exists', () => {
  // No placeholder box: with nothing launched yet, the real steps (here the
  // approval gate) are the honest picture.
  expect(summarize(root)).toBeUndefined();
  expect(
    summarize({
      ...root,
      childWorkflows: [
        { name: 'planner', requestIdLabel: '42', parentName: root.name!, nodes: [] },
      ],
    }),
  ).toBeUndefined();
});
it('folds a same-request workflow into preparation and exposes logs for the failed resource workflow', () => {
  const resource = {
    name: 'create-linux-virtual-machine-hp96w',
    parentName: root.name!,
    phase: 'Failed',
    nodes: [
      { id: 'vm', name: 'create', type: 'Pod', phase: 'Failed', children: [] },
    ],
  };
  const launcher = {
    name: 'launcher-hp96w',
    requestIdLabel: '42',
    parentName: root.name!,
    phase: 'Running',
    nodes: [],
  };
  const prepared = {
    ...root,
    nodes: root.nodes.filter(node => node.id !== 'approval'),
  };

  expect(summarize({ ...prepared, childWorkflows: [launcher] })).toBeUndefined();
  expect(
    summarize({
      ...prepared,
      phase: 'Failed',
      childWorkflows: [launcher, resource],
    }),
  ).toMatchObject([
    // The box is the main workflow: it shows the main workflow's own phase.
    { name: 'Preparation', phase: 'Failed', children: [resource.name] },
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

it('hangs a resource launched by a preparation workflow off Preparation', () => {
  const launcher = {
    name: 'launcher-hp96w',
    requestIdLabel: '42',
    parentName: root.name!,
    nodes: [{ id: 'launch', name: 'launch', children: [] }],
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

it('decides preparation by label, never by workflow or step name', () => {
  const named = {
    name: 'generic-workflow-hp96w',
    parentName: root.name!,
    phase: 'Running',
    nodes: [{ id: 'g', name: 'generic-workflow(0)', children: [] }],
  };
  expect(
    summarize({ ...root, nodes: [], childWorkflows: [named] }),
  ).toMatchObject([
    { name: 'Preparation', children: [named.name] },
    { name: named.name, phase: 'Running' },
  ]);
});
it('uses the matching request label rather than the workflow name', () => {
  const workflow = {
    name: 'mass-create-vm',
    nodes: [],
    childWorkflows: [{ name: 'create-vm', parentName: 'mass-create-vm', nodes: [] }],
  };
  expect(summarize(workflow)).toBeUndefined();
  expect(summarize({ ...workflow, requestIdLabel: '99' })).toBeUndefined();
  expect(summarize({ ...workflow, requestIdLabel: '42' })).toMatchObject([
    { name: 'Preparation', children: ['create-vm'] },
    { name: 'create-vm' },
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

it('shows the main workflow still running while it waits on its children', () => {
  const child = { name: 'create-vm', parentName: root.name!, phase: 'Running', nodes: [] };
  expect(
    summarize({ ...root, nodes: [], phase: 'Running', childWorkflows: [child] }),
  ).toMatchObject([{ name: 'Preparation', phase: 'Running' }, { name: 'create-vm' }]);
});
