/**
 * Shared model for HttpMotion.
 *
 * These types are used by both the web client and the local proxy server so that
 * a request is described exactly once and executed the same way everywhere.
 */

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export const HTTP_METHODS: readonly HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

export interface KeyValue {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export type BodyMode = 'none' | 'json' | 'text' | 'form';

export interface RequestBody {
  mode: BodyMode;
  /** Raw text typed by the user. For "form" mode each line is a `key=value` pair. */
  raw: string;
}

export type AuthMode = 'none' | 'bearer' | 'basic';

export interface RequestAuth {
  mode: AuthMode;
  token: string;
  username: string;
  password: string;
}

export interface RequestDef {
  id: string;
  name: string;
  method: HttpMethod;
  url: string;
  params: KeyValue[];
  headers: KeyValue[];
  body: RequestBody;
  auth: RequestAuth;
}

export interface Collection {
  id: string;
  name: string;
  requests: RequestDef[];
}

export interface HistoryEntry {
  id: string;
  method: HttpMethod;
  url: string;
  status: number | null;
  durationMs: number | null;
  at: string;
}

/** Payload the client sends to `POST /api/proxy`. */
export type SendRequestPayload = Omit<RequestDef, 'id' | 'name'>;

export interface SendResult {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  contentType: string;
  bodyBytes: number;
  truncated: boolean;
  timeMs: number;
  finalUrl: string;
}

export type SendResponse = { ok: true; result: SendResult } | { ok: false; error: string };

export interface AppState {
  collections: Collection[];
  history: HistoryEntry[];
}

export const HISTORY_LIMIT = 50;

export function createId(): string {
  return globalThis.crypto.randomUUID();
}

export function createKeyValuePair(key = '', value = ''): KeyValue {
  return { id: createId(), key, value, enabled: true };
}

export function createEmptyRequest(overrides: Partial<RequestDef> = {}): RequestDef {
  return {
    id: createId(),
    name: 'Nueva request',
    method: 'GET',
    url: '',
    params: [createKeyValuePair()],
    headers: [createKeyValuePair()],
    body: { mode: 'none', raw: '' },
    auth: { mode: 'none', token: '', username: '', password: '' },
    ...overrides,
  };
}

export function isHttpMethod(value: string): value is HttpMethod {
  return (HTTP_METHODS as readonly string[]).includes(value.toUpperCase());
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** UTF-8 safe base64, so Basic auth works with non-ASCII credentials. */
export function toBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let output = '';

  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = bytes[index + 1] ?? 0;
    const third = bytes[index + 2] ?? 0;
    const chunk = (first << 16) | (second << 8) | third;

    output += BASE64_ALPHABET[(chunk >> 18) & 63];
    output += BASE64_ALPHABET[(chunk >> 12) & 63];
    output += index + 1 < bytes.length ? BASE64_ALPHABET[(chunk >> 6) & 63] : '=';
    output += index + 2 < bytes.length ? BASE64_ALPHABET[chunk & 63] : '=';
  }

  return output;
}

export interface ComposedRequest {
  url: string;
  headers: Record<string, string>;
  body: string | undefined;
}

const METHODS_WITHOUT_BODY: readonly HttpMethod[] = ['GET', 'HEAD'];

/**
 * Turns the editor state into an actual HTTP request.
 * Missing schemes default to `http://` so `localhost:4000/health` just works.
 */
export function composeRequest(request: SendRequestPayload): ComposedRequest {
  const rawUrl = request.url.trim();
  if (rawUrl === '') {
    throw new Error('La URL de la request está vacía.');
  }

  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(rawUrl) ? rawUrl : `http://${rawUrl}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error(`URL inválida: ${rawUrl}`);
  }

  for (const param of request.params) {
    if (!param.enabled || param.key.trim() === '') continue;
    url.searchParams.append(param.key.trim(), param.value);
  }

  const headers: Record<string, string> = {};
  for (const header of request.headers) {
    if (!header.enabled || header.key.trim() === '') continue;
    headers[header.key.trim()] = header.value;
  }

  const hasHeader = (name: string) =>
    Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase());

  if (request.auth.mode === 'bearer' && request.auth.token !== '' && !hasHeader('authorization')) {
    headers['Authorization'] = `Bearer ${request.auth.token.trim()}`;
  }
  if (request.auth.mode === 'basic' && !hasHeader('authorization')) {
    headers['Authorization'] = `Basic ${toBase64(
      `${request.auth.username}:${request.auth.password}`,
    )}`;
  }

  const body = METHODS_WITHOUT_BODY.includes(request.method)
    ? undefined
    : buildBody(request.body, headers, hasHeader);

  return { url: url.toString(), headers, body };
}

function buildBody(
  body: RequestBody,
  headers: Record<string, string>,
  hasHeader: (name: string) => boolean,
): string | undefined {
  if (body.mode === 'none') return undefined;

  if (body.mode === 'form') {
    const encoded = body.raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '')
      .join('&');
    if (!hasHeader('content-type')) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    return encoded;
  }

  if (!hasHeader('content-type')) {
    headers['Content-Type'] = body.mode === 'json' ? 'application/json' : 'text/plain';
  }

  return body.raw;
}

/** Pretty prints JSON when possible, otherwise returns the text unchanged. */
export function prettyPrintBody(body: string, contentType = ''): string {
  const trimmed = body.trim();
  if (trimmed === '') return '';

  const looksJson =
    trimmed.startsWith('{') || trimmed.startsWith('[') || contentType.includes('json');
  if (!looksJson) return body;

  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return body;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Builds a human readable name for a request that has not been named yet. */
export function suggestRequestName(method: HttpMethod, url: string): string {
  const trimmed = url.trim();
  if (trimmed === '') return `Nueva request`;

  try {
    const parsed = new URL(/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`);
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    return `${method} ${parsed.host}${path}`;
  } catch {
    return `${method} ${trimmed}`;
  }
}
