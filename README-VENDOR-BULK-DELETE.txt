Vendor deletion and selective bulk deletion update

Extract into inventory-system root, after the previous subscription/ticket/assignment updates.
Deploy frontend AND backend together.

Repairs > Vendors:
- Delete one vendor or select multiple filtered vendor rows and Delete selected.
- Requires existing Inventory and Delete permissions.
- Vendors go to Recycle Bin; repair records (including ongoing repairs) are kept.
- Removed vendors no longer appear in the repair vendor dropdown.
- Vendor names inferred from old repairs can also be deleted.
- A minimal name/identity marker remains even after permanent deletion/expiry,
  to prevent historical records from automatically recreating the vendor.
  Contact information is removed from that marker.
- Restore from Recycle Bin to recover vendor details.
- After permanent deletion/expiry, an explicit Add Vendor can use the same name again.

Recycle Bin:
- Vendors tab, single restore and single permanent delete.
- Select individual records or all on the current page (up to 100), then
  Delete selected permanently. Unselected records are untouched.
- Permanent deletion remains admin-only; existing Restore permissions are retained.
- Empty Recycle Bin still works as before.

No migration or new dependencies required. Uses the MongoDB transaction support
already required for department assignments.

Test locally: node --test server/test/*.test.mjs
Build: npm run build --prefix client
Validation: 37 automated tests passed; changed JSX and backend syntax checked.
No live database or complete frontend build was run here.
Suggested live checks: delete a test vendor, verify it disappears from the dropdown,
restore it, delete it again, bulk purge a selected test record and verify an
unselected record remains.
