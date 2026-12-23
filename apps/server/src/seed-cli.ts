import { openDatabase } from './db.ts';
import { initEmptyWorkspace } from './empty-init.ts';

const ctx = openDatabase();
initEmptyWorkspace(ctx, true);
console.log(`GoVyapar database reset to clean EMPTY workspace at ${ctx.dbPath}`);
ctx.db.close();
