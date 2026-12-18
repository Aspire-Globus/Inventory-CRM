import test from 'node:test';
import assert from 'node:assert/strict';
import {ticketSource,sourceFilters,adminTicketSource,summarizeSourceUnread,TICKET_SOURCES} from '../src/services/ticketSources.js';
import {canTicket,canManageTicket,ticketScope,TICKET_TRANSITIONS} from '../src/services/ticketAccess.js';

const users=[{_id:'s',role:'Staff'},{_id:'m',role:'Manager'},{_id:'d',role:'Department User'},{_id:'a',role:'Admin'}];
const tickets=[
 {_id:'s1',createdBy:'m',requesterRole:'Staff',requestKind:'stock'},
 {_id:'s2',createdBy:'s',requestKind:'department'},
 {_id:'s3',createdBy:'gone',requestKind:'stock'},
 {_id:'m1',createdBy:'s',requesterRole:'Manager',requestKind:'department'},
 {_id:'m2',createdBy:'m'},
 {_id:'m3',createdBy:'d'},
 {_id:'o1',createdBy:'a',requesterRole:'Admin'},
 {_id:'o2',createdBy:'gone'},
 {_id:'o3',createdBy:'a',requestKind:'department'},
];
// Small matcher for the query operators used in sourceFilters. This tests the
// actual filter shapes against all old/new cases, not just the classifier.
function matches(row,filter){
 return Object.entries(filter).every(([key,v])=>{
   if(key==='$or')return v.some(f=>matches(row,f));
   if(key==='$nor')return !v.some(f=>matches(row,f));
   const actual=row[key];
   if(v===null)return actual==null;
   if(typeof v==='object'){
     if('$in' in v)return v.$in.includes(actual);
     if('$ne' in v)return actual!==v.$ne;
   }
   return actual===v;
 });
}
test('admin tabs are mutually exclusive and retain unclassified legacy and admin records',()=>{
 const filters=sourceFilters(users);
 const expected={staff:['s1','s2','s3'],manager:['m1','m2','m3','o1','o2','o3']};
 for(const s of TICKET_SOURCES){
   assert.deepEqual(tickets.filter(t=>matches(t,filters[s])).map(t=>t._id),expected[s]);
 }
 for(const ticket of tickets){
   const legacyRole=users.find(u=>u._id===ticket.createdBy)?.role;
   assert.deepEqual(TICKET_SOURCES.filter(s=>matches(ticket,filters[s])),[ticketSource(ticket,legacyRole)]);
 }
});
test('the saved role wins after the requester account changes role',()=>{
 assert.equal(ticketSource({requesterRole:'Staff',requestKind:'department'},'Manager'),'staff');
 assert.equal(ticketSource({requesterRole:'Manager'},'Staff'),'manager');
 assert.equal(ticketSource({requestKind:'stock'},'Admin'),'staff');
 assert.equal(ticketSource({},undefined),'manager');
});
test('only administrators get a role-separated inbox; no admin creation',()=>{
 const admin={role:'Admin'};
 assert.equal(adminTicketSource(admin,undefined),'staff');
 assert.equal(adminTicketSource(admin,'manager'),'manager');
 assert.equal(adminTicketSource(admin,'all'),'staff');
 assert.equal(adminTicketSource(admin,'other'),'manager');
 assert.equal(adminTicketSource({role:'Staff'},'manager'),null);
 assert.equal(adminTicketSource({role:'Manager'},'staff'),null);
 assert.equal(canTicket(admin,'ticketsRaise'),false);
 assert.equal(canManageTicket(admin,{requestKind:'department'}),true);
 assert.equal(canManageTicket(admin,{requestKind:'stock'}),true);
 assert.deepEqual(ticketScope(admin),{});
 assert.equal(TICKET_TRANSITIONS.Open.includes('Approved'),true);
});
test('source unread counts match ticket groups, ignoring unrelated or missing tickets',()=>{
 const counts=summarizeSourceUnread([{_id:'s1',count:3},{_id:'m1',count:2},{_id:'m2',count:1},{_id:'o2',count:4},{_id:'nonexistent',count:9}],tickets,users);
 assert.deepEqual(counts,{staff:1,manager:3});
});
