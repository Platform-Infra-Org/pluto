import { requestValues } from './draft';

const client = (routes: Record<string, unknown>) =>
  ({
    json: async (path: string) => {
      if (!(path in routes)) throw new Error('not found');
      return routes[path];
    },
  } as any);

it('copies the template and the typed values, never a masked secret', async () => {
  const c = client({
    '/api/platform-requests/requests/26': { scaffolderTaskId: 'task-1' },
    '/api/scaffolder/v2/tasks/task-1': {
      spec: {
        templateInfo: { entityRef: 'template:default/linux-machine-demo' },
        parameters: { cpu: 3, os: 'ubuntu-24.04', adminPassword: '******' },
      },
    },
  });
  await expect(requestValues(c, 26)).resolves.toEqual({
    templateRef: 'template:default/linux-machine-demo',
    values: { cpu: 3, os: 'ubuntu-24.04' },
  });
});

it('refuses a request with no Scaffolder task', async () => {
  const c = client({ '/api/platform-requests/requests/9': { id: 9 } });
  await expect(requestValues(c, 9)).rejects.toThrow(
    'request_values_unavailable',
  );
});
