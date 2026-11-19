#!/usr/bin/env node
/**
 * Starts the API (port 4000) and the Vite dev server (port 5173) together.
 * Invoked by `rush dev`.
 */
'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const isWindows = process.platform === 'win32';

const targets = [
  { name: 'api', cwd: path.join(root, 'apps', 'api') },
  { name: 'web', cwd: path.join(root, 'apps', 'web') },
];

let shuttingDown = false;

const children = targets.map((target) => {
  const child = spawn('rushx', ['dev'], {
    cwd: target.cwd,
    stdio: 'inherit',
    shell: isWindows,
  });

  child.on('error', (error) => {
    console.error(`[${target.name}] no se pudo arrancar: ${error.message}`);
    shutdown(1);
  });

  child.on('exit', (code) => {
    if (shuttingDown) return;
    console.error(`[${target.name}] terminó con código ${code ?? 'null'}.`);
    shutdown(code ?? 1);
  });

  return child;
});

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (!child.killed) child.kill();
  }

  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('HttpMotion: API en http://localhost:4000 · web en http://localhost:5173');
