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

export async function checkTopic({
  message,
  recent,
  draftTemplate,
  model,
  fetchImpl = fetch,
  timeoutMs = 3000,
}: {
  message: string;
  /** Earlier user messages; the last two are sent. */
  recent: string[];
  /** Set while a request draft is open. */
  draftTemplate?: string;
  model: ModelConfig;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<'in' | 'out'> {
  try {
    endpoint(model);
    const earlier = recent.slice(-2).map(safe);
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
              : '') + `Message to decide on:\n${safe(message)}`,
        },
      ],
      [],
      fetchImpl,
      timeoutMs,
      false,
    );
    return /^\W*OUT\b/i.test(content) ? 'out' : 'in';
  } catch {
    // ponytail: fails open — the system-prompt rule is the second layer
    return 'in';
  }
}
