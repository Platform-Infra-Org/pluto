import { useAiLanguage } from './language';
import { Fragment, type ReactNode } from 'react';
import { cleanTemplateRefs, cleanTableHeading } from './templateDisplay';
import { StateBadge, isRequestState } from './StateBadge';

/** A deliberately small React-only Markdown renderer. Never parses HTML or
 * executes links/code. Every token is rendered as React-escaped text. */
type Block = {
  kind: 'p' | 'heading' | 'code' | 'list' | 'table';
  lines: string[];
  ordered?: boolean;
  start?: number;
  header?: string[];
};
const listLine = /^\s*(?:([-*+•])|(\d+)[.)])\s+(.+)$/;
const heading = /^#{1,6}\s+(.+)$/;
const direction = (s: string): 'rtl' | 'ltr' =>
  /[\u0590-\u08ff]/.test(s) ? 'rtl' : 'ltr';
const cells = (s: string) =>
  s
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(x => x.trim());
const delimiter = (s: string) =>
  s.includes('|') && cells(s).every(x => /^:?-{3,}:?$/.test(x));
const tableStart = (ls: string[], i: number) =>
  ls[i].includes('|') &&
  i + 1 < ls.length &&
  delimiter(ls[i + 1]) &&
  cells(ls[i]).length === cells(ls[i + 1]).length;
export function parseMessage(text: string): Block[] {
  const ls = text.replace(/\r\n?/g, '\n').slice(0, 24000).split('\n');
  const out: Block[] = [];
  for (let i = 0; i < ls.length; ) {
    const line = ls[i].trim();
    if (!line) {
      i++;
      continue;
    }
    if (/^\s*```/.test(ls[i])) {
      const lines: string[] = [];
      i++;
      while (i < ls.length && !/^\s*```\s*$/.test(ls[i])) lines.push(ls[i++]);
      if (i < ls.length) i++;
      out.push({ kind: 'code', lines });
      continue;
    }
    if (tableStart(ls, i)) {
      const header = cells(ls[i]);
      i += 2;
      const lines: string[] = [];
      while (
        i < ls.length &&
        ls[i].includes('|') &&
        cells(ls[i]).length === header.length
      )
        lines.push(ls[i++]);
      out.push({ kind: 'table', header, lines });
      continue;
    }
    const h = heading.exec(line);
    if (h) {
      out.push({ kind: 'heading', lines: [h[1]] });
      i++;
      continue;
    }
    const first = listLine.exec(line);
    if (first) {
      const ordered = !!first[2],
        lines: string[] = [];
      const start = ordered ? Math.min(100000, Number(first[2])) : undefined;
      while (i < ls.length) {
        const m = listLine.exec(ls[i]);
        if (!m || !!m[2] !== ordered) break;
        lines.push(m[3]);
        i++;
      }
      out.push({ kind: 'list', ordered, start, lines });
      continue;
    }
    const lines = [line];
    i++;
    while (
      i < ls.length &&
      ls[i].trim() &&
      !listLine.test(ls[i]) &&
      !heading.test(ls[i].trim()) &&
      !/^\s*```/.test(ls[i]) &&
      !tableStart(ls, i)
    )
      lines.push(ls[i++].trim());
    out.push({ kind: 'p', lines });
  }
  return out;
}
// Isolate technical tokens, not the whole sentence. Short identifiers never
// split at hyphens; long tokens may wrap inside their own box.
const tokens =
  /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|template:[a-z0-9._-]+\/[a-z0-9_-](?:[a-z0-9._-]*[a-z0-9_-])?|(?:[A-Za-z0-9_]+:)?[A-Za-z0-9_]+(?:[-_/.:][A-Za-z0-9_]+)+|#\d+)/gi;
function cellValue(cell: string): ReactNode {
  const state = cell.trim().replace(/^`(.*)`$/, '$1');
  return isRequestState(state) ? <StateBadge state={state} /> : inline(cell);
}
function inline(text: string, depth = 0): ReactNode[] {
  if (depth > 3) return [cleanTemplateRefs(text)];
  const out: ReactNode[] = [];
  let pos = 0;
  for (const match of text.matchAll(tokens)) {
    const index = match.index ?? 0,
      part = match[0];
    if (index > pos) out.push(text.slice(pos, index));
    if (part.startsWith('`')) {
      const code = part.slice(1, -1);
      out.push(
        <code dir="ltr" key={index}>
          {/^template:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(code)
            ? cleanTemplateRefs(code)
            : code}
        </code>,
      );
    } else if (part.startsWith('**'))
      out.push(
        <strong key={index}>{inline(part.slice(2, -2), depth + 1)}</strong>,
      );
    else if (part.startsWith('*'))
      out.push(<em key={index}>{inline(part.slice(1, -1), depth + 1)}</em>);
    else
      out.push(
        <bdi dir="ltr" key={index} className="platform-ai-tech-token">
          {cleanTemplateRefs(part)}
        </bdi>,
      );
    pos = index + part.length;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}
export function ChatMessageContent({ text }: { text: string }) {
  return (
    <div className="platform-ai-message-rich" dir={direction(text)}>
      {parseMessage(text).map((b, i) => {
        const dir = direction((b.header ?? []).concat(b.lines).join(' '));
        if (b.kind === 'code')
          return (
            <pre key={i} dir="ltr">
              <code>{b.lines.join('\n')}</code>
            </pre>
          );
        if (b.kind === 'heading')
          return (
            <h3 key={i} dir={dir}>
              {inline(b.lines[0])}
            </h3>
          );
        if (b.kind === 'list') {
          const children = b.lines.map((line, j) => (
            <li key={j}>
              <span dir={direction(line)}>{inline(line)}</span>
            </li>
          ));
          return b.ordered ? (
            <ol key={i} dir={dir} start={b.start}>
              {children}
            </ol>
          ) : (
            <ul key={i} dir={dir}>
              {children}
            </ul>
          );
        }
        if (b.kind === 'table') {
          const headers = (b.header ?? []).map(cleanTableHeading);
          return (
            <div className="platform-ai-table-scroll" key={i}>
              <table
                dir={dir}
                role="table"
                className={
                  headers.length === 2
                    ? 'platform-ai-table-pair'
                    : 'platform-ai-table-comparison'
                }
              >
                <thead role="rowgroup">
                  <tr role="row">
                    {headers.map((h, j) => (
                      <th
                        role="columnheader"
                        scope="col"
                        key={j}
                        dir={direction(h)}
                      >
                        {inline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {b.lines.map((line, j) => (
                    <tr role="row" key={j}>
                      {cells(line).map((cell, k) =>
                        k === 0 ? (
                          <th
                            key={k}
                            scope="row"
                            role="rowheader"
                            dir={direction(cell)}
                          >
                            {inline(cell)}
                          </th>
                        ) : (
                          <td key={k} role="cell">
                            <span
                              className="platform-ai-table-cell-label"
                              aria-hidden="true"
                              dir={direction(headers[k] ?? '')}
                            >
                              {inline(headers[k] ?? '')}
                            </span>
                            <span
                              className="platform-ai-table-value"
                              dir={direction(cell)}
                            >
                              {cellValue(cell)}
                            </span>
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return (
          <p key={i} dir={dir}>
            {b.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 ? ' ' : ''}
                {inline(line)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
export type VerifiedChoice = {
  field: string;
  title: string;
  checkedAt?: string;
  options: { value: string | number | boolean; label: string }[];
};
export function ChatChoices({
  choice,
  onChoose,
  disabled,
}: {
  choice: VerifiedChoice;
  onChoose: (text: string) => void;
  disabled: boolean;
}) {
  const { copy } = useAiLanguage();
  if (
    !/^[a-zA-Z_][\w.-]{0,199}$/.test(choice.field) ||
    !Array.isArray(choice.options) ||
    !choice.options.length
  )
    return null;
  return (
    <div className="platform-ai-choice-box">
      <span>
        {copy('Choose a value for', 'בחר ערך עבור') + ' '}
        <bdi>{choice.title}</bdi>
      </span>
      <div className="platform-ai-choice-row">
        {choice.options.slice(0, 12).map((o, i) => (
          <button
            key={i}
            type="button"
            disabled={disabled}
            onClick={() =>
              onChoose(
                copy(
                  `Choose ${choice.field}: ${String(o.value)}`,
                  `בחירת ${choice.field}: ${String(o.value)}`,
                ),
              )
            }
          >
            <bdi dir="auto">{o.label}</bdi>
          </button>
        ))}
      </div>
      <small>
        {copy(
          'The choice fills the message. Send it to update the draft.',
          'הבחירה ממלאת הודעה בלבד. שלח אותה כדי לעדכן את הטיוטה.',
        )}
      </small>
    </div>
  );
}
const readTools = new Set([
  'discover_templates',
  'get_template_schema',
  'describe_template_form',
  'resolve_dynamic_options',
  'list_my_requests',
  'get_my_request_status',
  'list_actionable_requests',
  'list_visible_resources',
  'list_my_resources',
  'get_resource_summary',
  'diagnose_failed_request',
  'list_visible_requests',
  'get_visible_request_status',
  'get_maintenance_status',
  'get_admin_overview',
]);
export function VerifiedSource({ tools }: { tools?: string[] }) {
  const { copy } = useAiLanguage();
  return tools?.some(t => readTools.has(t)) ? (
    <div className="platform-ai-source-note">
      <span aria-hidden="true">✓</span>
      {' ' + copy('Verified data from Pluto', 'נתונים שנקראו מ־Pluto')}
    </div>
  ) : null;
}
