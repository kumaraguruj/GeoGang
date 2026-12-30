import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const src = resolve(import.meta.dirname, 'web/src');
const outDir = resolve(import.meta.dirname, 'dist/pages');

const { googleClientId, backendUrl } = JSON.parse(readFileSync(resolve(import.meta.dirname, 'pages.config.json'), 'utf8')) as Record<string, string>;
if (!googleClientId || !backendUrl) throw new Error('Fill in googleClientId and backendUrl in pages.config.json first.');
const folder = resolve(src, 'gas');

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

/** Tells sw.js which files make up this version, so it can keep them for use without a signal. */
const offlineFiles: Plugin = {
  name: 'offline-files',
  closeBundle() {
    const files = readdirSync(resolve(outDir, 'assets')).sort().map((name) => `assets/${name}`);
    const version = createHash('sha256').update(files.join()).update(readFileSync(resolve(outDir, 'index.html'))).digest('hex').slice(0, 12);
    const path = resolve(outDir, 'sw.js');
    const before = readFileSync(path, 'utf8');
    const after = before.replace("const VERSION = 'dev';", `const VERSION = '${version}';`).replace('const FILES = [];', `const FILES = ${JSON.stringify(files)};`);
    if (!after.includes(version) || !after.includes(files[0]!)) throw new Error('sw.js no longer has the lines this fills in.');
    writeFileSync(path, after);
  },
};

export default defineConfig({
  root: 'web',
  base: process.env.PAGES_BASE ?? '/GeoGang/',
  plugins: [swapServer, react(), pagesFallback, offlineFiles],
  define: {
    'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify(googleClientId),
    'import.meta.env.VITE_BACKEND_URL': JSON.stringify(backendUrl),
  },
  worker: { format: 'es' },
  build: { outDir, emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
});
