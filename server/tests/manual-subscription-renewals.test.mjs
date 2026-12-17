import test from 'node:test';
import assert from 'node:assert/strict';
import {renewalCandidates as serverCandidates, indiaToday} from '../src/services/renewalCandidates.mjs';
import {renewalCandidates as clientCandidates} from '../../client/src/components/renewalCandidates.mjs';
import {renewalState} from '../../client/src/components/activeBilling.mjs';
const today='2026-12-17';
const row=(id,renewalDate,status='Active',cycle='Monthly')=>({_id:id,name:id,renewalDate,status,cycle});
test('only saved active recurring subscriptions due within five days appear',()=>{
 const rows=[row('due',today),row('five','2026-12-22'),row('four','2026-12-21'),row('six','2026-12-23'),row('past','2026-12-16'),row('cancelled',today,'Cancelled'),row('expired',today,'Expired'),row('lifetime',today,'Active','Lifetime'),row('missing',null),row('invalid','2026-02-30')];
 for(const fn of [serverCandidates,clientCandidates])assert.deepEqual(fn(rows,today).map(r=>[r._id,r.days]),[['due',0],['four',4],['five',5]]);
});
test('empty saved subscriptions give no renewal alerts',()=>{
 assert.deepEqual(serverCandidates([],today),[]);
 assert.deepEqual(clientCandidates([],today),[]);
});
test('saved subscription status and timezone boundaries',()=>{
 assert.equal(renewalState(row('due',today),today),'due');
 assert.equal(renewalState(row('five','2026-12-22'),today),'expiring');
 assert.equal(renewalState(row('past','2026-12-16'),today),'expired');
 assert.equal(renewalState(row('lifetime',null,'Active','Lifetime'),today),'active');
 assert.equal(renewalState(row('missing',null),today),'review');
 assert.equal(indiaToday(new Date('2026-12-16T18:30:00Z')),today);
});
