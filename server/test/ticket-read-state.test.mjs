import test from 'node:test';
import assert from 'node:assert/strict';
import {unreadTicketAlerts,ticketReadFilter,summarizeTicketTabs} from '../src/services/ticketReadState.js';

test('read filter only marks notifications for the current account, ticket and viewed cutoff',()=>{
 const u={role:'Manager',_id:'manager',departmentIds:['IT']};
 const cutoff=new Date('2026-12-18T12:00:00Z');
 assert.deepEqual(ticketReadFilter(u,'a',cutoff),{$and:[
  {$and:[{entity:'Ticket','meta.requesterId':'manager','meta.departmentId':{$in:['IT']}},{entity:'Ticket',readBy:{$ne:'manager'}}]},
  {entityId:'a',createdAt:{$lte:cutoff}},
 ]});
 assert.deepEqual(unreadTicketAlerts({role:'Admin',_id:'admin'}),{$and:[{entity:'Ticket'},{entity:'Ticket',readBy:{$ne:'admin'}}]});
 assert.deepEqual(unreadTicketAlerts({...u,ticketPermissions:[]}).$and[0],{_id:{$exists:false}});
});
test('each status keeps total, unique unread tickets follow current status, unrelated IDs ignored',()=>{
 const totals=[3,2,1,1,0];
 const alerts=[{_id:'a',count:2},{_id:'b',count:1},{_id:'other',count:99}];
 const tickets=[{_id:'a',status:'Approved'},{_id:'b',status:'Resolved'}];
 const r=summarizeTicketTabs(totals,alerts,tickets);
 assert.deepEqual(r.counts,{Open:3,Approved:2,'In Progress':1,Resolved:1,Rejected:0,all:7});
 assert.deepEqual(r.unread,{Open:0,Approved:1,'In Progress':0,Resolved:1,Rejected:0,all:2});
 assert.deepEqual(r.unreadByTicket,{a:2,b:1});
});
test('reading one ticket removes only its red badge without changing totals',()=>{
 const totals=[3,2,1,1,0];
 const tickets=[{_id:'a',status:'Open'},{_id:'b',status:'Resolved'}];
 const r=summarizeTicketTabs(totals,[{_id:'b',count:1}],tickets);
 assert.equal(r.counts.all,7);
 assert.equal(r.unread.Open,0);
 assert.equal(r.unread.Resolved,1);
 assert.equal(r.unread.all,1);
});

test('two approved tickets with two unread notifications each count as two, not four',()=>{
 const totals=[0,2,0,0,0],tickets=[{_id:'a',status:'Approved'},{_id:'b',status:'Approved'}];
 const r=summarizeTicketTabs(totals,[{_id:'a',count:2},{_id:'b',count:2}],tickets);
 assert.equal(r.unread.Approved,2);
 assert.equal(r.unread.all,2);
 assert.deepEqual(r.unreadByTicket,{a:2,b:2});
 const afterRead=summarizeTicketTabs(totals,[{_id:'b',count:2}],tickets);
 assert.equal(afterRead.unread.Approved,1);
});
