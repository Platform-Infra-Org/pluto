import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';

export type Level =
  | 'root'
  | 'space'
  | 'network'
  | 'region'
  | 'island'
  | 'environment';

/** One coordinate-tree node, as `/api/config/nodes` returns it. */
export type NodeView = {
  id: number;
  parentId: number | null;
  level: Level;
  name: string;
  config: Record<string, unknown>;
};

export type NamingView = { level: string; name: string; tokens: unknown };

export interface PlatformConfigApi {
  getNodes(): Promise<{ nodes: NodeView[]; naming: NamingView[] }>;
  getProjects(): Promise<string[]>;
}

/**
 * The config API (`/api/config`). Named `platformConfig` so it is never
 * mistaken for Backstage's own `configApiRef` (app-config).
 */
export const platformConfigApiRef = createApiRef<PlatformConfigApi>({
  id: 'plugin.platform-config.service',
});

export class PlatformConfigClient implements PlatformConfigApi {
  constructor(
    private readonly deps: { discoveryApi: DiscoveryApi; fetchApi: FetchApi },
  ) {}

  private async get(path: string): Promise<Response> {
    const base = await this.deps.discoveryApi.getBaseUrl('config');
    return this.deps.fetchApi.fetch(`${base}${path}`);
  }

  private async json<T>(res: Response): Promise<T> {
    if (!res.ok) {
      throw new Error(`config API ${res.status} ${res.statusText}`);
    }
    return res.json();
  }

  async getNodes() {
    return this.json<{ nodes: NodeView[]; naming: NamingView[] }>(
      await this.get('/nodes'),
    );
  }

  /** The catalog's groups. A 404 is the API's way of saying "none". */
  async getProjects() {
    const res = await this.get('/projects');
    if (res.status === 404) return [];
    return (await this.json<{ projects: string[] }>(res)).projects;
  }
}
