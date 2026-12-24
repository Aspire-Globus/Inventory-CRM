import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePermissions, staffCan, inventoryWritePermission } from '../src/services/inventoryPermissions.js';

const allowed = ['inventoryAdd','inventoryEdit','assignments','delete','notifications','recycleBin','subscriptionsView','subscriptions','users'];
const can = (grants, key) => staffCan(grants, key, allowed);
test('add-only account cannot edit or obtain legacy combined access', () => {
  assert.equal(can(['inventoryAdd'], 'inventoryAdd'), true);
  assert.equal(can(['inventoryAdd'], 'inventoryEdit'), false);
  assert.equal(can(['inventoryAdd'], 'inventory'), false);
});
test('edit-only account cannot create or import new inventory', () => {
  assert.equal(can(['inventoryEdit'], inventoryWritePermission('POST')), false);
  assert.equal(can(['inventoryEdit'], inventoryWritePermission('PUT')), true);
  assert.equal(can(['inventoryEdit'], inventoryWritePermission('PATCH')), true);
});
test('legacy inventory grant preserves both rights and independent selection survives save', () => {
  assert.deepEqual(normalizePermissions(['inventory', 'inventoryEdit', 'assignments'], allowed), ['inventoryAdd','inventoryEdit','assignments']);
  assert.deepEqual(normalizePermissions(['inventoryAdd'], allowed), ['inventoryAdd']);
  assert.equal(can(['inventory'], 'inventoryEdit'), true);
  assert.equal(can(['inventory'], 'inventoryAdd'), true);
});
test('retired employee/department permissions never grant staff access', () => {
  const grants = ['departments','employees','inventory','notifications','unknown'];
  assert.equal(can(grants, 'departments'), false);
  assert.equal(can(grants, 'employees'), false);
  assert.deepEqual(normalizePermissions(grants, allowed), ['inventoryAdd','inventoryEdit','notifications']);
});
test('read requests are independent of write permission; deletion requires edit plus delete at middleware', () => {
  assert.equal(inventoryWritePermission('GET'), null);
  assert.equal(inventoryWritePermission('HEAD'), null);
  assert.equal(inventoryWritePermission('DELETE'), 'inventoryEdit');
  assert.equal(can(['inventoryAdd','delete'], inventoryWritePermission('DELETE')), false);
});
test('other independent permissions stay unchanged and none cannot add or edit', () => {
  assert.equal(can([], 'inventoryAdd'), false);
  assert.equal(can([], 'inventoryEdit'), false);
  assert.equal(can(['assignments'], 'assignments'), true);
  assert.equal(can(['subscriptions','users'], 'subscriptions'), false);
  assert.equal(can(['subscriptions','users'], 'users'), false);
});
