import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveTicketItems,ticketItemSummary} from '../src/services/ticketItems.js';
import {canViewSubscriptions,subscriptionScope} from '../src/services/subscriptionAccess.js';
const assets=[
  {_id:'a',kind:'employee',employee:'e1',itemName:'Dell',category:'System',serialNumber:'SN1',quantity:1},
  {_id:'b',kind:'employee',employee:'e1',itemName:'Dell',category:'System',serialNumber:'SN2',quantity:1},
  {_id:'c',kind:'employee',employee:'e2',itemName:'Dell',quantity:1},
  {_id:'d',kind:'department',itemName:'Mouse',quantity:4},
  {_id:'f',kind:'department',itemName:'Keyboard',quantity:1}
];
const line=(assignment,quantity=1,assignmentKind='employee')=>({assignment,quantity,assignmentKind});
const body=(assignedItems,quantity=2)=>({type:'Replacement',assignedItems:JSON.stringify(assignedItems),quantity});
test('two individually serialized units can be replaced in one ticket',()=>{
 const rows=resolveTicketItems(body([line('a'),line('b')]),assets,'e1');
 assert.equal(rows.length,2);assert.deepEqual(rows.map(r=>r.serialNumber),['SN1','SN2']);assert.equal(ticketItemSummary(rows),'Dell');
});
test('department grouped quantity and distinct item types are supported',()=>{
 const rows=resolveTicketItems(body([line('d',3,'department'),line('f',1,'department')],4),assets,'');
 assert.equal(rows.reduce((n,r)=>n+r.quantity,0),4);assert.equal(ticketItemSummary(rows),'Mouse + 1 more item');
});
test('a single unit cannot be counted twice or requested above available quantity',()=>{
 assert.throws(()=>resolveTicketItems(body([line('a'),line('a')]),assets,'e1'),{status:400});
 assert.throws(()=>resolveTicketItems(body([line('a',2)]),assets,'e1'),{status:400});
});
test('cannot select another employee or another department asset',()=>{
 assert.throws(()=>resolveTicketItems(body([line('a'),line('c')]),assets,'e1'),{status:400});
 assert.throws(()=>resolveTicketItems(body([line('a'),line('unknown')]),assets,'e1'),{status:400});
 assert.throws(()=>resolveTicketItems(body([line('d',2,'department')]),assets,'e1'),{status:400});
});
test('backend rejects inconsistent total and invalid quantity',()=>{
 assert.throws(()=>resolveTicketItems(body([line('a'),line('b')],3),assets,'e1'),{status:400});
 assert.throws(()=>resolveTicketItems(body([line('a')],1000),assets,'e1'),{status:400});
 assert.throws(()=>resolveTicketItems(body([line('a')],0),assets,'e1'),{status:400});
});
test('legacy single item tickets remain supported and new inventory accepts quantities above one',()=>{
 assert.equal(resolveTicketItems({type:'Repair',assignment:'a',assignmentKind:'employee',quantity:1},assets,'e1').length,1);
 assert.deepEqual(resolveTicketItems({type:'New inventory',quantity:10},assets,'e1'),[]);
});
test('legacy subscription grant cannot expose private subscriptions',()=>{
 assert.equal(canViewSubscriptions({role:'Staff',permissions:['subscriptions']}),false);
 assert.deepEqual(subscriptionScope({role:'Staff'}),{_id:{$exists:false}});
});
test('explicit staff view permission and administrators can list subscriptions',()=>{
 assert.equal(canViewSubscriptions({role:'Admin'}),true);
 assert.equal(canViewSubscriptions({role:'Staff',permissions:['subscriptionsView']}),true);
 assert.deepEqual(subscriptionScope({role:'Staff',permissions:['subscriptionsView']}),{});
});
test('manager subscription permission grants company-wide read access without department restriction',()=>{
 const u={role:'Manager',permissions:['subscriptionsView']};
 assert.deepEqual(subscriptionScope(u,['IT','HR']),{});
 assert.deepEqual(subscriptionScope(u,[]),{});
 assert.deepEqual(subscriptionScope({role:'Manager',permissions:[]}),{_id:{$exists:false}});
});
test('retired Department User keeps existing scoped subscription access',()=>{
 const u={role:'Department User',permissions:['subscriptionsView']};
 assert.deepEqual(subscriptionScope(u,['IT']),{department:{$in:['IT']}});
});
