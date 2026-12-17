// Run once from the project after applying the manual-subscriptions-only update.
import { rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root=new URL('../',import.meta.url);
const obsolete=[
 'client/src/components/GmailSubscriptions.jsx',
 'server/src/routes/gmail.js',
 'server/src/models/GmailAccount.js',
 'server/src/models/GmailDetection.js',
 'server/src/models/GmailState.js',
 'server/src/services/gmailService.js',
 'server/src/services/gmailSchedule.js',
 'server/src/services/gmailSyncErrors.js',
 'server/src/services/billingAlertRows.mjs',
 'server/src/services/billingEvidence.js',
 'server/src/services/forwardedBilling.js',
 'server/src/services/invoiceParser.js',
 'server/src/services/structuredInvoice.js',
 'server/src/services/subscriptionDetector.js',
 'server/src/scripts/remove-personal-gmail.js',
 'server/tests/attachment-billing.test.mjs',
 'server/tests/billing-evidence.test.mjs',
 'server/tests/forwarded-billing.test.mjs',
 'server/tests/gmail-cron-schedule.test.mjs',
 'server/tests/gmail-sync-parser.test.mjs',
 'CRON-UPDATE-README.txt',
];
for (const file of obsolete) {
 const path=fileURLToPath(new URL(file,root));
 if(existsSync(path)){rmSync(path); console.log('Removed obsolete file:',file);}
}
console.log('Source cleanup complete. No database changes were made.');
