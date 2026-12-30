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
  conversation; the user reviews and submits it, there or on the creation page. It then
  goes through the normal approval. See [Request drafts](#4-request-drafts).
- **Only platform topics.** Anything else gets one fixed line. See
  [Topic limit](#5-topic-limit).
- **The language set in Pluto.** Answers, progress lines, cards, reasons and
  errors are in English or Hebrew, whatever language the message is typed in.
  Template field titles and option labels stay as the template wrote them, and
  state names (`SUCCEEDED`, `FAILED`) and identifiers stay in English.
- **Confirmed actions.** Anything that changes something (approving, rejecting,
  maintenance mode, quotas) is shown as a card with what will change. Nothing
  happens until the user clicks Confirm on that card; typing "yes" does
  nothing. The card works once, for 5 minutes, and Pluto checks the user's
  rights again before acting. Admin-only actions are refused for everyone else.
  Quota changes apply only with
  [`platform.quota.enabled: true`](../reference/configuration.md#platformquota).
  While it is `false` (the default) the assistant has no quota tools and does
  not mention quotas.
- **History.** Conversations are saved, and the History tab lists the user's
  own. Opening one restores its half-finished request draft. Nobody can open
  another user's conversation, admins included.

## 4. Request drafts

The assistant works from the template itself, so there is nothing to set up per
template.

- **Requirements.** Ask what a template needs and it lists the fields page by
  page: which are required, which depend on another, and which can only be
  filled in the form.
- **Mini form.** When it needs values, its reply holds real controls for a few
  fields at a time, with live choices. A dependent field unlocks once its parent
  is chosen. **Add to draft** saves them.
- **Picking a template.** A list of templates has a **Choose** button on each
  row. It starts that request in the chat without calling the model; one already
  open is shown again, with its values. A chat holds up to five.
- **Lists and objects.** A field that is an object or a list of objects
  (machines, each with its own extra disks, to any depth) opens as the
  template's real form inside the chat: conditions, defaults, custom fields and
  a duplicate button included. The user can also just say it ("the second disk
  of the second machine is 250"). Leaving the form saves what is there. Only a
  field that holds a password or a file, or conditions the assistant can't
  evaluate, still needs the full form; a list with a password inside counts.
- **Submitting from the chat.** A complete draft has a **Submit request**
  button: the server checks the draft again and shows what will be sent, and
  **Confirm and submit** sends it as the signed-in user, for the usual approval.
  The model has no way to submit. It works for templates whose only step is
  `platform:request:submit`; any other is submitted on its creation page.
- **The creation page.** **Continue in the full form** opens the template's
  normal creation page, prefilled. **Review in the form** opens it on its
  summary, or on the first page that is not valid. The chat stays open beside it. Changes made there are not seen by the chat, but the submission is:
  the draft closes, its request is followed in the chat, and "the same again"
  copies that request.
- **Secrets and files** are only ever typed on the creation page, never in the
  chat, so the value never passes through the assistant or the model.

Choices are read as the signed-in user, from the template's own `proxyPath`,
`pluginPath`, same-origin `/api/...` `url` or the catalog, and cached per user
for 30 seconds. The model names fields; it never supplies a URL.

## 5. Topic limit

The assistant answers only about Pluto and practical questions about the kinds
of resources it provisions. Its instructions say so, and an out-of-scope message
gets one fixed line. No separate classifier call runs before each turn: it
doubled the model calls per message and often timed out on models that think
before answering. It keeps the assistant focused; it is not a security boundary.

## 6. Storage limits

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

## 7. Connect an outside AI client (MCP)

Every user's **Settings › AI Chat** tab shows the MCP address,
`https://<host>/api/mcp-actions/v1`, with a copy button.

- **The tools are read-only.** MCP exposes only the assistant's read tools, so
  an outside client can look things up but cannot change anything: for
  example it can say whether maintenance mode is on, not turn it on.
- **Requests can be explained and checked, in text only:**
  `describe_template_requirements` (every field a template asks for),
  `list_field_choices` (live choices for one field) and `check_request_values`
  (each field's state and reason). None saves a draft or submits. Never send
  them secrets or files.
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
