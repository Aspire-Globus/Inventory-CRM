// Quantity on the manager API is CURRENT outstanding units, not original issued units.
const units = n => Number.isFinite(Number(n)) ? Math.max(0, Number(n)) : 0;
export function currentEmployeeAsset(a, employeeName, serialNumber) {
  const originalQuantity = units(a.quantity);
  const returnedQuantity = Math.min(originalQuantity, units(a.returnedQuantity));
  const outstandingQuantity = originalQuantity - returnedQuantity;
  if (!outstandingQuantity) return null;
  return {...a, employeeName, serialNumber, originalQuantity, returnedQuantity,
    quantity:outstandingQuantity, outstandingQuantity, kind:'employee',
    assignmentStatus:a.status, status:'Assigned'};
}
export function currentDepartmentAsset(a) {
  const quantity=units(a.quantity);
  if(!quantity)return null;
  return {...a,itemName:a.assignedItemName||a.itemName,quantity,
    originalQuantity:quantity,returnedQuantity:0,outstandingQuantity:quantity,
    kind:'department',status:'Assigned'};
}
export function departmentInventorySummary({employees=[],assets=[],history=[]}) {
  const sum = list => list.reduce((n,a)=>n+units(a.quantity),0);
  const employeeItems=sum(assets.filter(a=>a.kind==='employee'));
  const departmentItems=sum(assets.filter(a=>a.kind==='department'));
  return {
    employees:new Set(employees.map(e=>String(e._id))).size,
    totalCurrentlyAssigned:employeeItems+departmentItems,
    employeeItems,departmentItems,
    returnedItems:sum(history.filter(a=>a.status==='Returned')),
    damageReports:sum(history.filter(a=>a.status==='Damaged')),
    lostItems:sum(history.filter(a=>a.status==='Lost')),
    assignedRecords:assets.length
  };
}
