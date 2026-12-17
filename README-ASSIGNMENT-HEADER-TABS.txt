Assignment header tabs layout

Extract into the project root after the prior department assignment photo fix.
The Employee Assignments and Department Assignments switch now sits beside the
Assignments heading, with a teal active state and distinct icons. Assign Item
stays on the right on wider screens. Buttons wrap on smaller screens.
Status filters remain in the listing card. Existing URL and department filter,
assign actions, role permissions and saved photo edit behavior are unchanged.
The redundant department subtitle was removed so both headers match.

Frontend-only update. Build: npm run build --prefix client
38 existing automated tests passed, and the 3 changed JSX files parse.
Full production build and browser layout testing were not run here.
