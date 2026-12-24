import { Fragment, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import {
  Card,
  CardHeader,
  CardBody,
  Button,
  Input,
  Textarea,
  Select,
  Field,
  InlineError,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import {
  SuspendedNode,
  SuppliedOutput,
  mayResumeNode,
} from '@internal/plugin-platform-common';
import { requestsApiRef } from '../api';
import { teamName } from './RequestsPage';

/** Initial values for one suspended node: whatever it declared as defaults. */
function initialNodeAnswers(node: SuspendedNode): Record<string, string> {
  const out: Record<string, string> = {};
  for (const o of node.suppliedOutputs) {
    if (o.default !== undefined) out[o.name] = o.default;
  }
  return out;
}

/**
 * One question the suspend step is asking.
 */
function AnswerField({
  spec,
  value,
  onChange,
}: {
  spec: SuppliedOutput;
  value: string;
  onChange: (v: string) => void;
}) {
  const { t } = usePlutoLanguage();
  return (
    <Field
      label={spec.name}
      required={spec.required}
      hint={spec.description}
    >
      {({ id, describedBy }) =>
        spec.enum ? (
          <Select
            id={id}
            value={value}
            required={spec.required}
            aria-describedby={describedBy}
            onChange={e => onChange(e.target.value)}
          >
            {/* Placeholder only when nothing is chosen yet; a declared default
                means the field is never empty in the first place. */}
            <option value="">— {t('choose')} —</option>
            {spec.enum.map(v => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </Select>
        ) : (
          <Input
            id={id}
            value={value}
            required={spec.required}
            aria-describedby={describedBy}
            onChange={e => onChange(e.target.value)}
          />
        )
      }
    </Field>
  );
}

/**
 * Whose gate this is, said out loud.
 */
function gateOwnerOf(
  approverGroup: string | undefined,
  ownerGroup: string | undefined,
  isHebrew = false,
): string {
  if (approverGroup === undefined) {
    if (ownerGroup) {
      return isHebrew
        ? `למענה: ${teamName(ownerGroup, true)}, הצוות האחראי`
        : `Answered by ${teamName(ownerGroup)}, the owning team`;
    }
    return isHebrew
      ? 'למענה: מנהלי פלטפורמה — לא הוגדר צוות אחראי לבקשה'
      : 'Answered by admins — this request names no owning team';
  }
  const group = approverGroup.trim();
  if (!group) {
    return isHebrew
      ? 'לא ניתן לזהות את קבוצת המאשרים — רק מנהל פלטפורמה יכול להשיב לשלב זה'
      : 'Approver group unresolved — this step names a team that could not be resolved, so only an admin can answer it';
  }
  return isHebrew
    ? `למענה: ${teamName(group, true)}`
    : `Answered by ${teamName(group)}`;
}

/**
 * Isolated form state for one suspended node so sibling gates never share
 * notes, answers, busy flags, or error messages.
 */
function SuspendedNodeForm({
  requestId,
  node,
  isAdmin,
  groups,
  ownerGroup,
  onResumed,
}: {
  requestId: number;
  node: SuspendedNode;
  isAdmin: boolean;
  groups: string[];
  ownerGroup?: string;
  onResumed: () => void;
}) {
  const { isHebrew, t } = usePlutoLanguage();
  const api = useApi(requestsApiRef);
  const [note, setNote] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    initialNodeAnswers(node),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();

  const valueOf = (o: SuppliedOutput) => answers[o.name] ?? o.default ?? '';

  const missing = node.suppliedOutputs
    .filter(o => o.required && !valueOf(o).trim())
    .map(o => o.name);

  const gate = mayResumeNode({
    isAdmin,
    groups,
    ownerGroup,
    approverGroup: node.approverGroup,
  });

  const lockedReasonHe = () => {
    if (node.approverGroup !== undefined && !node.approverGroup.trim()) {
      return 'קבוצת המאשרים של שלב זה לא זוהתה, ולכן רק מנהל פלטפורמה יכול להמשיך אותו';
    }
    if (node.approverGroup === undefined && !ownerGroup) {
      return 'לבקשה זו אין צוות אחראי, ולכן רק מנהל פלטפורמה יכול להמשיך שלב זה';
    }
    return `רק ${teamName(node.approverGroup ?? ownerGroup, true)} או מנהל פלטפורמה יכולים להמשיך שלב זה`;
  };

  const run = async (fn: () => Promise<string | undefined>) => {
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try {
      setMessage(await fn());
      setNote('');
      onResumed();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const resume = () =>
    run(async () => {
      const resolvedParams = node.suppliedOutputs.length
        ? Object.fromEntries(
            node.suppliedOutputs.map(o => [o.name, valueOf(o)]),
          )
        : undefined;
      const res = await api.resume(requestId, node.id, {
        note: note || undefined,
        parameters: resolvedParams,
      });
      return res.resumed ? t('Workflow resumed.') : t(res.reason ?? '');
    });

  const stop = () =>
    run(async () => {
      const res = await api.stop(requestId, note || undefined, node.id);
      return res.stopped === false && res.reason
        ? res.reason
        : t('Workflow stopped.');
    });

  return (
    <div className="sc-suspend">
      <div className="sc-suspend-step">
        <span
          className="sc-badge sc-badge-warning"
          title={isHebrew ? 'SUSPENDED' : undefined}
        >
          {isHebrew ? t('Suspended') : 'SUSPENDED'}
        </span>
        <b>
          <bdi dir="ltr" translate="no">
            {node.name}
          </bdi>
        </b>
        {node.templateName && (
          <span className="sc-muted">
            <bdi dir="ltr" translate="no">
              {' · '}
              {node.templateName}
            </bdi>
          </span>
        )}
      </div>
      <p className="sc-muted">
        {gateOwnerOf(node.approverGroup, ownerGroup, isHebrew)}
      </p>
      {node.message && (
        <p className="sc-suspend-msg" dir="auto">
          {node.message}
        </p>
      )}

      {node.inputs.length > 0 && (
        <dl className="sc-kv sc-suspend-inputs">
          {node.inputs.map(i => (
            <Fragment key={i.name}>
              <dt>
                <bdi dir="ltr" translate="no">
                  {i.name}
                </bdi>
              </dt>
              <dd>
                <code dir="ltr">{i.value ?? ''}</code>
              </dd>
            </Fragment>
          ))}
        </dl>
      )}

      {gate.allowed ? (
        <div style={{ maxWidth: 640 }}>
          {node.suppliedOutputs.map(spec => (
            <AnswerField
              key={spec.name}
              spec={spec}
              value={valueOf(spec)}
              onChange={v => setAnswers(a => ({ ...a, [spec.name]: v }))}
            />
          ))}
          <Field label={t('Note (optional)')}>
            {({ id }) => (
              <Textarea
                id={id}
                rows={2}
                placeholder={t('Note (optional)')}
                value={note}
                onChange={e => setNote(e.target.value)}
              />
            )}
          </Field>
          <div className="sc-row" style={{ marginTop: 12 }}>
            <Button
              disabled={busy || missing.length > 0}
              title={
                missing.length
                  ? `${t('Answer required:')} ${missing.join(', ')}`
                  : undefined
              }
              onClick={resume}
            >
              {busy ? t('Working…') : t('Resume workflow')}
            </Button>
            <Button variant="outline" disabled={busy} onClick={stop}>
              {t('Refuse and stop')}
            </Button>
          </div>
          {missing.length > 0 && (
            <p className="sc-help">
              {t('This step requires:')}{' '}
              <bdi dir="ltr" translate="no">
                {missing.join(', ')}
              </bdi>
            </p>
          )}
        </div>
      ) : (
        <div className="sc-row" style={{ marginTop: 10 }}>
          <Button
            disabled
            title={isHebrew ? lockedReasonHe() : gate.reason}
          >
            {t('Resume workflow')}
          </Button>
          <span className="sc-muted" dir="auto">
            {isHebrew ? `${lockedReasonHe()}.` : `${gate.reason}.`}
          </span>
        </div>
      )}

      {message && (
        <div className="sc-notice" style={{ marginTop: 10 }}>
          {t(message)}
        </div>
      )}
      {error && <InlineError>{error}</InlineError>}
    </div>
  );
}

/**
 * The approval gate in the middle of a run.
 */
export function SuspendPanel({
  requestId,
  nodes,
  isAdmin,
  groups,
  ownerGroup,
  onResumed,
}: {
  requestId: number;
  nodes: SuspendedNode[];
  /** Viewer is in one of `platform.rbac.adminGroups`. */
  isAdmin: boolean;
  /** The viewer's own group entityRefs. */
  groups: string[];
  /** The request's owning service team, if it has one. */
  ownerGroup?: string;
  onResumed: () => void;
}) {
  const { t } = usePlutoLanguage();

  if (nodes.length === 0) return null;

  return (
    <Card>
      <CardHeader title={t('Waiting for input')} />
      <CardBody>
        {nodes.map(node => (
          <SuspendedNodeForm
            key={node.id}
            requestId={requestId}
            node={node}
            isAdmin={isAdmin}
            groups={groups}
            ownerGroup={ownerGroup}
            onResumed={onResumed}
          />
        ))}
      </CardBody>
    </Card>
  );
}
