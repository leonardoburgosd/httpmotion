import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { requestDefSchema } from '@httpmotion/shared/schemas';

import { app } from '../src/app.js';
import { normalizeRequest } from '../src/proxy.js';

describe('GET /api/health', () => {
  it('returns the API status and data directory', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ok: true });
    expect(typeof response.body.dataDir).toBe('string');
  });
});

describe('normalizeRequest', () => {
  it('produces a value that satisfies the shared contract', () => {
    const normalized = normalizeRequest({
      name: '  Demo  ',
      method: 'post',
      url: '  localhost:4000/demo  ',
      params: [{ key: 'a', value: '1' }],
      headers: [],
      body: { mode: 'json', raw: '{}' },
      auth: { mode: 'bearer', token: 't' },
    });

    expect(normalized.name).toBe('Demo');
    expect(normalized.url).toBe('localhost:4000/demo');
    expect(() => requestDefSchema.parse(normalized)).not.toThrow();
  });

  it('falls back to safe defaults', () => {
    const normalized = normalizeRequest({});

    expect(normalized.method).toBe('GET');
    expect(normalized.body.mode).toBe('none');
    expect(normalized.auth.mode).toBe('none');
    expect(() => requestDefSchema.parse(normalized)).not.toThrow();
  });

  it('rejects an unsupported method', () => {
    expect(() => normalizeRequest({ method: 'TRACE' })).toThrow(/Método HTTP no soportado/);
  });
});
