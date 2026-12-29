import { copyFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const src = resolve(import.meta.dirname, 'web/src');
const outDir = resolve(import.meta.dirname, 'dist/pages');

const { googleClientId, backendUrl } = JSON.parse(readFileSync(resolve(import.meta.dirname, 'pages.config.json'), 'utf8')) as Record<string, string>;
/** Until both are filled in, the page is the simulated demo. */
const connected = Boolean(googleClientId && backendUrl);
const folder = resolve(src, connected ? 'gas' : 'demo');

/** GitHub Pages has no server, so the two modules that talk to one are replaced. */
const swapServer: Plugin = {
  name: 'swap-server',
  enforce: 'pre',
  resolveId(id, importer) {
    if (!importer || importer.startsWith(`${folder}/`)) return null;
    if (id === './api.ts' || id === './useGroup.ts') return resolve(folder, id);
    return null;
  },
};

/** GitHub Pages serves 404.html for unknown paths, which lets links like /join open the app. */
const pagesFallback: Plugin = {
  name: 'pages-fallback',
  closeBundle() { copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html')); },
};

export default defineConfig({
  root: 'web',
  base: process.env.DEMO_BASE ?? '/GeoGang/',
  plugins: [swapServer, react(), pagesFallback],
  define: {
    'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify(googleClientId),
    'import.meta.env.VITE_BACKEND_URL': JSON.stringify(backendUrl),
    'import.meta.env.VITE_DEMO': JSON.stringify(!connected),
  },
  worker: { format: 'es' },
  build: { outDir, emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
});
