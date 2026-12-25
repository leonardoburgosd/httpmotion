import { describe, expect, it } from 'vitest';

import {
  VARIABLE_LIMITS,
  composeRequest,
  createKeyValuePair,
  missingVariablesMessage,
  normalizeVariables,
  resolveVariables,
  toBase64,
  type KeyValue,
  type SendRequestPayload,
} from '../src/index.js';

function variable(key: string, value: string, enabled = true): KeyValue {
  return { ...createKeyValuePair(key, value), enabled };
}

function payload(overrides: Partial<SendRequestPayload> = {}): SendRequestPayload {
  return {
    method: 'POST',
    url: 'http://localhost:4000/echo',
    params: [],
    headers: [],
    body: { mode: 'none', raw: '' },
    auth: { mode: 'none', token: '', username: '', password: '' },
    ...overrides,
  };
}

describe('resolveVariables', () => {
  it('[AC-001] resuelve la URL con una variable', () => {
    const result = resolveVariables('{{baseUrl}}/echo', [
      variable('baseUrl', 'http://127.0.0.1:4010'),
    ]);
    expect(result).toEqual({ text: 'http://127.0.0.1:4010/echo', missing: [] });
  });

  it('[AC-002] resuelve token y credenciales Basic', () => {
    const variables = [
      variable('token', 'abc123'),
      variable('user', 'leo'),
      variable('password', 'secreto'),
    ];
    expect(resolveVariables('{{token}}', variables).text).toBe('abc123');
    expect(resolveVariables('{{user}}:{{password}}', variables).text).toBe('leo:secreto');
  });

  it('[AC-003] resuelve params, headers y body', () => {
    const variables = [variable('userId', '42')];
    const request = composeRequest(
      payload({
        url: 'http://localhost:4000/users/{{userId}}',
        params: [{ ...createKeyValuePair('id', '{{userId}}'), enabled: true }],
        headers: [{ ...createKeyValuePair('X-User', '{{userId}}'), enabled: true }],
        body: { mode: 'json', raw: '{"id":"{{userId}}"}' },
      }),
      variables,
    );

    expect(request.url).toBe('http://localhost:4000/users/42?id=42');
    expect(request.headers['X-User']).toBe('42');
    expect(request.body).toBe('{"id":"42"}');
  });

  it('[AC-004] inserta el valor literal sin recodificar', () => {
    const variables = [
      variable('baseUrl', 'https://api.test'),
      variable('authHeader', 'Bearer a b'),
    ];
    const request = composeRequest(
      payload({
        url: '{{baseUrl}}/echo',
        headers: [{ ...createKeyValuePair('Authorization', '{{authHeader}}'), enabled: true }],
      }),
      variables,
    );

    expect(request.url).toBe('https://api.test/echo');
    expect(request.headers.Authorization).toBe('Bearer a b');
  });

  it('[AC-006] envia literal lo que no es una referencia', () => {
    const result = resolveVariables('{{baseUrl y {{1abc}} y {{a b}} y {{ }}', [
      variable('baseUrl', 'http://localhost'),
    ]);
    expect(result.text).toBe('{{baseUrl y {{1abc}} y {{a b}} y {{ }}');
    expect(result.missing).toEqual([]);
  });

  it('[AC-007] no expande referencias anidadas', () => {
    const variables = [variable('a', '{{b}}'), variable('b', 'hola')];
    expect(resolveVariables('{{a}}', variables)).toEqual({ text: '{{b}}', missing: [] });
  });

  it('[AC-008] bloquea el envio si falta la variable', () => {
    const variables = [variable('baseUrl', 'http://localhost:4000')];
    expect(() =>
      composeRequest(payload({ url: '{{apiHost}}/echo' }), variables),
    ).toThrow('La variable "apiHost" no está definida o está deshabilitada.');
  });

  it('[AC-009] nombra todas las variables inexistentes en un mensaje', () => {
    expect(() =>
      composeRequest(payload({ url: '{{host}}/users/{{userId}}', body: { mode: 'json', raw: '{{bodyVar}}' } })),
    ).toThrow(/"host"[\s\S]*"userId"[\s\S]*"bodyVar"/);
    expect(missingVariablesMessage(['host', 'userId'])).toBe(
      'Las variables "host", "userId" no están definidas o están deshabilitadas.',
    );
  });

  it('[AC-010] una variable deshabilitada no resuelve', () => {
    const variables = [variable('apiHost', 'http://localhost:4000', false)];
    expect(() => composeRequest(payload({ url: '{{apiHost}}/echo' }), variables)).toThrow(
      'La variable "apiHost" no está definida o está deshabilitada.',
    );
  });

  it('resuelve auth Bearer y Basic y valor vacio', () => {
    const bearer = composeRequest(
      payload({ auth: { mode: 'bearer', token: '{{token}}', username: '', password: '' } }),
      [variable('token', 'abc123')],
    );
    expect(bearer.headers.Authorization).toBe('Bearer abc123');

    const basic = composeRequest(
      payload({
        auth: { mode: 'basic', token: '', username: '{{user}}', password: '{{password}}' },
      }),
      [variable('user', 'leo'), variable('password', 'secreto')],
    );
    expect(basic.headers.Authorization).toBe(`Basic ${toBase64('leo:secreto')}`);

    expect(resolveVariables('x{{empty}}y', [variable('empty', '')]).text).toBe('xy');
  });

  it('es sensible a mayusculas y admite espacios alrededor del nombre', () => {
    const variables = [variable('baseUrl', 'uno'), variable('BaseUrl', 'dos')];
    expect(resolveVariables('{{ baseUrl }} {{BaseUrl}}', variables).text).toBe('uno dos');
  });

  it('resuelve el body en todos los modos', () => {
    const variables = [variable('value', 'x')];
    expect(
      composeRequest(
        payload({ body: { mode: 'text', raw: 'hola {{value}}' } }),
        variables,
      ).body,
    ).toBe('hola x');
    expect(
      composeRequest(
        payload({ body: { mode: 'form', raw: 'a={{value}}' } }),
        variables,
      ).body,
    ).toBe('a=x');
  });

  it('no sustituye referencias en el nombre de la request', () => {
    const request = composeRequest(
      { ...payload({ url: 'http://localhost:4000' }), name: '{{noExiste}}' } as SendRequestPayload,
      [],
    );
    expect(request.url).toBe('http://localhost:4000/');
  });
});

describe('normalizeVariables', () => {
  it('[AC-011] conserva nombre, valor y estado habilitado', () => {
    const normalized = normalizeVariables([
      { id: 'v1', key: 'baseUrl', value: 'http://localhost:4000', enabled: true },
      { id: 'v2', key: 'token', value: 'abc', enabled: false },
    ]);
    expect(normalized).toEqual({
      ok: true,
      variables: [
        { id: 'v1', key: 'baseUrl', value: 'http://localhost:4000', enabled: true },
        { id: 'v2', key: 'token', value: 'abc', enabled: false },
      ],
    });
  });

  it('[AC-012] acepta una lista ausente o invalida como error controlado', () => {
    expect(normalizeVariables(undefined)).toEqual({
      ok: false,
      error: 'Las variables deben ser una lista.',
    });
    expect(normalizeVariables([{ key: '', value: 'x', enabled: true }]).ok).toBe(false);
    expect(normalizeVariables([{ key: 'ok', value: 1, enabled: true }]).ok).toBe(false);
  });

  it('[AC-013] rechaza claves duplicadas habilitadas', () => {
    const result = normalizeVariables([
      { key: 'token', value: 'uno', enabled: true },
      { key: ' token ', value: 'dos', enabled: true },
    ]);
    expect(result).toEqual({ ok: false, error: 'La variable "token" está duplicada.' });
  });

  it('permite la misma clave si una esta deshabilitada', () => {
    const result = normalizeVariables([
      { key: 'token', value: 'uno', enabled: true },
      { key: 'token', value: 'dos', enabled: false },
    ]);
    expect(result.ok).toBe(true);
  });

  it('[AC-014] recorta los espacios de la clave y no toca el valor', () => {
    const result = normalizeVariables([
      { id: 'v1', key: '  baseUrl  ', value: '  http://localhost  ', enabled: true },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.variables[0]?.key).toBe('baseUrl');
      expect(result.variables[0]?.value).toBe('  http://localhost  ');
    }
  });

  it('aplica los limites de variables, clave y valor', () => {
    const tooMany = Array.from({ length: VARIABLE_LIMITS.maxVariables + 1 }, (_, index) => ({
      key: `v${index}`,
      value: 'x',
      enabled: true,
    }));
    expect(normalizeVariables(tooMany).ok).toBe(false);
    expect(
      normalizeVariables([
        { key: 'k'.repeat(VARIABLE_LIMITS.maxKeyLength + 1), value: 'x', enabled: true },
      ]).ok,
    ).toBe(false);
    expect(
      normalizeVariables([
        { key: 'k', value: 'x'.repeat(VARIABLE_LIMITS.maxValueLength + 1), enabled: true },
      ]).ok,
    ).toBe(false);
  });
});
