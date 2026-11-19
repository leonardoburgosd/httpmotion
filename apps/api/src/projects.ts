import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  isRequestFile,
  parseHttpFile,
  type DirectoryListing,
  type Project,
  type ProjectFile,
  type ProjectSummary,
} from '@httpmotion/shared';

import { detectStack } from './detect.js';
import { ValidationError } from './proxy.js';

/** Folders that never contain hand written requests and can be very large. */
const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  '.idea',
  '.vscode',
  'dist',
  'build',
  'out',
  'target',
  'coverage',
  '.next',
  '.nuxt',
  'vendor',
  '__pycache__',
  '.venv',
]);

const MAX_SCAN_DEPTH = 6;
const MAX_SCAN_FILES = 500;
const MAX_FILE_BYTES = 1_000_000;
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

/** Recursively finds `.http` / `.rest` files and counts the requests they hold. */
export async function scanProject(rootPath: string): Promise<ProjectFile[]> {
  const files: ProjectFile[] = [];

  async function walk(directory: string, depth: number): Promise<void> {
    if (depth > MAX_SCAN_DEPTH || files.length >= MAX_SCAN_FILES) return;

    const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);

    for (const entry of entries) {
      if (files.length >= MAX_SCAN_FILES) return;
      if (entry.name.startsWith('.') && entry.isDirectory()) continue;

      const fullPath = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
        await walk(fullPath, depth + 1);
        continue;
      }

      if (!entry.isFile() || !isRequestFile(entry.name)) continue;

      const info = await stat(fullPath).catch(() => null);
      if (!info || info.size > MAX_FILE_BYTES) continue;

      const content = await readFile(fullPath, 'utf8').catch(() => '');
      files.push({
        relativePath: toPosix(path.relative(rootPath, fullPath)),
        size: info.size,
        modifiedAt: info.mtime.toISOString(),
        requestCount: parseHttpFile(content).length,
      });
    }
  }

  await walk(rootPath, 0);

  return files.sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'es'));
}

export async function summarizeProject(project: Project): Promise<ProjectSummary> {
  const [files, stack] = await Promise.all([
    scanProject(project.rootPath),
    detectStack(project.rootPath),
  ]);

  return {
    ...project,
    fileCount: files.length,
    requestCount: files.reduce((total, file) => total + file.requestCount, 0),
    stack,
  };
}

/** Reads one request file, refusing anything outside the project folder. */
export async function readProjectFile(project: Project, relativePath: string) {
  const root = path.resolve(project.rootPath);
  const resolved = path.resolve(root, relativePath);

  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new ValidationError('La ruta del archivo está fuera del proyecto.');
  }

  const info = await stat(resolved).catch(() => null);
  if (!info?.isFile()) throw new ValidationError(`El archivo no existe: ${relativePath}`);
  if (info.size > MAX_FILE_BYTES) {
    throw new ValidationError('El archivo es demasiado grande para abrirlo (máximo 1 MB).');
  }

  const content = await readFile(resolved, 'utf8');

  return {
    relativePath: toPosix(path.relative(root, resolved)),
    content,
    requests: parseHttpFile(content),
  };
}

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}
