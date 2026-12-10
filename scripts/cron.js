// Hostinger entry point. Does not import or start the HTTP server.
import { runCron } from '../server/src/services/cronWorker.js';
await runCron();
