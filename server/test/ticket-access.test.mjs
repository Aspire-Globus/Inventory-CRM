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
