IT Admin ticket inbox update
============================
Apply atop the latest frontend role label and Admin ticket inbox updates.
Deploy client and server together. The API/database role remains Staff.

My Tickets:
- Only tickets raised by the logged-in IT Admin, including existing older
  requests, with all statuses shown by default so replies are visible.
- Keep Raise Ticket for eligible Staff. New requests return to My Tickets.
- View administrator replies and status changes; send follow-up replies.
- Staff cannot change the status of their own ticket (including old department
  requests); only the existing authorized administrator can handle own stock.

Manager Tickets:
- Available only to Staff with the existing IT ticket handler permission.
- Shows incoming Manager/legacy Department User requests, not own requests.
- Open is default when selecting the tab; review and send reply or use allowed
  status actions with a note. No new permission or role values.
- Other/legacy tab appears only if authorized incoming records cannot be
  classified as Manager requests, preserving existing records and access.

Each source has independent totals/status/unread notification counts; the
sidebar badge still covers all authorized ticket notifications. Notification
links open the correct source tab. Queries and counts preserve existing
scope, including privacy of other Staff stock tickets.

Regular Staff without IT handling access see only My Tickets. Administrator
and Manager inboxes remain as before. No data migration/delete required.

Verification: 101 Node regression tests passed; JSX and server syntax checks.
After deploy verify a staff ticket with an admin reply and a separate manager
ticket; confirm both tabs and unread counts, and confirm own status change is
rejected even by direct API call. Verify non-handler Staff cannot see manager
tickets. Live browser/database verification still required.
