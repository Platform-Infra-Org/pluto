import type { JsonClient } from './backstageClient';
import { getMyRequestStatus, reasonOf } from './selfService';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/**
 * Failure triage is deliberately evidence-based, read-only, and user-scoped.
 * By default only the authorized Pluto `mine=1` collection is consulted. A
 * separately reviewed, object-authorized request detail/workflow endpoints may
 * be enabled by passing `deepRead: true`. Never return raw logs, errors or params.
 */
const GUIDANCE: Readonly<Record<string, string[]>> = Object.freeze({
  TIMEOUT: [
    'Check whether the request or workflow timed out.',
    'Review the approved retry procedure with the owning team.',
  ],
  PERMISSION: [
    'Check the executing identity and its authorized permissions.',
    'Ask the platform owner to inspect the denied action.',
  ],
  CONNECTIVITY: [
    'Check the availability of the dependent internal service.',
    'Ask the platform team to inspect network or TLS failures.',
  ],
  CAPACITY: [
    'Check resource quotas and workload capacity.',
    'Ask the resource owner whether a quota adjustment is needed.',
  ],
  VALIDATION: [
    'Re-check the approved template parameters and required fields.',
    'Correct the input in the normal request flow before retrying.',
  ],
  NOT_FOUND: [
    'Verify that the referenced resource still exists and is in scope.',
    'Confirm names and environment with the service owner.',
  ],
  UNKNOWN: [
    'Open the request in Pluto and review the permitted execution details.',
    'Ask the platform team for a sanitized error category; no root cause was confirmed.',
  ],
});
const PHASE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const STATES = new Set([
  'Pending',
  'Running',
  'Succeeded',
  'Failed',
  'Error',
  'Skipped',
  'Omitted',
  'Unknown',
]);

function sanitizedWorkflow(body: Json) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  // Schema versions may wrap the workflow in either a status or workflow field.
  const object =
    body.workflow &&
    typeof body.workflow === 'object' &&
    !Array.isArray(body.workflow)
      ? body.workflow
      : body;
  const status =
    object.status &&
    typeof object.status === 'object' &&
    !Array.isArray(object.status)
      ? object.status
      : object;
  const phase =
    typeof status.phase === 'string' && PHASE.test(status.phase)
      ? status.phase
      : null;
  const state =
    typeof status.state === 'string' && STATES.has(status.state)
      ? status.state
      : null;
  return phase || state
    ? { phase: phase ?? undefined, state: state ?? undefined }
    : null;
}

type Evidence = { source: string; kind: string; value: unknown };

export async function diagnoseFailedRequest(
  client: JsonClient,
  requestId: number,
  { deepRead = false }: { deepRead?: boolean } = {},
) {
  if (
    !Number.isSafeInteger(requestId) ||
    requestId < 1 ||
    requestId > 2147483647
  )
    throw new Error('Invalid requestId');
  // Mandatory object-ownership gate, using exactly the same identity that
  // authenticated the request. Never fall back to an admin/service token.
  const { request } = await getMyRequestStatus(client, requestId);
  const failure =
    request.state === 'FAILED' ||
    request.state === 'REJECTED' ||
    request.state === 'EXPIRED';
  let category = 'UNKNOWN';
  if (failure && GUIDANCE[request.failureCategory as string])
    category = request.failureCategory as string;
  const sources = {
    pluto: 'verified',
    scaffolder: 'not_checked',
    argo: 'not_checked',
  };
  const evidence: Evidence[] = [
    { source: 'Pluto', kind: 'request_state', value: request.state },
  ];
  if (request.workflowPhase)
    evidence.push({
      source: 'Pluto',
      kind: 'tracked_workflow_phase',
      value: request.workflowPhase,
    });
  if (failure && category !== 'UNKNOWN')
    evidence.push({
      source: 'Pluto',
      kind: 'sanitized_error_category',
      value: category,
    });
  if (!failure)
    return {
      request,
      diagnosis: {
        status: 'NOT_FAILED',
        category: null,
        confidence: 'high',
        summary: 'This request is not in a failed terminal state.',
        nextSteps: [],
      },
      evidence,
      sources,
      limitations: [
        'No failure diagnosis is applicable. Live Argo was not consulted.',
      ],
    };
  const limitations: string[] = [];
  if (deepRead) {
    // Only use if /requests/:id AND /requests/:id/workflow has been reviewed and fixed to enforce
    // object-level authorization. These endpoints are not safe on older Pluto.
    // Never infer a relationship to this user from the unscoped details route;
    // ownership was established above through mine=1. Reject mismatched IDs.
    let detailAuthorized = false;
    try {
      const detail = await client.json(
        `/api/platform-requests/requests/${requestId}`,
      );
      if (detail?.id !== requestId || detail?.state !== request.state)
        throw new Error('Request details did not match ownership-scoped state');
      detailAuthorized = true;
      for (const value of [
        detail.error,
        detail.errorMessage,
        detail.lastError,
      ]) {
        const detected = reasonOf(value);
        if (detected && detected !== 'UNKNOWN') {
          if (category === 'UNKNOWN') category = detected;
          evidence.push({
            source: 'Pluto authorized detail',
            kind: 'sanitized_error_category',
            value: detected,
          });
          break;
        }
      }
    } catch {
      limitations.push(
        'Authorized Pluto request details were unavailable; no raw error details were returned.',
      );
    }
    if (detailAuthorized)
      try {
        const live = await client.json(
          `/api/platform-requests/requests/${requestId}/workflow`,
        );
        const status = sanitizedWorkflow(live);
        if (status) {
          evidence.push(
            ...(status.phase
              ? [
                  {
                    source: 'Pluto workflow endpoint',
                    kind: 'workflow_phase',
                    value: status.phase,
                  },
                ]
              : []),
          );
          sources.argo = 'tracked_via_pluto';
          if (status.state)
            evidence.push({
              source: 'Pluto workflow endpoint',
              kind: 'workflow_state',
              value: status.state,
            });
        } else
          limitations.push(
            'The workflow endpoint returned no recognized phase; raw details were withheld.',
          );
      } catch {
        // Do not leak endpoint errors or conceal authorization failures.
        limitations.push(
          'The optional authorized workflow lookup was unavailable; no live workflow evidence was collected.',
        );
      }
  }
  limitations.push(
    'Scaffolder task logs and direct Argo logs were not accessed.',
  );
  if (category === 'UNKNOWN')
    limitations.push('No verified root-cause category was available.');
  return {
    request,
    diagnosis: {
      status: 'FAILED',
      category,
      confidence: category === 'UNKNOWN' ? 'low' : 'medium',
      summary:
        category === 'UNKNOWN'
          ? 'Failure confirmed, root cause not established.'
          : `Failure category ${category} inferred from sanitized Pluto data; root cause not independently verified.`,
      nextSteps: GUIDANCE[category],
    },
    evidence,
    sources,
    limitations,
  };
}
