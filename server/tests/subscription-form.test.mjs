import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSubscription} from '../src/services/subscriptionForm.js';
const base=()=>({name:'ACF PRO',plan:'Personal',accountEmail:'billing@example.com',phoneNumber:'+91 98765 43210',department:'IT',amount:'49',currency:'USD',cycle:'Yearly',seats:'1',purchaseDate:'2026-11-18',renewalDate:'2027-11-18',status:'Active',autoRenew:false,notes:'N/A'});
const validate=(data)=>validateSubscription(data,async name=>name==='IT');
test('manual and automatic renewal save as booleans, not strings',async()=>{
 for(const value of [false,true]){const result=await validate({...base(),autoRenew:value});assert.equal(result.autoRenew,value);assert.equal(result.amount,49);assert.equal(result.seats,1);}
});
test('department-based subscriptions require fields except plan and notes',async()=>{
 for(const key of Object.keys(base()).filter(k=>!['notes','plan'].includes(k))){const data=base();delete data[key];await assert.rejects(validate(data),{status:400},key);}
});
test('invalid phone, department, email and renewal dates rejected',async()=>{
 for(const changes of [{phoneNumber:'123'},{department:'Unknown'},{accountEmail:'invalid'},{renewalDate:'2025-11-18'},{renewalDate:'2027-02-30'},{autoRenew:'false'},{amount:''}])await assert.rejects(validate({...base(),...changes}),{status:400});
});
test('custom period required and stored',async()=>{
 await assert.rejects(validate({...base(),cycle:'Custom'}),{status:400});
 assert.equal((await validate({...base(),cycle:'Custom',billingMonths:'6'})).billingMonths,6);
});
test('lifetime never requires fabricated renewal date',async()=>{
 const data=await validate({...base(),cycle:'Lifetime',renewalDate:null});
 assert.equal(data.renewalDate,null);
 await assert.rejects(validate({...base(),cycle:'Lifetime',autoRenew:true}),{status:400});
});

test('notes can be omitted, blank or whitespace, and existing text is retained',async()=>{
 const missing=base();delete missing.notes;
 assert.equal((await validate(missing)).notes,'');
 for(const notes of ['', '  ', null])assert.equal((await validate({...base(),notes})).notes,'');
 assert.equal((await validate({...base(),notes:'  Test note  '})).notes,'Test note');
 await assert.rejects(validate({...base(),notes:'x'.repeat(4001)}),{status:400});
});

test('Super Admin requires a name but no department or plan',async()=>{
 const {plan,department,...rest}=base();
 for(const name of ['Baltej Barar','Rajwinder Kaur','Angad Singh']) assert.equal((await validate({...rest,assignmentType:'Super Admin',superAdminName:name})).superAdminName,name);
 const data=await validate({...rest,assignmentType:'Super Admin',superAdminName:'  Baltej Barar  '});
 assert.equal(data.plan,'');assert.equal(data.department,'');assert.equal(data.superAdminName,'Baltej Barar');
 for(const name of [undefined,'','   ','Unknown Person','x'.repeat(201)]) await assert.rejects(validate({...rest,assignmentType:'Super Admin',superAdminName:name}),{status:400});
});
test('Unassigned is no longer accepted and department clears the admin name',async()=>{
 const {department,...rest}=base();
 for(const assignmentType of ['Department','Unassigned','Unknown',undefined]) await assert.rejects(validate({...rest,assignmentType}),{status:400});
 const data=await validate({...base(),superAdminName:'Old Admin'});
 assert.equal(data.superAdminName,'');
});

test('multiple Super Admins are deduplicated, required, and saved together',async()=>{
 const names=['Baltej Barar','Rajwinder Kaur','Angad Singh'];
 const data=await validate({...base(),assignmentType:'Super Admin',superAdminNames:[...names,names[0]]});
 assert.deepEqual(data.superAdminNames,names);
 assert.equal(data.superAdminName,names[0]);
 assert.equal(data.department,'');
 for(const superAdminNames of [[],null,'Baltej Barar',[names[0],'Unknown'],[42]]) await assert.rejects(validate({...base(),assignmentType:'Super Admin',superAdminNames}),{status:400});
 assert.deepEqual((await validate({...base(),superAdminNames:names})).superAdminNames,[]);
});
