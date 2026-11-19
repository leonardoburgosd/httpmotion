import { existsSync } from 'node:fs';
import path from 'node:path';

import express, { type Request, type RequestHandler, type Response } from 'express';

import {
  createId,
  type AiConfigInput,
  type Collection,
  type HistoryEntry,
  type Project,
} from '@httpmotion/shared';

import { publicAiConfig, saveAiConfig, testAiConnection } from './ai.js';
import { ValidationError, executeRequest, normalizeRequest, toSendPayload } from './proxy.js';
import { guessBaseUrl, scanEndpoints } from './endpoints.js';
import { assertProjectRoot, listDirectory, listRoots, summarizeProject } from './projects.js';
import { dataDir, packageRoot, readState, recordHistory, updateState } from './store.js';

const app = express();
const port = Number(process.env['HTTPMOTION_PORT'] ?? 4000);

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

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, dataDir });
});

app.get(
  '/api/state',
  route(async (_req, res) => {
    res.json(await readState());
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
    const target = String(req.query['path'] ?? '').trim();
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
      const result = await executeRequest(payload);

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
      if (!(error instanceof ValidationError)) throw error;

      const entry: HistoryEntry = {
        id: createId(),
        method: payload.method,
        url: payload.url,
        status: null,
        durationMs: null,
        at: new Date().toISOString(),
      };
      await recordHistory(entry).catch(() => undefined);

      res.json({ ok: false, error: error.message });
    }
  }),
);

// In production the API also serves the built web app.
const webDist = path.resolve(packageRoot, '..', 'web', 'dist');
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
  res.status(500).json({ error: 'Error interno del servidor.' });
});

app.listen(port, () => {
  console.log(`HttpMotion API escuchando en http://localhost:${port}`);
  console.log(`Datos guardados en ${dataDir}`);
});
