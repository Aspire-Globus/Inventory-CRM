import test from 'node:test';
import assert from 'node:assert/strict';
import {canViewSubscriptions,canAddSubscriptions,subscriptionCreateDepartmentFilter,canAddSubscriptionToDepartment,subscriptionScope} from '../src/services/subscriptionAccess.js';
const a='000000000000000000000001', b='000000000000000000000002';
const view=['subscriptionsView'], both=[...view,'subscriptionsAdd'];
const manager=permissions=>({role:'Manager',permissions,departmentIds:[a]});
test('subscription viewing alone never permits adding, and adding without viewing is ineffective',()=>{
  for(const role of ['Manager','Staff']) {
    assert.equal(canAddSubscriptions({role,permissions:view}),false);
    assert.equal(canAddSubscriptions({role,permissions:['subscriptionsAdd']}),false);
    assert.equal(canAddSubscriptions({role,permissions:['subscriptions']}),false);
    assert.equal(canAddSubscriptions({role,permissions:both}),true);
  }
});
test('manager create options and direct creation are limited to assigned departments',()=>{
  const u=manager(both);
  assert.deepEqual(subscriptionCreateDepartmentFilter(u),{_id:{$in:[a]}});
  assert.equal(canAddSubscriptionToDepartment(u,a),true);
  assert.equal(canAddSubscriptionToDepartment(u,b),false);
  assert.equal(canAddSubscriptionToDepartment(u,null),false);
  assert.deepEqual(subscriptionCreateDepartmentFilter({...u,departmentIds:[]}),{_id:{$in:[]}});
  assert.deepEqual(subscriptionScope(u,['IT']),{department:{$in:['IT']},assignmentType:{$in:['Department',null]}});
  assert.deepEqual(subscriptionScope(u),{department:{$in:[]},assignmentType:{$in:['Department',null]}});
});
test('view only, retired and missing accounts cannot access add-form rosters',()=>{
  for(const u of [manager(view),{role:'Department User',permissions:both,departmentIds:[a]},undefined]){
    assert.equal(canAddSubscriptions(u),false);
    assert.deepEqual(subscriptionCreateDepartmentFilter(u),{_id:{$exists:false}});
    assert.equal(canAddSubscriptionToDepartment(u,a),false);
  }
});
test('administrators and explicitly granted staff may add for any department',()=>{
  for(const u of [{role:'Admin'},{role:'Staff',permissions:both}]){
    assert.equal(canViewSubscriptions(u),true);
    assert.equal(canAddSubscriptions(u),true);
    assert.deepEqual(subscriptionCreateDepartmentFilter(u),{});
    assert.equal(canAddSubscriptionToDepartment(u,a),true);
    assert.equal(canAddSubscriptionToDepartment(u,b),true);
  }
});
