import { Link } from 'react-router-dom';
import { Page, useIsAdmin } from '@internal/plugin-platform-ui';
import { useAiLanguage } from './language';
import { McpConnectCard } from './McpConnectCard';

/**
 * Settings › AI Chat, for every user: how to connect an outside AI client.
 * Turning the chat on or off is an admin switch, under Admin settings ›
 * AI assistant, next to Maintenance mode.
 */
export function AiChatSettingsPage() {
  const { copy } = useAiLanguage();
  const isAdmin = useIsAdmin();
  return (
    <Page>
      <McpConnectCard />
      {isAdmin && (
        <p className="sc-muted" style={{ marginTop: 'var(--sc-space-4)' }}>
          {copy('Turn the assistant on or off in ', 'הפעלה וכיבוי של העוזר: ')}
          <Link className="sc-link" to="/admin/ai-chat">
            {copy(
              'Admin settings › AI assistant',
              'הגדרות מנהל פלטפורמה › עוזר AI',
            )}
          </Link>
          {copy('.', '')}
        </p>
      )}
    </Page>
  );
}
