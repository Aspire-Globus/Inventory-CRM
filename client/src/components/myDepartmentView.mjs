export function departmentRows(departments, scoped, departmentIds) {
  const allowed = new Set((departmentIds || []).map(String));
  return (departments || []).filter(d => !scoped || allowed.has(String(d._id)));
}
export function combineDepartmentAssets(results, selected) {
  const expected = new Set(selected.map(d => String(d._id)));
  const seen = new Set(), employees = new Set(), rows = [], summaries = [];
  for (const result of results || []) {
    const id = String(result?.department?._id || '');
    if (!expected.has(id) || seen.has(id)) continue;
    seen.add(id);
    if (result.summary) summaries.push(result.summary);
    for (const e of result.employees || []) employees.add(String(e._id));
    for (const a of result.assets || []) rows.push({...a,status:'Assigned',eventDate:a.issueDate,departmentId:id,departmentName:result.department.name});
    for (const a of result.history || []) rows.push({...a,departmentId:id,departmentName:result.department.name});
  }
  const summaryFields=['totalCurrentlyAssigned','employeeItems','departmentItems','returnedItems','damageReports','lostItems'];
  const summary=seen.size===expected.size&&summaries.length===seen.size&&summaries.every(s=>summaryFields.every(k=>Number.isFinite(s[k])))
    ? Object.fromEntries(summaryFields.map(k=>[k,summaries.reduce((n,s)=>n+s[k],0)]))
    : null;
  return {employeeCount:employees.size,rows:rows.sort((a,b)=>(Date.parse(b.eventDate)||0)-(Date.parse(a.eventDate)||0)),summary};
}
export const sumQuantity = rows => rows.reduce((n,a)=>n+(Number(a.quantity)||0),0);
export function overviewCounts(rows,summary) {
  if(summary) return {total:summary.totalCurrentlyAssigned,employee:summary.employeeItems,department:summary.departmentItems,returned:summary.returnedItems,damaged:summary.damageReports,lost:summary.lostItems};
  const assigned=rows.filter(r=>r.status==='Assigned');
  return {total:sumQuantity(assigned),employee:sumQuantity(assigned.filter(r=>r.kind==='employee')),department:sumQuantity(assigned.filter(r=>r.kind==='department')),
    returned:sumQuantity(rows.filter(r=>r.status==='Returned')),damaged:sumQuantity(rows.filter(r=>r.status==='Damaged')),lost:sumQuantity(rows.filter(r=>r.status==='Lost'))};
}
export function filterOverviewRows(rows,{status,kind,category,search}) {
  const q=String(search||'').trim().toLowerCase();
  return rows.filter(r=>(!status||status==='All'||r.status===status)&&(!kind||kind==='All'||r.kind===kind)&&(!category||r.category===category)&&
    [r.itemName,r.category,r.employeeName,r.serialNumber,r.location,r.departmentName,r.repairStatus,r.responsible,r.damageType].join(' ').toLowerCase().includes(q));
}
