import { WorkflowInfo } from '@internal/plugin-platform-common';
import { massProvisioningNodes } from './workflowSummary';

const root: WorkflowInfo = {
  name: 'mass-create-linux-virtual-machine-hp96w',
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
  expect(massProvisioningNodes(root)).toMatchObject([
    {
      name: 'Preparation',
      phase: 'Suspended',
      children: ['resource-creation'],
    },
    { name: 'Resource creation', phase: 'Pending' },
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

  expect(
    massProvisioningNodes({ ...prepared, childWorkflows: [generic] }),
  ).toMatchObject([{ phase: 'Running' }, { phase: 'Pending' }]);
  expect(
    massProvisioningNodes({
      ...prepared,
      phase: 'Failed',
      childWorkflows: [generic, resource],
    }),
  ).toMatchObject([
    { name: 'Preparation', phase: 'Succeeded', children: [resource.name] },
    { name: resource.name, phase: 'Failed', logWorkflow: resource },
  ]);
});

it('keeps a separate creation box for each provisioning run in a batch', () => {
  const children = ['a1b2c', 'z9y8x'].map(suffix => ({
    name: `create-linux-virtual-machine-${suffix}`,
    phase: 'Succeeded',
    parentName: root.name!,
    nodes: [],
  }));
  const summary = massProvisioningNodes({
    ...root,
    nodes: [],
    childWorkflows: children,
  });
  expect(summary?.slice(1).map(node => node.name)).toEqual(
    children.map(run => run.name),
  );
});

it('keeps the normal graph for workflows outside the mass provisioning flow', () => {
  expect(
    massProvisioningNodes({ name: 'single-workflow', nodes: [] }),
  ).toBeUndefined();
});
