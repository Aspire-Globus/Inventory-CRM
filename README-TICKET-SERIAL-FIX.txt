Ticket serial number fix
========================
Cause: the POST /tickets route previously only populated serialNumber for a single
linked repair/replacement assignment. It discarded serialNumber for new inventory,
additional quantity and other requests. The local Raise Ticket form also did not
include a serial input for these request types.

Changes:
- Optional serial number field, transmitted as multipart FormData and saved on the
  ticket. Blank is allowed since a requested new unit may not yet have a serial.
- Repair/replacement uses the authorised selected assignment serial(s) as before.
  Legacy employee assignment serial arrays are supported for display/snapshots;
  they describe the recorded group, not necessarily a specific unit in a group.
- Ticket details show saved serials, including a single existing snapshot fallback.
  Multiple linked items retain their own serials in the requested-items table.
- Search also matches ticket serialNumber. Existing tab counts/read update included.
- No database schema change; existing ticket records are not modified. A previously
  discarded serial cannot be reconstructed safely unless it was stored in a snapshot.

Extract at the project root (client and server directories). Review replacements
against any custom changes before committing/deploying the client and server.
Test by raising a New inventory ticket with TEST-SN-001, reopening it in both
manager and administrator accounts, and searching TEST-SN-001. Repeat with a linked
Repair ticket and a Replacement ticket with two selected units. A request without
a known serial should show Not provided.

Local validation: 80 Node regression tests passed; Tickets.jsx parsed successfully;
server route syntax checked. Production deployment and live API/database verification
still required.
