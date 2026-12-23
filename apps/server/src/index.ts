import path from 'node:path';
import { openDatabase } from './db.ts';
import { initEmptyWorkspace } from './empty-init.ts';
import { createApiServer } from './app.ts';

const port = Number(process.env.GOVYAPAR_PORT || 4000);
const demoMode = process.env.GOVYAPAR_DEMO_MODE === 'true';
const enableTestLogins = process.env.GOVYAPAR_ENABLE_TEST_LOGINS === 'true';
const noAuthMode = process.env.GOVYAPAR_NO_AUTH !== 'false';
const staticDir = process.env.GOVYAPAR_STATIC_DIR || path.resolve(process.cwd(), 'apps', 'web', 'dist');

const ctx = openDatabase();
initEmptyWorkspace(ctx, false);

const server = createApiServer({ ctx, demoMode, enableTestLogins, noAuthMode, staticDir });
server.listen(port, () => {
  console.log(`GoVyapar API Server listening on http://localhost:${port}`);
  console.log(`Database: ${ctx.dbPath} | Empty Mode | NoAuth: ${noAuthMode} | Demo: ${demoMode}`);
});
