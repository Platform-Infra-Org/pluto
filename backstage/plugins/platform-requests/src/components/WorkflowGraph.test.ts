import { workflowGraphNodes } from './WorkflowGraph';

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
