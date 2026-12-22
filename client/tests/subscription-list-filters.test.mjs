import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFilters, departmentFilterOptions, employeeFilterOptions, changeSubscriptionFilter, matchesSubscription} from '../src/components/subscriptionListFilters.mjs';
const a={employee:'a',name:'Alex',employeeCode:'EMP1'}, b={employee:'b',name:'Alex',employeeCode:'EMP2'}, c={employee:'c',name:'Chen',employeeCode:'EMP3'};
const rows=[
 {name:'Design',department:'IT',assignedEmployees:[a,c],status:'Active',cycle:'Monthly'},
 {name:'Chat',department:'DISPATCH',assignedEmployees:[b],status:'Active',cycle:'Monthly'},
 {name:'Code',department:'IT',assignedEmployees:[a],status:'Expired',cycle:'Yearly'},
 {name:'Legacy',department:'IT',status:'Active',cycle:'Monthly'},
];
const select=f=>rows.filter(r=>matchesSubscription(r,{...emptyFilters,...f},'purchaseDate','accountEmail')).map(r=>r.name);
test('department filter and distinct employee options',()=>{
 assert.deepEqual(departmentFilterOptions(rows),[['DISPATCH','DISPATCH'],['IT','IT']]);
 assert.deepEqual(employeeFilterOptions(rows,'IT'),[['a','Alex (EMP1)'],['c','Chen (EMP3)']]);
 assert.deepEqual(employeeFilterOptions(rows,'DISPATCH'),[['b','Alex (EMP2)']]);
 assert.deepEqual(employeeFilterOptions(rows,''),[['a','Alex (EMP1)'],['b','Alex (EMP2)'],['c','Chen (EMP3)']]);
});
test('department and employee filters work independently and together',()=>{
 assert.deepEqual(select({department:'IT'}),['Design','Code','Legacy']);
 assert.deepEqual(select({employee:'a'}),['Design','Code']);
 assert.deepEqual(select({department:'IT',employee:'c'}),['Design']);
 assert.deepEqual(select({department:'IT',employee:'b'}),[]);
 assert.deepEqual(select({}),['Design','Chat','Code','Legacy']);
});
test('filters combine with existing search, provider, status and cycle filters',()=>{
 assert.deepEqual(select({department:'IT',employee:'a',cycle:'1',status:'Active'}),['Design']);
 assert.deepEqual(select({department:'IT',employee:'a',search:'emp3',provider:'Design'}),['Design']);
 assert.deepEqual(select({department:'IT',employee:'a',cycle:'12'}),['Code']);
});
test('changing department clears employee but preserves other filters',()=>{
 const f={...emptyFilters,department:'IT',employee:'a',search:'design'};
 assert.deepEqual(changeSubscriptionFilter(f,'department','DISPATCH'),{...f,department:'DISPATCH',employee:''});
 assert.deepEqual(changeSubscriptionFilter(f,'department','IT'),f);
 assert.deepEqual(changeSubscriptionFilter(f,'employee','c'),{...f,employee:'c'});
});
test('search finds Super Admin by name',()=>{
 const row={name:'Design tool',assignmentType:'Super Admin',superAdminName:'Example Owner'};
 assert.equal(matchesSubscription(row,{...emptyFilters,search:'example owner'},'purchaseDate','accountEmail'),true);
 assert.equal(matchesSubscription(row,{...emptyFilters,search:'super admin'},'purchaseDate','accountEmail'),true);
});

test('shared subscription matches each Super Admin by search and Used by filter',()=>{
 const row={name:'Shared tool',assignmentType:'Super Admin',superAdminNames:['Baltej Barar','Rajwinder Kaur','Angad Singh']};
 for(const name of row.superAdminNames){
  assert.equal(matchesSubscription(row,{...emptyFilters,search:name},'purchaseDate','accountEmail'),true);
  assert.equal(matchesSubscription(row,{...emptyFilters,employee:'super-admin:'+name},'purchaseDate','accountEmail'),true);
 }
 assert.equal(employeeFilterOptions([row],'').length,3);
 assert.equal(employeeFilterOptions([row],'IT').length,0);
});
