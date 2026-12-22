import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSubscriptionImport} from '../src/services/subscriptionImport.js';
const departments=[{_id:'it',name:'IT'},{_id:'hr',name:'HR'}];
const employees=[
  {_id:'1',name:'Sam',employeeId:'EMP1',department:'it',status:'Active'},
  {_id:'2',name:'Alex',employeeId:'EMP2',department:'it',status:'Active'},
  {_id:'3',name:'Jo',employeeId:'EMP3',department:'hr',status:'Active'},
  {_id:'4',name:'Old',employeeId:'EMP4',department:'it',status:'Inactive'}
];
const data={name:'Design',plan:'Pro',accountEmail:'test@example.com',phoneNumber:'9876543210',department:'it',employeeCodes:'EMP1;emp2;EMP1',amount:'2000',currency:'inr',cycle:'monthly',seats:'1',purchaseDate:'18-12-2026',renewalDate:'2027-01-18',status:'active',paymentRenewal:'Automatic',notes:''};
const preview=(rows,existing=[])=>prepareSubscriptionImport({rows,dryRun:true},{departments,employees,existing});
test('prepare valid CSV row and resolve multiple employee codes from department',async()=>{
 const {prepared,results}=await preview([data]);
 assert.equal(results[0].status,'ready');
 const r=prepared[0].data;
 assert.equal(r.department,'IT');assert.equal(r.amount,2000);assert.equal(r.autoRenew,true);
 assert.equal(r.purchaseDate.toISOString(),'2026-12-18T00:00:00.000Z');
 assert.deepEqual(r.assignedEmployees.map(e=>e.employeeCode),['EMP1','EMP2']);
});
test('invalid rows show errors and do not enter prepared set',async()=>{
 for(const patch of [{employeeCodes:'EMP3'},{employeeCodes:'EMP4'},{employeeCodes:'unknown'},{department:'unknown'},{purchaseDate:'31-02-2026'},{amount:''},{paymentRenewal:'maybe'},{seats:'0'}]){
  const r=await preview([{...data,...patch}]);
  assert.equal(r.results[0].status,'error');assert.equal(r.prepared.length,0);
 }
});
test('custom and lifetime cycles use existing validation',async()=>{
 const lifetime=await preview([{...data,cycle:'Lifetime',paymentRenewal:'Manual',renewalDate:'',employeeCodes:''}]);
 assert.equal(lifetime.prepared[0].data.renewalDate,null);
 assert.equal(lifetime.prepared[0].data.assignedEmployees.length,0);
 const custom=await preview([{...data,cycle:'Custom',billingMonths:'4'}]);
 assert.equal(custom.prepared[0].data.billingMonths,4);
});
test('skip duplicate existing and in-file identities, without overwriting data',async()=>{
 let r=await preview([data,{...data,name:'design',accountEmail:'TEST@example.com'}]);
 assert.deepEqual(r.results.map(x=>x.status),['ready','skipped']);
 r=await preview([data],r.prepared.map(x=>x.data));
 assert.equal(r.results[0].status,'skipped');
 assert.equal(r.prepared.length,0);
});
test('validate import limits and preview flag',async()=>{
 await assert.rejects(preview(Array(251).fill(data)),{status:400});
 await assert.rejects(prepareSubscriptionImport({rows:[data]}, {departments,employees,existing:[]}),{status:400});
});

test('CSV imports one subscription shared by multiple Super Admins',async()=>{
 const row={...data,assignmentType:'Super Admin',superAdminNames:'Baltej Barar;Rajwinder Kaur;Angad Singh',department:'',employeeCodes:'',plan:''};
 const result=await preview([row]);
 assert.equal(result.results[0].status,'ready');
 assert.deepEqual(result.prepared[0].data.superAdminNames,['Baltej Barar','Rajwinder Kaur','Angad Singh']);
 assert.deepEqual(result.prepared[0].data.assignedEmployees,[]);
 assert.equal((await preview([{...row,superAdminNames:'Unknown'}])).results[0].status,'error');
 assert.equal((await preview([{...row,employeeCodes:'EMP1'}])).results[0].status,'error');
 assert.equal((await preview([row],result.prepared.map(x=>x.data))).results[0].status,'skipped');
});
