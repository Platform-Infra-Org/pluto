# Reference: plugins

The suite is nine `@internal/*` workspace packages under `backstage/plugins/`.

| Package | Role | Responsibility |
|---|---|---|
| `plugin-platform-common` | common library | Shared types: `Request`, `ArgoSubmitSpec`, `ApprovalPolicy`, states, permission ids. Imported by all others. |
| `backstage-plugin-platform-requests-backend` | backend plugin | The core: request store + migrations, approval **state machine**, **Argo client**, completion-gating poll loop, notifications, resolvers (owner / verb-config / resource-data), REST router. |
| `backstage-plugin-platform-config-backend` | backend plugin | The config API at `/api/config`: coordinate tree, cascading config and naming tokens in Postgres; projects from catalog groups; config-api-compatible JWT auth; one-time import. See **[Config API](config-api.md)**. |
| `plugin-platform-requests` | frontend plugin | Pages (Home, Requests, Request detail, Admin), the Resource entity **cards/tab** (relations graph, manage, resource data), the requests API client. |
| `plugin-platform-ui` | web library | The shadcn design system: injected CSS, colour picker, custom nav, themes, the `DynamicSelect` scaffolder field, the `JsonTree` viewer, the custom sign-in. |
| `backstage-plugin-scaffolder-backend-module-platform-actions` | scaffolder module | The `platform:request:submit` action. |
| `backstage-plugin-permission-backend-module-platform-rbac` | permission module | The coarse permission policy (auditors read-only; admin/auditor groups configurable). |
| `backstage-plugin-ai-chat-backend` | backend plugin | The AI assistant's backend: the chat, request drafts and confirmed actions, saved conversations (with retention), and the read-only tools, registered as Backstage actions so MCP clients reach them at `/api/mcp-actions/v1`. See **[Set up the AI assistant](../how-to/set-up-the-ai-assistant.md)**. |
| `plugin-ai-chat` | frontend module | The floating chat drawer (chat, draft, History) and the Settings › AI Chat tab with the MCP address. |

**Dependency order:** `platform-common` first (everyone depends on it);
`platform-ui` is depended on by `platform-requests` (frontend).

## Wiring

- Frontend features are registered in `packages/app/src/App.tsx`.
- Backend plugins/modules in `packages/backend/src/index.ts`.
- See **[Architecture](../explanation/architecture.md)** for how they fit together
  and **[Configuration](configuration.md)** for the config keys they read.
