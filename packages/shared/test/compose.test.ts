import { describe, expect, it } from 'vitest';

import {
  composeRequest,
  createKeyValuePair,
  toBase64,
  type SendRequestPayload,
} from '../src/index.js';

function payload(overrides: Partial<SendRequestPayload> = {}): SendRequestPayload {
  return {
    method: 'GET',
    url: 'localhost:4000/health',
    params: [],
    headers: [],
    body: { mode: 'none', raw: '' },
    auth: { mode: 'none', token: '', username: '', password: '' },
    ...overrides,
  };
}

describe('composeRequest', () => {
  it('defaults a missing scheme to http://', () => {
    expect(composeRequest(payload()).url).toBe('http://localhost:4000/health');
  });

  it('appends enabled params and ignores disabled ones', () => {
    const request = composeRequest(
      payload({
        params: [
          { ...createKeyValuePair('page', '2'), enabled: true },
          { ...createKeyValuePair('draft', 'true'), enabled: false },
        ],
      }),
    );

    expect(request.url).toBe('http://localhost:4000/health?page=2');
  });

  it('adds a Bearer token when auth mode is bearer', () => {
    const request = composeRequest(
      payload({ auth: { mode: 'bearer', token: ' token ', username: '', password: '' } }),
    );

    expect(request.headers.Authorization).toBe('Bearer token');
  });

  it('adds Basic auth with UTF-8 safe base64', () => {
    const request = composeRequest(
      payload({ auth: { mode: 'basic', token: '', username: 'leo', password: 'contraseña' } }),
    );

    expect(request.headers.Authorization).toBe(`Basic ${toBase64('leo:contraseña')}`);
  });

  it('sets the form content type and joins lines with &', () => {
    const request = composeRequest(
      payload({
        method: 'POST',
        url: 'http://localhost:4000/form',
        body: { mode: 'form', raw: 'name=Leo\nrole=dev' },
      }),
    );

    expect(request.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(request.body).toBe('name=Leo&role=dev');
  });

  it('does not send a body for GET', () => {
    const request = composeRequest(
      payload({ method: 'GET', body: { mode: 'json', raw: '{"ignored":true}' } }),
    );

    expect(request.body).toBeUndefined();
  });

  it('rejects an invalid URL', () => {
    expect(() => composeRequest(payload({ url: 'http://[invalid' }))).toThrow(/URL inválida/);
  });
});
