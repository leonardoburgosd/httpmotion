import { access, cp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const desktopDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = path.resolve(desktopDir, '..', '..');
const apiEntry = path.join(repoRoot, 'apps', 'api', 'dist', 'desktop.js');
const webDist = path.join(repoRoot, 'apps', 'web', 'dist');

async function requirePath(target, hint) {
  try {
    await access(target);
  } catch {
    throw new Error(`Falta ${target}. ${hint}`);
  }
}

await requirePath(apiEntry, 'Ejecuta "rush build" antes de empaquetar.');
await requirePath(
  path.join(webDist, 'index.html'),
  'Ejecuta "rush build" (compila apps/web) antes de empaquetar.',
);

console.log('Empaquetando el API en api.cjs…');
await build({
  entryPoints: [apiEntry],
  outfile: path.join(desktopDir, 'api.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'warning',
});

console.log('Copiando la web compilada…');
const webTarget = path.join(desktopDir, 'web');
await rm(webTarget, { recursive: true, force: true });
await cp(webDist, webTarget, { recursive: true });

console.log('Listo: api.cjs y web/ preparados para electron-builder.');
