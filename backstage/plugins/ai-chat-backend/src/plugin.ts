/** Backstage AI chat v1.1: ephemeral, no durable session or audit: authenticated demo submission via existing Scaffolder approval flow. */
import {
  coreServices,
  createBackendPlugin,
  type BackstageCredentials,
} from '@backstage/backend-plugin-api';
import {
  actionsRegistryServiceRef,
  actionsServiceRef,
} from '@backstage/backend-plugin-api/alpha';
import { randomUUID } from 'node:crypto';
import {
  createPermission,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import {
  formCanSubmit,
  PLATFORM_PERMISSIONS,
} from '@internal/plugin-platform-common';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { Router, json, type Request, type Response } from 'express';
import { createActionsToolClientFactory } from './actionsClient';
import { registerToolActions } from './tools/actions';
import { createOptionCache } from './fields/optionCache';
import { type ProgressKey, progressText } from './progressText';
import { continueAfterSubmission, type ModelConfig, withTurn } from './agent';
import { MAX_DRAFTS, draftTabs, startNewDraft, switchDraft } from './draftSet';
import { draftRefAllowed } from './draft-policy';
import { runSmartAgentTurn } from './smart-agent';
import { ensureConversationTable, Session, Sessions } from './sessions';
import { overview, track, simulate } from './operations';
import {
  ActionManager,
  createPlutoActionTransport,
  UpstreamError,
  safeActionError,
  type ActionIO,
  createDbTicketStore,
} from './action-intelligence';
import { permissionScopedMcp } from './scope';
import {
  fieldPage,
  readTemplateSchema,
  updateDraft,
  upgradeStoredDraft,
  type DraftAccess,
  type RequestDraft,
} from './draft';
import { describeTemplate } from './fields/form';
import { type ChoiceResult, handlerFor } from './fields/handlers';
import type { Language } from './fields/types';
import { BackstageClient } from './tools/backstageClient';
import { createToolTransport } from './tools/transport';
import { confirmDraftReview, fingerprint } from './review';
import {
  createChatSettingStore,
  mayManageChat,
  DEFAULT_ADMIN_GROUPS,
} from './availability';
import {
  BrowserSubmitRequired,
  DraftChanged,
  OfficialFormRequired,
  validateSubmissionDraft,
  assertSubmissionTemplate,
  createScaffolderTask,
  readScaffolderTaskStatus,
  templateRevision,
} from './submission';

const requestApprovePermission = createPermission({
  name: PLATFORM_PERMISSIONS.requestApprove,
  attributes: { action: 'update' },
});
const requestCreatePermission = createPermission({
  name: PLATFORM_PERMISSIONS.requestCreate,
  attributes: { action: 'create' },
});
const authError = (e: unknown) =>
  /Authentication|NotAllowed/i.test(e instanceof Error ? e.name : '');
const denied = (e: unknown) =>
  e instanceof Error &&
  /Template unavailable for the current user/.test(e.message);
/** The language the client chose, else the conversation's, else English. */
const languageOf = (v: unknown, stored?: Language): Language =>
  v === 'he' || v === 'en' ? v : stored ?? 'en';
/** languageOf, remembered on the conversation. */
const speak = (session: Session, v: unknown): Language =>
  (session.state.language = languageOf(v, session.state.language));
/** 401 for a sign-in problem, 403 for a refusal, else `otherwise`. */
const errorStatus = (e: unknown, otherwise: number) => {
  if (authError(e)) return 401;
  if (denied(e)) return 403;
  return otherwise;
};
const SESSION_STATUS: Record<string, number> = {
  SESSION_FORBIDDEN: 403,
  SESSION_BUSY: 409,
};
/** A refused chat action: 403 when only an admin or approver may do it. */
const actionErrorStatus = (code: string) =>
  [
    'admin_required',
    'pluto_retry_admin_only',
    'pluto_approval_permission_required',
  ].includes(code)
    ? 403
    : 409;
/** What a failed submit may log: the HTTP status line, else only the error's name. */
const submitErrorLabel = (e: unknown) => {
  if (!(e instanceof Error)) return 'UnknownError';
  return /^Scaffolder submission HTTP [1-5][0-9]{2}$/.test(e.message)
    ? e.message
    : e.name;
};
const safeSessionError = (error: unknown) => {
  const code = error instanceof Error ? error.message : '';
  return {
    status: SESSION_STATUS[code] ?? 410,
    // Busy is temporary: another message in this conversation is still being
    // answered (possibly on the other replica). Waiting is the fix, not a new chat.
    message:
      code === 'SESSION_BUSY'
        ? 'Still answering your previous message; try again in a moment'
        : 'Session unavailable; start a new chat',
  };
};
const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

export const aiChatPlugin = createBackendPlugin({
  pluginId: 'ai-chat',
  register(env) {
    env.registerInit({
      deps: {
        httpRouter: coreServices.httpRouter,
        httpAuth: coreServices.httpAuth,
        userInfo: coreServices.userInfo,
        logger: coreServices.logger,
        catalog: catalogServiceRef,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
        database: coreServices.database,
        scheduler: coreServices.scheduler,
        cache: coreServices.cache,
        permissions: coreServices.permissions,
        config: coreServices.rootConfig,
        actionsRegistry: actionsRegistryServiceRef,
        actionsService: actionsServiceRef,
      },
      async init({
        httpRouter,
        httpAuth,
        userInfo,
        logger,
        catalog,
        auth,
        discovery,
        database,
        scheduler,
        cache,
        config,
        permissions,
        actionsRegistry,
        actionsService,
      }) {
        // The chat's read-only tools, also published to outside MCP clients
        // through Backstage's MCP server. See tools/actions.ts.
        const quotaEnabled =
          config.getOptionalBoolean('platform.quota.enabled') ?? false;
        const proxyAllowlist = config.getOptionalStringArray(
          'aiChat.tools.proxyAllowlist',
        );
        const optionCache = createOptionCache(cache);
        registerToolActions({
          quotaEnabled,
          actionsRegistry,
          auth,
          discovery,
          userInfo,
          proxyAllowlist,
          optionCache,
          diagnosticsDeepRead:
            config.getOptionalBoolean('aiChat.tools.diagnosticsDeepRead') ??
            false,
        });
        const toolClient = createActionsToolClientFactory(actionsService);
        const router = Router();
        // The embedded form sends all of its data at once.
        router.use('/draft/sync', json({ limit: '64kb' }));
        router.use(json({ limit: '8kb' }));
        // Draft answers carry one user's values and task ids: never cached.
        router.use('/draft', (_req, res, next) => {
          res.setHeader('Cache-Control', 'no-store');
          next();
        });
        const db = await database.getClient();
        await ensureConversationTable(db);
        // Both in the database, so any replica can serve any request.
        const sessions = new Sessions(
          db,
          undefined,
          config.getOptionalNumber('aiChat.history.maxConversationsPerUser') ??
            50,
        );
        const tickets = await createDbTicketStore(db);
        const actions = new ActionManager(undefined, tickets, quotaEnabled);
        // Saved conversations are kept this many days after they were last
        // used. A scheduled task is cluster-wide: one replica runs each pass.
        const retentionDays =
          config.getOptionalNumber('aiChat.history.retentionDays') ?? 30;
        if (!(retentionDays > 0))
          throw new Error('aiChat.history.retentionDays must be above 0');
        await scheduler.scheduleTask({
          id: 'ai-chat-history-retention',
          frequency: { hours: 1 },
          timeout: { minutes: 5 },
          initialDelay: { minutes: 1 },
          fn: async () => {
            const removed = await sessions.purgeOlderThan(
              retentionDays * 24 * 60 * 60_000,
            );
            await tickets.prune(Date.now());
            if (removed > 0)
              logger.info(
                `Removed ${removed} AI chat conversations past retention`,
              );
          },
        });
        const availability = await createChatSettingStore(db);
        const adminGroups =
          config.getOptionalStringArray('platform.rbac.adminGroups') ??
          DEFAULT_ADMIN_GROUPS;

        // The model connection (aiChat.model): any OpenAI-compatible
        // chat-completions endpoint. The chat is available only when both the
        // URL and the model name are set; the key is optional.
        const modelUrl = config.getOptionalString('aiChat.model.url')?.trim();
        const modelName = config.getOptionalString('aiChat.model.name')?.trim();
        const modelConfig: ModelConfig | undefined =
          modelUrl && modelName
            ? {
                apiUrl: modelUrl,
                model: modelName,
                apiKey: config.getOptionalString('aiChat.model.apiKey') ?? '',
                thinking: config.getOptionalBoolean('aiChat.model.thinking'),
              }
            : undefined;
        const chatConfigured = () => Boolean(modelConfig);
        // Same group-based authorization as platform-requests PUT /maintenance.
        // Backend enforces it independently of whether Settings renders a button.
        async function isAdmin(
          req: Parameters<typeof httpAuth.credentials>[0],
        ) {
          const credentials = await httpAuth.credentials(req, {
            allow: ['user'],
          });
          const info = await userInfo.getUserInfo(credentials);
          return mayManageChat(info.ownershipEntityRefs, adminGroups);
        }
        router.get('/availability', async (req, res) => {
          try {
            await httpAuth.credentials(req, { allow: ['user'] });
            const [enabled, canManage] = await Promise.all([
              availability.isEnabled(),
              isAdmin(req),
            ]);
            res.json({
              enabled: enabled && chatConfigured(),
              configured: chatConfigured(),
              canManage,
            });
          } catch (e) {
            logger.warn(
              `AI availability read failed: ${
                e instanceof Error ? e.name : 'UnknownError'
              }`,
            );
            res
              .status(authError(e) ? 401 : 503)
              .json({ error: 'Chat availability unavailable' });
          }
        });
        router.put('/availability', async (req, res) => {
          try {
            if (!(await isAdmin(req))) {
              res.status(403).json({
                error: 'Only platform admins may change AI chat availability',
              });
              return;
            }
            if (
              typeof req.body?.enabled !== 'boolean' ||
              Object.keys(req.body).length !== 1
            ) {
              res.status(400).json({ error: 'Expected {enabled:boolean}' });
              return;
            }
            await availability.setEnabled(req.body.enabled);
            // Turning the chat off cancels pending action confirmations but
            // keeps everyone's saved conversations.
            if (!req.body.enabled) await actions.clearAll();
            res.json({
              enabled: req.body.enabled && chatConfigured(),
              configured: chatConfigured(),
              canManage: true,
            });
          } catch (e) {
            logger.warn(
              `AI availability update failed: ${
                e instanceof Error ? e.name : 'UnknownError'
              }`,
            );
            res
              .status(authError(e) ? 401 : 503)
              .json({ error: 'Could not update AI chat availability' });
          }
        });
        // Server-side kill switch: covers chat, drafts, review, options,
        // capabilities and human-initiated submission, not just the floating UI.
        router.use(async (req, res, next) => {
          try {
            await httpAuth.credentials(req, { allow: ['user'] });
            if (!(await availability.isEnabled())) {
              res.status(403).json({
                error: 'AI chat is disabled by a platform administrator',
              });
              return;
            }
            next();
          } catch (e) {
            logger.warn(
              `AI access gate failed: ${
                e instanceof Error ? e.name : 'UnknownError'
              }`,
            );
            res
              .status(authError(e) ? 401 : 503)
              .json({ error: 'AI chat access unavailable' });
          }
        });

        async function canSubmitAsUser(credentials: BackstageCredentials) {
          const [decision] = await permissions.authorize(
            [{ permission: requestCreatePermission }],
            { credentials },
          );
          return decision?.result === AuthorizeResult.ALLOW;
        }

        // Build an MCP wrapper for the current authenticated Backstage human,
        // not an arbitrary userRef supplied in the HTTP request.
        async function context(
          req: Parameters<typeof httpAuth.credentials>[0],
        ) {
          const credentials = await httpAuth.credentials(req, {
            allow: ['user'],
          });
          const info = await userInfo.getUserInfo(credentials);
          const principal = info.userEntityRef;
          if (typeof principal !== 'string' || !principal.startsWith('user:'))
            throw new Error('Invalid user identity');
          // The browser's fetchApi sent a Backstage user token. It has already
          // been authenticated above as a USER, not a service principal.
          const match = /^Bearer ([^\s]+)$/i.exec(
            req.headers.authorization ?? '',
          );
          if (!match) throw new Error('Backstage user bearer token required');
          const userToken = match[1];
          const mayReadTemplate = async (
            templateRef: string,
          ): Promise<boolean> => {
            // This permission check uses the actual signed-in human, not a
            // model-provided user ref and not a service/admin credential.
            const entity = await catalog.getEntityByRef(templateRef, {
              credentials,
            });
            if (!entity || entity.kind.toLowerCase() !== 'template')
              return false;
            const ns = (entity.metadata.namespace || 'default').toLowerCase();
            return (
              `template:${ns}/${entity.metadata.name.toLowerCase()}` ===
              templateRef.toLowerCase()
            );
          };
          const mcp = permissionScopedMcp(
            toolClient({ credentials, mayReadTemplate }),
            mayReadTemplate,
            quotaEnabled,
          );
          // Drafts read every field as this user, never with service credentials.
          const client = new BackstageClient({
            transport: createToolTransport({
              auth,
              discovery,
              credentials,
              userInfo,
            }),
            allowedProxyPrefixes: proxyAllowlist,
            optionCache,
          });
          const drafts = (language: Language): DraftAccess => ({
            client,
            quotaEnabled,
            ctx: {
              userEntityRef: principal,
              ownershipRefs: info.ownershipEntityRefs,
              values: {},
              language,
              client,
              options: optionCache,
            },
          });
          return {
            principal,
            mcp,
            credentials,
            userToken,
            groups: info.ownershipEntityRefs,
            drafts,
          };
        }
        // Saved before drafts kept field states: shown re-derived, not saved.
        async function shownDraft(
          ctx: Awaited<ReturnType<typeof context>>,
          draft: RequestDraft | undefined,
          language: Language,
        ): Promise<RequestDraft | null> {
          // Re-read: the old shape, or a list saved before drafts named it (repeat).
          const listed = Object.values(draft?.values ?? {}).some(
            v => Array.isArray(v) && v.some(i => !!i && typeof i === 'object'),
          );
          if (
            !draft ||
            (Array.isArray(draft.pages) &&
              !(listed && !draft.repeat && !draft.lists))
          )
            return draft ?? null;
          return updateDraft({
            ...ctx.drafts(language),
            current: draft,
            templateRef: draft.templateRef,
          }).catch(() => null);
        }
        /**
         * The whole turn for a message off the platform's topics: the fixed
         * line, no tools, no main model, the draft as it was.
         */
        function actionIO(
          ctx: Awaited<ReturnType<typeof context>>,
          sessionId: string,
          language?: Language,
        ): ActionIO {
          const transport = createPlutoActionTransport(
            service => discovery.getBaseUrl(service),
            ctx.userToken,
          );
          return {
            ...transport,
            principal: ctx.principal,
            sessionId,
            language,
            groups: [...ctx.groups],
            isAdmin: async () => {
              try {
                const x = asRecord(
                  await transport.get('platform-requests', '/cleanup/status'),
                );
                if (typeof x.enabled !== 'boolean' || !Array.isArray(x.entries))
                  throw Error('Admin gate unavailable');
                return true;
              } catch (e) {
                if (e instanceof UpstreamError && e.status === 403)
                  return false;
                throw e;
              }
            },
            mayApprove: async () => {
              const [decision] = await permissions.authorize(
                [{ permission: requestApprovePermission }],
                { credentials: ctx.credentials },
              );
              return decision?.result === AuthorizeResult.ALLOW;
            },
          };
        }
        // Only this separate human-facing endpoint can execute a prepared action.
        // The LLM never receives challenge IDs, field values, or write capability.
        router.get('/operations/overview', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          try {
            const ctx = await context(req);
            res.json(await overview(actionIO(ctx, '')));
          } catch (e) {
            res
              .status(authError(e) ? 401 : 503)
              .json({ error: 'operations_unavailable' });
          }
        });
        router.post('/operations/track', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          try {
            const ctx = await context(req);
            res.json(await track(actionIO(ctx, ''), req.body));
          } catch (e) {
            res
              .status(authError(e) ? 401 : 409)
              .json({ error: 'tracking_unavailable' });
          }
        });
        router.post('/operations/what-if', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          try {
            const ctx = await context(req);
            res.json(await simulate(actionIO(ctx, ''), req.body));
          } catch (e) {
            res
              .status(authError(e) ? 401 : 409)
              .json({ error: 'simulation_unavailable' });
          }
        });
        router.post('/actions/confirm', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          let session: Session | undefined;
          try {
            const ctx = await context(req);
            const body = asRecord(req.body);
            if (
              typeof body.challengeId !== 'string' ||
              !/^[-a-f0-9]{36}$/.test(body.challengeId) ||
              typeof body.sessionId !== 'string' ||
              !body.sessionId ||
              body.sessionId.length > 80 ||
              Object.keys(body).some(
                k =>
                  ![
                    'sessionId',
                    'challengeId',
                    'values',
                    'cancel',
                    'language',
                  ].includes(k),
              ) ||
              (body.cancel !== undefined && body.cancel !== true)
            ) {
              res.status(400).json({ error: 'invalid_action_confirmation' });
              return;
            }
            try {
              session = await acquire(ctx.principal, body.sessionId);
            } catch (e) {
              const x = safeSessionError(e);
              res.status(x.status).json({ error: 'action_unavailable' });
              return;
            }
            const io = actionIO(ctx, session.id, speak(session, body.language));
            if (body.cancel === true) {
              await actions.cancel(io, body.challengeId);
              res.json({ cancelled: true });
            } else {
              const result = await actions.confirm(
                io,
                body.challengeId,
                body.values,
              );
              res.json(result);
            }
          } catch (e) {
            const code = safeActionError(e);
            res
              .status(authError(e) ? 401 : actionErrorStatus(code))
              .json({ error: code });
          } finally {
            if (session) await sessions.finish(session);
          }
        });
        async function acquire(principal: string, sessionId: unknown) {
          if (typeof sessionId !== 'string' || sessionId.length > 80)
            throw new Error('INVALID_SESSION_ID');
          return sessions.acquire(principal, sessionId);
        }

        // Delete one of the caller's saved conversations (History > delete).
        // Identity comes only from authenticated Backstage credentials; do not
        // accept user IDs from request bodies. Someone else's id is a no-op.
        router.post('/session/clear', async (req, res) => {
          try {
            const credentials = await httpAuth.credentials(req, {
              allow: ['user'],
            });
            const info = await userInfo.getUserInfo(credentials);
            const id = req.body?.sessionId;
            if (typeof id !== 'string' || !id || id.length > 80) {
              res.status(400).json({ error: 'Valid sessionId required' });
              return;
            }
            try {
              await sessions.clear(info.userEntityRef, id);
              await actions.clear(info.userEntityRef, id);
            } catch (e) {
              res
                .status(
                  e instanceof Error && e.message === 'SESSION_FORBIDDEN'
                    ? 403
                    : 409,
                )
                .json({ error: 'Conversation cannot be cleared' });
              return;
            }
            res.status(204).end();
          } catch (e) {
            res
              .status(authError(e) ? 401 : 503)
              .json({ error: 'Could not clear conversation' });
          }
        });

        // The caller's own saved conversations. Keyed by the authenticated
        // principal only: there is no way, admin or not, to list or open
        // anyone else's.
        router.get('/conversations', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          try {
            const { principal } = await context(req);
            res.json({ conversations: await sessions.list(principal) });
          } catch (e) {
            res
              .status(authError(e) ? 401 : 503)
              .json({ error: 'Conversations unavailable' });
          }
        });
        router.get('/conversations/:id', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          try {
            const ctx = await context(req);
            const { principal } = ctx;
            const id = req.params.id;
            const state =
              /^[-a-f0-9]{36}$/.test(id) &&
              (await sessions.read(principal, id));
            // Not found and not yours look the same, on purpose.
            if (!state) {
              res.status(404).json({ error: 'Conversation not found' });
              return;
            }
            const submitted = Boolean(
              state.submission || state.submissionAttempted,
            );
            // The next edit or chat turn saves the new shape.
            const draft = submitted
              ? state.draft ?? null
              : await shownDraft(
                  ctx,
                  state.draft,
                  languageOf(req.query.language, state.language),
                );
            res.json({
              id,
              transcript: state.transcript ?? [],
              draft,
              drafts: draftTabs(state),
              review: state.review ?? null,
              submission: state.submission ?? null,
              submitted,
            });
          } catch (e) {
            res
              .status(authError(e) ? 401 : 503)
              .json({ error: 'Conversation unavailable' });
          }
        });

        router.get('/capabilities', async (req, res) => {
          try {
            const { credentials } = await context(req);
            res.json({
              submissionEnabled: await canSubmitAsUser(credentials),
              genericSubmission: true,
            });
          } catch (e) {
            res
              .status(authError(e) ? 401 : 503)
              .json({ error: 'Capabilities unavailable' });
          }
        });

        router.post('/chat/stream', async (req, res) => {
          let session: Session | undefined;
          let language = languageOf(req.body?.language);
          try {
            const ctx = await context(req);
            const { principal, mcp } = ctx;
            const message = req.body?.message;
            const sessionId = req.body?.sessionId;
            if (
              typeof message !== 'string' ||
              !message.trim() ||
              message.length > 2000 ||
              (sessionId !== undefined &&
                (typeof sessionId !== 'string' || sessionId.length > 80))
            ) {
              res
                .status(400)
                .json({ error: 'Invalid diagnostic message/session' });
              return;
            }
            try {
              session = await sessions.acquire(principal, sessionId);
            } catch (e) {
              const x = safeSessionError(e);
              res.status(x.status).json({ error: x.message });
              return;
            }
            language = speak(session, req.body?.language);
            // A submitted draft is closed here; the conversation goes on.
            session.state = continueAfterSubmission(
              session.state,
              language,
              req.body?.closeDraft === true,
            );
            // The numbers of the requests submitted from here, so "the same
            // again" names one. Not there yet: looked up again next turn.
            if (session.state.submitted?.some(s => !s.requestId))
              session.state.submitted = await Promise.all(
                session.state.submitted.map(async s =>
                  s.requestId
                    ? s
                    : {
                        ...s,
                        requestId: await track(actionIO(ctx, ''), {
                          taskId: s.taskId,
                        }).then(
                          t => t.items[0]?.id,
                          () => undefined,
                        ),
                      },
                ),
              );
            await actions.clear(principal, session.id);
            res.status(200).set({
              'Content-Type': 'application/x-ndjson; charset=utf-8',
              'Cache-Control': 'no-store, no-transform',
              'X-Content-Type-Options': 'nosniff',
              'X-Accel-Buffering': 'no',
            });
            res.flushHeaders();
            const progress = (key: ProgressKey) => {
              const label = progressText(key, language);
              if (!res.destroyed && !res.writableEnded)
                res.write(`${JSON.stringify({ type: 'progress', label })}\n`);
            };
            progress('identity');
            progress('processing');
            // v1.6.1 configured-model auto agent; no results sent to public LLM
            {
              if (!modelConfig) throw new Error('AI provider not configured');
              const out = await runSmartAgentTurn({
                mcp,
                config: modelConfig,
                state: session.state,
                userMessage: message,
                quotaEnabled,
                drafts: ctx.drafts(language),
                language,
                timeZone: req.body?.timeZone,
                operationalIO: actionIO(ctx, '', language),
                admin: await actionIO(ctx, '', language)
                  .isAdmin()
                  .catch(() => undefined),
                prepareAction: input =>
                  actions.prepare(actionIO(ctx, session!.id, language), input),
                onModelProgress: () => progress('model'),
                onTool: name => {
                  if (name.startsWith('agent_degraded_'))
                    logger.warn(
                      `AI response degraded: ${name} conversation=${
                        session!.id
                      }`,
                    );
                  else progress('reading');
                },
              });
              const id = session.id;
              await sessions.finish(
                session,
                withTurn(session.state, message, out),
              );
              session = undefined;
              progress('done');
              res.write(
                `${JSON.stringify({
                  type: 'result',
                  payload: {
                    reply: out.reply,
                    sessionId: id,
                    toolsUsed: out.toolsUsed,
                    view: out.view,
                    ask: out.ask,
                    degraded: out.degraded,
                    draft: out.state.draft ?? null,
                    drafts: draftTabs(out.state),
                    review: null,
                    submission: null,
                  },
                })}\n`,
              );
              res.end();
              return;
            }
          } catch (e) {
            if (session) await sessions.finish(session);
            if (!res.headersSent)
              res
                .status(authError(e) ? 401 : 503)
                .json({ error: 'Chat unavailable' });
            else {
              res.write(
                `${JSON.stringify({
                  type: 'error',
                  // A pasted secret is the user's to fix: say so.
                  message: progressText(
                    e instanceof Error &&
                      e.message === 'Credentials are not accepted in chat'
                      ? 'credentials'
                      : 'chatError',
                    language,
                  ),
                })}\n`,
              );
              res.end();
            }
          }
        });

        // Edits from the chat's controls (`values`, dotted paths) and from the
        // embedded real form (`formData`, its whole data). Either way a bad
        // value becomes a field state; only real faults are refused.
        const draftWrite =
          (fromForm: boolean) => async (req: Request, res: Response) => {
            let session: Session | undefined;
            try {
              const ctx = await context(req);
              const body = asRecord(req.body);
              if (
                typeof body.sessionId !== 'string' ||
                body.sessionId.length > 80 ||
                (fromForm && asRecord(body.formData) !== body.formData)
              ) {
                res.status(400).json({
                  error: fromForm
                    ? 'sessionId and formData required'
                    : 'Missing sessionId',
                });
                return;
              }
              try {
                session = await acquire(ctx.principal, body.sessionId);
              } catch (e) {
                const x = safeSessionError(e);
                res.status(x.status).json({ error: x.message });
                return;
              }
              if (
                session.state.submissionAttempted ||
                session.state.submission
              ) {
                res.status(409).json({
                  error: 'A submission was already attempted; start a new chat',
                });
                return;
              }
              const current = session.state.draft;
              if (!current) {
                res
                  .status(409)
                  .json({ error: 'Start a request draft in chat first' });
                return;
              }
              // A form for another draft tab must not write into this one.
              if (
                typeof body.draftSlot === 'number' &&
                body.draftSlot !== (session.state.draftSlot ?? 1)
              ) {
                res.status(409).json({
                  error: 'draft_switched',
                  slot: body.draftSlot,
                });
                return;
              }
              // One item of a list (an extra machine): merged into the list as
              // it is now, so a change made meanwhile is kept.
              let values = asRecord(fromForm ? body.formData : body.values);
              const item = asRecord(body.item);
              if (!fromForm && item === body.item) {
                const list = current.values[String(item.path)];
                const index = Number(item.index);
                if (
                  !Array.isArray(list) ||
                  !Number.isInteger(index) ||
                  index < 0 ||
                  index >= list.length
                ) {
                  res.status(409).json({ error: 'item_not_found' });
                  return;
                }
                values = {
                  [String(item.path)]: list.map((it, i) =>
                    i === index
                      ? { ...asRecord(it), ...asRecord(item.values) }
                      : it,
                  ),
                };
              }
              const clearFields = fromForm ? [] : body.clearFields ?? [];
              const next = await updateDraft({
                ...ctx.drafts(speak(session, body.language)),
                current,
                templateRef: current.templateRef,
                values,
                clearFields: Array.isArray(clearFields) ? clearFields : [null],
                fromForm,
                fromControl: !fromForm && body.fromControl === true,
              });
              session.state = {
                ...session.state,
                draft: next,
                review: undefined,
                submissionChallenge: undefined,
              };
              res.json({ draft: next, review: null });
            } catch (e) {
              logger.warn(
                `AI draft ${fromForm ? 'sync' : 'edit'} rejected: ${
                  e instanceof Error ? e.name : 'UnknownError'
                }`,
              );
              res.status(errorStatus(e, 400)).json({
                error:
                  'Draft edit rejected; check the field names and that the template is available to you',
              });
            } finally {
              if (session) await sessions.finish(session);
            }
          };
        router.post('/draft/edit', draftWrite(false));
        // Secrets and files never come here: the form sends a secret's mask
        // and, in place of a file, `__secret_entered__`; anything else in
        // those fields is dropped, never stored.
        router.post('/draft/sync', draftWrite(true));

        // One of up to five drafts becomes the one the draft routes work on: by
        // slot, or by template, which starts one unless it is already open.
        // A submitted draft is closed first, the way the next chat turn closes it.
        router.post('/draft/switch', async (req, res) => {
          let session: Session | undefined;
          try {
            const ctx = await context(req);
            const body = asRecord(req.body);
            const picked = draftRefAllowed(body.templateRef)
              ? body.templateRef
              : undefined;
            const slot = Number(body.slot);
            if (
              typeof body.sessionId !== 'string' ||
              body.sessionId.length > 80 ||
              (!picked &&
                (!Number.isInteger(slot) || slot < 1 || slot > MAX_DRAFTS))
            ) {
              res
                .status(400)
                .json({ error: 'sessionId and slot or templateRef required' });
              return;
            }
            try {
              session = await acquire(ctx.principal, body.sessionId);
            } catch (e) {
              const x = safeSessionError(e);
              res.status(x.status).json({ error: x.message });
              return;
            }
            const language = speak(session, body.language);
            let state = continueAfterSubmission(
              session.state,
              language,
              body.closeDraft === true,
            );
            const target = picked
              ? [
                  ...(state.draft
                    ? [{ slot: state.draftSlot ?? 1, draft: state.draft }]
                    : []),
                  ...(state.drafts ?? []),
                ].find(d => d.draft.templateRef === picked)?.slot
              : slot;
            if (target && draftTabs(state).some(d => d.slot === target))
              state = switchDraft(state, target);
            else if (picked) {
              const parked = startNewDraft(state);
              if (!parked) {
                res.status(409).json({ error: 'draft_limit' });
                return;
              }
              state = parked;
            } else {
              res.status(404).json({ error: 'draft_not_found' });
              return;
            }
            const templateRef = state.draft?.templateRef ?? picked;
            const draft = templateRef
              ? await updateDraft({
                  ...ctx.drafts(language),
                  current: state.draft,
                  templateRef,
                })
              : undefined;
            session.state = { ...state, draft };
            res.json({
              draft: draft ?? null,
              review: null,
              submission: null,
              drafts: draftTabs(session.state),
            });
          } catch (e) {
            logger.warn(
              `AI draft switch rejected: ${
                e instanceof Error ? e.name : 'UnknownError'
              }`,
            );
            res
              .status(errorStatus(e, 400))
              .json({ error: 'Draft switch rejected' });
          } finally {
            if (session) await sessions.finish(session);
          }
        });

        // The user finished a draft on Pluto's creation page: the chat page saw
        // the task it became. Believed only when that task is this user's, of
        // the draft's template, and newer than the draft.
        router.post('/draft/submitted', async (req, res) => {
          let session: Session | undefined;
          try {
            const ctx = await context(req);
            const { sessionId, slot, taskId, language } = asRecord(req.body);
            if (
              typeof sessionId !== 'string' ||
              sessionId.length > 80 ||
              !Number.isInteger(slot) ||
              typeof taskId !== 'string' ||
              !/^[a-zA-Z0-9-]{8,100}$/.test(taskId)
            ) {
              res
                .status(400)
                .json({ error: 'sessionId, slot and taskId required' });
              return;
            }
            try {
              session = await acquire(ctx.principal, sessionId);
            } catch (e) {
              const x = safeSessionError(e);
              res.status(x.status).json({ error: x.message });
              return;
            }
            const lang = speak(session, language);
            const known =
              session.state.submission?.taskId === taskId ||
              session.state.submitted?.some(s => s.taskId === taskId);
            if (!known) {
              let state = continueAfterSubmission(session.state, lang);
              if (!draftTabs(state).some(d => d.slot === slot)) {
                res.status(404).json({ error: 'draft_not_found' });
                return;
              }
              state = switchDraft(state, Number(slot));
              const draft = state.draft!;
              const task = asRecord(
                await ctx
                  .drafts(lang)
                  .client.json(`/api/scaffolder/v2/tasks/${taskId}`),
              );
              const spec = asRecord(task.spec);
              // A minute's grace: the two times come from different clocks.
              const since = Date.parse(draft.checkedAt) - 60_000;
              if (
                asRecord(spec.templateInfo).entityRef !== draft.templateRef ||
                asRecord(spec.user).ref !== ctx.principal ||
                Date.parse(String(task.createdAt)) < since
              ) {
                res.status(409).json({ error: 'not_this_draft' });
                return;
              }
              session.state = {
                ...state,
                review: undefined,
                submissionChallenge: undefined,
                submissionAttempted: true,
                submission: {
                  taskId,
                  templateRef: draft.templateRef,
                  submittedAt: new Date().toISOString(),
                },
              };
            }
            res.json({
              draft: session.state.draft ?? null,
              drafts: draftTabs(session.state),
              submission: session.state.submission ?? null,
            });
          } catch (e) {
            logger.warn(
              `AI draft submission not recorded: ${
                e instanceof Error ? e.name : 'UnknownError'
              }`,
            );
            res
              .status(errorStatus(e, 409))
              .json({ error: 'Submission not recorded' });
          } finally {
            if (session) await sessions.finish(session);
          }
        });

        /** `?values=` as an object: {} if absent, undefined if it isn't one. */
        function jsonObject(raw: unknown): object | undefined {
          if (raw === undefined) return {};
          if (typeof raw !== 'string' || raw.length > 4000) return undefined;
          try {
            const value = JSON.parse(raw);
            return value && typeof value === 'object' && !Array.isArray(value)
              ? value
              : undefined;
          } catch {
            return undefined;
          }
        }

        // Live choices for one field of the caller's draft, read as the caller.
        // A read, not a lease: the checklist asks for several fields at once.
        async function draftChoices(
          req: Request,
        ): Promise<
          { error: number; message: string } | { result: ChoiceResult }
        > {
          const ctx = await context(req);
          const { sessionId, field, search } = req.query;
          const unsaved = jsonObject(req.query.values);
          if (
            !unsaved ||
            typeof sessionId !== 'string' ||
            sessionId.length > 80 ||
            typeof field !== 'string' ||
            field.length > 200 ||
            (search !== undefined &&
              (typeof search !== 'string' || search.length > 200))
          )
            return { error: 400, message: 'sessionId and field required' };
          const state = await sessions.read(ctx.principal, sessionId);
          const stored = upgradeStoredDraft(state?.draft);
          if (!stored) return { error: 409, message: 'No draft available' };
          const access = ctx.drafts(
            languageOf(req.query.language, state?.language),
          );
          // Parents chosen in a form but not saved yet; '' clears one. Read
          // only: nothing here is stored.
          const values = {
            ...stored.values,
            ...upgradeStoredDraft({
              templateRef: stored.templateRef,
              values: unsaved,
            })?.values,
          };
          const schema = await readTemplateSchema(
            access.client,
            stored.templateRef,
          );
          const spec = describeTemplate(
            stored.templateRef,
            schema,
            values,
          ).fields.find(f => f.path === field && f.active);
          const handler = spec && handlerFor(spec, { quotaEnabled });
          if (!spec || !handler?.choices)
            return { error: 400, message: 'Field has no choices' };
          const result = await handler.choices(
            spec,
            { ...access.ctx, values },
            search as string | undefined,
          );
          return { result };
        }
        const choicesFailed = (res: Response, e: unknown) => {
          logger.warn(
            `AI choices lookup rejected: ${
              e instanceof Error ? e.name : 'UnknownError'
            }`,
          );
          res
            .status(errorStatus(e, 503))
            .json({ error: 'Choices unavailable' });
        };
        router.get('/draft/choices', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          try {
            const out = await draftChoices(req);
            if ('error' in out)
              res.status(out.error).json({ error: out.message });
            else res.json(out.result);
          } catch (e) {
            choicesFailed(res, e);
          }
        });
        // One field as a page of the real form, for what the chat's own controls
        // can't hold (lists of objects, custom fields). Read as the caller.
        router.get('/draft/field', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          try {
            const ctx = await context(req);
            const { sessionId, field } = req.query;
            if (
              typeof sessionId !== 'string' ||
              sessionId.length > 80 ||
              typeof field !== 'string' ||
              field.length > 200
            ) {
              res.status(400).json({ error: 'sessionId and field required' });
              return;
            }
            const state = await sessions.read(ctx.principal, sessionId);
            const stored = upgradeStoredDraft(state?.draft);
            const schema =
              stored &&
              fieldPage(
                await readTemplateSchema(
                  ctx.drafts('en').client,
                  stored.templateRef,
                ),
                stored,
                field,
              );
            if (schema) res.json({ schema });
            else res.status(404).json({ error: 'Field has no form here' });
          } catch (e) {
            choicesFailed(res, e);
          }
        });
        router.post('/draft/review', async (req, res) => {
          let session: Session | undefined;
          try {
            const ctx = await context(req);
            if (
              typeof req.body?.sessionId !== 'string' ||
              req.body.sessionId.length > 80
            ) {
              res.status(400).json({ error: 'Missing sessionId' });
              return;
            }
            try {
              session = await acquire(ctx.principal, req.body.sessionId);
            } catch (e) {
              const x = safeSessionError(e);
              res.status(x.status).json({ error: x.message });
              return;
            }
            if (session.state.submissionAttempted || session.state.submission) {
              res.status(409).json({
                error: 'A submission was already attempted; start a new chat',
              });
              await sessions.finish(session);
              session = undefined;
              return;
            }
            const { draft, review } = await confirmDraftReview(
              ctx.drafts(speak(session, req.body.language)),
              session.state.draft,
            );
            session.state = {
              ...session.state,
              draft,
              review,
              submissionChallenge: undefined,
            };
            await sessions.finish(session);
            session = undefined;
            res.json({
              draft,
              review,
              note: 'Preview acknowledged only. No request/task/workflow created.',
            });
          } catch (e) {
            if (session) await sessions.finish(session);
            logger.warn(
              `AI review rejected: ${
                e instanceof Error ? e.name : 'UnknownError'
              }`,
            );
            res.status(errorStatus(e, 409)).json({
              error:
                'Review blocked; ensure the draft is valid and available to your user',
            });
          }
        });
        /** Saves the re-checked draft, so its notes and states show what changed. */
        const keepChecked = (
          session: Session | undefined,
          draft: RequestDraft,
        ) => {
          if (session)
            session.state = {
              ...session.state,
              draft,
              review: undefined,
              submissionChallenge: undefined,
            };
        };
        // Two explicit browser actions. The model/MCP have NO submit tool.
        // Prepare issues a short-lived, session-bound one-time challenge after
        // live validation and a user-scoped Catalog read.
        router.post('/draft/submit/prepare', async (req, res) => {
          let session: Session | undefined;
          try {
            const ctx = await context(req);
            const { principal, credentials } = ctx;
            if (!(await canSubmitAsUser(credentials)))
              throw new Error('Request creation not permitted');
            if (
              typeof req.body?.sessionId !== 'string' ||
              !req.body.sessionId ||
              req.body.sessionId.length > 80
            ) {
              res.status(400).json({ error: 'Existing sessionId required' });
              return;
            }
            try {
              session = await acquire(principal, req.body.sessionId);
            } catch (e) {
              // Busy or gone is said as such, not as "not permitted".
              const x = safeSessionError(e);
              res.status(x.status).json({ error: x.message });
              return;
            }
            if (session.state.submissionAttempted || session.state.submission)
              throw new Error('Already attempted');
            const verified = await validateSubmissionDraft(
              ctx.drafts(speak(session, req.body.language)),
              session.state.draft,
              session.state.review,
            );
            const entity = await catalog.getEntityByRef(
              verified.draft.templateRef,
              {
                credentials,
              },
            );
            const target = assertSubmissionTemplate(entity, verified.draft, {
              quotaEnabled,
            });
            const token = randomUUID();
            session.state.submissionChallenge = {
              token,
              fingerprint: fingerprint(verified.draft),
              templateRevision: templateRevision(entity),
              templateRef: verified.draft.templateRef,
              expiresAt: Date.now() + 120_000,
            };
            session.state.draft = verified.draft;
            res.json({
              confirmationToken: token,
              expiresInSeconds: 120,
              summary: {
                kind: target.kind,
                resourceType: target.resourceType,
                templateRef: verified.draft.templateRef,
                values: verified.values,
                warning:
                  session.state.language === 'he'
                    ? 'פעולה זו תפעיל את תבנית ה־Scaffolder שנבחרה. Pluto מחיל את מדיניות האישור וההרצה שהוגדרה לה.'
                    : 'This will start the selected Scaffolder template. Pluto applies its configured approval and execution policy.',
              },
            });
          } catch (e) {
            if (e instanceof OfficialFormRequired) {
              res.status(409).json({ error: 'official_form_required' });
              return;
            }
            if (e instanceof BrowserSubmitRequired) {
              res.status(409).json({ error: 'browser_submit_required' });
              return;
            }
            if (e instanceof DraftChanged) {
              keepChecked(session, e.draft);
              res.status(409).json({ error: 'draft_changed', draft: e.draft });
              return;
            }
            logger.warn(
              `AI submit preflight denied: ${
                e instanceof Error ? e.name : 'UnknownError'
              }`,
            );
            res.status(authError(e) ? 401 : 403).json({
              error:
                'Submission not permitted or draft changed; review it again',
            });
          } finally {
            if (session) await sessions.finish(session);
          }
        });

        router.post('/draft/submit', async (req, res) => {
          let session: Session | undefined;
          try {
            if (
              typeof req.body?.confirmationToken !== 'string' ||
              req.body.confirmationToken.length > 80
            ) {
              res.status(400).json({ error: 'Confirmation token required' });
              return;
            }
            const ctx = await context(req);
            const { principal, credentials } = ctx;
            if (!(await canSubmitAsUser(credentials)))
              throw new Error('Request creation not permitted');
            if (
              typeof req.body?.sessionId !== 'string' ||
              !req.body.sessionId ||
              req.body.sessionId.length > 80
            ) {
              res.status(400).json({ error: 'Existing sessionId required' });
              return;
            }
            session = await acquire(principal, req.body.sessionId);
            if (session.state.submissionAttempted || session.state.submission)
              throw new Error('Already attempted');
            if (session.state.draft?.needsBrowserSubmit)
              throw new BrowserSubmitRequired();
            const challenge = session.state.submissionChallenge;
            if (
              !challenge ||
              challenge.browser ||
              challenge.token !== req.body.confirmationToken ||
              challenge.expiresAt < Date.now() ||
              !session.state.draft ||
              challenge.templateRef !== session.state.draft.templateRef ||
              challenge.fingerprint !== fingerprint(session.state.draft)
            ) {
              throw new Error('Confirmation expired or draft changed');
            }
            const verified = await validateSubmissionDraft(
              ctx.drafts(speak(session, req.body.language)),
              session.state.draft,
              session.state.review,
            );
            const entity = await catalog.getEntityByRef(
              verified.draft.templateRef,
              {
                credentials,
              },
            );
            const target = assertSubmissionTemplate(entity, verified.draft, {
              quotaEnabled,
            });
            if (challenge.templateRevision !== templateRevision(entity))
              throw new Error(
                'Catalog template changed after user confirmation',
              );
            // Do not reuse service credentials: OBO preserves the human's identity
            // and lets Scaffolder evaluate taskCreatePermission for that user.
            const { token } = await auth.getPluginRequestToken({
              onBehalfOf: credentials,
              targetPluginId: 'scaffolder',
            });
            const baseUrl = await discovery.getBaseUrl('scaffolder');
            const scaffolderUrl = new URL(baseUrl);
            if (
              scaffolderUrl.username ||
              scaffolderUrl.password ||
              (scaffolderUrl.protocol !== 'https:' &&
                !(
                  scaffolderUrl.protocol === 'http:' &&
                  ['localhost', '127.0.0.1', '[::1]'].includes(
                    scaffolderUrl.hostname,
                  )
                ))
            )
              throw new Error(
                'Scaffolder service requires HTTPS outside localhost',
              );
            // Recheck the global switch immediately before the only write.
            if (!(await availability.isEnabled()))
              throw new Error('AI_CHAT_DISABLED');
            // Fail closed on retries after any ambiguous upstream outcome.
            session.state.submissionAttempted = true;
            session.state.submissionChallenge = undefined;
            // Saved now, not at finish: if this replica dies during the call,
            // the guard must already be in the database when the lease runs
            // out, or the user could submit the same draft twice.
            await sessions.save(session);
            const taskId = await createScaffolderTask({
              baseUrl,
              token,
              templateRef: verified.draft.templateRef,
              values: verified.values,
              emptySecrets: target.emptySecrets,
            });
            const submission = {
              taskId,
              templateRef: verified.draft.templateRef,
              submittedAt: new Date().toISOString(),
            };
            session.state.submission = submission;
            session.state.draft = verified.draft;
            logger.info(
              'AI Scaffolder task submitted by authenticated user; task ID returned',
            );
            res.status(201).json({ submission });
          } catch (e) {
            if (e instanceof BrowserSubmitRequired) {
              res.status(409).json({ error: 'browser_submit_required' });
              return;
            }
            if (e instanceof DraftChanged) {
              keepChecked(session, e.draft);
              res.status(409).json({ error: 'draft_changed', draft: e.draft });
              return;
            }
            logger.warn(
              `AI Scaffolder submit blocked/failed: ${submitErrorLabel(e)}`,
            );
            // A clear refusal created no task: the draft can be fixed and sent again.
            const refused =
              e instanceof Error &&
              /^Scaffolder submission HTTP (400|401|403|404|422|429)$/.exec(
                e.message,
              );
            if (refused && session) {
              session.state.submissionAttempted = false;
              res.status(Number(refused[1]) === 429 ? 429 : 422).json({
                code: 'submission_refused',
                error: `The Scaffolder refused this request (HTTP ${refused[1]}); nothing was submitted. Check the draft and try again.`,
              });
              return;
            }
            // After an upstream attempt a timeout might have created a task.
            const attempted = session?.state.submissionAttempted === true;
            res.status(attempted ? 502 : 403).json({
              code: attempted ? 'submission_uncertain' : 'submission_blocked',
              error: attempted
                ? 'Submission outcome uncertain. Do not retry this draft; check Scaffolder tasks.'
                : 'Not permitted or draft/review expired; no submission attempted',
            });
          } finally {
            if (session) await sessions.finish(session);
          }
        });
        // Drafts with a secret or file field: the embedded real form submits
        // in the browser, so the secret goes straight to the Scaffolder and
        // never through this plugin. Prepare checks every other field first;
        // record marks the draft submitted, once.
        router.post('/draft/browser-submit/prepare', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          let session: Session | undefined;
          try {
            const ctx = await context(req);
            if (!(await canSubmitAsUser(ctx.credentials)))
              throw new Error('Request creation not permitted');
            const sessionId = req.body?.sessionId;
            if (
              typeof sessionId !== 'string' ||
              !sessionId ||
              sessionId.length > 80
            ) {
              res.status(400).json({ error: 'Existing sessionId required' });
              return;
            }
            session = await acquire(ctx.principal, sessionId);
            if (session.state.submissionAttempted || session.state.submission)
              throw new Error('Already attempted');
            const current = session.state.draft;
            if (!current) {
              res.status(409).json({ error: 'browser_submit_not_needed' });
              return;
            }
            // Decided on the re-checked draft: one saved in the old shape has
            // no flag of its own.
            const draft = await updateDraft({
              ...ctx.drafts(speak(session, req.body.language)),
              current,
              templateRef: current.templateRef,
            });
            if (!draft.needsBrowserSubmit) {
              res.status(409).json({ error: 'browser_submit_not_needed' });
              return;
            }
            // Changed values (a field the template dropped, a parent's new
            // tree) need another look; the form checks secrets and files.
            const ready =
              fingerprint(draft) === fingerprint(current) &&
              formCanSubmit(draft.fields);
            session.state = {
              ...session.state,
              draft,
              review: undefined,
              submissionChallenge: ready
                ? {
                    token: randomUUID(),
                    fingerprint: fingerprint(draft),
                    templateRevision: '',
                    templateRef: draft.templateRef,
                    expiresAt: Date.now() + 600_000,
                    browser: true,
                  }
                : undefined,
            };
            res.json(
              ready
                ? {
                    ok: true,
                    challenge: session.state.submissionChallenge!.token,
                  }
                : { ok: false, draft },
            );
          } catch (e) {
            logger.warn(
              `AI browser submit preflight denied: ${
                e instanceof Error ? e.name : 'UnknownError'
              }`,
            );
            res.status(errorStatus(e, 409)).json({
              error:
                'Submission not permitted or draft unavailable; check it again',
            });
          } finally {
            if (session) await sessions.finish(session);
          }
        });
        router.post('/draft/browser-submit/record', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          let session: Session | undefined;
          try {
            const ctx = await context(req);
            const { sessionId, challenge, taskId } = asRecord(req.body);
            if (
              typeof sessionId !== 'string' ||
              !sessionId ||
              sessionId.length > 80 ||
              typeof challenge !== 'string' ||
              challenge.length > 80 ||
              typeof taskId !== 'string' ||
              !/^[a-zA-Z0-9-]{8,100}$/.test(taskId)
            ) {
              res
                .status(400)
                .json({ error: 'sessionId, challenge and taskId required' });
              return;
            }
            try {
              session = await acquire(ctx.principal, sessionId);
            } catch (e) {
              const x = safeSessionError(e);
              res.status(x.status).json({ error: x.message });
              return;
            }
            const issued = session.state.submissionChallenge;
            if (session.state.submissionAttempted || session.state.submission) {
              res.status(409).json({ error: 'already_submitted' });
              return;
            }
            // No expiry check: the task exists by now, and recording it is
            // what stops this draft from being submitted again.
            if (!issued?.browser || issued.token !== challenge) {
              res.status(409).json({ error: 'not_prepared' });
              return;
            }
            session.state.submissionAttempted = true;
            session.state.submissionChallenge = undefined;
            session.state.submission = {
              taskId,
              templateRef: issued.templateRef,
              submittedAt: new Date().toISOString(),
            };
            res.json({ ok: true });
          } catch (e) {
            res
              .status(authError(e) ? 401 : 409)
              .json({ error: 'record_unavailable' });
          } finally {
            if (session) await sessions.finish(session);
          }
        });
        // Task status is restricted to the authenticated user's existing session receipt.
        router.post('/draft/submit/status', async (req, res) => {
          let session: Session | undefined;
          try {
            const { principal, credentials } = await context(req);
            const sessionId = req.body?.sessionId;
            if (
              typeof sessionId !== 'string' ||
              !sessionId ||
              sessionId.length > 80
            )
              throw Error('Invalid session');
            session = await acquire(principal, sessionId);
            const receipt = session.state.submission;
            if (!receipt) throw Error('No submitted task');
            const { token } = await auth.getPluginRequestToken({
              onBehalfOf: credentials,
              targetPluginId: 'scaffolder',
            });
            const status = await readScaffolderTaskStatus({
              baseUrl: await discovery.getBaseUrl('scaffolder'),
              token,
              taskId: receipt.taskId,
            });
            res.json({ taskId: receipt.taskId, status });
          } catch (e) {
            res
              .status(authError(e) ? 401 : 409)
              .json({ error: 'task_status_unavailable' });
          } finally {
            if (session) await sessions.finish(session);
          }
        });
        httpRouter.use(router);
        logger.info(
          'ai-chat v1.3.1 user-scoped MCP bearer registered (chats are saved per user)',
        );
      },
    });
  },
});
