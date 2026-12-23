# How-to: set up the AI assistant

The assistant is a chat on every page. It answers from the platform's own data,
using the signed-in user's permissions, and helps fill in requests. The same
read-only tools are open to outside AI clients (Claude, IDEs) over MCP.

It is off until the backend has a model. The rest of Pluto works the same with
or without it.

## 1. Give it a model

Any OpenAI-compatible chat-completions endpoint that supports tool calls works:
an internal vLLM or Ollama, Cloudflare Workers AI, OpenRouter.

```yaml
aiChat:
  model:
    url: https://llm.acme.internal/v1/chat/completions
    name: qwen3-32b
    apiKey: ${AI_CHAT_API_KEY}   # only if the endpoint needs one
```

`app-config.yaml` already reads all three from `AI_CHAT_MODEL_URL`,
`AI_CHAT_MODEL` and `AI_CHAT_API_KEY`, so locally you can put them in
`backstage/.env` (gitignored) and start with
`set -a; source .env; set +a; yarn start`. On Kubernetes they are chart values;
see **[Deploy to Kubernetes with Helm](deploy-with-helm.md#ai-chat-and-mcp-optional)**.

## 2. Turn it on or off

Once a model is configured, a platform admin turns the chat on or off for
everyone in **Admin settings › AI assistant**, next to Maintenance mode. Off
hides the chat button and makes the backend refuse chatting, draft editing and
submitting. Saved conversations and requests already submitted are kept.

The tour includes the assistant only while it is on.

## 3. What users get

- **Answers from live data**, limited to what that user may see anyway: their
  own and their teams' requests and resources, the templates they can use, and
  the platform's status.
- **Request drafts.** The assistant fills in a template's form from the
  conversation; the user reviews the draft and submits it themselves. It then
  goes through the normal approval.
- **Confirmed actions.** Anything that changes something (approving, rejecting,
  maintenance mode, quotas) is shown as a card with what will change. Nothing
  happens until the user clicks Confirm on that card; typing "yes" does
  nothing. The card works once, for 5 minutes, and Pluto checks the user's
  rights again before acting. Admin-only actions are refused for everyone else.
  Quota changes apply only with
  [`platform.quota.enabled: true`](../reference/configuration.md#platformquota).
- **History.** Conversations are saved, and the History tab lists the user's
  own. Opening one restores its half-finished request draft. Nobody can open
  another user's conversation, admins included.

## 4. Storage limits

Conversations are stored in the plugin's Postgres database. That is also what
lets any backend replica continue any conversation.

```yaml
aiChat:
  history:
    retentionDays: 30            # deleted this many days after last use
    maxConversationsPerUser: 50  # starting one more deletes the user's oldest
```

Each conversation is also capped at 256 KB (older turns are dropped first),
and a conversation that never got a reply is not saved. One user can therefore
store at most `maxConversationsPerUser` × 256 KB, however fast they send
messages. A user may have at most 20 actions waiting for confirmation.

These limits are about storage only. Nothing limits how many messages a user
sends, which matters for the model's cost.

## 5. Connect an outside AI client (MCP)

Every user's **Settings › AI Chat** tab shows the MCP address,
`https://<host>/api/mcp-actions/v1`, with a copy button.

- **The tools are read-only.** MCP exposes only the assistant's read tools, so
  an outside client can look things up but cannot change anything: for
  example it can say whether maintenance mode is on, not turn it on.
- **They run as the signed-in user,** with that user's permissions, exactly as
  in the chat.
- **Sign-in.** By default the endpoint accepts only Backstage tokens. To let
  clients sign users in through Pluto's own login, turn on MCP OAuth
  (`mcp.oauth.enabled` in the Helm chart). The settings tab then shows the
  command to add the server, for example
  `claude mcp add --transport http pluto https://<host>/api/mcp-actions/v1`.

Which plugins' actions MCP lists is set in `backend.actions.pluginSources`
(`auth` and `ai-chat`). Adding a plugin there exposes its actions too,
including any that write, so check them first.

## Tool settings

```yaml
aiChat:
  tools:
    proxyAllowlist: ['/demo-options/']  # optional: restrict the proxy paths a DynamicSelect may use
    diagnosticsDeepRead: false          # let failure diagnosis read the user's own workflow details
```

See **[Configuration keys](../reference/configuration.md#aichat)** for every
key.
