import test from 'node:test';
import assert from 'node:assert/strict';
import { departmentAssignmentEditPatch } from '../src/services/departmentAssignmentEdit.js';

const validators = {
  normalizeSerial: v => { if (!v?.trim()) throw Error('Serial required'); return v.trim().toUpperCase() === 'NA' ? 'N/A' : v.trim(); },
  assignedName: v => { if (!v?.trim()) throw Error('Name required'); return v.trim(); },
};
const edit = (body, photo = '') => departmentAssignmentEditPatch(body, photo, validators);
const original = { serialNumber: 'old', photo: '/uploads/department-assignments/original.png', location: 'IT room', notes: 'Original notes', assignedItemName: 'Monitor', quantity: 1 };

test('serial-only edit keeps the original image and all other data', () => {
  const patch = edit({ serialNumber: ' new ' });
  assert.deepEqual(patch, { serialNumber: 'new' });
  assert.deepEqual({ ...original, ...patch }, { ...original, serialNumber: 'new' });
});
test('empty photo field or omitted file never clears stored image', () => {
  for (const body of [{}, { photo: '' }, { photo: null }, { photo: '/uploads/other.png' }]) {
    assert.equal(Object.hasOwn(edit(body), 'photo'), false);
  }
});
test('new uploaded file replaces only the edited assignment photo', () => {
  const photo = '/uploads/department-assignments/new.webp';
  assert.deepEqual(edit({}, photo), { photo });
  assert.equal(original.photo, '/uploads/department-assignments/original.png');
});
test('optional notes and location can intentionally be cleared; other fields cannot be mass-assigned', () => {
  assert.deepEqual(edit({ notes: '', location: '  ', quantity: 99, item: 'other', department: 'other' }), { notes: '', location: '' });
});
test('serial and name validators are still used', () => {
  assert.throws(() => edit({ serialNumber: '' }), /Serial required/);
  assert.throws(() => edit({ assignedItemName: '' }), /Name required/);
  assert.deepEqual(edit({ serialNumber: 'NA', assignedItemName: ' Desk ' }), { serialNumber: 'N/A', assignedItemName: 'Desk' });
});
