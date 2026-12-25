import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UPDATE_LIMITS, isAllowedUpdatePath } from '../../../packages/shared/dist/index.js';

const desktopDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = path.resolve(desktopDir, '..', '..');
const updatesDir = path.join(repoRoot, 'updates');
const filesDir = path.join(updatesDir, 'files');
const stagingDir = path.join(updatesDir, `.files-tmp-${process.pid}`);

const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;

function fail(message) {
  throw new Error(message);
}

function canonicalizeTextBytes(bytes) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buffer.includes(0)) return buffer;
  const text = buffer.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(buffer)) return buffer;
  const normalized = text.replace(/\r+\n?/g, '\n');
  return normalized === text ? buffer : Buffer.from(normalized, 'utf8');
}

async function requirePath(target, message) {
  try {
    await access(target);
  } catch {
    fail(message);
  }
}

function readGitCommit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  } catch {
    fail('No se pudo determinar el commit de Git.');
  }
}

function parseNotes(argv) {
  const index = argv.indexOf('--notes');
  if (index === -1) return null;
  return argv[index + 1] ?? '';
}

async function walk(dir, base = dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...(await walk(full, base)));
    else if (entry.isFile()) result.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return result;
}

async function main() {
  await requirePath(
    path.join(repoRoot, 'apps', 'api', 'dist', 'desktop.js'),
    'Falta apps/api/dist/desktop.js. Ejecuta "rush build" antes de empaquetar.',
  );
  await requirePath(
    path.join(repoRoot, 'apps', 'web', 'dist', 'index.html'),
    'Falta apps/web/dist/index.html. Ejecuta "rush build" (compila apps/web) antes de empaquetar.',
  );

  const desktopPackage = JSON.parse(
    await readFile(path.join(desktopDir, 'package.json'), 'utf8'),
  );
  if (typeof desktopPackage.version !== 'string' || !VERSION_PATTERN.test(desktopPackage.version)) {
    fail('La versión de apps/desktop/package.json no es semántica válida (X.Y.Z).');
  }
  const version = desktopPackage.version;

  for (const [target, label] of [
    [path.join(desktopDir, 'main.cjs'), 'apps/desktop/main.cjs'],
    [path.join(desktopDir, 'preload.cjs'), 'apps/desktop/preload.cjs'],
    [path.join(desktopDir, 'api.cjs'), 'apps/desktop/api.cjs'],
    [path.join(desktopDir, 'web', 'index.html'), 'apps/desktop/web/index.html'],
  ]) {
    await requirePath(
      target,
      `Falta ${label}. Ejecuta "rush build" (incluye "rushx build" en apps/desktop) antes de empaquetar.`,
    );
  }

  const commit = readGitCommit();
  if (!COMMIT_PATTERN.test(commit)) fail('No se pudo determinar el commit de Git.');

  const notes = parseNotes(process.argv.slice(2)) ?? `Actualización del commit ${commit.slice(0, 7)}`;
  if (notes.length > UPDATE_LIMITS.maxNotes) {
    fail(`Las notas de la actualización superan ${UPDATE_LIMITS.maxNotes} caracteres.`);
  }

  const buildInfo = {
    version,
    commit,
    builtAt: new Date().toISOString(),
  };

  await mkdir(updatesDir, { recursive: true });
  await rm(stagingDir, { recursive: true, force: true });
  await mkdir(stagingDir, { recursive: true });

  try {
    await cp(path.join(desktopDir, 'main.cjs'), path.join(stagingDir, 'main.cjs'));
    await cp(path.join(desktopDir, 'preload.cjs'), path.join(stagingDir, 'preload.cjs'));
    await cp(path.join(desktopDir, 'api.cjs'), path.join(stagingDir, 'api.cjs'));
    await writeFile(
      path.join(stagingDir, 'build-info.json'),
      `${JSON.stringify(buildInfo, null, 2)}\n`,
      'utf8',
    );
    await writeFile(
      path.join(desktopDir, 'build-info.json'),
      `${JSON.stringify(buildInfo, null, 2)}\n`,
      'utf8',
    );
    await cp(path.join(desktopDir, 'web'), path.join(stagingDir, 'web'), { recursive: true });

    const relativeFiles = (await walk(stagingDir)).sort();
    if (relativeFiles.length === 0 || relativeFiles.length > UPDATE_LIMITS.maxFiles) {
      fail(`La actualización debe tener entre 1 y ${UPDATE_LIMITS.maxFiles} archivos.`);
    }

    const files = [];
    let totalBytes = 0;
    for (const relativePath of relativeFiles) {
      if (!isAllowedUpdatePath(relativePath)) {
        fail(`Ruta de actualización no permitida: ${relativePath}`);
      }
      const fullPath = path.join(stagingDir, relativePath);
      const bytes = canonicalizeTextBytes(await readFile(fullPath));
      if (bytes.length > UPDATE_LIMITS.maxFileBytes) {
        fail(`El archivo ${relativePath} supera el tamaño máximo permitido.`);
      }
      await writeFile(fullPath, bytes);
      totalBytes += bytes.length;
      if (totalBytes > UPDATE_LIMITS.maxTotalBytes) {
        fail('La actualización supera el tamaño total permitido (20 MB).');
      }
      files.push({
        path: relativePath,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        size: bytes.length,
      });
    }

    const manifest = {
      schema: 1,
      commit,
      version,
      publishedAt: new Date().toISOString(),
      notes,
      files,
    };

    await rm(filesDir, { recursive: true, force: true });
    await rename(stagingDir, filesDir);
    await writeFile(
      path.join(updatesDir, 'latest.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8',
    );

    console.log(`Actualización generada en updates/ (versión ${version}, commit ${commit.slice(0, 7)}).`);
    console.log(`Archivos: ${files.length} · ${totalBytes} bytes.`);
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
