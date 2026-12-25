import {
  HTTP_METHODS,
  composeRequest,
  type BodyMode,
  type AuthMode,
  type HttpMethod,
  type KeyValue,
  type RequestDef,
  type SendResult,
  type SendRequestPayload,
} from '@httpmotion/shared';

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_BODY_CHARS = 2_000_000;

export class ValidationError extends Error {}

/** Error de red o del destino al ejecutar una request ya validada. */
export class RequestError extends Error {}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new ValidationError('Se esperaba un objeto JSON.');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function readMethod(value: unknown): HttpMethod {
  const method = asString(value, 'GET').toUpperCase();
  const match = HTTP_METHODS.find((candidate) => candidate === method);
  if (!match) {
    throw new ValidationError(`Método HTTP no soportado: ${method}`);
  }
  return match;
}

function readKeyValues(value: unknown): KeyValue[] {
  if (!Array.isArray(value)) return [];

  return value.map((item) => {
    const record = asRecord(item);
    return {
      id: asString(record.id, crypto.randomUUID()),
      key: asString(record.key),
      value: asString(record.value),
      enabled: record.enabled !== false,
    };
  });
}

const BODY_MODES: readonly BodyMode[] = ['none', 'json', 'text', 'form'];
const AUTH_MODES: readonly AuthMode[] = ['none', 'bearer', 'basic'];

function readBody(value: unknown): RequestDef['body'] {
  const record = typeof value === 'object' && value !== null ? asRecord(value) : {};
  const mode = asString(record.mode, 'none') as BodyMode;
  return {
    mode: BODY_MODES.includes(mode) ? mode : 'none',
    raw: asString(record.raw),
  };
}

function readAuth(value: unknown): RequestDef['auth'] {
  const record = typeof value === 'object' && value !== null ? asRecord(value) : {};
  const mode = asString(record.mode, 'none') as AuthMode;
  return {
    mode: AUTH_MODES.includes(mode) ? mode : 'none',
    token: asString(record.token),
    username: asString(record.username),
    password: asString(record.password),
  };
}

/** Trust boundary: everything coming from the browser is rebuilt field by field. */
export function normalizeRequest(value: unknown): RequestDef {
  const record = asRecord(value);

  return {
    id: asString(record.id, crypto.randomUUID()),
    name: asString(record.name).trim().slice(0, 200) || 'Nueva request',
    method: readMethod(record.method),
    url: asString(record.url).trim(),
    params: readKeyValues(record.params),
    headers: readKeyValues(record.headers),
    body: readBody(record.body),
    auth: readAuth(record.auth),
  };
}

export function toSendPayload(request: RequestDef): SendRequestPayload {
  return {
    method: request.method,
    url: request.url,
    params: request.params,
    headers: request.headers,
    body: request.body,
    auth: request.auth,
  };
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return `La request superó el timeout de ${REQUEST_TIMEOUT_MS / 1000} segundos.`;
    }
    const cause = (error as { cause?: { code?: string; message?: string } }).cause;
    const detail = cause?.code ?? cause?.message ?? error.message;
    return detail && detail !== error.message ? `${error.message} (${detail})` : error.message;
  }
  return String(error);
}

export async function executeRequest(
  payload: SendRequestPayload,
  variables: readonly KeyValue[] = [],
): Promise<SendResult> {
  let composed: ReturnType<typeof composeRequest>;
  try {
    composed = composeRequest(payload, variables);
  } catch (error) {
    throw new ValidationError(error instanceof Error ? error.message : String(error));
  }
  const { url, headers, body } = composed;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const startedAt = performance.now();

  try {
    const response = await fetch(url, {
      method: payload.method,
      headers,
      body: body ?? null,
      redirect: 'follow',
      signal: controller.signal,
    });

    const text = await response.text();
    const timeMs = Math.round(performance.now() - startedAt);
    const truncated = text.length > MAX_BODY_CHARS;

    return {
      status: response.status,
      statusText: response.statusText,
      headers: Object.fromEntries(response.headers.entries()),
      body: truncated
        ? `${text.slice(0, MAX_BODY_CHARS)}\n\n… respuesta truncada (${text.length} caracteres)`
        : text,
      contentType: response.headers.get('content-type') ?? '',
      bodyBytes: Buffer.byteLength(text, 'utf8'),
      truncated,
      timeMs,
      finalUrl: response.url === '' ? url : response.url,
    };
  } catch (error) {
    throw new RequestError(describeError(error));
  } finally {
    clearTimeout(timeout);
  }
}
