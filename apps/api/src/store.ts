import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { HISTORY_LIMIT, type AppState, type HistoryEntry } from '@httpmotion/shared';

/**
 * `apps/api` — works from `src` (tsx) and `dist` (node).
 * The bundled desktop build has no `import.meta.url`, and there the desktop app
 * always sets HTTPMOTION_DATA_DIR / HTTPMOTION_WEB_DIR anyway.
 */
export const packageRoot = (() => {
  try {
    return path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  } catch {
    return process.cwd();
  }
})();

export const dataDir = process.env['HTTPMOTION_DATA_DIR']
  ? path.resolve(process.env['HTTPMOTION_DATA_DIR'])
  : path.join(packageRoot, 'data');

const storeFile = path.join(dataDir, 'store.json');

let cache: AppState | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();

function emptyState(): AppState {
  return { collections: [], history: [], projects: [] };
}

async function load(): Promise<AppState> {
  if (cache) return cache;

  try {
    const raw = await readFile(storeFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppState>;
    cache = {
      collections: Array.isArray(parsed.collections) ? parsed.collections : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      projects: Array.isArray(parsed.projects)
        ? parsed.projects.map((project) => ({
            ...project,
            baseUrl: typeof project.baseUrl === 'string' ? project.baseUrl : '',
          }))
        : [],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    cache = emptyState();
  }

  return cache;
}

/** Serialized so two concurrent requests cannot interleave their writes. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(task, task);
  writeQueue = result.catch(() => undefined);
  return result;
}

export async function readState(): Promise<AppState> {
  return structuredClone(await load());
}

export function updateState<T>(mutator: (state: AppState) => T): Promise<T> {
  return enqueue(async () => {
    const state = await load();
    const result = mutator(state);

    await mkdir(dataDir, { recursive: true });
    const temporaryFile = `${storeFile}.tmp`;
    await writeFile(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await rename(temporaryFile, storeFile);

    return result;
  });
}

export async function recordHistory(entry: HistoryEntry): Promise<void> {
  await updateState((state) => {
    state.history = [entry, ...state.history].slice(0, HISTORY_LIMIT);
  });
}
