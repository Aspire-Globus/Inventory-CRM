import test from 'node:test';
import assert from 'node:assert/strict';
import { planGroup } from '../src/services/inventoryUnitMigration.js';
const item=(totalQuantity,assignedQuantity,outOfServiceQuantity=0)=>({_id:'group',status:'Active',totalQuantity,assignedQuantity,outOfServiceQuantity});
const active=(id,quantity=1)=>({_id:id,status:'Assigned',quantity,returnedQuantity:0,serialNumber:'N/A',returns:[],additions:[]});
test('split two assigned units and one available; unknown serials stay empty',()=>{
  const p=planGroup(item(3,2),[active('a'),active('b')],[]);
  assert.deepEqual(p.reasons,[]);
  assert.deepEqual(p.units.map(u=>u.kind),['employee','employee','available']);
  assert.ok(p.units.every(u=>!u.serial));
});
test('shared uploaded photo does not change the plan',()=>{
  assert.deepEqual(planGroup({...item(2,1),image:'/uploads/items/a.png'},[active('a')],[]).reasons,[]);
});
test('closed department history is preserved without guessing the physical asset',()=>{
  const p=planGroup(item(2,1),[active('a')],[{_id:'d',status:'Returned',quantity:1,serialNumber:'N/A'}]);
  assert.deepEqual(p.reasons,[]);
  assert.equal(p.closedDepartments.length,1);
  assert.equal(p.units.length,2);
});
test('two unnumbered active units keep original ID on one issue',()=>{
  const p=planGroup(item(2,2),[active('a',2)],[]);
  assert.deepEqual(p.reasons,[]);
  assert.equal(p.multi.length,1);
  assert.equal(p.units.length,2);
  assert.equal(p.units.filter(u=>u.keepOriginal).length,1);
});
test('partial legacy return stays on original record; only outstanding units split',()=>{
  const a={...active('a',3),status:'Partially Returned',returnedQuantity:1,returns:[{quantity:1,condition:'Damaged'}],additions:[{quantity:1},{quantity:1}]};
  const p=planGroup(item(2,2),[a],[]);
  assert.deepEqual(p.reasons,[]);
  assert.equal(p.units.length,2);
  assert.ok(p.units.every(u=>!u.keepOriginal));
  assert.equal(p.multi[0].returns.length,1);
});
test('multi-unit assignment with linked ticket or actual serial is blocked',()=>{
  assert.ok(planGroup(item(2,2),[active('a',2)],[],{linkedMulti:new Set(['a'])}).reasons.length);
  assert.ok(planGroup(item(2,2),[{...active('a',2),serialNumber:'ABC'}],[]).reasons.length);
});
test('open damage record follows the identifiable returned asset',()=>{
  const a={...active('a'),status:'Returned',returnedQuantity:1,serialNumber:'DAMAGED-123',returns:[{quantity:1,condition:'Damaged'}]};
  const r={_id:'repair',assignment:'a',quantity:1,status:'Damaged'};
  const p=planGroup(item(2,1,1),[a,active('b')],[],{repairs:[r]});
  assert.deepEqual(p.reasons,[]);
  assert.deepEqual(p.units.at(-1),{kind:'repair',ref:'repair',assignment:'a',serial:'DAMAGED-123'});
});
test('ambiguous repair, bad counters and duplicate serial all block migration',()=>{
  assert.ok(planGroup(item(2,1,1),[active('a')],[],{repairs:[{_id:'r',status:'Damaged',quantity:1}]}).reasons.length);
  assert.ok(planGroup(item(2,2),[active('a')],[]).reasons.length);
  const a={...active('a'),serialNumber:'ABC'};
  const b={...active('b'),serialNumber:'abc'};
  assert.ok(planGroup(item(2,2),[a,b],[]).reasons.length);
});
test('conflicting serial in another inventory item blocks migration',()=>{
  const p=planGroup(item(2,1),[{...active('a'),serialNumber:'S1'}],[],{itemSerialOwners:new Map([['s1',['other']]])});
  assert.ok(p.reasons.length);
});
