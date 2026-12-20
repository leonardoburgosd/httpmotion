import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = path.resolve(desktopDir, '..', '..');
const updatesDir = path.join(repoRoot, 'updates');
const MESSAGE =
  'La carpeta updates/ no corresponde al commit actual. Ejecuta "rushx pack-update" en apps/desktop y sube los cambios.';

function fail() {
  console.error(MESSAGE);
  process.exitCode = 1;
}

function targetCommit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.trim();
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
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
  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(updatesDir, 'latest.json'), 'utf8'));
  } catch {
    fail();
    return;
  }

  if (
    manifest === null ||
    typeof manifest !== 'object' ||
    manifest.schema !== 1 ||
    typeof manifest.commit !== 'string' ||
    !Array.isArray(manifest.files) ||
    manifest.files.length === 0
  ) {
    fail();
    return;
  }

  const expectedCommit = targetCommit();
  if (manifestsCommitMismatch(manifest.commit, expectedCommit)) {
    fail();
    return;
  }

  const listed = new Set();
  for (const file of manifest.files) {
    if (
      file === null ||
      typeof file !== 'object' ||
      typeof file.path !== 'string' ||
      typeof file.sha256 !== 'string'
    ) {
      fail();
      return;
    }
    listed.add(file.path);
    try {
      const fullPath = path.join(updatesDir, 'files', ...file.path.split('/'));
      const bytes = await readFile(fullPath);
      const info = await stat(fullPath);
      const hash = createHash('sha256').update(bytes).digest('hex');
      if (hash !== file.sha256 || info.size !== file.size) {
        fail();
        return;
      }
    } catch {
      fail();
      return;
    }
  }

  try {
    for (const relativePath of await walk(path.join(updatesDir, 'files'))) {
      if (!listed.has(relativePath)) {
        fail();
        return;
      }
    }
  } catch {
    fail();
    return;
  }

  console.log('updates/ corresponde al commit actual y sus hashes son válidos.');
}

function manifestsCommitMismatch(manifestCommit, expectedCommit) {
  return manifestCommit !== expectedCommit;
}

main().catch(() => fail());
