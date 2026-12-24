import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryUnitRows} from '../src/services/inventoryUnitRows.js';
const item=(n,assigned,damaged=0,extra={})=>({_id:'item1',name:'Lenovo',totalQuantity:n,assignedQuantity:assigned,outOfServiceQuantity:damaged,availableQuantity:n-assigned-damaged,...extra});
const emp=(id,name,quantity,extra={})=>({_id:id,item:'item1',employeeName:name,employeeCode:id,departmentName:'IT',quantity,returnedQuantity:0,...extra});
test('four pooled units appear as four rows and assignment serials are fetched once',()=>{
 const rows=inventoryUnitRows([item(4,4)],[emp('a','Rakesh',2,{serialNumbers:['S1','S2']}),emp('b','Sahil',2,{serialNumber:'S3'})]);
 assert.deepEqual(rows.map(r=>[r.holderName,r.serialNumber,r.totalQuantity]),[['Rakesh','S1',1],['Rakesh','S2',1],['Sahil','S3',1],['Sahil','N/A',1]]);
 assert.equal(new Set(rows.map(r=>r._id)).size,4);
 assert.ok(rows.every(r=>r.sourceItemId==='item1'&&r.legacyGrouped));
 assert.equal(rows.reduce((n,r)=>n+r.assignedQuantity,0),4);
});
test('current singleton uses inventory serial first, or falls back to assignment serial',()=>{
 const a=emp('a','A',1,{serialNumber:'ASSIGNED'});
 assert.equal(inventoryUnitRows([item(1,1,0,{serialNumber:'REGISTERED'})],[a])[0].serialNumber,'REGISTERED');
 const [r]=inventoryUnitRows([item(1,1)],[a]);
 assert.equal(r.serialNumber,'ASSIGNED');assert.equal(r._id,'item1');assert.equal(r.legacyGrouped,false);
});
test('partially returned group does not assign unknown serial to remaining unit',()=>{
 const [held,available]=inventoryUnitRows([item(2,1)],[emp('a','A',2,{returnedQuantity:1,serialNumbers:['S1','S2']})]);
 assert.equal(held.serialNumber,'N/A');assert.equal(held.assetState,'Assigned');
 assert.equal(available.serialNumber,'N/A');assert.equal(available.assetState,'Available');
});
test('department assignments and repairs remain distinct from available stock',()=>{
 const rows=inventoryUnitRows([item(3,1,1)],[],[{_id:'d',item:'item1',departmentName:'HR',quantity:1,serialNumber:'D1'}],[{_id:'r',item:'item1',quantity:1}]);
 assert.deepEqual(rows.map(r=>r.assetState),['Assigned','In repair','Available']);
 assert.equal(rows[0].departmentName,'HR');assert.equal(rows[0].serialNumber,'D1');
});
test('counter discrepancies remain a review row with original counts; zero stock does not create a unit',()=>{
 const [r]=inventoryUnitRows([item(4,4)],[emp('a','A',2)]);
 assert.equal(r.needsReview,true);assert.equal(r.totalQuantity,4);
 assert.equal(inventoryUnitRows([item(0,0)])[0].totalQuantity,0);
});
test('duplicate serials flagged and no unavailable units invented',()=>{
 const rows=inventoryUnitRows([item(2,2)],[emp('a','A',1,{serialNumber:'ABC'}),emp('b','B',1,{serialNumber:'abc'})]);
 assert.ok(rows.every(r=>r.serialConflict));assert.equal(rows.filter(r=>r.availableQuantity).length,0);
});

test('placeholder inventory serial does not hide an actual assignment serial; unknown displays N/A',()=>{
  const [r]=inventoryUnitRows([item(1,1,0,{serialNumber:'N/A'})],[emp('a','A',1,{serialNumber:'S1'})]);
  assert.equal(r.serialNumber,'S1');
  assert.equal(inventoryUnitRows([item(1,0,0,{serialNumber:'N/A'})])[0].serialNumber,'N/A');
});
