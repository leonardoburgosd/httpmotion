import { startApi } from './desktop.js';
import { dataDir } from './store.js';

const port = Number(process.env['HTTPMOTION_PORT'] ?? 4000);

startApi({ port })
  .then(({ url }) => {
    console.log(`HttpMotion API escuchando en ${url}`);
    console.log(`Datos guardados en ${dataDir}`);
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
