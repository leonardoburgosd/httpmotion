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

/** A folder on the local machine that the app treats as a project. */
export interface Project {
  id: string;
  name: string;
  rootPath: string;
  createdAt: string;
  /** Prefijo con el que se arman las URLs de los endpoints, p. ej. http://localhost:5000. */
  baseUrl: string;
}

/** An HTTP endpoint found in the project sources or in a `.http` file. */
export interface SourceEndpoint {
  /** Path relative to the project root. */
  file: string;
  /** 1-based line where the route was found (`0` when unknown). */
  line: number;
  method: HttpMethod;
  /** Route as written in the code, e.g. `/api/users/{id}` or `http://host/path`. */
  path: string;
  name: string;
  framework: string;
  headers?: KeyValue[];
  body?: RequestBody;
}

export type ProjectKind = 'frontend' | 'backend' | 'fullstack' | 'unknown';

/** What HttpMotion found while sniffing the project folder. */
export interface ProjectStack {
  kind: ProjectKind;
  languages: string[];
  technologies: string[];
  /** Marker files the detection relied on, e.g. `package.json`. */
  signals: string[];
}

export function projectKindLabel(kind: ProjectKind): string {
  switch (kind) {
    case 'frontend':
      return 'Frontend';
    case 'backend':
      return 'Backend';
    case 'fullstack':
      return 'Frontend + Backend';
    default:
      return 'Sin detectar';
  }
}

export interface ProjectSummary extends Project {
  fileCount: number;
  requestCount: number;
  stack: ProjectStack;
}

export interface DirectoryEntry {
  name: string;
  path: string;
}

export interface DirectoryListing {
  path: string;
  parent: string | null;
  directories: DirectoryEntry[];
}

export type AiProviderId = 'claude' | 'openai' | 'omniroute';

export interface AiProvider {
  id: AiProviderId;
  label: string;
  description: string;
  defaultBaseUrl: string;
  defaultModel: string;
  docsUrl: string;
}

/** Providers HttpMotion can talk to; all calls happen server-side. */
export const AI_PROVIDERS: readonly AiProvider[] = [
  {
    id: 'claude',
    label: 'Claude',
    description: 'API de Anthropic, formato Messages.',
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-sonnet-4-5',
    docsUrl: 'https://docs.anthropic.com/en/api/getting-started',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    description: 'API de OpenAI, Chat Completions.',
    defaultBaseUrl: 'https://api.openai.com',
    defaultModel: 'gpt-5',
    docsUrl: 'https://platform.openai.com/docs/api-reference/chat',
  },
  {
    id: 'omniroute',
    label: 'OmniRoute',
    description: 'Gateway autoalojado compatible con OpenAI (modelo auto).',
    defaultBaseUrl: 'http://localhost:20128',
    defaultModel: 'auto',
    docsUrl: 'https://omniroute.online/',
  },
];

/** The browser only sees whether a key is stored, never the key itself. */
export interface AiConfig {
  provider: AiProviderId;
  model: string;
  baseUrl: string;
  hasKey: boolean;
  updatedAt: string | null;
}

export interface AiConfigInput {
  provider: AiProviderId;
  model?: string;
  baseUrl?: string;
  /** Empty or omitted keeps the stored key. */
  apiKey?: string;
  /** Removes the stored key. */
  clearKey?: boolean;
}

export interface AiTestResult {
  provider: AiProviderId;
  model: string;
  latencyMs: number;
  reply: string;
}

export interface ParsedRequest {
  name: string;
  method: HttpMethod;
  url: string;
  headers: KeyValue[];
  body: RequestBody;
}

export interface AppState {
  collections: Collection[];
  history: HistoryEntry[];
  projects: Project[];
  variables: KeyValue[];
}

/** Estado de la ventana principal que el escritorio informa a la web. */
export interface DesktopWindowState {
  maximized: boolean;
  fullscreen: boolean;
  focused: boolean;
}

/** API acotada que la web usa para pedir acciones de ventana en Electron. */
export interface DesktopBridge {
  minimize(): void;
  toggleMaximize(): void;
  close(): void;
  isMaximized(): Promise<boolean>;
  onWindowStateChange(callback: (state: DesktopWindowState) => void): () => void;
  openExternal?(url: string): Promise<boolean>;
}

/** Información de compilación de la app instalada (build-info.json). */
export interface BuildInfo {
  version: string;
  commit: string;
  builtAt?: string;
}

export type FailureKind = 'startup' | 'main' | 'renderer' | 'api';

export interface AppFailure {
  id: string;
  sequence: number;
  at: string;
  kind: FailureKind;
  fatal: boolean;
  message: string;
  stack?: string;
  context?: string;
  count: number;
  lastAt: string;
}

export interface FailureInput {
  kind: FailureKind;
  fatal: boolean;
  message: string;
  stack?: string;
  context?: string;
}

export interface ReportDraft {
  description: string;
  contact: string;
  includeTrace: boolean;
  failureId: string | null;
}

export interface ReportPayload {
  title: string;
  labels: string[];
  body: string;
  url: string;
  truncated: boolean;
}

export interface DiagnosticsSnapshot {
  failures: AppFailure[];
  build: BuildInfo;
}

export interface ReportContext {
  failures: AppFailure[];
  build: BuildInfo;
  platform: string;
  initialFailureId: string | null;
  autoOpen: boolean;
  warning?: string;
}

export interface ReportBridge {
  getContext(): Promise<ReportContext>;
  openExternal(url: string): Promise<boolean>;
  copyText(text: string): Promise<boolean>;
  clearFailures(): Promise<ReportContext>;
  discard(): void;
}

export const REPORT_REPOSITORY = 'leonardoburgosd/httpmotion';

export const REPORT_LIMITS = {
  minDescription: 10,
  maxDescription: 4_000,
  maxContact: 200,
  maxMessage: 1_000,
  maxStack: 20_000,
  maxStackLines: 40,
  maxLogLines: 50,
  maxBody: 7_000,
  maxFailures: 20,
  maxEntryBytes: 20_000,
  maxTotalBytes: 200_000,
  repeatWindowMs: 2 * 60 * 1000,
} as const;

export const TRUNCATED_TRACE_MARKER = '… (traza recortada)';

const SENSITIVE_KEY =
  '(?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|client[_-]?secret|token|password|passwd|pwd|secret|authorization|x-api-key)';

/** Replaces recognizable credentials and secrets with `[oculto]`. */
export function redactSecrets(text: string): string {
  if (typeof text !== 'string' || text === '') return text;
  let output = text;

  output = output.replace(
    /(\bauthorization\s*[:=]\s*)([^\r\n]+)/gi,
    (_match, prefix: string) => `${prefix}[oculto]`,
  );
  output = output.replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [oculto]');
  output = output.replace(/\b(Basic)\s+[A-Za-z0-9+/=]{4,}/gi, '$1 [oculto]');
  output = output.replace(
    new RegExp(
      `(["']?${SENSITIVE_KEY}["']?\\s*[:=]\\s*)(?!\\[oculto\\])(["']?)([^\\s"',;}\\]\\r\\n]+)(\\2)`,
      'gi',
    ),
    (_match, prefix: string, quote: string) => `${prefix}${quote}[oculto]${quote}`,
  );
  output = output.replace(/\bsk-[A-Za-z0-9_-]{3,}\b/gi, '[oculto]');
  output = output.replace(/\bsk_(?:live|test)_[A-Za-z0-9_-]+\b/gi, '[oculto]');
  output = output.replace(/\bgh[pousr]_[A-Za-z0-9]{8,}\b/g, '[oculto]');
  output = output.replace(/\bxox[baprs]-[A-Za-z0-9-]{6,}\b/g, '[oculto]');
  output = output.replace(/\bAKIA[0-9A-Z]{12,}\b/g, '[oculto]');

  return output;
}

/** Keeps the first `maxLines` lines and marks the text when it was cut. */
export function truncateTrace(text: string, maxLines: number): string {
  if (typeof text !== 'string' || text === '') return text ?? '';
  const lines = text.split(/\r?\n/);
  const limit = Math.max(0, Math.floor(maxLines));
  if (lines.length <= limit) return text;
  if (limit === 0) return TRUNCATED_TRACE_MARKER;
  const kept = lines.slice(0, limit - 1);
  return [...kept, TRUNCATED_TRACE_MARKER].join('\n');
}

function keepLastLines(text: string, maxLines: number): { text: string; truncated: boolean } {
  if (typeof text !== 'string' || text === '') return { text: text ?? '', truncated: false };
  const lines = text.split(/\r?\n/);
  const limit = Math.max(0, Math.floor(maxLines));
  if (lines.length <= limit) return { text, truncated: false };
  if (limit === 0) return { text: TRUNCATED_TRACE_MARKER, truncated: true };
  return {
    text: [TRUNCATED_TRACE_MARKER, ...lines.slice(-(limit - 1))].join('\n'),
    truncated: true,
  };
}

function neutralizeUserText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*/g, '\\*\\*')
    .replace(/__/g, '\\_\\_')
    .replace(/`/g, '\\`')
    .replace(/^(\s*)([#>-])/gm, '$1\\$2');
}

function safeFailure(failure: AppFailure): AppFailure {
  return {
    ...failure,
    message: truncateText(redactSecrets(failure.message), REPORT_LIMITS.maxMessage),
    stack:
      failure.stack === undefined
        ? undefined
        : truncateText(
            truncateTrace(redactSecrets(failure.stack), REPORT_LIMITS.maxStackLines),
            REPORT_LIMITS.maxStack,
          ),
    context:
      failure.context === undefined
        ? undefined
        : keepLastLines(redactSecrets(failure.context), REPORT_LIMITS.maxLogLines).text,
  };
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 1) return text.slice(0, Math.max(0, maxChars));
  return `${text.slice(0, maxChars - 1)}…`;
}

function failureSignature(failure: Pick<AppFailure, 'kind' | 'fatal' | 'message' | 'stack' | 'context'>): string {
  return JSON.stringify([
    failure.kind,
    failure.fatal,
    failure.message,
    failure.stack ?? '',
    failure.context ?? '',
  ]);
}

/** Adds a failure, grouping identical ones repeated within two minutes and keeping the last 20. */
export function mergeFailure(
  failures: readonly AppFailure[],
  input: FailureInput,
  now: number = Date.now(),
): { failures: AppFailure[]; failure: AppFailure } {
  const at = new Date(now).toISOString();
  const sanitized = safeFailure({
    id: createId(),
    sequence: 0,
    at,
    kind: input.kind,
    fatal: input.fatal,
    message: input.message,
    ...(input.stack !== undefined ? { stack: input.stack } : {}),
    ...(input.context !== undefined ? { context: input.context } : {}),
    count: 1,
    lastAt: at,
  });

  const maxSequence = failures.reduce((max, item) => Math.max(max, item.sequence), 0);
  const signature = failureSignature(sanitized);
  const existing = failures.find(
    (item) =>
      failureSignature(item) === signature &&
      now - Date.parse(item.lastAt) <= REPORT_LIMITS.repeatWindowMs,
  );

  let nextFailure: AppFailure;
  let rest: AppFailure[];
  if (existing) {
    nextFailure = {
      ...existing,
      sequence: maxSequence + 1,
      count: existing.count + 1,
      lastAt: at,
    };
    rest = failures.filter((item) => item.id !== existing.id);
  } else {
    nextFailure = { ...sanitized, sequence: maxSequence + 1 };
    rest = [...failures];
  }

  const next = [nextFailure, ...rest]
    .sort((left, right) => right.sequence - left.sequence)
    .slice(0, REPORT_LIMITS.maxFailures);

  return { failures: next, failure: nextFailure };
}

/** Composes the exact GitHub issue form payload shown in the preview. */
export function buildReport(
  draft: ReportDraft,
  failures: readonly AppFailure[],
  buildInfo: BuildInfo,
  platform: string,
): ReportPayload {
  const rawDescription = draft.description.trim();
  const rawContact = draft.contact.trim();
  const failure =
    (draft.failureId ? failures.find((item) => item.id === draft.failureId) : undefined) ??
    failures[0] ??
    null;

  let truncated = false;
  const description = neutralizeUserText(truncateText(rawDescription, REPORT_LIMITS.maxDescription));
  if (rawDescription.length > REPORT_LIMITS.maxDescription) truncated = true;
  const contact = neutralizeUserText(truncateText(rawContact, REPORT_LIMITS.maxContact));
  if (rawContact.length > REPORT_LIMITS.maxContact) truncated = true;

  const titleSource = redactSecrets(failure?.message ?? rawDescription)
    .replace(/\s+/g, ' ')
    .trim();
  const title = `[Reporte] ${truncateText(titleSource, 80) || 'Sin descripción'}`;
  const labels = ['bug'];

  const sections: string[] = [
    '### Qué pasó',
    '',
    description,
    '',
    '### Contacto',
    '',
    contact || 'No indicado',
  ];

  const finish = (body: string): ReportPayload => {
    let finalBody = body;
    if (finalBody.length > REPORT_LIMITS.maxBody) {
      truncated = true;
      finalBody = finalBody.slice(0, REPORT_LIMITS.maxBody);
    }
    return {
      title,
      labels,
      body: finalBody,
      url: issueUrl(title, labels, finalBody),
      truncated,
    };
  };

  if (!draft.includeTrace) return finish(sections.join('\n'));

  const details: string[] = [
    '### Detalles técnicos',
    '',
    '| Campo | Valor |',
    '| ----- | ----- |',
    `| Versión | ${neutralizeUserText(buildInfo.version || 'desconocido')} |`,
    `| Commit | ${neutralizeUserText(buildInfo.commit || 'desconocido')} |`,
    `| Sistema | ${neutralizeUserText(platform || 'desconocido')} |`,
    `| Origen | ${failure?.kind ?? 'desconocido'} |`,
    `| Cuándo | ${failure?.lastAt ?? failure?.at ?? 'desconocido'} |`,
  ];
  if (failure?.message) {
    details.push(
      '',
      '**Mensaje**',
      '',
      neutralizeUserText(
        truncateText(redactSecrets(failure.message), REPORT_LIMITS.maxMessage),
      ),
    );
  }

  let stack = '';
  let logs = '';
  if (failure?.stack) {
    const redacted = redactSecrets(failure.stack);
    const cut = truncateTrace(redacted, REPORT_LIMITS.maxStackLines);
    if (cut !== redacted || redacted.includes(TRUNCATED_TRACE_MARKER)) truncated = true;
    stack = truncateText(cut, REPORT_LIMITS.maxStack);
    if (stack.length < cut.length) truncated = true;
  }
  if (failure?.context) {
    const redacted = redactSecrets(failure.context);
    const cut = keepLastLines(redacted, REPORT_LIMITS.maxLogLines);
    if (cut.truncated || redacted.includes(TRUNCATED_TRACE_MARKER)) truncated = true;
    logs = cut.text;
  }

  const assemble = (currentStack: string, currentLogs: string): string => {
    const parts = [...sections, '', ...details];
    if (currentStack !== '') {
      parts.push('', `**Stack**\n\n\`\`\`text\n${currentStack}\n\`\`\``);
    }
    if (currentLogs !== '') {
      parts.push('', `**Últimas líneas de log**\n\n\`\`\`text\n${currentLogs}\n\`\`\``);
    }
    return parts.join('\n');
  };

  let body = assemble(stack, logs);
  while (body.length > REPORT_LIMITS.maxBody && (logs !== '' || stack !== '')) {
    truncated = true;
    if (logs !== '' && logs !== TRUNCATED_TRACE_MARKER) {
      const lines = logs.split('\n');
      if (lines.length > 1) {
        logs =
          lines[0] === TRUNCATED_TRACE_MARKER
            ? [TRUNCATED_TRACE_MARKER, ...lines.slice(2)].join('\n')
            : [TRUNCATED_TRACE_MARKER, ...lines.slice(1)].join('\n');
      } else {
        logs = '';
      }
    } else if (stack !== '' && stack !== TRUNCATED_TRACE_MARKER) {
      const lines = stack.split('\n');
      if (lines.length > 1) {
        stack =
          lines.at(-1) === TRUNCATED_TRACE_MARKER
            ? [...lines.slice(0, -2), TRUNCATED_TRACE_MARKER].join('\n')
            : [...lines.slice(0, -1), TRUNCATED_TRACE_MARKER].join('\n');
      } else {
        stack = '';
      }
    } else {
      break;
    }
    body = assemble(stack, logs);
  }

  return finish(body);
}

function issueUrl(title: string, labels: readonly string[], body: string): string {
  return `https://github.com/${REPORT_REPOSITORY}/issues/new?title=${encodeURIComponent(title)}&labels=${encodeURIComponent(labels.join(','))}&body=${encodeURIComponent(body)}`;
}

export interface UpdateFile {
  path: string;
  sha256: string;
  size: number;
}

export interface UpdateManifest {
  schema: 1;
  commit: string;
  version: string;
  publishedAt: string;
  notes: string;
  files: UpdateFile[];
}

export type UpdatePhase =
  | 'checking'
  | 'idle'
  | 'available'
  | 'downloading'
  | 'applying'
  | 'installed'
  | 'error';

export interface UpdateState {
  phase: UpdatePhase;
  available: { commit: string; version: string; notes: string } | null;
  progress: { done: number; total: number } | null;
  error: string | null;
}

/** API acotada que la web usa para gestionar actualizaciones en Electron. */
export interface UpdateBridge {
  getState(): Promise<UpdateState>;
  check(): Promise<UpdateState>;
  install(): Promise<{ ok: boolean; error?: string }>;
  onStateChange(callback: (state: UpdateState) => void): () => void;
}

export const UPDATE_REPOSITORY_BASE = 'https://raw.githubusercontent.com/leonardoburgosd/httpmotion/';

export const UPDATE_LIMITS = {
  maxFiles: 400,
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 20 * 1024 * 1024,
  maxNotes: 200,
} as const;

const UPDATE_ALLOWED_FILES: readonly string[] = [
  'main.cjs',
  'preload.cjs',
  'api.cjs',
  'build-info.json',
];

const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;

/** Solo se aceptan URLs HTTPS del repositorio oficial, en `main` o en un commit fijado. */
export function validUpdateUrl(url: string): boolean {
  if (typeof url !== 'string' || /\s/.test(url)) return false;
  if (!url.startsWith(UPDATE_REPOSITORY_BASE)) return false;
  const rest = url.slice(UPDATE_REPOSITORY_BASE.length);
  if (rest.startsWith('main/')) return true;
  return /^[0-9a-f]{40}\//.test(rest);
}

/** Rutas que el actualizador puede reemplazar o borrar dentro de la carpeta de la app. */
export function isAllowedUpdatePath(path: string): boolean {
  if (typeof path !== 'string' || path === '') return false;
  if (path.includes('\0') || path.includes('\\') || path.includes('..')) return false;
  if (path.startsWith('/')) return false;
  if (UPDATE_ALLOWED_FILES.includes(path)) return true;
  if (!path.startsWith('web/')) return false;
  const rest = path.slice(4);
  if (rest === '') return false;
  const segments = rest.split('/');
  return segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Valida un manifiesto de actualización campo a campo; devuelve null si no es válido. */
export function parseUpdateManifest(value: unknown): UpdateManifest | null {
  if (!isRecord(value)) return null;
  if (value.schema !== 1) return null;
  if (typeof value.commit !== 'string' || !COMMIT_PATTERN.test(value.commit)) return null;
  if (typeof value.version !== 'string' || !VERSION_PATTERN.test(value.version)) return null;
  if (typeof value.publishedAt !== 'string' || Number.isNaN(new Date(value.publishedAt).getTime())) {
    return null;
  }
  if (typeof value.notes !== 'string' || value.notes.length > UPDATE_LIMITS.maxNotes) return null;
  if (!Array.isArray(value.files)) return null;
  if (value.files.length < 1 || value.files.length > UPDATE_LIMITS.maxFiles) return null;

  const files: UpdateFile[] = [];
  const seen = new Set<string>();
  let totalBytes = 0;

  for (const entry of value.files as unknown[]) {
    if (!isRecord(entry)) return null;
    const filePath = entry.path;
    const sha256 = entry.sha256;
    const size = entry.size;

    if (typeof filePath !== 'string' || !isAllowedUpdatePath(filePath) || seen.has(filePath)) {
      return null;
    }
    if (typeof sha256 !== 'string' || !SHA256_PATTERN.test(sha256)) return null;
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 0) return null;
    if (size > UPDATE_LIMITS.maxFileBytes) return null;
    totalBytes += size;
    if (totalBytes > UPDATE_LIMITS.maxTotalBytes) return null;

    seen.add(filePath);
    files.push({ path: filePath, sha256, size });
  }

  return {
    schema: 1,
    commit: value.commit,
    version: value.version,
    publishedAt: value.publishedAt,
    notes: value.notes,
    files,
  };
}

/** Devuelve solo los archivos que faltan localmente o cuyo hash no coincide. */
export function diffUpdateFiles(
  manifest: UpdateManifest,
  localHashes: Record<string, string | null>,
): UpdateFile[] {
  return manifest.files.filter((file) => localHashes[file.path] !== file.sha256);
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

export const VARIABLE_LIMITS = {
  maxVariables: 100,
  maxKeyLength: 120,
  maxValueLength: 4_000,
} as const;

export interface VariableResolution {
  text: string;
  missing: string[];
}

export interface VariableNormalizationOk {
  ok: true;
  variables: KeyValue[];
}

export interface VariableNormalizationError {
  ok: false;
  error: string;
}

export type VariableNormalization = VariableNormalizationOk | VariableNormalizationError;

const VARIABLE_REFERENCE_SOURCE = /\{\{\s*([A-Za-z_][A-Za-z0-9_.-]{0,63})\s*\}\}/g;

/**
 * Replaces `{{name}}` references in a single pass using the enabled variables.
 * Invalid references (unclosed, spaces, leading digit) stay as literal text.
 */
export function resolveVariables(
  text: string,
  variables: readonly KeyValue[],
): VariableResolution {
  const enabled = new Map<string, string>();
  for (const variable of variables) {
    if (variable.enabled) enabled.set(variable.key, variable.value);
  }

  const missing: string[] = [];
  const missingSet = new Set<string>();
  const pattern = new RegExp(VARIABLE_REFERENCE_SOURCE.source, 'g');
  const resolved = text.replace(pattern, (match, rawName: string) => {
    const name = rawName.trim();
    if (enabled.has(name)) return enabled.get(name) ?? '';
    if (!missingSet.has(name)) {
      missingSet.add(name);
      missing.push(name);
    }
    return match;
  });

  return { text: resolved, missing };
}

export function missingVariablesMessage(missing: readonly string[]): string {
  if (missing.length === 1) {
    return `La variable "${missing[0]}" no está definida o está deshabilitada.`;
  }
  const names = missing.map((name) => `"${name}"`).join(', ');
  return `Las variables ${names} no están definidas o están deshabilitadas.`;
}

/** Validates and normalizes the variables list received by `PUT /api/variables`. */
export function normalizeVariables(value: unknown): VariableNormalization {
  if (!Array.isArray(value)) {
    return { ok: false, error: 'Las variables deben ser una lista.' };
  }
  if (value.length > VARIABLE_LIMITS.maxVariables) {
    return {
      ok: false,
      error: `No se pueden guardar más de ${VARIABLE_LIMITS.maxVariables} variables.`,
    };
  }

  const variables: KeyValue[] = [];
  const enabledKeys = new Set<string>();

  for (const item of value) {
    if (!isRecord(item)) {
      return { ok: false, error: 'Una de las variables no es válida.' };
    }
    if (typeof item.key !== 'string' || typeof item.value !== 'string') {
      return { ok: false, error: 'Una de las variables no es válida.' };
    }
    if (typeof item.enabled !== 'boolean') {
      return { ok: false, error: 'Una de las variables no es válida.' };
    }

    const key = item.key.trim();
    if (key === '') {
      return { ok: false, error: 'La clave de la variable no puede estar vacía.' };
    }
    if (key.length > VARIABLE_LIMITS.maxKeyLength) {
      return {
        ok: false,
        error: `La clave de la variable no puede superar ${VARIABLE_LIMITS.maxKeyLength} caracteres.`,
      };
    }
    if (item.value.length > VARIABLE_LIMITS.maxValueLength) {
      return {
        ok: false,
        error: `El valor de la variable no puede superar ${VARIABLE_LIMITS.maxValueLength} caracteres.`,
      };
    }
    if (item.enabled) {
      if (enabledKeys.has(key)) {
        return { ok: false, error: `La variable "${key}" está duplicada.` };
      }
      enabledKeys.add(key);
    }

    variables.push({
      id: typeof item.id === 'string' && item.id !== '' ? item.id : createId(),
      key,
      value: item.value,
      enabled: item.enabled,
    });
  }

  return { ok: true, variables };
}

class VariableResolver {
  readonly missing: string[] = [];
  private readonly missingSet = new Set<string>();
  private readonly enabled = new Map<string, string>();

  constructor(variables: readonly KeyValue[]) {
    for (const variable of variables) {
      if (variable.enabled) this.enabled.set(variable.key, variable.value);
    }
  }

  resolve(text: string): string {
    const pattern = new RegExp(VARIABLE_REFERENCE_SOURCE.source, 'g');
    return text.replace(pattern, (match, rawName: string) => {
      const name = rawName.trim();
      if (this.enabled.has(name)) return this.enabled.get(name) ?? '';
      if (!this.missingSet.has(name)) {
        this.missingSet.add(name);
        this.missing.push(name);
      }
      return match;
    });
  }
}

const METHODS_WITHOUT_BODY: readonly HttpMethod[] = ['GET', 'HEAD'];

/**
 * Turns the editor state into an actual HTTP request.
 * Missing schemes default to `http://` so `localhost:4000/health` just works.
 */
export function composeRequest(
  request: SendRequestPayload,
  variables: readonly KeyValue[] = [],
): ComposedRequest {
  const resolver = new VariableResolver(variables);

  const resolvedUrl = resolver.resolve(request.url.trim());
  const resolvedParams = request.params.map((param) => ({
    ...param,
    key: resolver.resolve(param.key),
    value: resolver.resolve(param.value),
  }));
  const resolvedHeaders = request.headers.map((header) => ({
    ...header,
    key: resolver.resolve(header.key),
    value: resolver.resolve(header.value),
  }));
  const resolvedBody: RequestBody = {
    mode: request.body.mode,
    raw: request.body.mode === 'none' ? request.body.raw : resolver.resolve(request.body.raw),
  };
  const resolvedAuth: RequestAuth = {
    mode: request.auth.mode,
    token:
      request.auth.mode === 'bearer' ? resolver.resolve(request.auth.token) : request.auth.token,
    username:
      request.auth.mode === 'basic'
        ? resolver.resolve(request.auth.username)
        : request.auth.username,
    password:
      request.auth.mode === 'basic'
        ? resolver.resolve(request.auth.password)
        : request.auth.password,
  };

  if (resolver.missing.length > 0) {
    throw new Error(missingVariablesMessage(resolver.missing));
  }

  if (resolvedUrl === '') {
    throw new Error('La URL de la request está vacía.');
  }

  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(resolvedUrl)
    ? resolvedUrl
    : `http://${resolvedUrl}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error(`URL inválida: ${resolvedUrl}`);
  }

  for (const param of resolvedParams) {
    if (!param.enabled || param.key.trim() === '') continue;
    url.searchParams.append(param.key.trim(), param.value);
  }

  const headers: Record<string, string> = {};
  for (const header of resolvedHeaders) {
    if (!header.enabled || header.key.trim() === '') continue;
    headers[header.key.trim()] = header.value;
  }

  const hasHeader = (name: string) =>
    Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase());

  if (resolvedAuth.mode === 'bearer' && resolvedAuth.token !== '' && !hasHeader('authorization')) {
    headers.Authorization = `Bearer ${resolvedAuth.token.trim()}`;
  }
  if (resolvedAuth.mode === 'basic' && !hasHeader('authorization')) {
    headers.Authorization = `Basic ${toBase64(
      `${resolvedAuth.username}:${resolvedAuth.password}`,
    )}`;
  }

  const body = METHODS_WITHOUT_BODY.includes(request.method)
    ? undefined
    : buildBody(resolvedBody, headers, hasHeader);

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

export const REQUEST_FILE_EXTENSIONS: readonly string[] = ['.http', '.rest', '.https'];

/** True for files HttpMotion knows how to read as request collections. */
export function isRequestFile(fileName: string): boolean {
  return REQUEST_FILE_EXTENSIONS.includes(pathExtension(fileName));
}

function pathExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot === -1 ? '' : fileName.slice(dot).toLowerCase();
}

/**
 * Reads the `.http` / `.rest` format: blocks separated by `###`, the first line of
 * each block is `METHOD url` and the headers follow until the first blank line.
 */
export function parseHttpFile(content: string): ParsedRequest[] {
  const requests: ParsedRequest[] = [];
  const blocks = splitRequestBlocks(content);

  for (const block of blocks) {
    const lines = block.lines;
    let index = 0;

    while (index < lines.length && lines[index]?.trim() === '') index += 1;
    const requestLine = lines[index]?.trim() ?? '';
    if (requestLine === '') continue;

    // Comment lines (`# ...`) may precede the request line.
    if (requestLine.startsWith('#') || requestLine.startsWith('//')) continue;

    const match = /^(?:(?<method>[A-Za-z]+)\s+)?(?<url>\S.*)$/.exec(requestLine);
    if (!match?.groups) continue;

    const rawMethod = (match.groups.method ?? 'GET').toUpperCase();
    const method = isHttpMethod(rawMethod) ? rawMethod : 'GET';
    const url = (match.groups.url ?? '').trim();
    if (url === '') continue;

    index += 1;
    const headers: KeyValue[] = [];
    while (index < lines.length && (lines[index] ?? '').trim() !== '') {
      const headerLine = (lines[index] ?? '').trim();
      index += 1;
      const separator = headerLine.indexOf(':');
      if (separator <= 0) continue;
      headers.push({
        id: createId(),
        key: headerLine.slice(0, separator).trim(),
        value: headerLine.slice(separator + 1).trim(),
        enabled: true,
      });
    }

    const rawBody = lines.slice(index).join('\n').trim();
    const contentType = headers.find((header) => header.key.toLowerCase() === 'content-type')?.value ?? '';
    const bodyMode: BodyMode =
      rawBody === ''
        ? 'none'
        : contentType.includes('json')
          ? 'json'
          : contentType.includes('x-www-form-urlencoded')
            ? 'form'
            : 'text';

    requests.push({
      name: block.label !== '' ? block.label : suggestRequestName(method, url),
      method,
      url,
      headers: headers.length > 0 ? headers : [createKeyValuePair()],
      body: { mode: bodyMode, raw: rawBody },
    });
  }

  return requests;
}

interface RawBlock {
  label: string;
  lines: string[];
}

/** Splits on `###` separators, keeping the text after `###` as the request name. */
function splitRequestBlocks(content: string): RawBlock[] {
  const blocks: RawBlock[] = [];
  let current: RawBlock = { label: '', lines: [] };

  for (const line of content.split(/\r?\n/)) {
    if (/^\s*###/.test(line)) {
      blocks.push(current);
      current = { label: line.replace(/^\s*#+\s*/, '').trim(), lines: [] };
      continue;
    }
    current.lines.push(line);
  }

  blocks.push(current);
  return blocks;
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
