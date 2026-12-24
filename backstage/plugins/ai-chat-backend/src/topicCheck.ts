/** The topic limit: one cheap model call before the agent. */
import type { ModelConfig } from './agent';
import { completion, endpoint, maskQuestion } from './smart-agent';

export { OFF_TOPIC_TEXT } from './progressText';

const PROMPT = `Decide if the user's message is in scope for an internal platform assistant.
IN SCOPE: the Pluto portal itself (templates, requests, approvals, resources, workflows, status, settings, access) and practical questions about the kinds of infrastructure it provisions (virtual machines, Linux, databases, DNS, networks, storage, Kubernetes), including how to use or choose them. Greetings, thanks and short replies that continue such a conversation are in scope too.
OUT OF SCOPE: everything else.
Answer with exactly one word: IN or OUT.`;

/** Masked as for the main model; throws on anything that looks like a secret. */
const safe = (text: string) => maskQuestion(text).question.slice(0, 500);

let warnedAt = 0;
/** At most one a minute per process; never anything the user or provider wrote. */
function failed(warn: ((line: string) => void) | undefined, what: string) {
  if (!warn || Date.now() - warnedAt < 60_000) return;
  warnedAt = Date.now();
  warn(`AI topic check failed, message let through: ${what}`);
}

export async function checkTopic({
  message,
  recent,
  draftTemplate,
  model,
  fetchImpl = fetch,
  timeoutMs = 3000,
  warn,
}: {
  message: string;
  /** Earlier user messages; the last two are sent. */
  recent: string[];
  /** Set while a request draft is open. */
  draftTemplate?: string;
  model: ModelConfig;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  warn?: (line: string) => void;
}): Promise<'in' | 'out'> {
  let earlier: string[];
  let question: string;
  try {
    earlier = recent.slice(-2).map(safe);
    question = safe(message);
  } catch {
    return 'in'; // a credential: not sent, and the agent refuses it
  }
  try {
    endpoint(model);
    const { content } = await completion(
      model,
      [
        {
          role: 'system',
          content:
            PROMPT +
            (draftTemplate
              ? `\nThe user is filling a request form for template ${draftTemplate}; answers to it are in scope.`
              : ''),
        },
        {
          role: 'user',
          content:
            (earlier.length
              ? `Earlier messages, for context only:\n${earlier.join('\n')}\n\n`
              : '') + `Message to decide on:\n${question}`,
        },
      ],
      [],
      fetchImpl,
      timeoutMs,
      false,
      undefined,
      // Room for a model that thinks first, not for an essay.
      { maxTokens: 400, temperature: 0 },
    );
    const verdict = content
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/^\W*answer\s*:/i, '');
    if (!verdict.trim()) failed(warn, 'EmptyVerdict');
    return /^\W*OUT\b/i.test(verdict) ? 'out' : 'in';
  } catch (e) {
    // ponytail: fails open — the system-prompt rule is the second layer
    const { name, status } = e as { name?: string; status?: number };
    failed(warn, `${name ?? 'Error'}${status ? ` HTTP ${status}` : ''}`);
    return 'in';
  }
}
