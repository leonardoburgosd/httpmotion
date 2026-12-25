import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  REPORT_LIMITS,
  mergeFailure,
  redactSecrets,
  type AppFailure,
  type BuildInfo,
  type FailureInput,
} from '@httpmotion/shared';

import { dataDir, packageRoot } from './store.js';

const failuresFile = path.join(dataDir, 'failures.json');
const corruptFile = path.join(dataDir, 'failures.corrupt.json');

let cache: AppFailure[] | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asFailure(value: unknown): AppFailure | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || value.id === '') return null;
  if (typeof value.sequence !== 'number' || !Number.isInteger(value.sequence)) return null;
  if (typeof value.at !== 'string' || typeof value.lastAt !== 'string') return null;
  if (value.kind !== 'startup' && value.kind !== 'main' && value.kind !== 'renderer' && value.kind !== 'api') {
    return null;
  }
  if (typeof value.fatal !== 'boolean') return null;
  if (typeof value.message !== 'string') return null;
  if (typeof value.count !== 'number' || !Number.isInteger(value.count) || value.count < 1) return null;
  if (value.stack !== undefined && typeof value.stack !== 'string') return null;
  if (value.context !== undefined && typeof value.context !== 'string') return null;

  return {
    id: value.id,
    sequence: value.sequence,
    at: value.at,
    kind: value.kind,
    fatal: value.fatal,
    message: redactSecrets(value.message).slice(0, REPORT_LIMITS.maxMessage),
    ...(value.stack !== undefined
      ? { stack: redactSecrets(value.stack).slice(0, REPORT_LIMITS.maxStack) }
      : {}),
    ...(value.context !== undefined ? { context: redactSecrets(value.context) } : {}),
    count: value.count,
    lastAt: value.lastAt,
  };
}

function normalizeFailureList(value: unknown): AppFailure[] {
  if (!Array.isArray(value)) return [];
  const failures: AppFailure[] = [];
  for (const item of value) {
    const failure = asFailure(item);
    if (failure) failures.push(failure);
  }
  return failures
    .sort((left, right) => right.sequence - left.sequence)
    .slice(0, REPORT_LIMITS.maxFailures);
}

async function load(): Promise<AppFailure[]> {
  if (cache) return cache;

  try {
    const raw = await readFile(failuresFile, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      await rename(failuresFile, corruptFile).catch(() => undefined);
      cache = [];
      return cache;
    }
    if (!isRecord(parsed) || !Array.isArray(parsed.failures)) {
      await rename(failuresFile, corruptFile).catch(() => undefined);
      cache = [];
      return cache;
    }
    cache = normalizeFailureList(parsed.failures);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      await rename(failuresFile, corruptFile).catch(() => undefined);
    }
    cache = [];
  }

  return cache;
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(task, task);
  writeQueue = result.catch(() => undefined);
  return result;
}

function shrinkEntry(failure: AppFailure): AppFailure {
  let current = { ...failure };
  const size = () => Buffer.byteLength(JSON.stringify(current), 'utf8');
  if (size() <= REPORT_LIMITS.maxEntryBytes) return current;

  if (current.context !== undefined) {
    const max = Math.max(0, current.context.length - (size() - REPORT_LIMITS.maxEntryBytes) - 64);
    current = { ...current, context: current.context.slice(-max) };
  }
  if (size() > REPORT_LIMITS.maxEntryBytes && current.stack !== undefined) {
    const max = Math.max(0, current.stack.length - (size() - REPORT_LIMITS.maxEntryBytes) - 64);
    current = { ...current, stack: current.stack.slice(0, max) };
  }
  if (size() > REPORT_LIMITS.maxEntryBytes) {
    const max = Math.max(0, current.message.length - (size() - REPORT_LIMITS.maxEntryBytes) - 64);
    current = { ...current, message: current.message.slice(0, max) };
  }
  return current;
}

function fitTotal(failures: AppFailure[]): AppFailure[] {
  const result: AppFailure[] = [];
  let total = 2;
  for (const failure of failures.slice(0, REPORT_LIMITS.maxFailures)) {
    const entry = shrinkEntry(failure);
    const bytes = Buffer.byteLength(JSON.stringify(entry), 'utf8') + 1;
    if (result.length > 0 && total + bytes > REPORT_LIMITS.maxTotalBytes) break;
    total += bytes;
    result.push(entry);
  }
  return result;
}

async function persist(failures: AppFailure[]): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  const temporary = `${failuresFile}.tmp`;
  await writeFile(temporary, `${JSON.stringify({ failures }, null, 2)}\n`, 'utf8');
  await rename(temporary, failuresFile);
}

export async function readFailures(): Promise<AppFailure[]> {
  return structuredClone(await load());
}

export async function recordFailure(
  input: FailureInput,
): Promise<{ failure: AppFailure; warning?: string }> {
  return enqueue(async () => {
    const current = await load();
    const merged = mergeFailure(current, input);
    const next = fitTotal(merged.failures);
    cache = next;
    const failure = next.find((item) => item.id === merged.failure.id) ?? merged.failure;
    try {
      await persist(next);
      return { failure };
    } catch {
      return { failure, warning: 'No se pudo guardar el fallo en el disco.' };
    }
  });
}

export async function clearFailures(): Promise<void> {
  await enqueue(async () => {
    cache = [];
    await persist([]);
  });
}

export async function readBuildInfo(): Promise<BuildInfo> {
  const candidates = [
    process.env.HTTPMOTION_BUILD_INFO,
    path.join(packageRoot, 'build-info.json'),
    path.join(process.cwd(), 'build-info.json'),
  ].filter((candidate): candidate is string => typeof candidate === 'string' && candidate !== '');

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(await readFile(candidate, 'utf8')) as unknown;
      if (!isRecord(parsed)) continue;
      if (typeof parsed.version !== 'string' || typeof parsed.commit !== 'string') continue;
      return {
        version: parsed.version,
        commit: parsed.commit,
        ...(typeof parsed.builtAt === 'string' ? { builtAt: parsed.builtAt } : {}),
      };
    } catch {
      // Sigue con el siguiente candidato.
    }
  }

  return { version: 'desconocido', commit: 'desconocido' };
}
