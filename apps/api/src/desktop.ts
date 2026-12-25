import type { AddressInfo } from 'node:net';

import { app } from './app.js';

export { clearFailures, readBuildInfo, readFailures, recordFailure } from './failures.js';
export { dataDir } from './store.js';

export interface RunningApi {
  port: number;
  url: string;
  close(): Promise<void>;
}

/**
 * Entry point for the Electron host: starts the same Express app the CLI uses,
 * on an ephemeral loopback port unless one is given.
 */
export function startApi(options: { port?: number; host?: string } = {}): Promise<RunningApi> {
  const port = options.port ?? 0;
  const host = options.host ?? '127.0.0.1';

  return new Promise<RunningApi>((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const address = server.address() as AddressInfo;

      resolve({
        port: address.port,
        url: `http://${host}:${address.port}`,
        close: () =>
          new Promise<void>((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
          }),
      });
    });

    server.once('error', reject);
  });
}
