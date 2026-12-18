Ticket status tab totals and read notification update

Extract this ZIP into inventory-system root, replacing matching code files. Build and deploy both client and server. Hard-refresh browser after deployment.
- All Tickets, Open, Approved, In Progress, Resolved and Rejected each show the number of tickets matching the other current filters, across all pages.
- A separate red badge shows unread ticket notification count for the current user, grouped by the ticket's CURRENT status. Rows with unread notifications also show a red badge.
- The previous red sidebar ticket badge and bell remain; viewing details acknowledges only that ticket's notifications that existed when details were requested. Red badges reduce; actual status totals do not. Opening a list tab by itself does not mark individual tickets read. Refresh updates inside details or reopen a ticket to see and acknowledge newer updates.
- The system keeps unread notifications belonging to other tickets and other users unchanged; existing Manager department scoping and notification recipient rules remain in place.
- The list updates in the background every 10 seconds and after successful ticket/notification actions, without reloading the page.
- No dependency or database migration. Unit checks: node --test client/tests/*.test.mjs server/test/*.test.mjs
- Live check: raise a test ticket as a Manager, open Admin portal, verify Open total/red count; View ticket and verify red count disappears. Approve, resolve, or reject as appropriate; total moves to correct status tab. Open ticket in Manager portal to acknowledge update; verify Admin and Manager read state are independent.
