import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

/** Bundles the backend into the one plain script that Apps Script can run. */
export async function bundle(googleClientId) {
  const result = await build({
    entryPoints: ['gas/main.ts'],
    write: false,
    bundle: true,
    format: 'iife',
    globalName: 'GeoGang',
    target: 'es2020',
    charset: 'ascii',
    define: { GOOGLE_CLIENT_ID: JSON.stringify(googleClientId) },
    banner: { js: '// Built from gas/ by "npm run build:gas". Edit the source, not this file.' },
    // Apps Script only finds plain top-level functions.
    footer: { js: 'function doPost(e) { return GeoGang.doPost(e); }\nfunction doGet() { return GeoGang.doGet(); }\nfunction setup() { GeoGang.setup(); }' },
  });
  return result.outputFiles[0].text;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { googleClientId } = JSON.parse(readFileSync('pages.config.json', 'utf8'));
  mkdirSync('apps-script', { recursive: true });
  writeFileSync('apps-script/Code.js', await bundle(googleClientId));
  copyFileSync('gas/appsscript.json', 'apps-script/appsscript.json');
}
