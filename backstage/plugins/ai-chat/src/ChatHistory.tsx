import { useCallback, useEffect, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { useAiLanguage } from './language';

export type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
  hasDraft: boolean;
  submitted: boolean;
};

/**
 * The caller's saved conversations (GET /conversations, always their own),
 * newest first. Opening one hands its id up; deleting removes it on the
 * server and from the list.
 */
export function ChatHistory({
  active,
  currentId,
  onOpen,
  onDeleted,
}: {
  active: boolean;
  currentId?: string;
  onOpen: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const { copy, isHebrew } = useAiLanguage();
  const discovery = useApi(discoveryApiRef);
  const api = useApi(fetchApiRef);
  const [items, setItems] = useState<ConversationSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const base = await discovery.getBaseUrl('ai-chat');
      const r = await api.fetch(`${base}/conversations`);
      if (!r.ok) throw new Error(String(r.status));
      setItems(((await r.json()).conversations ?? []) as ConversationSummary[]);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, discovery]);

  // Refreshed each time the tab is opened: a conversation saved a moment ago
  // in the Chat tab should already be here.
  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  const remove = async (id: string) => {
    try {
      const base = await discovery.getBaseUrl('ai-chat');
      const r = await api.fetch(`${base}/session/clear`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: id }),
      });
      if (!r.ok) throw new Error(String(r.status));
      setItems(prev => prev?.filter(c => c.id !== id) ?? null);
      onDeleted(id);
    } catch {
      setFailed(true);
    }
  };

  const when = (iso: string) =>
    new Date(iso).toLocaleString(isHebrew ? 'he-IL' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

  return (
    <section
      className={`platform-ai-history${active ? ' is-active' : ''}`}
      role="tabpanel"
      aria-label={copy('History', 'היסטוריה')}
    >
      {failed && (
        <p className="platform-ai-history-note" role="alert">
          {copy(
            'Could not load your conversations.',
            'לא ניתן לטעון את השיחות שלך.',
          )}
        </p>
      )}
      {items && items.length === 0 && (
        <p className="platform-ai-history-note">
          {copy(
            'No saved conversations yet. Your chats appear here and are kept for a limited time.',
            'עדיין אין שיחות שמורות. השיחות שלך יופיעו כאן ונשמרות לזמן מוגבל.',
          )}
        </p>
      )}
      {items && items.length > 0 && (
        <ul className="platform-ai-history-list">
          {items.map(c => (
            <li
              key={c.id}
              className={c.id === currentId ? 'is-current' : undefined}
            >
              <button
                type="button"
                className="platform-ai-history-open"
                onClick={() => onOpen(c.id)}
                aria-current={c.id === currentId ? 'true' : undefined}
              >
                <span className="platform-ai-history-title" dir="auto">
                  {c.title}
                </span>
                <span className="platform-ai-history-meta">
                  {when(c.updatedAt)}
                  {c.hasDraft && (
                    <span className="platform-ai-history-tag">
                      {copy('Draft', 'טיוטה')}
                    </span>
                  )}
                  {c.submitted && (
                    <span className="platform-ai-history-tag">
                      {copy('Submitted', 'הוגשה')}
                    </span>
                  )}
                </span>
              </button>
              <button
                type="button"
                className="platform-ai-history-delete"
                onClick={() => void remove(c.id)}
                aria-label={copy(
                  `Delete conversation: ${c.title}`,
                  `מחיקת השיחה: ${c.title}`,
                )}
              >
                {copy('Delete', 'מחיקה')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
