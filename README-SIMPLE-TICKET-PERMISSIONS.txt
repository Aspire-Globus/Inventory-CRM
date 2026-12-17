ASPIRE — SINGLE RAISE TICKETS PERMISSION
Apply after the previous manager-department-tickets and ticket-role-permissions patches.
The staff Permissions card now has the seven requested existing options and one
new option: Raise tickets. There is no separate ticket permissions section.
For department-restricted Manager/Department User roles, only the applicable
Raise tickets checkbox appears; department inventory restrictions are unchanged.

Checked: requester can view authorized tickets, raise a ticket, comment and
receive its updates. Unchecked: regular requester ticket access is disabled.
Administrators still have all permissions. Only administrators manage login
accounts; the previous Manage Staff login accounts checkbox is removed.

IT HANDLER: Go to Users > edit the responsible IT person's account.
Set Designation to IT (exact word, case-insensitive) and Save User.
The backend records the IT handler flag on this administrator-only operation.
This person can view/manage all tickets and receives new ticket alerts regardless
of the Raise tickets checkbox. Check Raise tickets only if they should also raise
requests. Changing the designation in Users to another value revokes IT ticket
management. Designation is now read-only in My Profile, to avoid a self-grant.
Previously configured handlers whose designation is not IT no longer manage
all tickets. Existing IT users lacking the trusted handler flag must be edited
and saved by an administrator once.

Existing account Raise tickets settings are derived from the previous setting.
Older accounts without any explicit settings retain their previous access;
new users have the checkbox off until an administrator enables it.
No database migration, environment variable, or npm package is needed.

PowerShell (from inventory-system root):
  Expand-Archive -Path ".\simple-ticket-permissions-update.zip" -DestinationPath "." -Force
  node --test server/test/ticket-access.test.mjs
  npm run build --prefix client
  git status --short
  git add client/src server/src server/test README-SIMPLE-TICKET-PERMISSIONS.txt
  git commit -m "Simplify ticket permissions"
  git push origin main
Redeploy/restart frontend and backend through Hostinger.
13 authorization tests passed. Modified JS/JSX syntax validated. Full production
build and live MongoDB/Hostinger verification not run in this workspace.
