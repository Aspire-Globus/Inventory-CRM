import test from 'node:test';
import assert from 'node:assert/strict';
import { unreadNotificationFilters, countUnreadTickets } from '../src/services/notificationCounts.js';
import { ticketNotificationScope } from '../src/services/ticketAccess.js';

test('admin ticket badge intersects the existing notification visibility', () => {
  const scope = { $nor: [{ entity: 'Subscription', action: 'subscription_renewal', 'meta.estimated': true }] };
  const { total, tickets } = unreadNotificationFilters(scope, 'admin');
  assert.deepEqual(total, { ...scope, readBy: { $ne: 'admin' } });
  assert.deepEqual(tickets, { $and: [total, { entity: 'Ticket' }] });
});

test('manager ticket badge retains requester and department restrictions', () => {
  const user = { _id: 'manager', role: 'Manager', departmentIds: ['dept1'] };
  const { total, tickets } = unreadNotificationFilters(ticketNotificationScope(user), user._id);
  assert.deepEqual(total, {
    entity: 'Ticket', 'meta.requesterId': 'manager',
    'meta.departmentId': { $in: ['dept1'] }, readBy: { $ne: 'manager' },
  });
  assert.deepEqual(tickets, { $and: [total, { entity: 'Ticket' }] });
});

test('staff audit visibility is preserved without counting non-ticket notifications in ticket badge', () => {
  const scope = { $or: [{ entity: 'Ticket', 'meta.requesterId': 'staff' }, { entity: { $nin: ['Ticket', 'Subscription'] } }] };
  const { total, tickets } = unreadNotificationFilters(scope, 'staff');
  assert.deepEqual(total, { ...scope, readBy: { $ne: 'staff' } });
  assert.deepEqual(tickets, { $and: [total, { entity: 'Ticket' }] });
});

test('denied ticket scope cannot be widened by applying the badge filter', () => {
  const scope = ticketNotificationScope({ _id: 'staff', role: 'Staff', ticketPermissions: [] });
  const { total, tickets } = unreadNotificationFilters(scope, 'staff');
  assert.deepEqual(total, { _id: { $exists: false }, readBy: { $ne: 'staff' } });
  assert.deepEqual(tickets, { $and: [total, { entity: 'Ticket' }] });
});

test('sidebar counts distinct existing accessible ticket IDs, not notifications',async()=>{
 const user={role:'Manager',_id:'m',departmentIds:['IT']};
 const {tickets}=unreadNotificationFilters(ticketNotificationScope(user),user._id);
 const count=await countUnreadTickets(user,tickets,async filter=>{
   assert.deepEqual(filter,tickets);
   return ['a','b',null,'deleted'];
 },async filter=>{
   assert.deepEqual(filter,{$and:[{department:{$in:['IT']}},{_id:{$in:['a','b','deleted']}}]});
   return 2;
 });
 assert.equal(count,2);
});
test('no unread IDs skips ticket query',async()=>{
 assert.equal(await countUnreadTickets({role:'Admin'}, {},async()=>[],()=>{throw new Error('unexpected query')}),0);
});
