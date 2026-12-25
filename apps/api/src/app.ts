import { existsSync } from 'node:fs';
import path from 'node:path';

import express, { type Request, type RequestHandler, type Response } from 'express';

import {
  createId,
  normalizeVariables,
  type AiConfigInput,
  type Collection,
  type HistoryEntry,
  type Project,
} from '@httpmotion/shared';
import { failureInputSchema, variablesPayloadSchema } from '@httpmotion/shared/schemas';

import { publicAiConfig, saveAiConfig, testAiConnection } from './ai.js';
import {
  RequestError,
  ValidationError,
  executeRequest,
  normalizeRequest,
  toSendPayload,
} from './proxy.js';
import { guessBaseUrl, scanEndpoints } from './endpoints.js';
import { clearFailures, readBuildInfo, readFailures, recordFailure } from './failures.js';
import { assertProjectRoot, listDirectory, listRoots, summarizeProject } from './projects.js';
import { dataDir, packageRoot, readState, recordHistory, updateState } from './store.js';

export const app = express();

app.use(express.json({ limit: '8mb' }));

/** Express 5 forwards rejected promises, but this keeps the intent explicit. */
function route(handler: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    handler(req, res).catch(next);
  };
}

function findCollection(collections: Collection[], collectionId: string): Collection {
  const collection = collections.find((item) => item.id === collectionId);
  if (!collection) throw new ValidationError('Colección no encontrada.');
  return collection;
}

function findProject(projects: Project[], projectId: string): Project {
  const project = projects.find((item) => item.id === projectId);
  if (!project) throw new ValidationError('Proyecto no encontrado.');
  return project;
}

/** Express 5 types route params as `string | string[]`; ids are always simple strings. */
function param(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

app.get(
  '/api/health',
  route(async (_req, res) => {
    const build = await readBuildInfo();
    res.json({ ok: true, dataDir, version: build.version, commit: build.commit });
  }),
);

app.get(
  '/api/state',
  route(async (_req, res) => {
    res.json(await readState());
  }),
);

app.put(
  '/api/variables',
  route(async (req, res) => {
    const parsed = variablesPayloadSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError('Las variables no son válidas.');

    const normalized = normalizeVariables(parsed.data.variables);
    if (!normalized.ok) throw new ValidationError(normalized.error);

    await updateState((state) => {
      state.variables = normalized.variables;
    });

    res.json({ variables: normalized.variables });
  }),
);

app.get(
  '/api/diagnostics',
  route(async (_req, res) => {
    const [failures, build] = await Promise.all([readFailures(), readBuildInfo()]);
    res.json({ failures, build });
  }),
);

app.post(
  '/api/diagnostics',
  route(async (req, res) => {
    const parsed = failureInputSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError('El fallo no es válido.');

    const result = await recordFailure(parsed.data);
    res.status(201).json({
      failure: result.failure,
      ...(result.warning ? { warning: result.warning } : {}),
    });
  }),
);

app.delete(
  '/api/diagnostics',
  route(async (_req, res) => {
    await clearFailures();
    res.status(204).end();
  }),
);

app.post(
  '/api/collections',
  route(async (req, res) => {
    const name = String((req.body as { name?: unknown }).name ?? '').trim() || 'Nueva colección';

    const collection = await updateState((state) => {
      const created: Collection = { id: createId(), name: name.slice(0, 120), requests: [] };
      state.collections.push(created);
      return created;
    });

    res.status(201).json(collection);
  }),
);

app.patch(
  '/api/collections/:collectionId',
  route(async (req, res) => {
    const name = String((req.body as { name?: unknown }).name ?? '').trim();
    if (name === '') throw new ValidationError('El nombre de la colección no puede estar vacío.');

    const collection = await updateState((state) => {
      const found = findCollection(state.collections, param(req, 'collectionId'));
      found.name = name.slice(0, 120);
      return found;
    });

    res.json(collection);
  }),
);

app.delete(
  '/api/collections/:collectionId',
  route(async (req, res) => {
    await updateState((state) => {
      const index = state.collections.findIndex(
        (item) => item.id === param(req, 'collectionId'),
      );
      if (index === -1) throw new ValidationError('Colección no encontrada.');
      state.collections.splice(index, 1);
    });

    res.status(204).end();
  }),
);

app.post(
  '/api/collections/:collectionId/requests',
  route(async (req, res) => {
    const request = normalizeRequest({ ...(req.body as object), id: createId() });

    const saved = await updateState((state) => {
      const collection = findCollection(state.collections, param(req, 'collectionId'));
      collection.requests.push(request);
      return request;
    });

    res.status(201).json(saved);
  }),
);

app.put(
  '/api/collections/:collectionId/requests/:requestId',
  route(async (req, res) => {
    const update = normalizeRequest(req.body);

    const saved = await updateState((state) => {
      const collection = findCollection(state.collections, param(req, 'collectionId'));
      const index = collection.requests.findIndex(
        (item) => item.id === param(req, 'requestId'),
      );
      if (index === -1) throw new ValidationError('Request no encontrada.');

      const request = { ...update, id: param(req, 'requestId') || update.id };
      collection.requests[index] = request;
      return request;
    });

    res.json(saved);
  }),
);

app.delete(
  '/api/collections/:collectionId/requests/:requestId',
  route(async (req, res) => {
    await updateState((state) => {
      const collection = findCollection(state.collections, param(req, 'collectionId'));
      const index = collection.requests.findIndex(
        (item) => item.id === param(req, 'requestId'),
      );
      if (index === -1) throw new ValidationError('Request no encontrada.');
      collection.requests.splice(index, 1);
    });

    res.status(204).end();
  }),
);

app.delete(
  '/api/history',
  route(async (_req, res) => {
    await updateState((state) => {
      state.history = [];
    });
    res.status(204).end();
  }),
);

app.get('/api/fs/roots', (_req, res) => {
  res.json(listRoots());
});

app.get(
  '/api/fs',
  route(async (req, res) => {
    const target = String(req.query.path ?? '').trim();
    if (target === '') throw new ValidationError('Indica una carpeta para explorar.');
    res.json(await listDirectory(target));
  }),
);

app.get(
  '/api/projects',
  route(async (_req, res) => {
    const state = await readState();
    res.json(await Promise.all(state.projects.map(summarizeProject)));
  }),
);

app.post(
  '/api/projects',
  route(async (req, res) => {
    const body = req.body as { rootPath?: unknown; name?: unknown };
    const requested = String(body.rootPath ?? '').trim();
    if (requested === '') throw new ValidationError('Selecciona una carpeta para crear el proyecto.');

    const rootPath = await assertProjectRoot(requested);
    const requestedName = String(body.name ?? '').trim();
    const baseUrl = await guessBaseUrl(rootPath);

    const project = await updateState((state) => {
      const existing = state.projects.find((item) => item.rootPath === rootPath);
      if (existing) {
        throw new ValidationError(`Esa carpeta ya está en Proyectos como «${existing.name}».`);
      }

      const created: Project = {
        id: createId(),
        name: (requestedName || path.basename(rootPath) || rootPath).slice(0, 120),
        rootPath,
        createdAt: new Date().toISOString(),
        baseUrl,
      };
      state.projects.push(created);
      return created;
    });

    res.status(201).json(await summarizeProject(project));
  }),
);

app.patch(
  '/api/projects/:projectId',
  route(async (req, res) => {
    const body = req.body as { name?: unknown; baseUrl?: unknown };

    const project = await updateState((state) => {
      const found = findProject(state.projects, param(req, 'projectId'));

      if (body.name !== undefined) {
        const name = String(body.name).trim();
        if (name === '') throw new ValidationError('El nombre del proyecto no puede estar vacío.');
        found.name = name.slice(0, 120);
      }

      if (body.baseUrl !== undefined) {
        const baseUrl = String(body.baseUrl).trim().replace(/\/+$/, '');
        if (baseUrl !== '' && !/^https?:\/\/[^\s]+$/i.test(baseUrl)) {
          throw new ValidationError('La URL base debe empezar por http:// o https://');
        }
        found.baseUrl = baseUrl;
      }

      return found;
    });

    res.json(await summarizeProject(project));
  }),
);

app.delete(
  '/api/projects/:projectId',
  route(async (req, res) => {
    await updateState((state) => {
      const index = state.projects.findIndex((item) => item.id === param(req, 'projectId'));
      if (index === -1) throw new ValidationError('Proyecto no encontrado.');
      state.projects.splice(index, 1);
    });

    res.status(204).end();
  }),
);

app.get(
  '/api/projects/:projectId/endpoints',
  route(async (req, res) => {
    const state = await readState();
    const project = findProject(state.projects, param(req, 'projectId'));
    res.json(await scanEndpoints(project.rootPath));
  }),
);

app.get(
  '/api/ai/config',
  route(async (_req, res) => {
    res.json(await publicAiConfig());
  }),
);

app.put(
  '/api/ai/config',
  route(async (req, res) => {
    res.json(await saveAiConfig((req.body ?? {}) as Partial<AiConfigInput>));
  }),
);

app.post(
  '/api/ai/test',
  route(async (_req, res) => {
    res.json(await testAiConnection());
  }),
);

app.post(
  '/api/proxy',
  route(async (req, res) => {
    const request = normalizeRequest(req.body);
    const payload = toSendPayload(request);

    try {
      const state = await readState();
      const result = await executeRequest(payload, state.variables);

      const entry: HistoryEntry = {
        id: createId(),
        method: payload.method,
        url: result.finalUrl,
        status: result.status,
        durationMs: result.timeMs,
        at: new Date().toISOString(),
      };
      await recordHistory(entry).catch(() => undefined);

      res.json({ ok: true, result });
    } catch (error) {
      if (!(error instanceof ValidationError) && !(error instanceof RequestError)) throw error;

      const entry: HistoryEntry = {
        id: createId(),
        method: payload.method,
        url: payload.url,
        status: null,
        durationMs: null,
        at: new Date().toISOString(),
      };
      await recordHistory(entry).catch(() => undefined);

      if (error instanceof ValidationError) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }

      res.json({ ok: false, error: error.message });
    }
  }),
);

// In production the API also serves the built web app. The desktop app points
// HTTPMOTION_WEB_DIR at its own copy of the Vite build.
const webDist = process.env.HTTPMOTION_WEB_DIR
  ? path.resolve(process.env.HTTPMOTION_WEB_DIR)
  : path.resolve(packageRoot, '..', 'web', 'dist');
const indexHtml = path.join(webDist, 'index.html');

if (existsSync(indexHtml)) {
  app.use(express.static(webDist));
}

app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) {
    next();
    return;
  }

  if (existsSync(indexHtml)) {
    res.sendFile(indexHtml);
    return;
  }

  res
    .status(404)
    .type('text/plain')
    .send('La web no está compilada. Ejecuta "rush build" o usa el dev server de apps/web (puerto 5173).');
});

app.use((error: unknown, _req: Request, res: Response, _next: unknown) => {
  if (error instanceof ValidationError) {
    res.status(400).json({ error: error.message });
    return;
  }

  if (error instanceof SyntaxError) {
    res.status(400).json({ error: 'El cuerpo de la petición no es JSON válido.' });
    return;
  }

  console.error(error);
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  void recordFailure({
    kind: 'api',
    fatal: false,
    message,
    ...(stack !== undefined ? { stack } : {}),
  }).catch(() => undefined);
  res.status(500).json({ error: 'Error interno del servidor.' });
});
