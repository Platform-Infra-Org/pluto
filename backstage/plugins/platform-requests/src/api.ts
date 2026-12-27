import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import {
  NewRequest,
  Request,
  WorkflowInfo,
} from '@internal/plugin-platform-common';

export type { WorkflowInfo, WorkflowNode } from '@internal/plugin-platform-common';

/** What a resume attempt did. `resumed: false` means someone else got there. */
export interface ResumeResult {
  resumed: boolean;
  reason?: string;
  rejectedParameters?: string[];
  request: Request;
}

/**
 * What re-reading a failed request's workflow found. `reason` is a closed set
 * so the page can render a sentence per case without parsing prose.
 */
export interface RefreshResult {
  request: Request;
  changed: boolean;
  reason:
    | 'moved-to-in-progress'
    | 'moved-to-awaiting-input'
    | 'moved-to-succeeded'
    | 'still-failed'
    | 'workflow-gone'
    | 'not-failed';
}

/** Client for the platform-requests backend. */
export interface RequestsApi {
  list(opts?: {
    state?: string;
    mine?: boolean;
    scope?: 'approval' | 'actionable';
  }): Promise<Request[]>;
  get(id: number): Promise<Request>;
  create(body: NewRequest): Promise<Request>;
  requestCleanup(id: number, workflowTemplate?: string): Promise<Request>;
  approve(id: number, note?: string): Promise<Request>;
  reject(id: number, note?: string): Promise<Request>;
  getWorkflow(id: number): Promise<WorkflowInfo>;
  retryResourceWorkflow(id: number, workflow: string): Promise<{ phase?: string }>;
  /** Retry the request's failed main workflow; names the workflow it retried. */
  retryMainWorkflow(
    id: number,
  ): Promise<{ workflow: string; phase?: string; request: Request }>;
  getWorkflowPodLogs(
    id: number,
    workflow: string,
    nodeId: string,
    signal?: AbortSignal,
  ): Promise<{ logs: string }>;
  /** Release a suspended step, optionally answering what it asked. */
  resume(
    id: number,
    nodeId: string,
    opts?: { note?: string; parameters?: Record<string, string> },
  ): Promise<ResumeResult>;
  /** Re-read a failed request's workflow in Argo. Restarts nothing. */
  refresh(id: number): Promise<RefreshResult>;
  /**
   * End the run. Argo cannot stop one node, so this is both "refuse this gate"
   * and "abandon this request" — `nodeId` says which, and decides who is
   * allowed: the step's own approver group with it, the request-level gate
   * (owner, requester or admin) without it.
   */
  stop(
    id: number,
    note?: string,
    nodeId?: string,
  ): Promise<{ stopped: boolean; reason?: string; request: Request }>;
  /**
   * Destroy a finished request and its approvals. Irreversible, and refused by
   * the backend for any request whose workflow may still be live.
   */
  delete(id: number): Promise<void>;
  /** The resource's resolved data (ref'd file or spec.resourceData). */
  getResourceData(resourceName: string): Promise<Record<string, unknown>>;
}

export const requestsApiRef = createApiRef<RequestsApi>({
  id: 'plugin.platform-requests.api',
});

export class RequestsClient implements RequestsApi {
  constructor(
    private readonly opts: { discoveryApi: DiscoveryApi; fetchApi: FetchApi },
  ) {}

  private async base(): Promise<string> {
    return this.opts.discoveryApi.getBaseUrl('platform-requests');
  }

  private async json<T>(res: Response): Promise<T> {
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`${res.status}: ${text}`);
    }
    return res.json() as Promise<T>;
  }

  async list(opts?: {
    state?: string;
    mine?: boolean;
    scope?: 'approval' | 'actionable';
  }): Promise<Request[]> {
    const q = new URLSearchParams();
    if (opts?.state) q.set('state', opts.state);
    if (opts?.mine) q.set('mine', '1');
    if (opts?.scope) q.set('scope', opts.scope);
    const url = `${await this.base()}/requests${q.toString() ? `?${q}` : ''}`;
    return this.json(await this.opts.fetchApi.fetch(url));
  }

  async get(id: number): Promise<Request> {
    return this.json(
      await this.opts.fetchApi.fetch(`${await this.base()}/requests/${id}`),
    );
  }

  async getWorkflow(id: number): Promise<WorkflowInfo> {
    return this.json(
      await this.opts.fetchApi.fetch(
        `${await this.base()}/requests/${id}/workflow`,
      ),
    );
  }

  async retryResourceWorkflow(
    id: number,
    workflow: string,
  ): Promise<{ phase?: string }> {
    const base = await this.base();
    return this.json(
      await this.opts.fetchApi.fetch(
        `${base}/requests/${id}/workflow/${encodeURIComponent(workflow)}/retry`,
        { method: 'POST' },
      ),
    );
  }

  async retryMainWorkflow(
    id: number,
  ): Promise<{ workflow: string; phase?: string; request: Request }> {
    return this.json(
      await this.opts.fetchApi.fetch(
        `${await this.base()}/requests/${id}/workflow/retry`,
        { method: 'POST' },
      ),
    );
  }

  async getWorkflowPodLogs(
    id: number,
    workflow: string,
    nodeId: string,
    signal?: AbortSignal,
  ): Promise<{ logs: string }> {
    const base = await this.base();
    const path = `workflow/${encodeURIComponent(
      workflow,
    )}/nodes/${encodeURIComponent(nodeId)}/logs`;
    return this.json(
      await this.opts.fetchApi.fetch(`${base}/requests/${id}/${path}`, {
        signal,
      }),
    );
  }

  async getResourceData(
    resourceName: string,
  ): Promise<Record<string, unknown>> {
    return this.json(
      await this.opts.fetchApi.fetch(
        `${await this.base()}/resources/${encodeURIComponent(
          resourceName,
        )}/data`,
      ),
    );
  }

  async create(body: NewRequest): Promise<Request> {
    return this.json(
      await this.opts.fetchApi.fetch(`${await this.base()}/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  }

  private async decide(
    id: number,
    decision: 'approve' | 'reject',
    note?: string,
  ): Promise<Request> {
    return this.json(
      await this.opts.fetchApi.fetch(
        `${await this.base()}/requests/${id}/${decision}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note }),
        },
      ),
    );
  }

  approve(id: number, note?: string) {
    return this.decide(id, 'approve', note);
  }
  reject(id: number, note?: string) {
    return this.decide(id, 'reject', note);
  }

  async requestCleanup(
    id: number,
    workflowTemplate?: string,
  ): Promise<Request> {
    return this.json(
      await this.opts.fetchApi.fetch(
        `${await this.base()}/requests/${id}/request-delete`,
        {
          method: 'POST',
          ...(workflowTemplate
            ? {
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ workflowTemplate }),
              }
            : {}),
        },
      ),
    );
  }

  async resume(
    id: number,
    nodeId: string,
    opts: { note?: string; parameters?: Record<string, string> } = {},
  ): Promise<ResumeResult> {
    return this.json(
      await this.opts.fetchApi.fetch(
        `${await this.base()}/requests/${id}/resume`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nodeId, ...opts }),
        },
      ),
    );
  }

  async refresh(id: number): Promise<RefreshResult> {
    return this.json(
      await this.opts.fetchApi.fetch(
        `${await this.base()}/requests/${id}/refresh`,
        { method: 'POST' },
      ),
    );
  }

  async stop(id: number, note?: string, nodeId?: string) {
    return this.json<{ stopped: boolean; reason?: string; request: Request }>(
      await this.opts.fetchApi.fetch(
        `${await this.base()}/requests/${id}/stop`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note, nodeId }),
        },
      ),
    );
  }

  // Not `json()`: the route answers 204, and parsing an empty body throws.
  async delete(id: number): Promise<void> {
    const res = await this.opts.fetchApi.fetch(
      `${await this.base()}/requests/${id}`,
      { method: 'DELETE' },
    );
    if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
  }
}
