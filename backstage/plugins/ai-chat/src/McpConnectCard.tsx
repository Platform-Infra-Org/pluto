import { useEffect, useState } from 'react';
import { discoveryApiRef, useApi } from '@backstage/core-plugin-api';
import {
  Card,
  CardHeader,
  CardBody,
  Button,
} from '@internal/plugin-platform-ui';
import { useAiLanguage } from './language';

/**
 * True when the body is OAuth protected-resource metadata. With MCP sign-in
 * off (auth.clientIdMetadataDocuments.enabled false, the default) the
 * well-known path falls through to the app's HTML, so anything else is "off".
 */
export function isOAuthMetadata(body: unknown): boolean {
  const servers = (body as { authorization_servers?: unknown } | null)
    ?.authorization_servers;
  return Array.isArray(servers) && servers.length > 0;
}

/**
 * How to reach Pluto's MCP server from your own AI client. For everyone, not
 * only admins: the tools are read-only and run as whoever signs in.
 */
export function McpConnectCard() {
  const { copy } = useAiLanguage();
  const discovery = useApi(discoveryApiRef);
  const [url, setUrl] = useState('');
  const [signIn, setSignIn] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const base = await discovery.getBaseUrl('mcp-actions');
      const address = `${base}/v1`;
      if (live) setUrl(address);
      const { origin, pathname } = new URL(address);
      try {
        const r = await fetch(
          `${origin}/.well-known/oauth-protected-resource${pathname}`,
        );
        const body = r.ok ? await r.json() : null;
        if (live) setSignIn(isOAuthMetadata(body));
      } catch {
        if (live) setSignIn(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [discovery]);

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Clipboard refused: the address is on screen to select by hand. */
    }
  };

  return (
    <Card>
      <CardHeader
        title={copy('Connect your AI client', 'חיבור כלי AI משלך')}
        description={copy(
          'Use the same read-only tools from Claude, an IDE or any MCP client. They run with your own permissions, so a client sees only what you can see.',
          'אפשר להשתמש באותם כלים לקריאה בלבד מ־Claude, מסביבת פיתוח או מכל לקוח MCP. הכלים פועלים עם ההרשאות שלך, כך שהלקוח רואה רק מה שמותר לך לראות.',
        )}
      />
      <CardBody>
        <p className="sc-muted">{copy('MCP address', 'כתובת MCP')}</p>
        <div className="sc-row platform-ai-mcp-address">
          <code dir="ltr">{url}</code>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void copyUrl()}
            disabled={!url}
          >
            {copied ? copy('Copied', 'הועתק') : copy('Copy', 'העתקה')}
          </Button>
        </div>
        {signIn === true && (
          <>
            <p className="platform-ai-mcp-note">
              {copy(
                'Add this address in your client. The first time, it opens a Pluto sign-in page. In Claude Code:',
                'יש להוסיף את הכתובת בלקוח. בפעם הראשונה תיפתח בו כניסה ל־Pluto. ב־Claude Code:',
              )}
            </p>
            <code dir="ltr" className="platform-ai-mcp-command">
              claude mcp add --transport http pluto {url}
            </code>
          </>
        )}
        {signIn === false && (
          <p className="platform-ai-mcp-note sc-muted">
            {copy(
              'Sign-in for AI clients is not turned on yet, so a client cannot connect. Ask a platform admin to turn on ',
              'הכניסה ללקוחות AI עדיין לא הופעלה, ולכן לקוח לא יכול להתחבר. אפשר לבקש ממנהל פלטפורמה להפעיל את ',
            )}
            {/* dir isolates the key, so Hebrew text around it cannot reorder it. */}
            <code dir="ltr">mcp.oauth.enabled</code>
            {copy(' in the Helm chart.', ' ב־Helm chart.')}
          </p>
        )}
      </CardBody>
    </Card>
  );
}
