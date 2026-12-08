import { nodeActions, workflowGraphNodes } from './WorkflowGraph';

describe('workflowGraphNodes', () => {
  it('keeps a single workflow graph unchanged', () => {
    const nodes = [{ id: 'dispatch', name: 'Dispatcher', children: [] }];
    expect(workflowGraphNodes({ name: 'root', nodes })).toBe(nodes);
  });

  it('connects parallel child runs to the launch step and keeps node IDs distinct', () => {
    const nodes = workflowGraphNodes({
      name: 'root',
      nodes: [{ id: 'dispatch', name: 'Dispatcher', children: [] }],
      childWorkflows: [
        {
          name: 'a',
          parentName: 'root',
          parentNodeId: 'dispatch',
          nodes: [{ id: 'run', name: 'Mass Generic Run', children: [] }],
        },
        {
          name: 'b',
          parentName: 'root',
          parentNodeId: 'dispatch',
          nodes: [{ id: 'run', name: 'Mass Generic Run', children: [] }],
        },
        {
          name: 'resource',
          parentName: 'a',
          parentNodeId: 'run',
          phase: 'Pending',
          nodes: [],
        },
      ],
    });
    expect(new Set(nodes.map(node => node.id)).size).toBe(nodes.length);
    const byId = Object.fromEntries(nodes.map(node => [node.id, node]));
    expect(byId['root/node/dispatch'].children).toEqual([
      'a/workflow',
      'b/workflow',
    ]);
    expect(byId['a/workflow'].children).toEqual(['a/node/run']);
    expect(byId['a/node/run'].children).toEqual(['resource/workflow']);
    expect(byId['b/node/run'].children).toEqual([]);
    expect(byId['resource/workflow'].phase).toBe('Pending');
  });
});

describe('nodeActions', () => {
  const failedChild = {
    name: 'create-vm',
    parentName: 'main-wf',
    phase: 'Failed',
    nodes: [],
  };
  const child = {
    id: 'create-vm',
    name: 'create-vm',
    type: 'Workflow',
    phase: 'Failed',
    children: [],
    logWorkflow: failedChild,
  };
  const preparation = {
    id: 'preparation',
    name: 'Preparation',
    type: 'Workflow',
    phase: 'Succeeded',
    children: [],
  };
  const failedMain = { name: 'main-wf', phase: 'Failed' };

  it('offers logs on a failed child, and its retry only to an admin', () => {
    expect(nodeActions(child, failedMain, false)).toEqual(['logs']);
    expect(nodeActions(child, failedMain, true)).toEqual(['logs', 'retry-child']);
  });

  it('offers the main retry on the main node by the main phase, not the box phase', () => {
    // The retry follows the main workflow's phase, whatever the box shows.
    expect(nodeActions(preparation, failedMain, true)).toEqual(['retry-main']);
    expect(nodeActions(preparation, failedMain, false)).toEqual([]);
    expect(
      nodeActions(preparation, { name: 'main-wf', phase: 'Running' }, true),
    ).toEqual([]);
  });

  it('treats the root step as the main node when there are no children', () => {
    const root = { id: 'main-wf', name: 'main-wf', type: 'DAG', children: [] };
    expect(nodeActions(root, failedMain, true)).toEqual(['retry-main']);
    const step = { id: 'main-wf-123', name: 'plan', type: 'Pod', children: [] };
    expect(nodeActions(step, failedMain, true)).toEqual([]);
  });
});
