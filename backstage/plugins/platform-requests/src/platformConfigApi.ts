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

export type Limits = {
  cpuCores: number;
  memoryGib: number;
  storageGib: number;
};

/** Last synced usage; `null` means unknown (never synced), not 0. */
export type Usage = {
  cpuCores: number | null;
  memoryGib: number | null;
  storageGib: number | null;
  syncedAt: string | null;
};

export type QuotaView = {
  location: string;
  label: string;
  limits: Limits;
  used: Usage;
  usageStale: boolean;
};

/** A stored row, as the admin-only `GET /quotas` returns it. */
export type QuotaRow = {
  project: string;
  location: string;
  limits: Limits;
  used: Usage;
  updatedBy: string | null;
  updatedAt: string | null;
  label: string | null;
  stale: boolean;
};

export type SetQuotaBody = { project: string; location: string } & Limits;

export interface PlatformConfigApi {
  getNodes(): Promise<{ nodes: NodeView[]; naming: NamingView[] }>;
  getProjects(): Promise<string[]>;
  getQuotaProjects(): Promise<string[]>;
  getQuotaLocations(): Promise<Array<{ label: string; path: string }>>;
  getQuotas(project: string): Promise<QuotaView[]>;
  getAllQuotas(): Promise<QuotaRow[]>;
  setQuota(body: SetQuotaBody): Promise<Omit<QuotaRow, 'label' | 'stale'>>;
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

  private async get(path: string, init?: RequestInit): Promise<Response> {
    const base = await this.deps.discoveryApi.getBaseUrl('config');
    return this.deps.fetchApi.fetch(`${base}${path}`, init);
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

  /** `{project: project}`: only the caller's projects (admins: all). */
  async getQuotaProjects() {
    return Object.keys(
      await this.json<Record<string, string>>(
        await this.get('/quotas/projects'),
      ),
    );
  }

  /** `{label: path}`, in the API's order. */
  async getQuotaLocations() {
    const map = await this.json<Record<string, string>>(
      await this.get('/quotas/locations'),
    );
    return Object.entries(map).map(([label, path]) => ({ label, path }));
  }

  async getQuotas(project: string) {
    const q = new URLSearchParams({ project });
    return (
      await this.json<{ quotas: QuotaView[] }>(await this.get(`/quotas?${q}`))
    ).quotas;
  }

  async getAllQuotas() {
    return (await this.json<{ quotas: QuotaRow[] }>(await this.get('/quotas')))
      .quotas;
  }

  /** Throws the API's `detail` on a refusal, so the caller can show it. */
  async setQuota(body: SetQuotaBody) {
    const res = await this.get('/quotas', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res
        .json()
        .then(b => b?.detail)
        .catch(() => undefined);
      if (detail === undefined) return this.json<never>(res);
      throw new Error(
        typeof detail === 'string' ? detail : JSON.stringify(detail),
      );
    }
    return res.json();
  }
}
