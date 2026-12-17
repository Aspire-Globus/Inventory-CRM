ASPIRE INVENTORY — DEPARTMENT ACCESS, MANAGER AND TICKETS
-------------------------------------------------------
This patch is based on the last working source snapshot in this chat.
Apply to the existing inventory-system repository root; replace only the
files included in the ZIP. Do not replace .env or MongoDB data.

Deployment in PowerShell, from the repository root:
  Expand-Archive -Path ".\manager-department-tickets-update.zip" -DestinationPath "." -Force
  node --test server/test/ticket-access.test.mjs
  npm run build --prefix client
  git status --short
  git add client/src server/src server/test README-TICKETS-MANAGER.txt
  git commit -m "Add department scoped manager access and tickets"
  git push origin main
Redeploy and restart the Node application on Hostinger.
No new dependencies, secrets, Gmail configuration or cron jobs required.

SETUP (Administrator):
1. Users > Add User / Edit user. Select Manager or Department User.
2. Select one or more departments from live CRM-synced departments.
3. For the actual IT person, open Users > Edit the existing IT login.
   Keep their existing role if appropriate. Enable "IT ticket handler".
   This explicit flag is required: designation alone is NOT an access grant.
4. Save. Ask test accounts to log out and log back in.
   Existing Staff and Admin roles retain previous access.
   Only admins may configure scoped accounts and IT handlers.
5. Manager: reads current assets of selected department(s), sees department
   tickets, creates tickets and comments. Department User: same inventory
   scope, but reads only own tickets.
6. IT handlers and administrators see/manage all tickets and get in-app
   bell notifications for new tickets, status updates and comments.
   Requester receives those same ticket updates. No outgoing email/SMS.

TEST:
- Create a Manager for HR and a Department User for IT.
- Sign into the Manager: verify only HR employee and department assets,
  including currently assigned items held by inactive employees.
- Try opening /inventory or /users directly; the app redirects.
- Using a Manager token, confirm /api/items, /api/employees, /api/reports
  and /api/assignments return 403; /api/my-departments returns only HR.
- Raise new inventory ticket; select department, target, item and quantity.
  Check IT handler and Admin bells. Open the link from the notification.
- Raise repair/replacement using a currently held asset. Try selecting
  another department's asset through a forged API body: must be rejected.
- IT/Admin approves or rejects and leaves a note. Requester sees the update.
- Try direct status API using ordinary Manager token: must return 403.
- Verify another department user cannot open that ticket or photo by ID.
- For fulfillment, use existing Assignments or Repairs workflow (links
  in ticket details) and then mark ticket resolved. Ticket status itself
  does not adjust stock or create repairs; this avoids phantom stock changes.
- Attachments are multipart images (max 5 MB), stored in MongoDB and
  downloaded through a ticket-authorized endpoint, not public upload URLs.

VALIDATION:
6 pure authorization tests passed. Modified server JS and client JSX
syntax checked. No dependencies installed in this workspace; full Vite
build, MongoDB-backed API tests and live deployment must be performed locally.
