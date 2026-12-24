import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSubscription} from '../src/services/subscriptionForm.js';
import {renewalCandidates as serverCandidates} from '../src/services/renewalCandidates.mjs';
import {renewalCandidates as clientCandidates} from '../../client/src/components/renewalCandidates.mjs';
import {renewalState, matchesSubscriptionTab} from '../../client/src/components/activeBilling.mjs';

const fixed = () => ({name:'Example Tool',accountEmail:'billing@example.com',phoneNumber:'9876543210',department:'IT',amount:'49',currency:'USD',cycle:'Monthly',seats:1,purchaseDate:'2026-12-01',renewalDate:'2026-12-25',status:'Active',autoRenew:true});
const usage = () => ({...fixed(),billingType:'Usage-based',amount:'',cycle:'On demand',renewalDate:''});
const validate = data => validateSubscription(data, async name => name==='IT');

test('legacy subscriptions remain fixed and require an amount and renewal date', async () => {
  assert.equal((await validate(fixed())).billingType,'Fixed');
  for (const change of [{amount:null},{renewalDate:''},{cycle:'On demand'}]) {
    await assert.rejects(validate({...fixed(),...change}),{status:400});
  }
});
test('usage-based subscription can be saved before a bill exists', async () => {
  const result=await validate(usage());
  assert.equal(result.amount,null);
  assert.equal(result.renewalDate,null);
  assert.equal(result.lastBilledDate,null);
  assert.equal(result.cycle,'On demand');
});
test('usage-based bill amount and dates are validated and stored', async () => {
  const result=await validate({...usage(),amount:'123.45',lastBilledDate:'2026-12-20',renewalDate:'2027-01-01'});
  assert.equal(result.amount,123.45);
  assert.equal(result.lastBilledDate.toISOString().slice(0,10),'2026-12-20');
  assert.equal(result.renewalDate.toISOString().slice(0,10),'2027-01-01');
  for(const change of [{amount:-1},{lastBilledDate:'2026-11-30'},{renewalDate:'2026-12-00'},{cycle:'Lifetime'}])
    await assert.rejects(validate({...usage(),...change}),{status:400});
});
test('optional card data stores only permitted fields and preserves leading zeros', async () => {
  const cardDetails={cardholderName:' Example Holder ',billingAddress:' Example Address ',last4:'0123'};
  assert.deepEqual((await validate({...usage(),cardDetails})).cardDetails,{cardholderName:'Example Holder',billingAddress:'Example Address',last4:'0123'});
  assert.equal((await validate({...usage(),cardDetails:{last4:''}})).cardDetails,undefined);
  for (const cardDetails of [{last4:'123'},{last4:'1234567890123456'},{last4:1234},{cvv:'123'},{cardNumber:'1234567890123456'}]) {
    await assert.rejects(validate({...usage(),cardDetails}),{status:400});
  }
});
test('usage billing is active independent of billing date and skips fixed renewal alerts', () => {
  const today='2026-12-24';
  assert.equal(renewalState(usage(),today),'active');
  assert.equal(renewalState({...usage(),renewalDate:'2026-12-20'},today),'active');
  assert.equal(matchesSubscriptionTab(usage(),'active',today),true);
  assert.equal(renewalState({...usage(),status:'Expired'},today),'expired');
  const rows=[fixed(),{...usage(),renewalDate:'2026-12-25'}];
  for(const candidates of [serverCandidates,clientCandidates]) {
    assert.equal(candidates(rows,today).length,1);
    assert.equal(candidates(rows,today)[0].billingType,undefined);
  }
});
