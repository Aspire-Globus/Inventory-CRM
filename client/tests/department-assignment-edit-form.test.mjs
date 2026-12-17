import test from 'node:test';
import assert from 'node:assert/strict';
import { departmentAssignmentEditFormData } from '../src/components/departmentAssignmentEdit.mjs';
const saved = { serialNumber: '4445', assignedItemName: 'QA Testing', location: 'test test 123456', notes: 'Keep notes', photo: '/uploads/old.jpg', quantity: 1 };

test('location-only edit includes unchanged serial and all saved editable text fields', () => {
  const data = departmentAssignmentEditFormData({...saved,location:'New room'});
  assert.deepEqual(Object.fromEntries(data),{serialNumber:'4445',assignedItemName:'QA Testing',location:'New room',notes:'Keep notes'});
  assert.equal(data.has('photo'),false);
});
test('notes-only edit includes the existing serial and location', () => {
  const data = departmentAssignmentEditFormData({...saved,notes:''});
  assert.equal(data.get('serialNumber'),'4445');
  assert.equal(data.get('location'),saved.location);
  assert.equal(data.get('notes'),'');
});
test('replacement photo submitted only when selected, alongside unchanged serial', () => {
  const replacement=new Blob(['test'],{type:'image/png'});
  const data=departmentAssignmentEditFormData(saved,replacement);
  assert.equal(data.get('serialNumber'),'4445');
  assert.equal(data.getAll('photo').length,1);
  assert.equal(data.get('photo').type,'image/png');
  assert.equal(data.has('quantity'),false);
});
