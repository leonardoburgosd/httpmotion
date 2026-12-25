import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const desktopDir = path.join(repoRoot, 'apps', 'desktop');
const webDir = path.join(repoRoot, 'apps', 'web');

describe('Reporte de fallos en escritorio', () => {
  it('[AC-006] si el API no arranca abre la ventana de reporte sin diálogo genérico', async () => {
    const main = await readFile(path.join(desktopDir, 'main.cjs'), 'utf8');

    expect(main).not.toContain('dialog.showErrorBox');
    expect(main).toContain("kind: 'startup'");
    expect(main).toContain('fatal: true');
    expect(main).toContain('No se pudo iniciar el servicio local.');
    expect(main).toContain('await handleFatalFailure({');
    expect(main).toContain("path.join(runtimeDir, 'web', 'report.html')");
    expect(main).toContain('loadFile(path.join(runtimeDir, \'web\', \'report.html\'))');
  });

  it('[AC-007] abre el reporte si el proceso de renderizado de la ventana principal se cae', async () => {
    const main = await readFile(path.join(desktopDir, 'main.cjs'), 'utf8');

    expect(main).toContain("mainWindow.webContents.on('render-process-gone'");
    expect(main).toContain('La ventana principal se cerró inesperadamente');
    expect(main).toContain("process.on('uncaughtException'");
    expect(main).toContain("process.on('unhandledRejection'");
    expect(main).toContain("kind: 'main'");
  });

  it('abre una BrowserWindow de reporte 720x760 sin menú y con enlaces externos seguros', async () => {
    const main = await readFile(path.join(desktopDir, 'main.cjs'), 'utf8');

    expect(main).toMatch(/width:\s*720/);
    expect(main).toMatch(/height:\s*760/);
    expect(main).toContain('autoHideMenuBar: true');
    expect(main).toContain('reportWindow.setMenuBarVisibility(false)');
    expect(main).toContain("additionalArguments: ['--httpmotion-report=1']");
    expect(main).toContain("reportWindow.webContents.setWindowOpenHandler");
    expect(main).toContain("reportWindow.webContents.on('will-navigate'");
    expect(main).toContain("ipcMain.handle('report:get-context'");
    expect(main).toContain("ipcMain.handle('report:open-external'");
    expect(main).toContain("ipcMain.handle('report:copy-text'");
    expect(main).toContain("ipcMain.handle('report:clear-failures'");
    expect(main).toContain("ipcMain.on('report:discard'");
    expect(main).toContain("'https://github.com/leonardoburgosd/httpmotion/issues/new?'");
  });

  it('el preload expone el puente de reporte y openExternal sin exponer Node', async () => {
    const [preload, main] = await Promise.all([
      readFile(path.join(desktopDir, 'preload.cjs'), 'utf8'),
      readFile(path.join(desktopDir, 'main.cjs'), 'utf8'),
    ]);

    expect(preload).toContain("process.argv.includes('--httpmotion-report=1')");
    expect(preload).toContain("contextBridge.exposeInMainWorld('httpmotionReport'");
    expect(preload).toContain('getContext: () => ipcRenderer.invoke(CHANNELS.reportGetContext)');
    expect(preload).toContain('openExternal: (url)');
    expect(preload).toContain('copyText: (text)');
    expect(preload).toContain('clearFailures: () => ipcRenderer.invoke(CHANNELS.reportClearFailures)');
    expect(preload).toContain('discard: () =>');
    expect(preload).toContain('openExternal: (url) =>');
    expect(main).toContain('contextIsolation: true');
    expect(main).toContain('nodeIntegration: false');
    expect(main).toContain('sandbox: true');
  });

  it('empaqueta report.html dentro de web sin cambiar la lista de archivos actualizables', async () => {
    const [reportHtml, viteConfig, prepare, packageJson, updateTest] = await Promise.all([
      readFile(path.join(webDir, 'report.html'), 'utf8'),
      readFile(path.join(webDir, 'vite.config.ts'), 'utf8'),
      readFile(path.join(desktopDir, 'scripts', 'prepare.mjs'), 'utf8'),
      readFile(path.join(desktopDir, 'package.json'), 'utf8'),
      readFile(path.join(repoRoot, 'packages', 'shared', 'test', 'update.test.ts'), 'utf8'),
    ]);

    expect(reportHtml).toContain('/src/report.tsx');
    expect(viteConfig).toContain("report: 'report.html'");
    expect(prepare).toContain('await cp(webDist, webTarget, { recursive: true });');
    const parsed = JSON.parse(packageJson) as { build: { files: string[] } };
    expect(parsed.build.files).toContain('web/**/*');
    expect(parsed.build.files).not.toContain('report.html');
    expect(updateTest).toContain('web/report.html');
  });
});
