ASPIRE SYSTEM MANAGEMENT — REMOVE BILLING EMAIL INTEGRATION

This update is based on inventory-system(4).zip and the previous subscription form and department links updates.
It removes the entire billing-email UI and automatic email extraction, removes Gmail API endpoints and polling,
removes Gmail / PDF parser dependencies, and disables Gmail cron work. Saved subscriptions and their renewal reminders
remain. Previously generated email-based renewal notifications are hidden. Add/edit/delete and filters still work.

1. Back up the project and database. Extract the ZIP into the existing inventory-system project directory.
2. Run from the project root (PowerShell):
   node scripts/remove-billing-email-source.js
   npm run build --prefix client
   git status
   git add -A -- client/src server/src server/tests server/package.json server/package-lock.json scripts/remove-billing-email-source.js CRON-UPDATE-README.txt README-MANUAL-SUBSCRIPTIONS-ONLY.txt
   git commit -m "Remove billing email integration and keep manual subscriptions"
   git push origin main
3. Redeploy and restart the Node app on Hostinger. Keep the existing scripts/cron.js schedule for saved
   subscription notifications. For a server that does not run external cron, set SUBSCRIPTION_CRON_MODE=0 to
   activate in-process saved-subscription reminders. The legacy GMAIL_CRON_MODE is accepted only as a scheduling
   compatibility setting. It no longer enables Gmail sync.
4. Clean up previously imported Gmail data AFTER deploying the new version and stopping any older app processes.
   From the project root, using the environment that connects to the intended database:
   node server/src/scripts/purge-billing-email-data.js
   Verify the displayed database and record counts. Back up before permanently deleting.
   node server/src/scripts/purge-billing-email-data.js --apply
   This deletes only gmailaccounts, gmaildetections, gmailstates, and previously generated estimated subscription
   renewal notifications. It does not delete saved subscriptions (including previously reviewed and saved records),
   inventory, employees, or actual Gmail messages. No deletion happens during a normal deployment.
5. Separately revoke the old application's Google account authorizations if you want to disconnect it at Google
   as well. Remove unused GMAIL_* credentials from Hostinger and local environment settings, but retain
   SUBSCRIPTION_CRON_MODE=0 if you use the in-process scheduler. Never commit credentials.

Tests: nine current Node tests passed; JSX and changed server syntax passed. No production deploy, live database
connection or data deletion was performed. The full Vite production build should be run locally before deployment.
