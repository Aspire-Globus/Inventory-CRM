import test from 'node:test';
import assert from 'node:assert/strict';
import {ASSIGNABLE_ROLES, STORED_ROLES, canAssignRole, LEGACY_ROLE} from '../src/services/userRoles.js';
import {isScoped, ticketScope} from '../src/services/ticketAccess.js';

test('only Administrator, Staff and Manager roles are assignable for new users',()=>{
  assert.deepEqual(ASSIGNABLE_ROLES,['Admin','Staff','Manager']);
  for(const role of ASSIGNABLE_ROLES) assert.equal(canAssignRole(role),true);
  for(const role of [LEGACY_ROLE,'Unknown','',null]) assert.equal(canAssignRole(role),false);
});
test('role update cannot introduce the retired role',()=>{
  for(const role of ASSIGNABLE_ROLES) assert.equal(canAssignRole(LEGACY_ROLE,role),false);
  assert.equal(canAssignRole('Manager',LEGACY_ROLE),true);
});
test('existing restricted accounts retain their role and ticket scope',()=>{
  assert.ok(STORED_ROLES.includes(LEGACY_ROLE));
  assert.equal(canAssignRole(LEGACY_ROLE,LEGACY_ROLE),true);
  const u={role:LEGACY_ROLE,_id:'u',departmentIds:['HR']};
  assert.equal(isScoped(u),true);
  assert.deepEqual(ticketScope(u),{createdBy:'u',department:{$in:['HR']}});
});
