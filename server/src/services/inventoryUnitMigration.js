// Pure migration planner: no database operations.
export const activeEmployee = new Set(['Assigned', 'Partially Returned']);
export const closedEmployee = new Set(['Returned', 'Transferred']);
export const id = value => String(value ?? '');
export const int = n => Number.isSafeInteger(n) && n >= 0;
export const clean = v => typeof v === 'string' ? v.trim() : '';
export const real = v => !!clean(v) && !['N/A', 'NA', '-', '—'].includes(clean(v).toUpperCase());
export const key = v => clean(v).toLowerCase();
const serialList = a => [a.serialNumber, ...(Array.isArray(a.serialNumbers) ? a.serialNumbers : [])].filter(real).map(clean);
const serial = a => {
  const values = [...new Map(serialList(a).map(v => [key(v),v])).values()];
  return values.length > 1 ? null : values[0] || '';
};

export function planGroup(item, employees, departments, {
  repairs = [], tickets = 0, trash = 0, serialOwners = new Map(), itemSerialOwners = new Map(),
  linkedMulti = new Set(),
} = {}) {
  const reasons = [], units = [], closed = [], closedDepartments = [], multi = [];
  const fail = reason => { if (!reasons.includes(reason)) reasons.push(reason); };
  const total = item.totalQuantity, assigned = item.assignedQuantity ?? 0, damaged = item.outOfServiceQuantity ?? 0;
  if (!int(total) || total < 2 || total > 1000 || !int(assigned) || !int(damaged) || assigned + damaged > total) fail('Invalid or unusually large inventory counters');
  if (item.status !== 'Active' && item.status !== 'Inactive' && item.status != null) fail('Unknown item status');
  if (tickets) fail('An inventory ticket refers to this original item');
  if (trash) fail('Recycle Bin contains a linked record');
  for (const a of employees) {
    const q = a.quantity, ret = a.returnedQuantity ?? 0, transferred = a.transferredQuantity ?? 0;
    if (closedEmployee.has(a.status)) {
      if (!int(q) || q < 1 || q !== ret) fail('Closed employee assignment has inconsistent quantities');
      else closed.push(a);
      continue;
    }
    if (!int(q) || q < 1 || !int(ret) || ret >= q || !int(transferred) || transferred > ret ||
        a.status !== (ret ? 'Partially Returned' : 'Assigned')) {
      fail('Invalid active employee assignment'); continue;
    }
    if (q === 1 && !ret && !transferred && !(a.returns?.length) && !(a.additions?.length)) {
      const sn = serial(a);
      if (sn === null || (a.serialNumbers || []).map(clean).filter(Boolean).length > 1) { fail('Ambiguous employee assignment serials'); continue; }
      units.push({ kind: 'employee', ref: a._id, serial: sn }); continue;
    }
    // Only unnumbered, non-transferred legacy assignments can be split without guessing unit identity.
    // Preserve the full original in a separate archive. Existing return events remain on the original ID.
    const returns = a.returns || [], additions = a.additions || [];
    if (serialList(a).length || transferred || a.transferredFrom?.assignment || linkedMulti.has(id(a._id)) ||
        returns.some(r => !int(r.quantity) || r.quantity < 1 || r.transfer?.assignment || r.transfer?.employee) ||
        returns.reduce((n,r) => n + r.quantity, 0) !== ret ||
        additions.some(r => !int(r.quantity) || r.quantity < 1) ||
        additions.reduce((n,r) => n + r.quantity, 0) >= q) {
      fail('Multi-unit assignment has serials, external links or ambiguous history'); continue;
    }
    multi.push(a);
    for (let i=0;i<q-ret;i++) units.push({kind:'multi',ref:a._id,serial:'',ordinal:i,keepOriginal:!ret && i===0});
  }
  for (const a of departments) {
    if (a.status !== 'Assigned') {
      if (!['Returned','Damaged','Lost','Transferred'].includes(a.status) || (a.quantity ?? 1) !== 1)
        fail('Unknown closed department assignment');
      else closedDepartments.push(a);
      continue;
    }
    if (a.quantity !== 1 || a.repair) { fail('Department assignment has multiple units or a repair link'); continue; }
    units.push({kind:'department',ref:a._id,serial:clean(a.serialNumber)});
  }
  if (units.length !== assigned) fail('Assignment quantities do not agree with the inventory counter');
  if (item.status === 'Inactive' && (assigned || damaged)) fail('Inactive item is still assigned or damaged');
  const usedRepairAssignments = new Set();
  for (const r of repairs) {
    // Only an identifiable, open, single-unit repair is movable. Historical closed
    // repairs are not mapped to arbitrary units.
    const a = closed.find(a => id(a._id) === id(r.assignment));
    const sn = a ? serial(a) : null;
    if (!['Damaged','In repair'].includes(r.status) || r.quantity !== 1 || !a || a.quantity !== 1 ||
        !sn || usedRepairAssignments.has(id(a._id)) ||
        !(a.returns || []).some(e => e.quantity === 1 && ['Damaged','Faulty'].includes(e.condition))) {
      fail('Repair requires explicit unit reconciliation'); continue;
    }
    usedRepairAssignments.add(id(a._id));
    units.push({kind:'repair',ref:r._id,assignment:a._id,serial:sn});
  }
  if (units.filter(u=>u.kind==='repair').length !== damaged) fail('Repair quantities do not agree with the inventory counter');
  const seen = new Set();
  for (const unit of units) {
    if (!real(unit.serial)) continue;
    const k = key(unit.serial);
    if (unit.serial.length > 200 || /[\r\n]/.test(unit.serial)) fail('Invalid serial format');
    if (seen.has(k)) fail('Duplicate serial among this group’s units');
    seen.add(k);
    if ((serialOwners.get(k) || []).some(owner => owner !== unit.kind + ':' + id(unit.ref))) fail('Serial also appears in another current assignment');
    if ((itemSerialOwners.get(k) || []).some(owner => owner !== id(item._id))) fail('Serial also appears on another inventory record');
  }
  if (real(item.serialNumber) && !seen.has(key(item.serialNumber))) fail('Original item serial could not be matched to a particular current unit');
  if (!reasons.length) for (let i=assigned+damaged;i<total;i++) units.push({kind:'available',serial:''});
  return {reasons,units,closed,closedDepartments,multi};
}
