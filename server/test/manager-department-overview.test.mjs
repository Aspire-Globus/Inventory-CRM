import test from 'node:test';
import assert from 'node:assert/strict';
import {departmentInventoryHistory} from '../src/services/departmentInventoryHistory.js';
import {departmentRows,combineDepartmentAssets,overviewCounts,filterOverviewRows} from '../../client/src/components/myDepartmentView.mjs';

const day='2026-12-22';
const a={_id:'a',department:'IT',employeeName:'Sam',itemName:'Dell',category:'System',serialNumber:'SN1',issueDate:day,returns:[
  {_id:'g',quantity:1,condition:'Good',returnDate:day},
  {_id:'d',quantity:1,condition:'Damaged',returnDate:day},
  {_id:'t',quantity:1,condition:'Good',returnDate:day,transfer:{assignment:'x'}}
]};
const r={_id:'repair1',department:'IT',assignment:'a',employee:'e1',employeeName:'Sam',itemName:'Dell',quantity:1,reportedAt:day,status:'In repair',responsible:'Employee'};
test('history separates returned and transferred, merges damage with repair, and excludes unrelated department records',()=>{
 const rows=departmentInventoryHistory('IT',[a,{...a,_id:'private',department:'HR'}],
  [{_id:'dep',department:'IT',itemName:'Screen',status:'Lost',quantity:1},{_id:'other',department:'HR',status:'Returned',quantity:1}],
  [r,{...r,_id:'privateRepair',department:'HR'}]);
 assert.equal(rows.length,4);
 assert.deepEqual(rows.map(x=>x.status).sort(),['Damaged','Lost','Returned','Transferred']);
 const damage=rows.find(x=>x.status==='Damaged');
 assert.equal(damage.serialNumber,'SN1');
 assert.equal(damage.repairStatus,'In repair');
 assert.equal(damage.responsible,'Employee');
});
test('department assignment repair is not double counted; orphaned damage return still visible',()=>{
 const rows=departmentInventoryHistory('IT',[a],[{_id:'d1',department:'IT',status:'Damaged',repair:'r2',itemName:'Screen',quantity:1,serialNumber:'SN2'}],
  [{_id:'r2',department:'IT',itemName:'Screen',quantity:1,status:'Repaired',reportedAt:day}]);
 assert.equal(rows.filter(x=>x.status==='Damaged').length,2);
 assert.equal(rows.find(x=>x._id==='repair:r2').serialNumber,'SN2');
});
test('all departments only includes authorized departments, and counts current inventory separately from historical events',()=>{
 const deps=[{_id:'IT',name:'IT'},{_id:'HR',name:'HR'},{_id:'Sales',name:'Sales'}];
 const selected=departmentRows(deps,true,['IT','HR']);
 assert.equal(selected.length,2);
 const result=(d,assets,history=[])=>({department:d,employees:[{_id:'employee'}],assets,history});
 const first=result(deps[0],[{_id:'aa',kind:'employee',quantity:2,category:'System'}],[{_id:'history',status:'Damaged',quantity:1,kind:'employee',repairStatus:'Repaired'}]);
 const second=result(deps[1],[{_id:'bb',kind:'department',quantity:1,category:'Monitor'}]);
 const unauthorized=result(deps[2],[{_id:'cc',quantity:500}]);
 const {employeeCount,rows}=combineDepartmentAssets([first,second,unauthorized,first],selected);
 assert.equal(employeeCount,1);
 assert.deepEqual(overviewCounts(rows),{total:3,employee:2,department:1,returned:0,damaged:1,lost:0});
 assert.equal(filterOverviewRows(rows,{status:'Damaged',kind:'All',search:'repaired'}).length,1);
 assert.equal(filterOverviewRows(rows,{status:'Assigned',kind:'department',category:'Monitor',search:'HR'}).length,1);
 assert.equal(filterOverviewRows(rows,{status:'Assigned',search:'Sales'}).length,0);
});
