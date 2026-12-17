import test from 'node:test';
import assert from 'node:assert/strict';
import {isScoped,isTicketHandler,canViewDepartment,ticketScope,ticketNotificationScope,TICKET_TRANSITIONS} from '../src/services/ticketAccess.js';
const manager={role:'Manager',_id:'a',departmentIds:['IT']};
const member={role:'Department User',_id:'b',departmentIds:['HR']};
test('department access fails closed',()=>{
  assert.equal(isScoped(manager),true);
  assert.equal(canViewDepartment(manager,'IT'),true);
  assert.equal(canViewDepartment(manager,'HR'),false);
  assert.equal(canViewDepartment({role:'Manager'},'IT'),false);
});
test('manager sees only tickets from permitted departments',()=>assert.deepEqual(ticketScope(manager),{department:{$in:['IT']}}));
test('department member sees own tickets within authorized department',()=>assert.deepEqual(ticketScope(member),{createdBy:'b',department:{$in:['HR']}}));
test('only administrator or explicitly configured IT handler manages all tickets',()=>{
  assert.equal(isTicketHandler({role:'Staff',designation:'IT'}),false);
  assert.equal(isTicketHandler(manager),false);
  assert.deepEqual(ticketScope({role:'Admin'}),{});
  assert.deepEqual(ticketScope({...manager,ticketHandler:true}),{});
  assert.equal(canViewDepartment({...manager,ticketHandler:true},'HR'),false);
});
test('ticket notifications reach only originator, administrators and IT handlers',()=>{
  assert.deepEqual(ticketNotificationScope(member),{entity:'Ticket','meta.requesterId':'b','meta.departmentId':{$in:['HR']}});
  assert.deepEqual(ticketNotificationScope({role:'Staff',ticketHandler:true}),{entity:'Ticket'});
  assert.deepEqual(ticketNotificationScope({role:'Admin'}),{entity:'Ticket'});
});
test('terminal ticket states cannot be modified',()=>{
  assert.deepEqual(TICKET_TRANSITIONS.Resolved,[]);
  assert.deepEqual(TICKET_TRANSITIONS.Rejected,[]);
  assert.ok(TICKET_TRANSITIONS.Open.includes('Approved'));
});

import {canTicket,ticketPermissionsFor,canReceiveNotifications} from '../src/services/ticketAccess.js';
test('explicit empty settings override legacy IT flag',()=>{
  const u={role:'Staff',ticketHandler:true,ticketPermissions:[]};
  assert.equal(isTicketHandler(u),false);
  assert.equal(canTicket(u,'ticketsView'),false);
  assert.deepEqual(ticketScope(u),{_id:{$exists:false}});
  assert.equal(canReceiveNotifications(u),false);
});
test('view-only access cannot raise, manage, comment or receive ticket notifications',()=>{
  const u={...manager,ticketPermissions:['ticketsView']};
  assert.deepEqual(ticketScope(u),{department:{$in:['IT']}});
  for(const p of ['ticketsRaise','ticketsManage','ticketsComment','ticketsNotifications'])assert.equal(canTicket(u,p),false);
});
test('ticket view is required for other permissions',()=>{
  assert.deepEqual(ticketPermissionsFor({...manager,ticketPermissions:['ticketsRaise','ticketsManage','ticketsNotifications']}),[]);
});
test('ticket notifications can be disabled independently of IT management',()=>{
  const u={...manager,ticketPermissions:['ticketsView','ticketsManage']};
  assert.equal(isTicketHandler(u),true);
  assert.deepEqual(ticketScope(u),{});
  assert.deepEqual(ticketNotificationScope(u),{_id:{$exists:false}});
  assert.equal(canViewDepartment(u,'HR'),false);
});
test('legacy audit notification permission is independent of ticket notifications',()=>{
  const u={role:'Staff',permissions:['notifications'],ticketPermissions:[]};
  assert.equal(canReceiveNotifications(u),true);
  assert.deepEqual(ticketNotificationScope(u),{_id:{$exists:false}});
  assert.equal(canReceiveNotifications({...u,role:'Manager'}),false);
});
test('administrator always has every ticket permission',()=>{
  const u={role:'Admin',ticketPermissions:[]};
  assert.equal(ticketPermissionsFor(u).length,5);
  assert.equal(canReceiveNotifications(u),true);
});
