import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  compareManifestWithFiles,
  compareRuntimeArtifacts,
  isAcceptedCommit,
  VERIFICATION_ERROR_MESSAGE,
  VERIFICATION_OK_MESSAGE,
} from './verify-update-lib.mjs';

const desktopDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = path.resolve(desktopDir, '..', '..');
const updatesDir = path.join(repoRoot, 'updates');
const filesDir = path.join(updatesDir, 'files');

function fail() {
  console.error(VERIFICATION_ERROR_MESSAGE);
  process.exitCode = 1;
}

function targetCommit() {
  const fromEnv = process.env.GITHUB_SHA?.trim();
  if (fromEnv) return fromEnv;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function isAncestor(ancestor, descendant) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], {
      cwd: repoRoot,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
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
    Array.isArray(manifest) ||
    manifest.schema !== 1 ||
    typeof manifest.commit !== 'string' ||
    !Array.isArray(manifest.files) ||
    manifest.files.length === 0
  ) {
    fail();
    return;
  }

  const expectedCommit = targetCommit();
  if (!isAcceptedCommit({ manifestCommit: manifest.commit, expectedCommit, isAncestor })) {
    fail();
    return;
  }

  const manifestProblems = await compareManifestWithFiles({ manifest, filesDir });
  if (manifestProblems.length > 0) {
    fail();
    return;
  }

  let version = '';
  try {
    const desktopPackage = JSON.parse(
      await readFile(path.join(desktopDir, 'package.json'), 'utf8'),
    );
    version = typeof desktopPackage?.version === 'string' ? desktopPackage.version : '';
  } catch {
    version = '';
  }
  if (version === '') {
    fail();
    return;
  }

  const artifactProblems = await compareRuntimeArtifacts({
    updatesFilesDir: filesDir,
    desktopBuildDir: desktopDir,
    desktopDir,
    version,
  });
  if (artifactProblems.length > 0) {
    fail();
    return;
  }

  console.log(VERIFICATION_OK_MESSAGE);
}

main().catch(() => fail());
