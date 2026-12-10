
import assert from 'node:assert/strict';
import {detect,receiptPeriod,cycleFromPeriod} from '../src/services/subscriptionDetector.js';
import {classifyGmailError,retryGmail} from '../src/services/gmailSyncErrors.js';
let n=0;
function check(fn){fn();n++;}
const receipt=(text)=>detect({from:'Anthropic <receipts@stripe.com>',subject:'Your receipt from Anthropic, PBC #2641-6482-8542',text});
check(()=>{const r=receipt('Claude Pro Nov 17 – Dec 17, 2026 Amount paid INR 2399');assert.equal(r.name,'Claude');assert.equal(r.cycle,'Monthly');assert.equal(r.renewalDate,'2026-12-17');assert.equal(r.amount,2399);assert.equal(r.paidReceipt,true);});
check(()=>{const r=receipt('Claude Pro Amount paid INR 2399');assert.equal(r.cycle,undefined);assert.equal(r.renewalDate,undefined);});
check(()=>assert.deepEqual(receiptPeriod('Claude Pro Dec 17 – Jan 17, 2027','Claude'),{periodStart:'2026-12-17',periodEnd:'2027-01-17'}));
check(()=>assert.equal(cycleFromPeriod('2026-01-31','2026-02-28'),'Monthly'));
check(()=>assert.equal(cycleFromPeriod('2026-01-01','2026-07-01'),undefined));
check(()=>assert.equal(classifyGmailError({response:{data:{error:'invalid_grant'}}}).code,'invalid_grant'));
check(()=>assert.equal(classifyGmailError({response:{data:{error:'invalid_grant',error_subtype:'invalid_rapt'}}}).code,'invalid_rapt'));
check(()=>assert.equal(classifyGmailError({response:{status:429}}).retry,true));
check(()=>assert.equal(classifyGmailError({response:{status:503}}).retry,true));
check(()=>assert.equal(classifyGmailError(new Error('secret'),'decrypt').code,'token_decryption'));
check(()=>assert.equal(classifyGmailError({response:{status:403,data:{error:{errors:[{reason:'userRateLimitExceeded'}]}}}}).retry,true));
check(()=>assert.equal(classifyGmailError({response:{status:403}}).retry,false));
console.log(n+' assertions passed');
