import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSubscriptionTab, matchesSubscriptionTab, renewalState, purchaseDateRanges, matchesPurchaseDate} from '../src/components/activeBilling.mjs';
const today='2026-12-18';
const row=(renewalDate,status='Active',cycle='Monthly')=>({renewalDate,status,cycle});

test('Active is the default and includes still-current subscriptions even near renewal',()=>{
 assert.equal(defaultSubscriptionTab,'active');
 const rows=[row('2027-01-18'),row('2026-12-20'),row(today),row('2026-12-17'),row('2027-01-18','Cancelled'),row(null,'Active','Lifetime'),row('2027-01-18','Expired')];
 assert.deepEqual(rows.map(x=>matchesSubscriptionTab(x,'active',today)),[true,true,true,false,false,true,false]);
 assert.equal(renewalState(rows[1],today),'expiring');
 assert.equal(renewalState(rows[2],today),'due');
 assert.equal(rows.filter(x=>matchesSubscriptionTab(x,'expiring',today)).length,1);
 assert.equal(rows.filter(x=>matchesSubscriptionTab(x,'due',today)).length,1);
 assert.equal(rows.filter(x=>matchesSubscriptionTab(x,'all',today)).length,7);
});
test('only four requested date presets',()=>{
 assert.deepEqual(purchaseDateRanges,[['','All dates'],['3','Last 3 months'],['6','Last 6 months'],['custom','Custom range']]);
});
test('last three and six calendar months include both boundaries and exclude future purchases',()=>{
 for(const [range,boundary,before] of [['3','2026-09-18','2026-09-17'],['6','2026-06-18','2026-06-17']]){
  const f={range};
  assert.equal(matchesPurchaseDate(boundary,f,today),true);
  assert.equal(matchesPurchaseDate(before,f,today),false);
  assert.equal(matchesPurchaseDate(today,f,today),true);
  assert.equal(matchesPurchaseDate('2026-12-19',f,today),false);
 }
 assert.equal(matchesPurchaseDate('2026-02-28',{range:'3'},'2026-05-31'),true);
 assert.equal(matchesPurchaseDate('2026-02-27',{range:'3'},'2026-05-31'),false);
});
test('all dates and custom range support inclusive limits',()=>{
 assert.equal(matchesPurchaseDate(null,{range:''},today),true);
 const f={range:'custom',from:'2026-11-01',to:'2026-11-30'};
 assert.equal(matchesPurchaseDate('2026-11-01T00:00:00.000Z',f,today),true);
 assert.equal(matchesPurchaseDate('2026-11-30',f,today),true);
 assert.equal(matchesPurchaseDate('2026-12-01',f,today),false);
 assert.equal(matchesPurchaseDate(null,f,today),false);
 assert.equal(matchesPurchaseDate('2026-11-15',{range:'custom',from:'2026-11-30',to:'2026-11-01'},today),false);
});
