// Manager history uses the recorded department ID, not current employee membership.
// The caller queries the authorized department; this extra check rejects unrelated rows.
const id = v => String(v ?? '');
const qty = v => Math.max(0, Number(v) || 0);
const serial = a => a?.serialNumber || (a?.serialNumbers || []).join(', ');
const day = v => { const d = new Date(v); return Number.isFinite(d.valueOf()) ? d.toISOString().slice(0,10) : ''; };
const issue = s => s === 'Lost' ? 'Lost' : 'Damaged';
const key = (a, date, q, status) => JSON.stringify([id(a), day(date), qty(q), status]);
export function departmentInventoryHistory(departmentId, assignments, departmentAssignments, repairs) {
  const scoped = list => list.filter(a => id(a.department) === id(departmentId));
  const ea = scoped(assignments), da = scoped(departmentAssignments), rr = scoped(repairs);
  const employeeMap = new Map(ea.map(a => [id(a._id), a]));
  const departmentMap = new Map(da.filter(a => a.repair).map(a => [id(a.repair), a]));
  const reported = new Map();
  const out = [];
  const base = (a, kind) => ({
    itemName: a.assignedItemName || a.itemName, category: a.category,
    employeeName: kind === 'employee' ? a.employeeName : '',
    serialNumber: serial(a), location: kind === 'department' ? a.location : '',
    issueDate: a.issueDate, kind
  });
  const add = row => { if (qty(row.quantity) > 0) out.push(row); };
  for (const r of rr) {
    const a = employeeMap.get(id(r.assignment)) || departmentMap.get(id(r._id));
    const kind = r.employee || r.assignment ? 'employee' : 'department';
    const status = issue(r.status);
    if (r.assignment) {
      const k = key(r.assignment, r.reportedAt, r.quantity, status);
      reported.set(k, (reported.get(k) || 0) + 1);
    }
    add({...base(a || r, kind), itemName: a?.assignedItemName || r.itemName || a?.itemName,
      employeeName: kind === 'employee' ? r.employeeName || a?.employeeName : '',
      category: r.category || a?.category, _id: 'repair:'+id(r._id),
      quantity: qty(r.quantity), status, eventDate: r.reportedAt, repairStatus: r.status,
      responsible: r.responsible || '', damageType: r.damageType || ''});
  }
  for (const a of ea) for (const [i, r] of (a.returns || []).entries()) {
    const status = r.transfer?.assignment || r.transfer?.employee ? 'Transferred'
      : ['Damaged','Faulty','Lost'].includes(r.condition) ? issue(r.condition) : 'Returned';
    if (['Damaged','Lost'].includes(status)) {
      const k = key(a._id,r.returnDate,r.quantity,status);
      if (reported.get(k)) { reported.set(k,reported.get(k)-1); continue; }
    }
    add({...base(a,'employee'), _id:'return:'+id(a._id)+':'+(id(r._id)||i),
      status, quantity:qty(r.quantity), eventDate:r.returnDate});
  }
  const repairIds = new Set(rr.map(r => id(r._id)));
  for (const a of da) {
    if (!['Returned','Damaged','Lost','Transferred'].includes(a.status)) continue;
    if (['Damaged','Lost'].includes(a.status) && a.repair && repairIds.has(id(a.repair))) continue;
    add({...base(a,'department'), _id:'department:'+id(a._id), status:a.status,
      quantity:qty(a.quantity), eventDate:a.closedAt || a.updatedAt});
  }
  return out;
}
