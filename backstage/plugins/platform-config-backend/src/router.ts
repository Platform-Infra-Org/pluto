import { HttpAuthService, LoggerService } from '@backstage/backend-plugin-api';
import express from 'express';
import Router from 'express-promise-router';
import { bearerFrom, ExternalVerifier } from './externalAuth';
import {
  coordinateCatalog,
  coordinateTree,
  resolveConfig,
  resolveNaming,
  validateCoordinates,
} from './resolve';
import { ConfigStore, Coordinates, LEVELS } from './store';

const FIELDS = [...LEVELS, 'project'] as const;

/** config-api's error shape: `{ detail }`, never Backstage's `{ error }`. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly detail: unknown) {
    super(typeof detail === 'string' ? detail : 'error');
  }
}

/** A catalog outage as config-api's 503 `{detail}`, not a bare 500. */
export const guardCatalog =
  (listProjects: () => Promise<string[]>, logger: LoggerService) =>
  async () => {
    try {
      return await listProjects();
    } catch (e) {
      logger.warn(`listing catalog groups failed: ${e}`);
      throw new HttpError(503, 'Catalog unavailable');
    }
  };

export async function createRouter(opts: {
  httpAuth: HttpAuthService;
  store: Pick<ConfigStore, 'loadNodes' | 'loadNaming'>;
  listProjects: () => Promise<string[]>;
  verifier?: ExternalVerifier;
  logger: LoggerService;
  /** Extra routes (the quota API), mounted behind the same auth. */
  quotas?: express.Router;
}): Promise<express.Router> {
  const { httpAuth, store, verifier, logger } = opts;
  const router = Router();

  /**
   * A pluto credential (user or service) always works. Failing that — and
   * only when AUTH_ENABLED — an external SSO token. Trying Backstage first
   * matters: a pluto user's token is a bearer JWT too, and the external
   * verifier would reject it.
   */
  /** Resolves to whether the caller came in on an external token. */
  const authenticate = async (req: express.Request): Promise<boolean> => {
    try {
      await httpAuth.credentials(req, { allow: ['user', 'service'] });
      return false;
    } catch {
      // fall through to the external token
    }
    const token = verifier && bearerFrom(req.header(verifier.headerName));
    if (!token) throw new HttpError(401, 'Not authenticated');
    const result = await verifier.verify(token);
    if (!result.ok) throw new HttpError(401, result.detail);
    return true;
  };

  const listProjects = guardCatalog(opts.listProjects, logger);

  const coordinatesOf = (req: express.Request): Coordinates =>
    Object.fromEntries(
      FIELDS.flatMap(f =>
        typeof req.query[f] === 'string' && req.query[f]
          ? [[f, req.query[f] as string]]
          : [],
      ),
    );

  const metadata = (c: Coordinates) =>
    Object.fromEntries(FIELDS.map(f => [f, c[f] ?? null]));

  const validated = async (req: express.Request, required: boolean) => {
    const c = coordinatesOf(req);
    const nodes = await store.loadNodes();
    const allowed = {
      ...coordinateCatalog(nodes),
      project: await listProjects(),
    };
    const issues = validateCoordinates(c, allowed, required);
    if (issues.length) throw new HttpError(422, issues);
    return { c, nodes };
  };

  router.use(async (req, res, next) => {
    res.locals.external = await authenticate(req);
    next();
  });

  if (opts.quotas) router.use(opts.quotas);

  router.get('/projects', async (_req, res) => {
    const projects = await listProjects();
    if (!projects.length) {
      throw new HttpError(404, 'The project inventory catalog is empty.');
    }
    res.json({ projects });
  });

  router.get('/coordinates', async (_req, res) => {
    const catalog = coordinateCatalog(await store.loadNodes());
    res.json({ ...catalog, projects: await listProjects() });
  });

  router.get('/coordinates/tree', async (_req, res) => {
    const coordinates = coordinateTree(await store.loadNodes());
    res.json({ coordinates, projects: await listProjects() });
  });

  router.get('/config', async (req, res) => {
    const { c, nodes } = await validated(req, true);
    const configurations = resolveConfig(nodes, c);
    if (!Object.keys(configurations).length) {
      throw new HttpError(404, 'No matching configuration metrics located.');
    }
    res.json({ metadata: metadata(c), configurations });
  });

  router.get('/naming', async (req, res) => {
    const { c } = await validated(req, false);
    const naming_parts = resolveNaming(await store.loadNaming(), c);
    if (!Object.keys(naming_parts).length) {
      throw new HttpError(404, 'Target translation guidelines missing.');
    }
    res.json({ metadata: metadata(c), naming_parts });
  });

  /** The admin view: every node with its own config. Pluto users only. */
  // Checked in the handler, not by comparing req.path: Express matches routes
  // case-insensitively and with a trailing slash, so `/NODES/` lands here too.
  router.get('/nodes', async (_req, res) => {
    if (res.locals.external) throw new HttpError(401, 'Not authenticated');
    res.json({
      nodes: await store.loadNodes(),
      naming: await store.loadNaming(),
    });
  });

  router.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (!(err instanceof HttpError)) {
        next(err);
        return;
      }
      if (err.status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
      res.status(err.status).json({ detail: err.detail });
    },
  );

  return router;
}
