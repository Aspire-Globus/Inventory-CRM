import test from 'node:test';
import assert from 'node:assert/strict';
import {ticketSerialLabel} from '../src/components/ticketSerialLabel.mjs';
test('ticket details display manually entered serials exactly',()=>{
  assert.equal(ticketSerialLabel({serialNumber:'001-ABC'}),'001-ABC');
  assert.equal(ticketSerialLabel({serialNumber:'N/A'}),'N/A');
});
test('detail display recovers serial from existing ticket snapshot',()=>{
  assert.equal(ticketSerialLabel({assignedItems:[{serialNumber:'SN-01'}]}),'SN-01');
  assert.equal(ticketSerialLabel({serialNumber:'old',assignedItems:[{serialNumber:'verified'}]}),'verified');
});
test('multiple and genuinely missing serials remain distinguishable',()=>{
  assert.equal(ticketSerialLabel({assignedItems:[{serialNumber:'a'},{serialNumber:'b'}]}),'Multiple — see items below');
  assert.equal(ticketSerialLabel({}),'Not provided');
});
