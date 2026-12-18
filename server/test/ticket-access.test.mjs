import test from 'node:test';
import assert from 'node:assert/strict';
import {isScoped,isTicketHandler,canViewDepartment,ticketScope,ticketNotificationScope,TICKET_TRANSITIONS,canTicket,ticketPermissionsFor,canReceiveNotifications,ticketSettingsForAdminSave} from '../src/services/ticketAccess.js';
const manager={role:'Manager',_id:'a',departmentIds:['IT']};
const member={role:'Department User',_id:'b',departmentIds:['HR']};
const settings=(u,designation,raises)=>({...u,designation,...ticketSettingsForAdminSave(designation,raises)});
test('department access fails closed',()=>{
  assert.equal(isScoped(manager),true);
  assert.equal(canViewDepartment(manager,'IT'),true);
  assert.equal(canViewDepartment(manager,'HR'),false);
  assert.equal(canViewDepartment({role:'Manager'},'IT'),false);
});
test('manager sees only tickets from permitted departments',()=>assert.deepEqual(ticketScope(manager),{department:{$in:['IT']}}));
test('department member sees own tickets within authorized department',()=>assert.deepEqual(ticketScope(member),{createdBy:'b',department:{$in:['HR']}}));
test('IT designation alone does not grant handler access',()=>{
  assert.equal(isTicketHandler({role:'Staff',designation:'IT'}),false);
  assert.equal(isTicketHandler({...manager,ticketHandler:true,designation:'HR'}),false);
  assert.equal(isTicketHandler(manager),false);
  assert.deepEqual(ticketScope({role:'Admin'}),{});
});
test('admin-saved IT handler manages tickets and receives alerts without Raise tickets',()=>{
  const u=settings(manager,' it ',false);
  assert.equal(isTicketHandler(u),true);
  assert.equal(canTicket(u,'ticketsRaise'),false);
  assert.equal(canTicket(u,'ticketsComment'),true);
  assert.deepEqual(ticketScope(u),{$nor:[{requestKind:'stock',createdBy:{$ne:'a'}}]});
  assert.deepEqual(ticketNotificationScope(u),{entity:'Ticket',$nor:[{'meta.requestKind':'stock','meta.requesterId':{$ne:'a'}}]});
  assert.equal(canViewDepartment(u,'HR'),false);
});
test('ticket notifications reach requester, admins and IT handlers',()=>{
  assert.deepEqual(ticketNotificationScope(member),{entity:'Ticket','meta.requesterId':'b','meta.departmentId':{$in:['HR']}});
  assert.deepEqual(ticketNotificationScope(settings({role:'Staff',_id:'it'},'IT',true)),{entity:'Ticket',$nor:[{'meta.requestKind':'stock','meta.requesterId':{$ne:'it'}}]});
  assert.deepEqual(ticketNotificationScope({role:'Admin'}),{entity:'Ticket'});
});
test('terminal ticket states cannot be modified',()=>{
  assert.deepEqual(TICKET_TRANSITIONS.Resolved,[]);
  assert.deepEqual(TICKET_TRANSITIONS.Rejected,[]);
  assert.ok(TICKET_TRANSITIONS.Open.includes('Approved'));
});
test('unchecked Raise tickets disables normal ticket actions',()=>{
  const u=settings(member,'HR',false);
  assert.deepEqual(ticketPermissionsFor(u),[]);
  assert.deepEqual(ticketScope(u),{_id:{$exists:false}});
  assert.deepEqual(ticketNotificationScope(u),{_id:{$exists:false}});
  assert.equal(canReceiveNotifications(u),false);
});
test('checked Raise tickets activates requester actions but never global management',()=>{
  const u=settings(member,'HR',true);
  for(const p of ['ticketsView','ticketsRaise','ticketsComment','ticketsNotifications'])assert.equal(canTicket(u,p),true);
  assert.equal(isTicketHandler(u),false);
  assert.deepEqual(ticketScope(u),{createdBy:'b',department:{$in:['HR']}});
});
test('removing IT designation when saving revokes management',()=>{
  const old=settings({role:'Staff'},'IT',true);
  const changed=settings(old,'Developer',true);
  assert.equal(isTicketHandler(changed),false);
  assert.equal(canTicket(changed,'ticketsRaise'),true);
});
test('old individual permissions collapse to one switch',()=>{
  assert.deepEqual(ticketPermissionsFor({...manager,ticketPermissions:['ticketsView']}),[]);
  assert.equal(canTicket({...manager,ticketPermissions:['ticketsView','ticketsRaise']},'ticketsComment'),true);
  assert.equal(canTicket({...manager,ticketPermissions:['ticketsView','ticketsManage'],ticketHandler:false,designation:'IT'},'ticketsManage'),false);
});
test('legacy audit notifications remain independent of ticket notifications',()=>{
  const u={...settings({role:'Staff'},'HR',false),permissions:['notifications']};
  assert.equal(canReceiveNotifications(u),true);
  assert.deepEqual(ticketNotificationScope(u),{_id:{$exists:false}});
});
test('administrator can review and manage tickets but cannot raise a new one',()=>{
  const u={role:'Admin',ticketPermissions:[]};
  assert.equal(ticketPermissionsFor(u).length,4);
  assert.equal(canTicket(u,'ticketsRaise'),false);
  for(const p of ['ticketsView','ticketsComment','ticketsManage','ticketsNotifications'])assert.equal(canTicket(u,p),true);
  assert.equal(canReceiveNotifications(u),true);
});
