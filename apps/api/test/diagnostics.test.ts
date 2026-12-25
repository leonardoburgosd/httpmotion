import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const dataDir = await mkdtemp(path.join(os.tmpdir(), 'httpmotion-diagnostics-'));
const buildFile = path.join(dataDir, 'build-info.json');
process.env.HTTPMOTION_DATA_DIR = dataDir;
process.env.HTTPMOTION_BUILD_INFO = buildFile;

const failuresFile = path.join(dataDir, 'failures.json');
const corruptFile = path.join(dataDir, 'failures.corrupt.json');

async function freshApp() {
  vi.resetModules();
  const module = await import('../src/app.js');
  return module.app;
}

async function resetFiles() {
  await rm(failuresFile, { force: true });
  await rm(corruptFile, { force: true });
}

beforeAll(async () => {
  await writeFile(
    buildFile,
    JSON.stringify({ version: '0.7.0', commit: 'c0ffee1' }),
    'utf8',
  );
});

afterAll(async () => {
  delete process.env.HTTPMOTION_BUILD_INFO;
  await rm(dataDir, { recursive: true, force: true });
});

describe('Diagnóstico y reporte de fallos (API)', () => {
  it('[AC-001] registra un fallo no fatal y lo devuelve con los datos de compilación', async () => {
    await resetFiles();
    const app = await freshApp();

    const created = await request(app).post('/api/diagnostics').send({
      kind: 'renderer',
      fatal: false,
      message: 'Error al pintar la lista',
      stack: 'Error: Error al pintar la lista\n    at App (app.tsx:1:1)',
      context: 'ultima linea de log',
    });

    expect(created.status).toBe(201);
    expect(created.body.failure).toMatchObject({
      kind: 'renderer',
      fatal: false,
      message: 'Error al pintar la lista',
      count: 1,
    });
    expect(created.body.failure.id).toEqual(expect.any(String));
    expect(created.body.failure.sequence).toEqual(expect.any(Number));

    const diagnostics = await request(app).get('/api/diagnostics');
    expect(diagnostics.status).toBe(200);
    expect(diagnostics.body.failures).toHaveLength(1);
    expect(diagnostics.body.failures[0].message).toBe('Error al pintar la lista');
    expect(diagnostics.body.build).toMatchObject({ version: '0.7.0', commit: 'c0ffee1' });

    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toMatchObject({
      ok: true,
      version: '0.7.0',
      commit: 'c0ffee1',
      dataDir,
    });
  });

  it('[AC-008] guarda errores no capturados de la interfaz sin abrir ventanas', async () => {
    await resetFiles();
    const app = await freshApp();

    const response = await request(app).post('/api/diagnostics').send({
      kind: 'renderer',
      fatal: false,
      message: 'Uncaught TypeError',
    });

    expect(response.status).toBe(201);
    expect(response.body.failure.fatal).toBe(false);
    const list = await request(app).get('/api/diagnostics');
    expect(list.body.failures).toHaveLength(1);
  });

  it('[AC-009] conserva los fallos después de reiniciar el servicio', async () => {
    await resetFiles();
    const app = await freshApp();
    await request(app).post('/api/diagnostics').send({
      kind: 'api',
      fatal: false,
      message: 'Fallo persistente',
    });

    const restarted = await freshApp();
    const diagnostics = await request(restarted).get('/api/diagnostics');
    expect(diagnostics.body.failures).toHaveLength(1);
    expect(diagnostics.body.failures[0].message).toBe('Fallo persistente');
  });

  it('[AC-013] conserva solo los 20 fallos más recientes en orden', async () => {
    await resetFiles();
    const app = await freshApp();

    for (let index = 0; index < 25; index += 1) {
      const response = await request(app).post('/api/diagnostics').send({
        kind: 'api',
        fatal: false,
        message: `Fallo número ${index}`,
      });
      expect(response.status).toBe(201);
    }

    const diagnostics = await request(app).get('/api/diagnostics');
    expect(diagnostics.body.failures).toHaveLength(20);
    expect(diagnostics.body.failures[0].message).toBe('Fallo número 24');
    expect(diagnostics.body.failures.at(-1).message).toBe('Fallo número 5');
    expect(
      diagnostics.body.failures.some(
        (failure: { message: string }) => failure.message === 'Fallo número 0',
      ),
    ).toBe(false);

    const stored = JSON.parse(await readFile(failuresFile, 'utf8')) as {
      failures: { message: string }[];
    };
    expect(stored.failures).toHaveLength(20);
  });

  it('[AC-017] agrupa fallos repetidos en una sola entrada con contador', async () => {
    await resetFiles();
    const app = await freshApp();

    for (let index = 0; index < 5; index += 1) {
      await request(app).post('/api/diagnostics').send({
        kind: 'renderer',
        fatal: false,
        message: 'Mismo error',
        stack: 'stack',
      });
    }

    const diagnostics = await request(app).get('/api/diagnostics');
    expect(diagnostics.body.failures).toHaveLength(1);
    expect(diagnostics.body.failures[0].count).toBe(5);
    expect(diagnostics.body.failures[0].lastAt >= diagnostics.body.failures[0].at).toBe(true);
  });

  it('[AC-014] borra los fallos guardados', async () => {
    await resetFiles();
    const app = await freshApp();
    await request(app).post('/api/diagnostics').send({
      kind: 'api',
      fatal: false,
      message: 'Para borrar',
    });

    const deleted = await request(app).delete('/api/diagnostics');
    expect(deleted.status).toBe(204);

    const diagnostics = await request(app).get('/api/diagnostics');
    expect(diagnostics.body.failures).toEqual([]);
    const stored = JSON.parse(await readFile(failuresFile, 'utf8')) as { failures: unknown[] };
    expect(stored.failures).toEqual([]);
  });

  it('[AC-010] redacta credenciales antes de guardar la traza', async () => {
    await resetFiles();
    const app = await freshApp();
    await request(app).post('/api/diagnostics').send({
      kind: 'renderer',
      fatal: false,
      message: 'Fallo con Authorization: Bearer abc123',
      stack: 'apiKey=valor\nclave sk-live-123',
    });

    const stored = await readFile(failuresFile, 'utf8');
    expect(stored).not.toContain('abc123');
    expect(stored).not.toContain('sk-live-123');
    expect(stored).not.toContain('valor');
    expect(stored).toContain('[oculto]');
  });

  it('valida el cuerpo del fallo con mensajes en español', async () => {
    await resetFiles();
    const app = await freshApp();

    const missingMessage = await request(app)
      .post('/api/diagnostics')
      .send({ kind: 'renderer', fatal: false });
    expect(missingMessage.status).toBe(400);
    expect(missingMessage.body.error).toEqual(expect.any(String));

    const badKind = await request(app)
      .post('/api/diagnostics')
      .send({ kind: 'otro', fatal: false, message: 'x' });
    expect(badKind.status).toBe(400);
    expect(badKind.body.error).toEqual(expect.any(String));
  });

  it('[AC-009] tolera un archivo de fallos corrupto y lo aparta', async () => {
    await resetFiles();
    await writeFile(failuresFile, '{ esto no es JSON', 'utf8');
    const app = await freshApp();

    const diagnostics = await request(app).get('/api/diagnostics');
    expect(diagnostics.status).toBe(200);
    expect(diagnostics.body.failures).toEqual([]);
    await expect(stat(corruptFile)).resolves.toBeTruthy();
  });

  it('[AC-018] un envío fallido no guarda cuerpos ni respuestas en el reporte', async () => {
    await resetFiles();
    const app = await freshApp();
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('Sin puerto');
    const url = `http://127.0.0.1:${address.port}`;
    await new Promise<void>((resolve) => server.close(() => resolve()));

    const response = await request(app)
      .post('/api/proxy')
      .send({
        method: 'POST',
        url,
        params: [],
        headers: [],
        body: { mode: 'json', raw: '{"password":"secreto"}' },
        auth: { mode: 'none', token: '', username: '', password: '' },
      });

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(false);
    const diagnostics = await request(app).get('/api/diagnostics');
    expect(diagnostics.body.failures).toEqual([]);
    const raw = await readFile(failuresFile, 'utf8').catch(() => '');
    expect(raw).not.toContain('secreto');
  });
});
