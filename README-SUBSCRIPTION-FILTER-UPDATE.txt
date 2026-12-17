Subscription filters and default tab

Extract into the inventory-system project root.
Purchase date controls: All dates, Last 3 months, Last 6 months, Custom range.
One, two and twelve month presets are removed.
3/6 month ranges are rolling calendar months including today (India date).
Custom From/To dates remain inclusive; Reset clears the date and other filters.
Active is the initial tab. It includes current memberships due today or
expiring within five days; those rows retain their distinct badges and remain
available in the Expiring soon and Due today tabs, so these counts overlap.
Expired and inactive memberships are not included in Active.
Saving an edit keeps the current selected tab.
Other subscription fields, alerts and permissions are unchanged.

Frontend-only update; no migration or dependencies.
Build: npm run build --prefix client
Tests: node --test client/tests/*.test.mjs server/test/*.test.mjs
42 tests passed; changed JSX parsed successfully.
Full production build and live browser verification not run here.
