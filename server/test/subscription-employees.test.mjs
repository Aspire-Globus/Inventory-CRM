import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSubscriptionEmployees } from '../src/services/subscriptionEmployees.js';

const a='aaaaaaaaaaaaaaaaaaaaaaaa', b='bbbbbbbbbbbbbbbbbbbbbbbb', c='cccccccccccccccccccccccc';
const d1='department-one', d2='department-two';
const roster=[
  {_id:a,name:'Employee A',employeeId:'EMP1',department:d1,status:'Active'},
  {_id:b,name:'Employee B',employeeId:'EMP2',department:d1,status:'Active'},
  {_id:c,name:'Employee C',employeeId:'EMP3',department:d2,status:'Active'},
];
const findEmployees=async(ids,dept)=>roster.filter(e=>ids.includes(e._id)&&e.department===dept&&e.status==='Active');
const resolve=(ids,departmentId=d1,previous=[])=>resolveSubscriptionEmployees({ids,departmentId,previous,findEmployees});

test('optional employee selection and multiple users; deduplicate IDs',async()=>{
  assert.deepEqual(await resolve([]),[]);
  assert.deepEqual(await resolve([a,b,a.toUpperCase()]),[
    {employee:a,name:'Employee A',employeeCode:'EMP1'},
    {employee:b,name:'Employee B',employeeCode:'EMP2'},
  ]);
});
test('foreign department and invalid IDs are rejected',async()=>{
  for(const ids of [[a,c],['invalid'],null,c,[{employee:a}],['dddddddddddddddddddddddd']]){
    await assert.rejects(resolve(ids),{status:400});
  }
});
test('a previously recorded employee can remain or be removed, but cannot be newly added',async()=>{
  const previous=[{employee:c,name:'Former department employee',employeeCode:'EMP3'}];
  assert.deepEqual(await resolve([c],d1,previous),previous);
  assert.deepEqual(await resolve([],d1,previous),[]);
  await assert.rejects(resolve([c]),{status:400});
});
test('new department resolves its own employees and rejects previous department IDs',async()=>{
  assert.equal((await resolve([c],d2))[0].name,'Employee C');
  await assert.rejects(resolve([a],d2),{status:400});
});
