import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSubscription} from '../src/services/subscriptionForm.js';
const base=()=>({name:'ACF PRO',plan:'Personal',accountEmail:'billing@example.com',phoneNumber:'+91 98765 43210',department:'IT',amount:'49',currency:'USD',cycle:'Yearly',seats:'1',purchaseDate:'2026-11-18',renewalDate:'2027-11-18',status:'Active',autoRenew:false,notes:'N/A'});
const validate=(data)=>validateSubscription(data,async name=>name==='IT');
test('manual and automatic renewal save as booleans, not strings',async()=>{
 for(const value of [false,true]){const result=await validate({...base(),autoRenew:value});assert.equal(result.autoRenew,value);assert.equal(result.amount,49);assert.equal(result.seats,1);}
});
test('all subscription fields except notes required',async()=>{
 for(const key of Object.keys(base()).filter(k=>k!=='notes')){const data=base();delete data[key];await assert.rejects(validate(data),{status:400},key);}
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
