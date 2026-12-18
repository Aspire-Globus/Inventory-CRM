import test from 'node:test';
import assert from 'node:assert/strict';
import {listVisibleLoginAccounts} from '../src/services/userReadAccess.js';
import {pageParams,pageArray} from '../src/utils/http.js';
const staff={_id:'staff1',role:'Staff',permissions:['notifications'],ticketPermissions:[]};
const admin={_id:'admin1',role:'Admin'};
const all=[admin,staff,{_id:'other',role:'Staff'}];
const never=()=>{throw new Error('Non-admin must not load all accounts')};
test('notification-only staff can read their own login with old array and paginated shapes',async()=>{
 const visible=await listVisibleLoginAccounts(staff,never);
 assert.deepEqual(visible,[staff]);
 assert.deepEqual(pageArray(visible,pageParams({page:'1',limit:'25'})),{data:[staff],page:1,limit:25,total:1,totalPages:1});
});
test('admin retains full list access',async()=>{
 assert.deepEqual(await listVisibleLoginAccounts(admin,()=>all),all);
});
test('no notification permission denies list access even with a stale users grant',async()=>{
 for (const u of [null,{...staff,permissions:[]},{...staff,permissions:['users']},{_id:'m',role:'Manager',permissions:['subscriptionsView'],ticketPermissions:[]}])
   await assert.rejects(listVisibleLoginAccounts(u,never),{status:403});
});
test('manager with ticket notification access can only read their own login',async()=>{
 const manager={_id:'m',role:'Manager',departmentIds:['IT'],ticketPermissions:['ticketsView','ticketsRaise']};
 assert.deepEqual(await listVisibleLoginAccounts(manager,never),[manager]);
});
