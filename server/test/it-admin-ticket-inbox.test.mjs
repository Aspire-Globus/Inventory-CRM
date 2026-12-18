import test from 'node:test';
import assert from 'node:assert/strict';
import {ticketInboxKeys,ticketInboxSource,ticketInboxFilters,ticketInboxSourceForTicket,summarizeInboxUnread} from '../src/services/ticketSources.js';
import {canManageTicket,ticketScope,ticketSettingsForAdminSave} from '../src/services/ticketAccess.js';

const user={_id:'it',role:'Staff',designation:'IT',...ticketSettingsForAdminSave('IT',true)};
const normal={_id:'it',role:'Staff',...ticketSettingsForAdminSave('HR',true)};
const manager={_id:'m',role:'Manager'};
const admin={_id:'admin',role:'Admin'};
const users=[user,manager,{_id:'other',role:'Staff'},admin,{_id:'member',role:'Department User'}];
const tickets=[
 {_id:'mine1',createdBy:'it',requesterRole:'Staff',requestKind:'stock'},
 {_id:'mine2',createdBy:'it',requestKind:'department'},
 {_id:'mine3',createdBy:'it',requesterRole:'Manager',requestKind:'department'},
 {_id:'manager1',createdBy:'m',requesterRole:'Manager',requestKind:'department'},
 {_id:'manager2',createdBy:'member'},
 {_id:'other1',createdBy:'admin',requesterRole:'Admin'},
 {_id:'other2',createdBy:'gone'},
 {_id:'other3',createdBy:'other',requesterRole:'Staff',requestKind:'department'},
 {_id:'private',createdBy:'other',requesterRole:'Staff',requestKind:'stock'},
];
function matches(row,filter){
 return Object.entries(filter).every(([key,v])=>{
   if(key==='$and')return v.every(f=>matches(row,f));
   if(key==='$or')return v.some(f=>matches(row,f));
   if(key==='$nor')return !v.some(f=>matches(row,f));
   const actual=row[key];
   if(v===null)return actual==null;
   if(typeof v==='object'){
     if('$in' in v)return v.$in.includes(actual);
     if('$ne' in v)return actual!==v.$ne;
     if('$exists' in v)return (actual!==undefined)===v.$exists;
   }
   return actual===v;
 });
}
test('IT handler receives own and full previous incoming queue without another staff stock request',()=>{
 const filters=ticketInboxFilters(user,users);
 assert.deepEqual(ticketInboxKeys(user),['mine','manager']);
 assert.deepEqual(Object.keys(filters),['mine','manager']);
 const expected={mine:['mine1','mine2','mine3'],manager:['manager1','manager2','other1','other2','other3']};
 for(const key of Object.keys(expected))assert.deepEqual(tickets.filter(t=>matches(t,filters[key])).map(t=>t._id),expected[key]);
 for(const t of tickets.filter(t=>matches(t,ticketScope(user)))){
   const role=users.find(u=>u._id===t.createdBy)?.role;
   assert.deepEqual(Object.keys(filters).filter(k=>matches(t,filters[k])),[ticketInboxSourceForTicket(user,t,role)]);
 }
});
test('Staff without IT handler permission is restricted to My Tickets regardless of requested source',()=>{
 assert.deepEqual(ticketInboxKeys(normal),['mine']);
 assert.equal(ticketInboxSource(normal,'manager'),'mine');
 assert.equal(ticketInboxSource(user,'invalid'),'mine');
 assert.equal(ticketInboxSource(user,'other'),'manager');
 assert.equal(ticketInboxSource(normal,'other'),'mine');
 const filters=ticketInboxFilters(normal,users);
 assert.deepEqual(Object.keys(filters),['mine']);
 assert.deepEqual(tickets.filter(t=>matches(t,filters.mine)).map(t=>t._id),['mine1','mine2','mine3']);
 assert.deepEqual(ticketInboxKeys(manager),[]);
 assert.equal(ticketInboxSource(manager,'mine'),null);
});
test('admin has two groups with same permission scope and no lost legacy tickets',()=>{
 assert.deepEqual(ticketInboxKeys(admin),['staff','manager']);
 assert.equal(ticketInboxSource(admin,'mine'),'staff');
 assert.equal(ticketInboxSource(admin,'other'),'manager');
 const filters=ticketInboxFilters(admin,users);
 assert.deepEqual(tickets.filter(t=>matches(t,filters.staff)).map(t=>t._id),['mine1','mine2','other3','private']);
 assert.deepEqual(tickets.filter(t=>matches(t,filters.manager)).map(t=>t._id),['mine3','manager1','manager2','other1','other2']);
 for(const t of tickets){
   const role=users.find(u=>u._id===t.createdBy)?.role;
   assert.deepEqual(Object.keys(filters).filter(k=>matches(t,filters[k])),[ticketInboxSourceForTicket(admin,t,role)]);
 }
 assert.deepEqual(summarizeInboxUnread(admin,tickets.map(t=>({_id:t._id,count:1})),tickets,users),{staff:4,manager:5});
});
test('source unread counts use only authorized tickets and preserve incoming and personal totals',()=>{
 const groups=tickets.map((t,i)=>({_id:t._id,count:i+1}));
 const visible=tickets.filter(t=>matches(t,ticketScope(user)));
 assert.deepEqual(summarizeInboxUnread(user,groups,visible,users),{mine:6,manager:30});
 assert.deepEqual(summarizeInboxUnread(normal,groups,tickets.filter(t=>matches(t,ticketScope(normal))),users),{mine:6});
});
test('Staff cannot approve their own requests, including legacy ones; incoming handler and administrator actions remain available',()=>{
 for(const t of tickets.slice(0,3)){
   assert.equal(canManageTicket(user,t),false);
   assert.equal(canManageTicket(admin,t),true);
 }
 assert.equal(canManageTicket(user,tickets[3]),true);
 assert.equal(canManageTicket(normal,tickets[3]),false);
 assert.equal(canManageTicket(user,tickets.at(-1)),false);
});
