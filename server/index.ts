import { buildApp, googleVerifier } from './app.ts';
import { loadConfig } from './config.ts';
import { googleRequest, SheetsPersistence } from './sheets.ts';
import { MemoryPersistence } from './tables.ts';

try { process.loadEnvFile('.env'); } catch { /* Hosts set the environment themselves. */ }

try {
  const config = loadConfig(process.env);
  const persistence = config.sheets
    ? new SheetsPersistence(config.sheets.sheetId, googleRequest(config.sheets))
    : new MemoryPersistence();
  const app = await buildApp({
    config, persistence, verifyGoogle: config.googleClientId ? googleVerifier(config.googleClientId) : undefined,
  });
  if (!config.sheets) app.log.warn('No SHEET_ID: data is kept in memory and lost on restart');

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    try { await app.close(); process.exit(0); } catch (error) { app.log.error(error, 'Last save failed'); process.exit(1); }
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  await app.listen({ port: config.port, host: '0.0.0.0' });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
