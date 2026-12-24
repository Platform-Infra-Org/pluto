/**
 * Test-only: the "create Linux machine" template and a fake Backstage that
 * serves it, its groups and its coordinate tree. Shared by the draft tests.
 */
import { status } from './tools/testTransport';

export const LINUX = 'template:default/linux-machine';
export const USER = 'user:default/mock';

const select = (proxyPath: string, dependsOn?: string[]) => ({
  type: 'string',
  'ui:field': 'DynamicSelect',
  'ui:options': {
    proxyPath,
    treePath: 'coordinates',
    ...(dependsOn ? { dependsOn } : {}),
  },
});

export const linuxSchema = () => ({
  title: 'Create Linux machine',
  steps: [
    {
      title: 'Metadata',
      schema: {
        required: ['project', 'space', 'network', 'region'],
        properties: {
          project: {
            type: 'string',
            title: 'Project',
            'ui:field': 'MyGroupsPicker',
            'ui:options': { title: 'Groups' },
          },
          space: select('/linux/tree'),
          network: select('/linux/tree', ['space']),
          region: select('/linux/tree', ['space', 'network']),
        },
      },
    },
    {
      title: 'Machine',
      schema: {
        required: ['cpu', 'os', 'subnet', 'adminPassword', 'console'],
        properties: {
          cpu: { type: 'integer', title: 'CPU', minimum: 1, default: 2 },
          memory: { type: 'integer', title: 'Memory (GB)' },
          os: {
            type: 'string',
            title: 'OS',
            enum: ['ubuntu', 'rhel'],
            enumNames: ['Ubuntu', 'RHEL'],
          },
          // Page 2, depending on a page-1 field.
          subnet: select('/linux/subnets', ['space']),
          adminPassword: {
            type: 'string',
            title: 'Admin password',
            'ui:field': 'PlatformSecret',
          },
          console: {
            type: 'string',
            title: 'Console',
            'ui:field': 'NetworkConsolePicker',
          },
          notes: { type: 'string', title: 'Notes', 'ui:widget': 'textarea' },
        },
      },
    },
  ],
});

export const linuxEntity = (schema = linuxSchema()) => ({
  apiVersion: 'scaffolder.backstage.io/v1beta3',
  kind: 'Template',
  metadata: { name: 'linux-machine', namespace: 'default', uid: 'u1' },
  spec: {
    parameters: schema.steps.map(s => s.schema),
    steps: [
      {
        id: 'submit',
        action: 'platform:request:submit',
        input: { resourceType: 'vm', resourceName: 'vm-1' },
      },
    ],
  },
});

export const TREE = {
  coordinates: { s1: { n1: { r1: {}, r2: {} }, n2: { r3: {} } }, s2: {} },
};

export type Backend = {
  schema?: ReturnType<typeof linuxSchema>;
  groups?: string[];
  tree?: unknown;
};

/** Answers the reads a Linux machine draft makes, by URL path. */
export function linuxBackend(backend: Backend = {}) {
  const { schema = linuxSchema(), groups = ['team-a'], tree = TREE } = backend;
  return (url: URL): unknown => {
    switch (url.pathname) {
      case '/api/catalog/entities/by-name/template/default/linux-machine':
        return linuxEntity(schema);
      case '/api/scaffolder/v2/templates/default/template/linux-machine/parameter-schema':
        return schema;
      case '/api/catalog/entities/by-query':
        return {
          items: groups.map(name => ({
            kind: 'Group',
            metadata: { name, namespace: 'default' },
          })),
          pageInfo: {},
        };
      case '/api/proxy/linux/tree':
        return tree;
      case '/api/proxy/linux/subnets':
        return { coordinates: { s1: ['10.0.1.0/24'], s2: ['10.0.2.0/24'] } };
      default:
        return status(404);
    }
  };
}

/** Values that fill every chat-fillable field. */
export const filled = {
  project: 'group:default/team-a',
  space: 's1',
  network: 'n1',
  region: 'r1',
  cpu: 4,
  os: 'ubuntu',
  subnet: '10.0.1.0/24',
};
