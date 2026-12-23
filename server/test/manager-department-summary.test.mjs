import test from 'node:test';
import assert from 'node:assert/strict';
import {currentEmployeeAsset,currentDepartmentAsset,departmentInventorySummary} from '../src/services/departmentInventorySummary.js';
import {combineDepartmentAssets,overviewCounts} from '../../client/src/components/myDepartmentView.mjs';

test('legacy missing returnedQuantity counts as zero; partial returns are subtracted just once',()=>{
 const a=currentEmployeeAsset({_id:'a',quantity:5,status:'Assigned'},'A','SN1');
 const b=currentEmployeeAsset({_id:'b',quantity:4,returnedQuantity:1,status:'Partially Returned'},'B','SN2');
 assert.equal(a.quantity,5);assert.equal(a.returnedQuantity,0);
 assert.equal(b.quantity,3);assert.equal(b.outstandingQuantity,3);
 assert.equal(b.originalQuantity,4);assert.equal(b.returnedQuantity,1);
 assert.equal(b.status,'Assigned');assert.equal(b.assignmentStatus,'Partially Returned');
 assert.equal(currentEmployeeAsset({quantity:1,returnedQuantity:1},'A'),null);
 const summary=departmentInventorySummary({employees:[{_id:'1'},{_id:'2'}],assets:[a,b,currentDepartmentAsset({quantity:2})],history:[{status:'Returned',quantity:17},{status:'Damaged',quantity:4}]});
 assert.deepEqual(summary,{employees:2,totalCurrentlyAssigned:10,employeeItems:8,departmentItems:2,returnedItems:17,damageReports:4,lostItems:0,assignedRecords:3});
});
test('103 assignment records can represent 105 units; web uses the exact backend summary',()=>{
 const assets=Array.from({length:103},(_,i)=>currentEmployeeAsset({_id:String(i),quantity:i===0?3:1},'A'));
 const d={_id:'IT',name:'IT'};
 const payload={department:d,employees:[{_id:'1'}],assets,history:[]};
 payload.summary=departmentInventorySummary(payload);
 assert.equal(payload.summary.assignedRecords,103);
 assert.equal(payload.summary.employeeItems,105);
 const {rows,summary}=combineDepartmentAssets([payload],[d]);
 assert.equal(overviewCounts(rows,summary).total,105);
});
test('combined view sums counts only once for each selected department and falls back to rows on older API',()=>{
 const d1={_id:'IT',name:'IT'},d2={_id:'HR',name:'HR'},d3={_id:'Other',name:'Other'};
 const payload=(department,n)=>{const data={department,employees:[],assets:[currentEmployeeAsset({quantity:n},'A')],history:[]};return {...data,summary:departmentInventorySummary(data)}};
 const a=payload(d1,741),b=payload(d2,5),unauthorized=payload(d3,1000);
 const combined=combineDepartmentAssets([a,b,a,unauthorized],[d1,d2]);
 assert.equal(overviewCounts(combined.rows,combined.summary).total,746);
 const old=combineDepartmentAssets([{...a,summary:undefined}],[d1]);
 assert.equal(old.summary,null);
 assert.equal(overviewCounts(old.rows,old.summary).total,741);
});
