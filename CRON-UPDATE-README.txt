ASPIRE INVENTORY CRM — GMAIL CRON UPDATE

Apply this update from the existing project root, after the previous Gmail invoice fix.
It also includes the prior subscription detector and its tests so the cron worker has
all parser helpers it needs. No secrets, .env files or node_modules are included.

1. Back up your current source and production environment settings. Keep your existing
   MongoDB URI, Gmail OAuth client credentials, encryption key and allowed-email list.
2. Extract the update ZIP into the project root, replacing matching files.
3. Run:
   node server/tests/gmail-cron-schedule.test.mjs
   node server/tests/gmail-sync-parser.test.mjs
   npm run build --prefix client
4. Commit all updated files (including scripts/cron.js) and deploy the normal full
   application archive to Hostinger. Do not upload this patch as a standalone app.
5. Ensure the Cron job uses the production environment. In the Hostinger Node.js
   Cron Jobs form, specify scripts/cron.js and */15 * * * * (all days/months/weekdays).
   Save after the updated app is deployed. Verify the script path resolves from the
   app root and the existing production environment file is accessible.
6. Check Cron output for [cron] started, [cron] renewal candidates, [cron] finished.
   Errors are intentionally redacted. Gmail rate errors report safe HTTP status/reason
   and a retry time in the account UI. No tokens or email content should be logged.

Default: external cron is the only Gmail/renewal scheduler; the web server does not
start the corresponding interval timers. For local testing without a Cron Job, set
GMAIL_CRON_MODE=0 in the local server environment and restart the local app. Do not
use mode 0 in production with the external Cron Job active.

Existing GMAIL_SYNC_INTERVAL_MINUTES overrides the default 360 minutes. Use 360 for
six-hour sync. GMAIL_SYNC_LOOKBACK_DAYS defaults to 365. Both are optional settings.
Existing tokens and stored receipts are unchanged. MongoDB will add scheduling fields
and the scheduler_locks collection automatically; no manual migration is required.

Sync Now and Rescan Billing Emails queue work for the scheduled worker. A scan may
require several Cron runs. The worker stores its fixed search window, pagination
position and remaining message IDs in MongoDB; last successful sync is only advanced
when the window completes. New-email scans use a 24-hour overlap; they are not Gmail
History API change-feed syncs. A rejected pagination token restarts the window.
The worker paces Gmail message/attachment requests, limits each batch to 40 message
IDs or approximately 90 seconds (between messages), and stops taking additional
accounts after approximately 10 minutes. Rate limits are deferred, not retried in
an immediate loop; retry-after is honored when supplied. Account and worker leases
prevent ordinary overlap. Invalid refresh tokens still require Google reauthorization.

Validation: parser and scheduling unit assertions, JS syntax, JSX parsing and worker
module import were checked. Live Google API requests, MongoDB lease behavior,
Hostinger cron path/env-file execution and full frontend build were not tested here.
