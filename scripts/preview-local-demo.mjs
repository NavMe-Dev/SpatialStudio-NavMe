import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import config from '../vite.config.js';

// Keep this build separate from dist and use the existing Supabase configuration.
process.env.VITE_ENABLE_DEMO_LOGIN = 'true';
const outDir = await mkdtemp(join(tmpdir(), 'navme-role-preview-'));

await build({
  ...config,
  configFile: false,
  plugins: config.plugins.filter((plugin) => plugin.name !== 'spa-production-fallbacks'),
  build: { ...config.build, outDir },
});

const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 3005, strictPort: false },
});
server.printUrls();
const localUrl = server.resolvedUrls?.local[0];
if (localUrl) console.log('Offline demo: ' + new URL('/demo', localUrl));
