Aspire System Management — Employee Item Configuration Update

Changes:
1. Employee detail API now includes each assignment's linked item configuration (model/specs).
2. Employee Inventory > Assigned Items now shows a Configuration column.
3. Employee Inventory > All Assignments also shows a Configuration column.
4. Existing item/category snapshot behavior remains unchanged.

Files to replace:
- client/src/pages/EmployeeDetail.jsx
- server/src/routes/employees.js

No .env files, secrets, Git metadata, or node_modules are included.
