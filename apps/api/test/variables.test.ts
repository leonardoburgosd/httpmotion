import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

interface ReceivedRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

const dataDir = await mkdtemp(path.join(os.tmpdir(), 'httpmotion-variables-'));
process.env.HTTPMOTION_DATA_DIR = dataDir;

const storeFile = path.join(dataDir, 'store.json');
const received: ReceivedRequest[] = [];
let serverUrl = '';
const server = createServer((req: IncomingMessage, res: ServerResponse) => {
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    received.push({
      method: req.method ?? 'GET',
      url: req.url ?? '/',
      headers: req.headers,
      body,
    });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, method: req.method, url: req.url, body }));
  });
});

async function freshApp() {
  vi.resetModules();
  const module = await import('../src/app.js');
  return module.app;
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    method: 'GET',
    url: `${serverUrl}/echo`,
    params: [],
    headers: [],
    body: { mode: 'none', raw: '' },
    auth: { mode: 'none', token: '', username: '', password: '' },
    ...overrides,
  };
}

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Sin puerto');
  serverUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(dataDir, { recursive: true, force: true });
});

describe('Variables en requests (API)', () => {
  it('[AC-012] migra un store sin variables', async () => {
    const legacy = {
      collections: [
        {
          id: 'c1',
          name: 'Demo',
          requests: [
            {
              id: 'r1',
              name: 'Listar',
              method: 'GET',
              url: 'http://localhost:4000/users',
              params: [],
              headers: [],
              body: { mode: 'none', raw: '' },
              auth: { mode: 'none', token: '', username: '', password: '' },
            },
          ],
        },
      ],
      history: [
        {
          id: 'h1',
          method: 'GET',
          url: 'http://localhost:4000/users',
          status: 200,
          durationMs: 10,
          at: '2026-12-20T00:00:00.000Z',
        },
      ],
      projects: [
        {
          id: 'p1',
          name: 'Demo',
          rootPath: '/tmp/demo',
          createdAt: '2026-12-20T00:00:00.000Z',
          baseUrl: 'http://localhost:4000',
        },
      ],
    };
    await writeFile(storeFile, JSON.stringify(legacy), 'utf8');
    const app = await freshApp();

    const response = await request(app).get('/api/state');

    expect(response.status).toBe(200);
    expect(response.body.variables).toEqual([]);
    expect(response.body.collections).toHaveLength(1);
    expect(response.body.collections[0].requests[0].name).toBe('Listar');
    expect(response.body.history).toHaveLength(1);
    expect(response.body.projects).toHaveLength(1);
  });

  it('[AC-014] recorta los espacios de la clave al guardar', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();

    const response = await request(app)
      .put('/api/variables')
      .send({ variables: [{ key: '  baseUrl  ', value: ' http://localhost:4010 ', enabled: true }] });

    expect(response.status).toBe(200);
    expect(response.body.variables[0]).toMatchObject({
      key: 'baseUrl',
      value: ' http://localhost:4010 ',
      enabled: true,
    });
  });

  it('[AC-013] rechaza claves duplicadas sin guardar nada', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();

    const response = await request(app)
      .put('/api/variables')
      .send({
        variables: [
          { key: 'token', value: 'uno', enabled: true },
          { key: ' token ', value: 'dos', enabled: true },
        ],
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toContain('token');
    const state = await request(app).get('/api/state');
    expect(state.body.variables).toEqual([]);
  });

  it('[AC-001] resuelve la URL con una variable', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();
    await request(app)
      .put('/api/variables')
      .send({ variables: [{ key: 'baseUrl', value: serverUrl, enabled: true }] });

    const before = received.length;
    const response = await request(app)
      .post('/api/proxy')
      .send(payload({ url: '{{baseUrl}}/echo' }));

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(received.length).toBe(before + 1);
    expect(received.at(-1)).toMatchObject({ method: 'GET', url: '/echo' });
  });

  it('[AC-002] resuelve auth Bearer y Basic', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();
    await request(app)
      .put('/api/variables')
      .send({
        variables: [
          { key: 'token', value: 'abc123', enabled: true },
          { key: 'user', value: 'leo', enabled: true },
          { key: 'password', value: 'secreto', enabled: true },
        ],
      });

    await request(app)
      .post('/api/proxy')
      .send(payload({ auth: { mode: 'bearer', token: '{{token}}', username: '', password: '' } }));
    expect(received.at(-1)?.headers.authorization).toBe('Bearer abc123');

    await request(app)
      .post('/api/proxy')
      .send(
        payload({
          auth: { mode: 'basic', token: '', username: '{{user}}', password: '{{password}}' },
        }),
      );
    expect(received.at(-1)?.headers.authorization).toBe(
      `Basic ${Buffer.from('leo:secreto').toString('base64')}`,
    );
  });

  it('[AC-003] resuelve params, headers y body', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();
    await request(app)
      .put('/api/variables')
      .send({ variables: [{ key: 'userId', value: '42', enabled: true }] });

    await request(app)
      .post('/api/proxy')
      .send(
        payload({
          method: 'POST',
          params: [{ id: 'p1', key: 'id', value: '{{userId}}', enabled: true }],
          headers: [{ id: 'h1', key: 'X-User', value: '{{userId}}', enabled: true }],
          body: { mode: 'json', raw: '{"id":"{{userId}}"}' },
        }),
      );

    const last = received.at(-1);
    expect(last?.url).toBe('/echo?id=42');
    expect(last?.headers['x-user']).toBe('42');
    expect(last?.body).toBe('{"id":"42"}');
  });

  it('[AC-005] usa el valor actualizado al reenviar una request guardada', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();
    const collection = await request(app).post('/api/collections').send({ name: 'Demo' });
    const saved = await request(app)
      .post(`/api/collections/${collection.body.id}/requests`)
      .send({
        name: 'Echo',
        method: 'GET',
        url: '{{baseUrl}}/echo',
        params: [],
        headers: [],
        body: { mode: 'none', raw: '' },
        auth: { mode: 'none', token: '', username: '', password: '' },
      });

    await request(app)
      .put('/api/variables')
      .send({ variables: [{ key: 'baseUrl', value: serverUrl, enabled: true }] });
    const first = await request(app).post('/api/proxy').send(saved.body);
    expect(first.status).toBe(200);
    expect(first.body.result.finalUrl).toBe(`${serverUrl}/echo`);

    const secondServer = createServer((req: IncomingMessage, res: ServerResponse) => {
      res.setHeader('Content-Type', 'text/plain');
      res.end(`segundo ${req.url}`);
    });
    await new Promise<void>((resolve) => secondServer.listen(0, '127.0.0.1', resolve));
    const address = secondServer.address();
    if (address === null || typeof address === 'string') throw new Error('Sin puerto');
    const secondUrl = `http://127.0.0.1:${address.port}`;

    try {
      await request(app)
        .put('/api/variables')
        .send({ variables: [{ key: 'baseUrl', value: secondUrl, enabled: true }] });
      const second = await request(app).post('/api/proxy').send(saved.body);
      expect(second.status).toBe(200);
      expect(second.body.result.finalUrl).toBe(`${secondUrl}/echo`);
      expect(second.body.result.body).toBe('segundo /echo');
    } finally {
      await new Promise<void>((resolve) => secondServer.close(() => resolve()));
    }
  });

  it('[AC-006] envia literal lo que no es una referencia', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();

    const response = await request(app)
      .post('/api/proxy')
      .send(
        payload({
          method: 'POST',
          body: { mode: 'text', raw: '{{baseUrl {{1abc}}' },
        }),
      );

    expect(response.status).toBe(200);
    expect(received.at(-1)?.body).toBe('{{baseUrl {{1abc}}');
  });

  it('[AC-007] no expande referencias anidadas', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();
    await request(app)
      .put('/api/variables')
      .send({
        variables: [
          { key: 'a', value: '{{b}}', enabled: true },
          { key: 'b', value: 'hola', enabled: true },
        ],
      });

    const response = await request(app)
      .post('/api/proxy')
      .send(payload({ method: 'POST', body: { mode: 'text', raw: '{{a}}' } }));

    expect(response.status).toBe(200);
    expect(received.at(-1)?.body).toBe('{{b}}');
  });

  it('[AC-008] bloquea el envio si falta la variable sin contactar al destino', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();
    const before = received.length;

    const response = await request(app)
      .post('/api/proxy')
      .send(payload({ url: '{{apiHost}}/echo' }));

    expect(response.status).toBe(400);
    expect(response.body.ok).toBe(false);
    expect(response.body.error).toContain('apiHost');
    expect(received.length).toBe(before);
  });

  it('[AC-009] nombra ambas variables inexistentes en un solo mensaje', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();

    const response = await request(app)
      .post('/api/proxy')
      .send(payload({ url: '{{host}}/users/{{userId}}' }));

    expect(response.status).toBe(400);
    expect(response.body.error).toContain('host');
    expect(response.body.error).toContain('userId');
  });

  it('[AC-010] una variable deshabilitada bloquea el envio', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();
    await request(app)
      .put('/api/variables')
      .send({ variables: [{ key: 'apiHost', value: serverUrl, enabled: false }] });
    const before = received.length;

    const response = await request(app)
      .post('/api/proxy')
      .send(payload({ url: '{{apiHost}}/echo' }));

    expect(response.status).toBe(400);
    expect(response.body.error).toContain('apiHost');
    expect(response.body.error).toContain('deshabilitada');
    expect(received.length).toBe(before);
  });

  it('[AC-011] persiste las variables entre reinicios', async () => {
    await writeFile(storeFile, JSON.stringify({ collections: [], history: [], projects: [] }), 'utf8');
    const app = await freshApp();
    const saved = await request(app)
      .put('/api/variables')
      .send({
        variables: [
          { id: 'v1', key: 'baseUrl', value: serverUrl, enabled: true },
          { id: 'v2', key: 'token', value: 'abc', enabled: false },
        ],
      });
    expect(saved.status).toBe(200);

    const stored = JSON.parse(await readFile(storeFile, 'utf8')) as {
      variables: { key: string; value: string; enabled: boolean }[];
    };
    expect(stored.variables).toMatchObject([
      { key: 'baseUrl', value: serverUrl, enabled: true },
      { key: 'token', value: 'abc', enabled: false },
    ]);

    const restarted = await freshApp();
    const state = await request(restarted).get('/api/state');
    expect(state.body.variables).toMatchObject([
      { key: 'baseUrl', value: serverUrl, enabled: true },
      { key: 'token', value: 'abc', enabled: false },
    ]);
  });
});
