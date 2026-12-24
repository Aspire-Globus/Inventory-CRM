// Requires the existing per-unit inventory list update. Preview is read-only.
// Run from server/: node src/scripts/split-inventory-units.js
// Apply only with a verified database backup and all applications/writers stopped:
// node src/scripts/split-inventory-units.js --apply --confirm-backup-and-maintenance
import 'dotenv/config';
import mongoose from 'mongoose';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const activeEmployee = new Set(['Assigned', 'Partially Returned']);
const closedEmployee = new Set(['Returned', 'Transferred']);
const id = value => String(value ?? '');
const int = n => Number.isSafeInteger(n) && n >= 0;
const clean = v => typeof v === 'string' ? v.trim() : '';
const real = v => !!clean(v) && !['N/A', 'NA', '-', '—'].includes(clean(v).toUpperCase());
const key = v => clean(v).toLowerCase();
const splitSerial = a => {
  const scalar = clean(a.serialNumber);
  const list = Array.isArray(a.serialNumbers) ? a.serialNumbers.map(clean).filter(Boolean) : [];
  if (list.length > 1 || (scalar && list.length && key(scalar) !== key(list[0]))) return null;
  return scalar || list[0] || '';
};

export function planGroup(item, employees, departments, { repairs = 0, tickets = 0, trash = 0, serialOwners = new Map(), itemSerialOwners = new Map() } = {}) {
  const reasons = [];
  const fail = reason => { if (!reasons.includes(reason)) reasons.push(reason); };
  const total = item.totalQuantity;
  const assigned = item.assignedQuantity ?? 0;
  const damaged = item.outOfServiceQuantity ?? 0;
  if (!int(total) || total < 2 || total > 1000 || !int(assigned) || !int(damaged) || assigned + damaged > total) fail('Invalid or unusually large inventory counters');
  if (item.status !== 'Active' && item.status !== 'Inactive' && item.status != null) fail('Unknown item status');
  if (damaged || repairs) fail('Repair history or damaged units require explicit reconciliation');
  if (tickets) fail('An inventory ticket refers to this original item');
  if (trash) fail('Recycle Bin contains a linked record');
  if (typeof item.image === 'string' && /(?:^|https?:\/\/[^/]+)\/uploads\//i.test(item.image)) fail('Uploaded item photo requires independent file handling');
  const units = [];
  const closed = [];
  for (const a of employees) {
    if (closedEmployee.has(a.status)) {
      if (a.quantity !== a.returnedQuantity) fail('Closed employee assignment has inconsistent quantities');
      else closed.push(a);
      continue;
    }
    if (!activeEmployee.has(a.status) || a.status !== 'Assigned' || a.quantity !== 1 || (a.returnedQuantity ?? 0) !== 0 ||
        (a.transferredQuantity ?? 0) !== 0 || (a.returns?.length ?? 0) || (a.additions?.length ?? 0)) {
      fail('Employee assignment contains multiple units, partial returns or an unsupported status');
      continue;
    }
    const serial = splitSerial(a);
    if (serial === null) { fail('Ambiguous employee assignment serials'); continue; }
    units.push({ kind: 'employee', ref: a._id, serial });
  }
  for (const a of departments) {
    if (a.status !== 'Assigned') {
      // The department assignment API has no archivedItem fallback for old linked rows.
      fail('Closed department assignment requires explicit history mapping');
      continue;
    }
    if (a.quantity !== 1 || a.repair) { fail('Department assignment has multiple units or a repair link'); continue; }
    units.push({ kind: 'department', ref: a._id, serial: clean(a.serialNumber) });
  }
  if (units.length !== assigned) fail('Assignment quantities do not agree with the inventory counter');
  if (item.status === 'Inactive' && assigned) fail('Inactive item is still assigned');
  const seen = new Set();
  for (const unit of units) {
    if (!real(unit.serial)) continue; // Never fabricate a serial for N/A or blank.
    const k = key(unit.serial);
    if (unit.serial.length > 200 || /[\r\n]/.test(unit.serial)) fail('Invalid serial format');
    if (seen.has(k)) fail('Duplicate serial among this group’s units');
    seen.add(k);
    if ((serialOwners.get(k) || []).some(owner => owner !== unit.kind + ':' + id(unit.ref))) fail('Serial also appears in another current assignment');
    if ((itemSerialOwners.get(k) || []).some(owner => owner !== id(item._id))) fail('Serial also appears on another inventory record');
  }
  if (real(item.serialNumber) && !seen.has(key(item.serialNumber))) fail('Original item serial could not be matched to a particular current unit');
  if (!reasons.length) {
    for (let i = assigned; i < total; i++) units.push({ kind: 'available', serial: '' });
  }
  return { reasons, units, closed };
}

function groupByItem(rows) {
  const map = new Map();
  for (const row of rows) { const k = id(row.item); if (!map.has(k)) map.set(k, []); map.get(k).push(row); }
  return map;
}
function addOwner(map, serial, owner) {
  if (!real(serial)) return;
  const k = key(serial);
  if (!map.has(k)) map.set(k, []);
  if (!map.get(k).includes(owner)) map.get(k).push(owner);
}
async function readPlan(db, session = undefined) {
  const opt = session ? { session } : {};
  // Sequential reads are intentional: MongoDB sessions cannot run parallel operations in one transaction.
  const allItems = await db.collection('items').find({}, opt).toArray();
  const groups = allItems.filter(i => typeof i.totalQuantity === 'number' && i.totalQuantity > 1);
  const ids = groups.map(i => i._id);
  const employees = await db.collection('assignments').find({ $or: [{ item: { $in: ids } }, { status: { $in: [...activeEmployee] } }] }, opt).toArray();
  const departments = await db.collection('departmentassignments').find({ $or: [{ item: { $in: ids } }, { status: 'Assigned' }] }, opt).toArray();
  const repairs = await db.collection('repairs').find({ item: { $in: ids } }, { ...opt, projection: { item: 1 } }).toArray();
  const tickets = await db.collection('tickets').find({ inventoryItem: { $in: ids } }, { ...opt, projection: { inventoryItem: 1 } }).toArray();
  const trash = await db.collection('trashes').find({ $or: [{ kind: 'Item', originalId: { $in: ids } }, { 'data.item': { $in: ids } }] }, { ...opt, projection: { originalId: 1, kind: 1, 'data.item': 1 } }).toArray();
  const em = groupByItem(employees);
  const dep = groupByItem(departments);
  const rep = groupByItem(repairs);
  const serialOwners = new Map(), itemSerialOwners = new Map();
  for (const a of employees) if (activeEmployee.has(a.status)) {
    addOwner(serialOwners, a.serialNumber, 'employee:' + id(a._id));
    for (const s of Array.isArray(a.serialNumbers) ? a.serialNumbers : []) addOwner(serialOwners, s, 'employee:' + id(a._id));
  }
  for (const a of departments) if (a.status === 'Assigned') addOwner(serialOwners, a.serialNumber, 'department:' + id(a._id));
  for (const i of allItems) addOwner(itemSerialOwners, i.serialNumber, id(i._id));
  const plans = groups.map(item => ({
    item,
    ...planGroup(item, em.get(id(item._id)) || [], dep.get(id(item._id)) || [], {
      repairs: (rep.get(id(item._id)) || []).length,
      tickets: tickets.filter(t => id(t.inventoryItem) === id(item._id)).length,
      trash: trash.filter(t => id(t.data?.item) === id(item._id) || (t.kind === 'Item' && id(t.originalId) === id(item._id))).length,
      serialOwners, itemSerialOwners,
    }),
  }));
  const invalidQuantities = allItems.filter(i => !int(i.totalQuantity)).length;
  const totals = allItems.reduce((sum, i) => ({
    quantity: sum.quantity + (i.totalQuantity ?? 0),
    assigned: sum.assigned + (i.assignedQuantity ?? 0),
    inRepair: sum.inRepair + (i.outOfServiceQuantity ?? 0),
  }), { quantity: 0, assigned: 0, inRepair: 0 });
  return { plans, totalRecords: allItems.length, invalidQuantities, totals };
}
function report(result) {
  const rows = result.plans.map(p => ({
    itemId: id(p.item._id), name: p.item.name, quantity: p.item.totalQuantity,
    assigned: p.item.assignedQuantity ?? 0, inRepair: p.item.outOfServiceQuantity ?? 0,
    status: p.reasons.length ? 'REVIEW' : 'READY', reasons: p.reasons,
    units: p.reasons.length ? 0 : p.units.length,
    knownSerials: p.reasons.length ? 0 : p.units.filter(u => real(u.serial)).length,
    closedEmployeeRecords: p.closed.length,
  }));
  return { totalRecords: result.totalRecords, totals: result.totals, groupedRecords: rows.length,
    ready: rows.filter(r => r.status === 'READY').length, blocked: rows.filter(r => r.status === 'REVIEW').length,
    invalidQuantities: result.invalidQuantities, rows };
}
async function migrateOne(db, p, session) {
  const { item, units, closed } = p;
  const opt = { session };
  const now = new Date();
  const copies = units.map(u => {
    const { _id, serialNumber, lowStockAlertedAt, ...details } = item;
    const copy = { ...details, _id: new mongoose.Types.ObjectId(), totalQuantity: 1,
      assignedQuantity: u.kind === 'available' ? 0 : 1, outOfServiceQuantity: 0, updatedAt: now };
    if (real(u.serial)) copy.serialNumber = clean(u.serial);
    return copy;
  });
  // The original item is permanently preserved outside the inventory collection.
  // Original historical stock audit entries retain their group reference and snapshot.
  await db.collection('inventory_unit_migrations').insertOne({
    _id: item._id, originalItem: item, migratedAt: now,
    units: copies.map((c, i) => ({ item: c._id, kind: units[i].kind, assignment: units[i].ref ?? null })),
  }, opt);
  // Closed employee history uses the same archivedItem fallback as the existing delete flow.
  for (const a of closed) {
    const update = await db.collection('assignments').updateOne({ _id: a._id, item: item._id, status: a.status }, {$set: { archivedItem: a.archivedItem ?? item }}, opt);
    if (update.matchedCount !== 1) throw Error('Closed assignment changed during migration');
  }
  const deleted = await db.collection('items').deleteOne({ _id: item._id, totalQuantity: item.totalQuantity }, opt);
  if (deleted.deletedCount !== 1) throw Error('Original inventory record changed during migration');
  await db.collection('items').insertMany(copies, { ...opt, ordered: true });
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.kind === 'available') continue;
    const collection = db.collection(u.kind === 'employee' ? 'assignments' : 'departmentassignments');
    const update = await collection.updateOne({ _id: u.ref, item: item._id, quantity: 1, status: 'Assigned' }, {$set:{item:copies[i]._id}}, opt);
    if (update.matchedCount !== 1) throw Error('Assignment changed during migration');
    // Preserve each assignment ID and all audit rows. Only its unambiguous item reference changes.
    if (u.kind === 'employee') await db.collection('activities').updateMany({item:item._id,assignment:u.ref},{$set:{item:copies[i]._id}},opt);
  }
}
async function main() {
  if (args.size && [...args].some(a => !['--apply','--confirm-backup-and-maintenance'].includes(a))) throw Error('Unknown command option');
  if (apply && !args.has('--confirm-backup-and-maintenance')) throw Error('Apply requires verified backup and maintenance mode confirmation');
  if (!process.env.MONGODB_URI) throw Error('MONGODB_URI is missing. Run from the server directory.');
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex:false, autoCreate:false, serverSelectionTimeoutMS:10000 });
  const db = mongoose.connection.db;
  const preview = await readPlan(db);
  const result = report(preview);
  fs.writeFileSync('inventory-unit-migration-report.json', JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ ...result, rows: undefined }, null, 2));
  console.log('Detailed report: inventory-unit-migration-report.json');
  if (!apply) return console.log('DRY RUN: no database records changed.');
  if (result.blocked || result.invalidQuantities) throw Error('Review required. No migration applied.');
  if (!result.groupedRecords) return console.log('No grouped inventory records found.');
  // Require transaction-capable deployment and recheck plan inside a single transaction.
  // Treat an oversized operation as review rather than risking transaction timeout.
  if (result.rows.reduce((n, r) => n + r.units + r.closedEmployeeRecords, 0) > 500) throw Error('Over 500 records to migrate in one transaction; review and batch safely.');
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const current = await readPlan(db, session);
      const check = report(current);
      if (JSON.stringify(check) !== JSON.stringify(result)) throw Error('Data changed after preview. Run again with writers stopped.');
      for (const p of current.plans) await migrateOne(db, p, session);
      const verified = report(await readPlan(db, session));
      if (verified.groupedRecords !== 0 || JSON.stringify(verified.totals) !== JSON.stringify(result.totals))
        throw Error('Post-migration inventory totals or grouped records did not validate. Transaction rolled back.');
    }, { readConcern: { level:'snapshot' }, writeConcern:{w:'majority'} });
  } finally { await session.endSession(); }
  const after = report(await readPlan(db));
  console.log('Migration completed. Remaining grouped records:', after.groupedRecords);
  if (after.groupedRecords) process.exitCode = 1;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
}
