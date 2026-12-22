ASPIRE INVENTORY SYSTEM — COMPLETE RECENT SUBSCRIPTION UPDATE (STAGING ONLY)

Includes optional Membership plan, Department / Employees or Super Admin assignment,
multi-select for Baltej Barar, Rajwinder Kaur and Angad Singh, list/search/Used by
filter, add/view permissions, and updated CSV import. Unassigned is not available
for new or edited subscriptions. Existing legacy records are retained; older
single-name records are supported, and existing names outside the three allowed
names must be reselected when editing. The legacy scalar superAdminName contains
the first selected name for older consumers. The array superAdminNames is
authoritative. The names are labels, not login identities or permission grants.

Administrators can add/edit/delete/import. IT Admin (API Staff) with View and Add
can create subscriptions for any department or Super Admin. Managers with View
can see all subscriptions; with Add they can create only for their assigned
departments. CSV import remains administrator-only.

INSTALL
1. Back up your local project files (including any uncommitted changes) before
   replacing files. This archive contains full replacement files, including shared
   Users, API and OpenAPI files from the available source. Review git diff after
   extraction and retain any newer unrelated local edits.
2. Stop local Node server. Confirm git branch --show-current is staging.
3. Ensure server/.env points only to the local staging MongoDB, production CRM
   integration is disabled, and no live services are configured for staging.
   This ZIP includes no .env, database data, credentials or deployment settings.
4. From project root (where the ZIP is saved):
   Expand-Archive -Path ".\subscription-complete-staging-update.zip" -DestinationPath "." -Force
   npm run build --prefix client
   npm run dev
5. Open local app (port 5000 if using the Express-served build); hard refresh.
   If using Vite separately, run npm run dev --prefix client in a second terminal.
6. Admin > Users > edit Manager or IT Admin > enable View and Add subscriptions
   as required. Test Add Subscription, Super Admin names (one, two, all three),
   blank Membership plan, editing, changing assignment type, search, CSV import,
   and Manager department permission limits. Do not push or deploy to main.

CSV:
Download a fresh template from the app or use subscription-import-template.csv.
The previous CSV format also works for department subscriptions. For shared
Super Admin subscriptions use the new Assignment type and Super Admin names
columns; separate names with semicolons. Department and Employee IDs must be
blank for Super Admin. One record = one subscription; totals are not multiplied
by number of Super Admins. Existing matching import records are skipped, not
updated.

TESTS: 141 automated Node tests passed in the workspace. One unrelated
department-assignment integration test was excluded because Express dependencies
are not installed in this workspace. Server syntax checks passed. Full Vite
build, authenticated browser test and live MongoDB integration were not executed.
