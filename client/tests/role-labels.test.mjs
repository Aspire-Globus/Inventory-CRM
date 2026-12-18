import test from 'node:test';
import assert from 'node:assert/strict';
import {displayStaffRole,accountRoleLabel,userSummaryLabel,userSearchSubtitle,notificationMessageLabel} from '../src/components/roleLabels.mjs';
test('Staff display label changes without mutating user roles',()=>{
 const user={role:'Staff'};
 assert.equal(accountRoleLabel(user.role),'IT Admin');
 assert.equal(user.role,'Staff');
 assert.equal(accountRoleLabel('Admin'),'Administrator');
 assert.equal(accountRoleLabel('Manager'),'Manager');
 assert.equal(displayStaffRole('Admin'),'Admin');
 assert.equal(displayStaffRole('Department User'),'Department User');
});
test('only structured role suffix is changed in recycle bin; ambiguous search roles omitted',()=>{
 assert.equal(userSummaryLabel('staff@example.com · Staff'),'staff@example.com · IT Admin');
 assert.equal(userSummaryLabel('staff@example.com · Manager'),'staff@example.com · Manager');
 assert.equal(userSearchSubtitle('staff@example.com · Staff'),'staff@example.com');
 assert.equal(userSearchSubtitle('admin@example.com · Administrator'),'admin@example.com · Administrator');
});
test('only the known role phrase in user creation audit messages is rendered differently',()=>{
 const n={entity:'User',action:'created',message:'Administrator created Staff login for Staff Member (staff@example.com)'};
 assert.equal(notificationMessageLabel(n),'Administrator created IT Admin login for Staff Member (staff@example.com)');
 assert.match(n.message,/created Staff login/);
 assert.equal(notificationMessageLabel({entity:'Ticket',action:'created',message:'Staff needs a keyboard'}),'Staff needs a keyboard');
});
