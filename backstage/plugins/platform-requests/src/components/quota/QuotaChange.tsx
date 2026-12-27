import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import { Request } from '@internal/plugin-platform-common';
import { usePlutoLanguage } from '@internal/plugin-platform-ui';
import { Limits, platformConfigApiRef } from '../../platformConfigApi';
import { QUOTA_RESOURCES } from './QuotaLimitsField';

/**
 * What a `quota:set` request changes. The left column depends on the state:
 * SUCCEEDED compares with the limits it replaced (recorded by the handler),
 * PENDING_APPROVAL with the live quota, anything else shows only what was
 * requested — the quota it would have replaced is unknown.
 */
export function QuotaChange({ request }: { request: Request }) {
  const api = useApi(platformConfigApiRef);
  const { t } = usePlutoLanguage();
  const params = (request.internalAction?.params ?? {}) as Partial<Limits> & {
    project?: string;
    location?: string;
  };
  const project = String(params.project ?? '');
  const location = String(params.location ?? '');
  const pending = request.state === 'PENDING_APPROVAL';
  const [label, setLabel] = useState(location);
  const [now, setNow] = useState<Limits>();

  useEffect(() => {
    let active = true;
    api
      .getQuotaLocations()
      .then(ls => {
        const l = ls.find(x => x.path === location);
        if (active && l) setLabel(l.label);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, location]);

  useEffect(() => {
    if (!pending || !project) return undefined;
    let active = true;
    api
      .getQuotas(project)
      .then(qs => {
        if (!active) return;
        setNow(
          qs.find(q => q.location === location)?.limits ?? {
            cpuCores: 0,
            memoryGib: 0,
            storageGib: 0,
          },
        );
      })
      // e.g. 403 for a viewer outside the project: show the After column only.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, pending, project, location]);

  const recorded = (request.internalResult as { before?: Limits } | undefined)
    ?.before;
  let left: { title: string; limits: Limits } | undefined;
  if (request.state === 'SUCCEEDED' && recorded) {
    left = { title: 'Before', limits: recorded };
  } else if (pending && now) {
    left = { title: 'Now', limits: now };
  }
  const terminalOther = !pending && request.state !== 'SUCCEEDED';
  const rightTitle = terminalOther ? 'Requested' : 'After';
  const rows = QUOTA_RESOURCES.map(r => {
    const after = params[r.key];
    const before = left?.limits[r.key];
    const delta =
      typeof after === 'number' && before !== undefined
        ? after - before
        : undefined;
    return { r, after, before, delta };
  });

  return (
    <div className="sc-quota-change">
      <div className="sc-quota-change-head">
        <b>{t('Applied on approval')} · <bdi dir="ltr" translate="no">quota:set</bdi></b>
        <span className="sc-muted"><bdi dir="auto" translate="no">{project}</bdi> · <bdi dir="auto" translate="no">{label}</bdi></span>
      </div>
      <div className="sc-table-wrap">
        <table className="sc-table">
          <thead>
            <tr>
              <th>{t('Resource')}</th>
              {left && <th>{t(left.title)}</th>}
              {left && <th aria-hidden="true" />}
              <th>{t(rightTitle)}</th>
              {left && <th>{t('Change')}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ r, after, before, delta }) => (
              <tr
                key={r.key}
                // Only a raise is highlighted: a decrease means approval fails.
                className={
                  delta && delta > 0 ? 'sc-quota-change-row' : undefined
                }
              >
                <td>{t(r.name)}</td>
                {left && (
                  <td>
                    <bdi dir="ltr" translate="no">
                      {before} {r.unit}
                    </bdi>
                  </td>
                )}
                {left && (
                  <td aria-hidden="true">
                    <span className="sc-directional-arrow">→</span>
                  </td>
                )}
                <td>
                  {after === undefined ? (
                    '—'
                  ) : (
                    <bdi dir="ltr" translate="no">
                      {after} {r.unit}
                    </bdi>
                  )}
                </td>
                {left && (
                  <td>
                    {delta ? (
                      <span
                        className={
                          delta > 0 ? 'sc-quota-delta' : 'sc-quota-delta-down'
                        }
                      ><bdi dir="ltr">{`${delta > 0 ? '▲ +' : '▼ '}${delta}`}</bdi></span>
                    ) : (
                      <span className="sc-muted">{t('no change')}</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pending && rows.some(x => (x.delta ?? 0) < 0) && (
        <div className="sc-field-error" role="alert">
          {t('The quota already exceeds the requested limit. Approval will fail.')}
        </div>
      )}
    </div>
  );
}
