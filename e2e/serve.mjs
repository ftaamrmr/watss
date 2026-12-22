import { cpSync } from 'node:fs';

// Next standalone excludes assets normally served by a CDN.
for (const path of ['public', '.next/static']) {
  cpSync(path, '.next/standalone/' + path, { recursive: true });
}
await import('../.next/standalone/server.js');
