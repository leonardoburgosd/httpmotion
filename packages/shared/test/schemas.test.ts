import { describe, expect, it } from 'vitest';

import {
  HTTP_METHODS,
  createEmptyRequest,
} from '../src/index.js';
import { requestDefSchema, sendRequestPayloadSchema } from '../src/schemas.js';

function validRequest() {
  return {
    id: 'req-1',
    name: 'Listar usuarios',
    method: 'GET' as const,
    url: 'http://localhost:4000/api/users',
    params: [{ id: 'p1', key: 'page', value: '1', enabled: true }],
    headers: [{ id: 'h1', key: 'Accept', value: 'application/json', enabled: true }],
    body: { mode: 'none' as const, raw: '' },
    auth: { mode: 'bearer' as const, token: 'secret', username: '', password: '' },
  };
}

describe('requestDefSchema', () => {
  it('accepts a complete request', () => {
    expect(requestDefSchema.parse(validRequest())).toEqual(validRequest());
  });

  it('rejects an unsupported HTTP method', () => {
    expect(() => requestDefSchema.parse({ ...validRequest(), method: 'TRACE' })).toThrow();
  });

  it('rejects a non-boolean enabled flag', () => {
    const request = validRequest();
    const [first] = request.params;
    if (first === undefined) throw new Error('El fixture debe tener un parámetro.');
    request.params[0] = { ...first, enabled: 'yes' as unknown as boolean };
    expect(() => requestDefSchema.parse(request)).toThrow();
  });

  it('keeps the HTTP method list aligned with the shared constant', () => {
    expect(HTTP_METHODS).toEqual([
      'GET',
      'POST',
      'PUT',
      'PATCH',
      'DELETE',
      'HEAD',
      'OPTIONS',
    ]);
  });
});

describe('sendRequestPayloadSchema', () => {
  it('accepts a payload without id or name', () => {
    const { id: _id, name: _name, ...payload } = createEmptyRequest();
    expect(sendRequestPayloadSchema.parse(payload)).toEqual(payload);
  });
});
