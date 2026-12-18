import test from 'node:test';
import assert from 'node:assert/strict';
import {assignedSerialLabel,resolveTicketItems,resolveTicketSerial} from '../src/services/ticketItems.js';
test('all non-linked ticket types retain the serial submitted in multipart text fields',()=>{
  for(const type of ['New inventory','Additional quantity','Other']){
    const body={type,quantity:'2',serialNumber:' 001-ABC '};
    const rows=resolveTicketItems(body,[],null);
    assert.equal(resolveTicketSerial(body,rows),'001-ABC');
  }
});
test('optional serial allows N/A and omitted or blank values',()=>{
  for(const serialNumber of [undefined,null,'','   '])assert.equal(resolveTicketSerial({type:'New inventory',serialNumber},[]),undefined);
  assert.equal(resolveTicketSerial({type:'New inventory',serialNumber:'N/A'},[]),'N/A');
});
test('invalid or repeated serial fields are refused rather than silently truncated',()=>{
  for(const serialNumber of [['A','B'],123,'a'.repeat(201),'A\nB'])assert.throws(()=>resolveTicketSerial({type:'New inventory',serialNumber},[]),{status:400});
});
const assets=[{_id:'a',kind:'department',itemName:'Mouse',serialNumber:'REAL-01',quantity:1},{_id:'b',kind:'department',itemName:'Mouse',serialNumber:'REAL-02',quantity:1}];
const linked=(type,quantity,ids)=>({type,quantity,serialNumber:'SPOOFED',assignedItems:JSON.stringify(ids.map(assignment=>({assignment,assignmentKind:'department',quantity:1,serialNumber:'SPOOFED'})))});
test('single repair and replacement ticket snapshots override untrusted serials',()=>{
  for(const type of ['Repair','Replacement']){
    const body=linked(type,1,['a']);
    const rows=resolveTicketItems(body,assets,null);
    assert.equal(rows[0].serialNumber,'REAL-01');
    assert.equal(resolveTicketSerial(body,rows),'REAL-01');
  }
});
test('multi item tickets retain all serials individually without misleading top-level serial',()=>{
  const body=linked('Replacement',2,['a','b']);
  const rows=resolveTicketItems(body,assets,null);
  assert.deepEqual(rows.map(r=>r.serialNumber),['REAL-01','REAL-02']);
  assert.equal(resolveTicketSerial(body,rows),undefined);
});
test('legacy assignment serial arrays are retained when no modern serial was stored',()=>{
  assert.equal(assignedSerialLabel({serialNumber:'modern',serialNumbers:['old']}),'modern');
  assert.equal(assignedSerialLabel({serialNumbers:['001','002']}),'001, 002');
  const body=linked('Repair',1,['a']);
  const rows=resolveTicketItems(body,[{...assets[0],serialNumber:undefined,serialNumbers:['legacy']}],null);
  assert.equal(resolveTicketSerial(body,rows),'legacy');
});
