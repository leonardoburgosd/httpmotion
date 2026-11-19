import { existsSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { DirectoryListing, Project, ProjectSummary } from '@httpmotion/shared';

import { detectStack } from './detect.js';
import { scanEndpoints } from './endpoints.js';
import { ValidationError } from './proxy.js';

const MAX_BROWSE_ENTRIES = 500;

/** Candidate roots for the folder picker: drives on Windows, `/` elsewhere. */
export function listRoots(): { roots: string[]; home: string } {
  const home = os.homedir();

  if (process.platform !== 'win32') {
    return { roots: ['/'], home };
  }

  const roots: string[] = [];
  for (let code = 'A'.charCodeAt(0); code <= 'Z'.charCodeAt(0); code += 1) {
    const drive = `${String.fromCharCode(code)}:\\`;
    if (existsSync(drive)) roots.push(drive);
  }

  return { roots, home };
}

/** Lists the sub folders of `targetPath`, so the user can walk the file system. */
export async function listDirectory(targetPath: string): Promise<DirectoryListing> {
  const resolved = path.resolve(targetPath);

  const info = await stat(resolved).catch(() => null);
  if (!info) throw new ValidationError(`La carpeta no existe: ${resolved}`);
  if (!info.isDirectory()) throw new ValidationError(`No es una carpeta: ${resolved}`);

  const entries = await readdir(resolved, { withFileTypes: true }).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'EACCES') {
      throw new ValidationError(`Sin permisos para leer ${resolved}`);
    }
    throw error;
  });

  const directories = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, path: path.join(resolved, entry.name) }))
    .sort((left, right) => left.name.localeCompare(right.name, 'es'))
    .slice(0, MAX_BROWSE_ENTRIES);

  const parent = path.dirname(resolved);

  return {
    path: resolved,
    parent: parent === resolved ? null : parent,
    directories,
  };
}

/** Fails early when the folder cannot be used as a project root. */
export async function assertProjectRoot(rootPath: string): Promise<string> {
  const resolved = path.resolve(rootPath);
  const info = await stat(resolved).catch(() => null);

  if (!info) throw new ValidationError(`La carpeta no existe: ${resolved}`);
  if (!info.isDirectory()) throw new ValidationError(`No es una carpeta: ${resolved}`);

  return resolved;
}

export async function summarizeProject(project: Project): Promise<ProjectSummary> {
  const [endpoints, stack] = await Promise.all([
    scanEndpoints(project.rootPath),
    detectStack(project.rootPath),
  ]);

  return {
    ...project,
    fileCount: new Set(endpoints.map((endpoint) => endpoint.file)).size,
    requestCount: endpoints.length,
    stack,
  };
}
