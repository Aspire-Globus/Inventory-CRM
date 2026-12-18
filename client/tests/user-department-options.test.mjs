import test from 'node:test';
import assert from 'node:assert/strict';
import {userDepartmentOptions} from '../src/components/userDepartmentOptions.mjs';
const selected=['abc123','def456'];
const departments=[{_id:'abc123',name:'IT'},{_id:'def456',name:'HR'},{_id:'ghi789',name:'Dispatch'}];
test('pending catalog never displays raw IDs or selectable empty labels',()=>{
 assert.deepEqual(userDepartmentOptions(null,selected,true,null),{state:'loading',selected:[],options:[],missing:false});
});
test('ready catalog displays all correct selected names and only unselected options',()=>{
 const r=userDepartmentOptions(departments,selected,false,null);
 assert.equal(r.state,'ready');
 assert.deepEqual(r.selected.map(d=>d.label),['IT','HR']);
 assert.deepEqual(r.options,[{value:'ghi789',label:'Dispatch'}]);
 assert.equal(r.missing,false);
});
test('failed catalog hides IDs and preserves original saved selections',()=>{
 const r=userDepartmentOptions(null,selected,false,new Error('Network'));
 assert.equal(r.state,'error');
 assert.deepEqual(r.selected,[]);
 assert.deepEqual(selected,['abc123','def456']);
});
test('missing department is clearly indicated without exposing its database ID',()=>{
 const r=userDepartmentOptions(departments,['deleted'],false,null);
 assert.equal(r.missing,true);
 assert.deepEqual(r.selected,[{id:'deleted',label:'Unavailable department',missing:true}]);
});
