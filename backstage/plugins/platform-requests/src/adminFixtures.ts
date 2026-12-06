import { NodeView } from './platformConfigApi';

// config-api's seed tree, as /api/config/nodes returns it.
export const SEED_NODES: NodeView[] = [
  {
    id: 1,
    parentId: null,
    level: 'root',
    name: '',
    config: { global_timeout_ms: 3000, monitoring_provider: 'datadog' },
  },
  {
    id: 2,
    parentId: 1,
    level: 'space',
    name: 'core-infrastructure',
    config: { space_policy_class: 'tier-1-governed' },
  },
  {
    id: 3,
    parentId: 2,
    level: 'network',
    name: 'backbone-net',
    config: { ntp_server: 'pool.ntp.org' },
  },
  {
    id: 4,
    parentId: 3,
    level: 'region',
    name: 'us-east',
    config: { aws_vpc_id: 'vpc-0a1b2c3d' },
  },
  {
    id: 5,
    parentId: 4,
    level: 'island',
    name: 'compute-island-a',
    config: { cluster_size: 5 },
  },
  { id: 6, parentId: 5, level: 'environment', name: 'staging', config: {} },
  {
    id: 7,
    parentId: 5,
    level: 'environment',
    name: 'production',
    config: { cluster_size: 20, debug_mode: false },
  },
];
