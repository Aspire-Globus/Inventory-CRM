ASPIRE — TICKET PERMISSIONS UPDATE
Apply AFTER manager-department-tickets-update.zip. Extract this ZIP into your
existing inventory-system repository. No new dependencies or database migration.

Users > Add/Edit User > Role > Permissions > Ticket permissions:
- View tickets: Manager sees selected department(s), Department User/Staff sees
  their own requests. Manage all tickets overrides that ticket-only scope.
- Raise tickets: create tickets; otherwise button and direct API are blocked.
- Add ticket comments: comment on tickets the user can view.
- Manage all tickets (IT handler): status changes and access to every department's
  tickets. This is a deliberately explicit cross-department permission. Does not
  grant global inventory rights to department-scoped roles.
- Receive ticket notifications: in-app bell. Turn on for IT handlers to receive
  all ticket alerts. Without Manage all tickets, recipients receive their own
  ticket updates only.
Ticket view is required for other ticket permissions. Only admins can configure
these settings. Existing users retain legacy ticket access until edited.
Administrator always has all permissions. Staff permissions remain separate
from ticket permissions but are shown in the same Permissions card.
Standard and Full staff access presets do not grant global ticket management.
View only allows viewing but not creating, commenting or changing status.

PowerShell (repo root):
  Expand-Archive -Path ".\ticket-role-permissions-update.zip" -DestinationPath "." -Force
  node --test server/test/ticket-access.test.mjs
  npm run build --prefix client
  git status --short
  git add client/src server/src server/test README-TICKET-PERMISSIONS.txt
  git commit -m "Add configurable ticket permissions by role"
  git push origin main

Redeploy on Hostinger (frontend and backend). Test with a Manager, IT handler
and Department User. Try directly requesting ticket endpoints after revoking
the matching permission; expect HTTP 403. Test a disabled ticket bell separately
from legacy audit notifications. Existing tickets and users are retained.
Validation: 12 pure authorization tests passed. Modified JS/JSX parse checks
passed. Full production build and live MongoDB tests not run in this workspace.
