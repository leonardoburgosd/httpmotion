import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  AI_PROVIDERS,
  type AiConfig,
  type AiConfigInput,
  type AiProvider,
  type AiProviderId,
  type AiTestResult,
} from '@httpmotion/shared';

import { dataDir } from './store.js';
import { ValidationError } from './proxy.js';

interface StoredAiConfig {
  provider: AiProviderId;
  model: string;
  baseUrl: string;
  apiKey: string;
  updatedAt: string | null;
}

const configFile = path.join(dataDir, 'ai-config.json');
const TEST_PROMPT = 'Responde únicamente con la palabra ok.';

let cache: StoredAiConfig | null = null;

function isProviderId(value: unknown): value is AiProviderId {
  return AI_PROVIDERS.some((provider) => provider.id === value);
}

function providerInfo(id: AiProviderId): AiProvider {
  const provider = AI_PROVIDERS.find((item) => item.id === id);
  if (!provider) throw new ValidationError('Proveedor de IA no válido.');
  return provider;
}

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new ValidationError('La URL base debe empezar por http:// o https://');
  }
  return trimmed.slice(0, 300);
}

/** `https://api.openai.com` and `https://api.openai.com/v1` both work. */
function apiUrl(baseUrl: string, tail: string): string {
  return baseUrl.endsWith('/v1') ? `${baseUrl}${tail}` : `${baseUrl}/v1${tail}`;
}

async function loadConfig(): Promise<StoredAiConfig> {
  if (cache) return cache;

  const fallback = providerInfo('claude');

  try {
    const raw = await readFile(configFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAiConfig>;
    const provider = isProviderId(parsed.provider) ? parsed.provider : 'claude';
    const info = providerInfo(provider);

    let baseUrl = info.defaultBaseUrl;
    if (typeof parsed.baseUrl === 'string') {
      try {
        baseUrl = normalizeBaseUrl(parsed.baseUrl);
      } catch {
        baseUrl = info.defaultBaseUrl;
      }
    }

    const model = typeof parsed.model === 'string' ? parsed.model.trim() : '';

    cache = {
      provider,
      model: model === '' ? info.defaultModel : model,
      baseUrl,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    cache = {
      provider: fallback.id,
      model: fallback.defaultModel,
      baseUrl: fallback.defaultBaseUrl,
      apiKey: '',
      updatedAt: null,
    };
  }

  return cache;
}

function toPublic(config: StoredAiConfig): AiConfig {
  return {
    provider: config.provider,
    model: config.model,
    baseUrl: config.baseUrl,
    hasKey: config.apiKey !== '',
    updatedAt: config.updatedAt,
  };
}

export async function publicAiConfig(): Promise<AiConfig> {
  return toPublic(await loadConfig());
}

export async function saveAiConfig(input: Partial<AiConfigInput>): Promise<AiConfig> {
  const current = await loadConfig();

  if (!isProviderId(input.provider)) {
    throw new ValidationError('Elige un proveedor de IA: Claude, OpenAI u OmniRoute.');
  }

  const info = providerInfo(input.provider);
  const changedProvider = input.provider !== current.provider;

  const rawBase = typeof input.baseUrl === 'string' ? input.baseUrl : '';
  const baseUrl = normalizeBaseUrl(
    rawBase.trim() || (changedProvider ? info.defaultBaseUrl : current.baseUrl),
  );

  const rawModel = typeof input.model === 'string' ? input.model.trim() : '';
  const model = (rawModel || (changedProvider ? info.defaultModel : current.model)).slice(0, 120);

  let apiKey = current.apiKey;
  if (typeof input.apiKey === 'string' && input.apiKey.trim() !== '') {
    apiKey = input.apiKey.trim();
  }
  // A key belongs to one provider: never reuse the previous provider's key.
  if (changedProvider && (typeof input.apiKey !== 'string' || input.apiKey.trim() === '')) {
    apiKey = '';
  }
  if (input.clearKey === true) apiKey = '';

  const next: StoredAiConfig = {
    provider: input.provider,
    model,
    baseUrl,
    apiKey,
    updatedAt: new Date().toISOString(),
  };

  await mkdir(dataDir, { recursive: true });
  const temporaryFile = `${configFile}.tmp`;
  await writeFile(temporaryFile, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  await rename(temporaryFile, configFile);
  cache = next;

  return toPublic(next);
}

function textOf(value: unknown, key: string): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === 'string' ? field : null;
}

function errorDetail(payload: unknown, fallback: string): string {
  if (typeof payload === 'object' && payload !== null) {
    const error = (payload as Record<string, unknown>)['error'];
    const message = textOf(error, 'message') ?? textOf(payload, 'message');
    if (message) return message;
    if (typeof error === 'string' && error !== '') return error;
  }
  return fallback;
}

function claudeReply(payload: unknown): string {
  if (typeof payload === 'object' && payload !== null) {
    const content = (payload as Record<string, unknown>)['content'];
    if (Array.isArray(content)) {
      const parts = content
        .map((part) => (typeof part === 'object' && part !== null ? textOf(part, 'text') : null))
        .filter((text): text is string => text !== null);
      if (parts.length > 0) return parts.join(' ').trim();
    }
  }
  return '';
}

function openAiReply(payload: unknown): string {
  if (typeof payload === 'object' && payload !== null) {
    const choices = (payload as Record<string, unknown>)['choices'];
    if (Array.isArray(choices) && choices.length > 0) {
      const message = (choices[0] as Record<string, unknown>)['message'];
      const content = textOf(message, 'content');
      if (content) return content.trim();
    }
  }
  return '';
}

const UNREACHABLE =
  'No se pudo conectar. Revisa la URL base y que el servicio esté en marcha.';

export async function testAiConnection(): Promise<AiTestResult> {
  const config = await loadConfig();
  const provider = providerInfo(config.provider);

  if (config.apiKey === '') {
    throw new ValidationError('Guarda una API key antes de probar la conexión.');
  }

  const isClaude = config.provider === 'claude';
  const url = isClaude
    ? apiUrl(config.baseUrl, '/messages')
    : apiUrl(config.baseUrl, '/chat/completions');

  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(isClaude
      ? { 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01' }
      : { authorization: `Bearer ${config.apiKey}` }),
  };

  const payload = isClaude
    ? {
        model: config.model,
        max_tokens: 16,
        messages: [{ role: 'user', content: TEST_PROMPT }],
      }
    : {
        model: config.model,
        messages: [{ role: 'user', content: TEST_PROMPT }],
      };

  const started = Date.now();

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25_000),
    });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new ValidationError(
      config.provider === 'omniroute'
        ? `${UNREACHABLE} ¿Está OmniRoute arrancado en ${config.baseUrl}?`
        : `${UNREACHABLE} (${detail})`,
    );
  }

  const raw = await response.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const detail = errorDetail(parsed, raw.slice(0, 300) || response.statusText);
    throw new ValidationError(`${provider.label} respondió ${response.status}: ${detail}`);
  }

  const reply = isClaude ? claudeReply(parsed) : openAiReply(parsed);

  return {
    provider: config.provider,
    model: config.model,
    latencyMs: Date.now() - started,
    reply: reply === '' ? '(respuesta vacía)' : reply,
  };
}
