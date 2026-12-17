ASPIRE — SUBSCRIPTION VIEW PERMISSION AND MULTI-UNIT TICKETS
Apply after the latest simple-ticket-permissions-update.zip patch.

Users > Edit User > Permissions > View subscriptions.
This is a read-only permission. Staff with the checkbox enabled see the
Subscriptions tab and saved records. Managers and Department Users see only
subscriptions whose saved department name matches an allowed CRM department.
Administrators still create, edit and delete subscriptions and receive
existing system renewal notifications. Subscription records without a matching
department are not shown to department-scoped users. The new permission must
be explicitly enabled; an old dormant subscription grant does not enable it.
Existing billing sync remains removed.

Raise Ticket > Repair or Replacement: select department/employee, then search
and add each existing assigned item. Individual serial-number units are
selected individually; a legacy grouped assignment supports the quantity
currently held. The total is calculated automatically. A ticket can include
up to 100 units, including different items belonging to the same requester
target. Existing single-item tickets are compatible. New inventory and
additional quantity requests continue supporting manually entered quantities.
Server validates held quantity, ownership, duplicates and totals; ticket
creation does not change actual inventory or trigger assignment/repair.

PowerShell, from inventory-system repository root:
  Expand-Archive -Path ".\subscription-ticket-quantity-update.zip" -DestinationPath "." -Force
  node --test server/test/ticket-access.test.mjs server/test/ticket-quantity-subscription-access.test.mjs
  npm run build --prefix client
  git status --short
  git add client/src server/src server/test README-SUBSCRIPTION-TICKET-QUANTITY.txt
  git commit -m "Add subscription view permission and multi-unit tickets"
  git push origin main
Redeploy/restart the frontend and backend through Hostinger.
22 authorization and validation tests passed; source syntax checks passed.
No production build or live database testing performed in this workspace.
No new dependencies, environment variables or MongoDB migration required.
