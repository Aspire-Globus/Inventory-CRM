IT Admin display label (frontend only)
=====================================
Apply after the Admin ticket inbox update. No server files are included.
The account role remains Staff in the database, API requests/responses,
permission checks and ticket source keys. Existing role permissions are unchanged.
The UI displays IT Admin in the Users role select/list, profile, top bar,
ticket source tab, audit role details and user recycle-bin summaries.
The legacy global search API calls every non-Admin account Staff; the UI
omits that ambiguous suffix on search users instead of mislabeling Managers.
To verify, edit a Staff user: select IT Admin and save, then confirm the
request and response both contain role: Staff. Log in and verify the
profile and ticket behavior. Administrator and Manager remain unchanged.
96 local regression tests passed; all changed JSX files parsed.
Live deployment verification is pending.
