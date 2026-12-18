STAFF INVENTORY TICKET UPDATE
============================
Install by extracting into the inventory-system project root, preserving client/
and server/ paths. Back up/review any local changes before replacing files.
Includes the prior ticket serial saving/display and ticket status/read count fixes.

Staff role (when Raise tickets permission is enabled):
- Separate Raise Inventory Ticket form, sent to administrators.
- New inventory: choose a category, enter new item name and quantity.
- Low stock: select an active inventory item; see current total and available
  stock (total minus assigned minus damaged/in repair). Server records a snapshot
  of those quantities at submission for administrators to review.
- Both include priority, reason, requested quantity (1–100), optional photo
  (multipart FormData). No department, employee or serial-number field.
- Restock requests can be raised proactively even if stock isn't yet below its
  alert threshold. No inventory quantity is changed by creating a ticket or
  approving it. Receive actual stock using the existing inventory workflow.

Manager: the existing department/employee ticket form and workflow are preserved.
Existing IT handlers can continue handling department tickets. Stock requests
are visible to their own requester and administrators; IT handlers cannot approve
their own or other staff stock requests. Existing records are left unchanged.

Admin: stock tickets appear in the regular Tickets page, with the inventory stock
label, Low stock type filter, snapshot details and notification counts.
Use existing status workflow to approve/reject/resolve or comment.
The requester sees status/comment updates; no new permissions checkbox required.

Verification:
1. Login as Staff with Raise tickets enabled.
2. Submit New inventory (Mouse, Wireless mouse, qty 10, Normal, backups needed).
3. Submit Low stock (choose an active catalog item, qty 5, High).
4. Verify administrator receives alerts, sees saved fields and can change status.
5. Verify the submitting staff sees updates and cannot change status, and a
   different IT handler cannot list, view or manage that stock request.
6. Login as Manager: verify original form and department ticket flow.
7. Verify quantity, serial display and ticket notification counts still work.

86 local Node regression tests passed; both JSX files parsed; server JS checked.
No production deployment or live database/browser test was performed.
