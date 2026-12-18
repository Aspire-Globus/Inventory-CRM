Staff new category request update
=================================
Apply on top of the Staff inventory ticket update already installed.
New inventory requests can select an existing category or click
+ Request new category in or below the dropdown. Enter the new category
name and inventory item name, quantity, priority and reason. The
administrator sees the saved category as New category requested.
If the exact typed category already exists, it is saved as an existing
category. Requests do not create stock or category master records.
Low stock requests still require a real existing active inventory item.
The Manager form, admin approval, notifications and serial fixes are unchanged.
Test: raise a Staff New inventory ticket with a category not in the dropdown
(e.g. Conference audio equipment) and item name (Wireless conference speaker).
Verify the Admin details, notification, and existing category list.
89 local regression tests passed; JSX and server syntax checks passed.
Live deployment verification is pending.
