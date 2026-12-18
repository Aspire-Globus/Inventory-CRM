Admin ticket inbox update
=========================
Apply on top of the latest Staff new-category ticket update. Extract at the
project root and deploy both client and server together.

- Admin cannot raise tickets in the UI or via the API. Existing Admin-created
  tickets are retained. Staff and Manager creation permissions are unchanged.
- Staff Tickets and Manager Tickets are independent server-side lists, each
  with its own counts and unread badges. Open is the default status when
  entering either tab. All Tickets within each tab shows all its statuses.
- New tickets store the requester's role at creation. Legacy stock tickets
  are Staff requests; older department tickets without a saved role use
  the current requester account role. Legacy Department User requests are
  grouped with Manager department requests. Old Admin-created tickets and
  records with unknown/deleted requesters appear in Other / legacy tickets
  (shown only when needed). No ticket data is removed.
- Review opens ticket details, response history, mandatory reply/update
  note, Send reply and the allowed Approve / Reject / Mark in progress /
  Resolve actions. The requester gets the existing ticket notifications.
- Notifications open the correct ticket and select its corresponding
  Admin source tab. Viewing clears only the user's viewed ticket alerts.
- Staff/Manager form, IT ticket handling, stock snapshots, new category
  requests, serial numbers and existing permissions remain intact.
- Approval is not automatic stock receipt or assignment.

Test after deployment:
1. Raise a new Staff inventory request and a Manager department request.
2. Login Admin: verify Manager and Staff tickets never mix, new open tickets
   show by default, and source/status/unread counts match.
3. Try /tickets?raise=1 as Admin; no form should open. API creation is denied.
4. Review a Staff ticket, send reply, then approve with a response note.
   Verify the requester sees the reply, status and unread notification.
5. Open a Manager notification from the bell and confirm correct source tab.
6. Confirm legacy tickets remain accessible if their accounts are missing,
   and old Admin-created requests are in Other / legacy tickets.
7. Confirm staff and managers can still create and respond as before.

93 local regression tests passed; JSX parsing and server syntax checks passed.
No production deployment or browser/database integration test performed.
