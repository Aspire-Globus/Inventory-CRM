import test from 'node:test';
import assert from 'node:assert/strict';
import {loadNotificationBadgeCounts,badgeText} from '../src/components/notificationBadgeCounts.mjs';
test('uses combined count, not total notification count for Tickets',async()=>{
  const counts=await loadNotificationBadgeCounts({unreadCount:async()=>({count:30,ticketCount:5}),notifications:()=>{throw new Error('unexpected fallback');}});
  assert.deepEqual(counts,{count:30,ticketCount:5});
});
test('older response without ticketCount uses exact unread Ticket pagination total',async()=>{
  let params;
  const counts=await loadNotificationBadgeCounts({unreadCount:async()=>({count:30}),notifications:async p=>{params=p;return {data:[{}],total:12};}});
  assert.deepEqual(params,{entity:'Ticket',unread:'true',page:1,limit:1});
  assert.deepEqual(counts,{count:30,ticketCount:12});
});
test('zero is a valid result; reads remove the count',async()=>{
  const counts=await loadNotificationBadgeCounts({unreadCount:async()=>({count:8,ticketCount:0}),notifications:()=>{throw new Error('unexpected fallback');}});
  assert.deepEqual(counts,{count:8,ticketCount:0});
});
test('missing or malformed fallback does not silently pretend there are no alerts',async()=>{
  await assert.rejects(loadNotificationBadgeCounts({unreadCount:async()=>({count:4,ticketCount:null}),notifications:async()=>({data:[]})}),/unavailable/);
});
test('cap large badge text and show exact small count',()=>{
 assert.equal(badgeText(100),'99+');assert.equal(badgeText(3),'3');
});
