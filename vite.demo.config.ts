import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const src = resolve(import.meta.dirname, 'web/src');
const outDir = resolve(import.meta.dirname, 'dist/demo');

/** Replaces the two modules that talk to the server with simulated ones. */
const simulatedServer: Plugin = {
  name: 'simulated-server',
  enforce: 'pre',
  resolveId(id, importer) {
    if (!importer || importer.startsWith(`${src}/demo/`)) return null;
    if (id === './api.ts' || id === './useGroup.ts') return resolve(src, 'demo', id);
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
  plugins: [simulatedServer, react(), pagesFallback],
  worker: { format: 'es' },
  build: { outDir, emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
});
