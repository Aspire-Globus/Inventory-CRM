import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionCsvRecords,subscriptionCsvHeaders} from '../src/components/subscriptionCsv.mjs';
const r=['Design','Pro','test@example.com','9876543210','IT','EMP1;EMP2','2000','INR','Monthly','','1','2026-12-18','2027-01-18','Active','Automatic','','',''];
test('template parses and preserves all values as strings',()=>{
 const [row]=subscriptionCsvRecords([subscriptionCsvHeaders,r]);
 assert.equal(row.row,2);assert.equal(row.employeeCodes,'EMP1;EMP2');assert.equal(row.seats,'1');assert.equal(row.notes,'');
});
test('missing, duplicate, unknown and uneven columns fail clearly',()=>{
 for(const h of [subscriptionCsvHeaders.slice(1),[...subscriptionCsvHeaders,'Software / Tool'],[...subscriptionCsvHeaders,'Unknown']])assert.throws(()=>subscriptionCsvRecords([h,r]));
 assert.throws(()=>subscriptionCsvRecords([subscriptionCsvHeaders,r.slice(0,-1)]),/expected/);
 assert.throws(()=>subscriptionCsvRecords([subscriptionCsvHeaders]),/1–250/);
});

test('old CSV format without the new columns remains supported',()=>{
 const [row]=subscriptionCsvRecords([subscriptionCsvHeaders.slice(0,-2),r.slice(0,-2)]);
 assert.equal(row.department,'IT');
 assert.equal(row.assignmentType,undefined);
});
