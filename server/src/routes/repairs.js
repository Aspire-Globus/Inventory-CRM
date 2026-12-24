import { Router } from 'express';
import mongoose from 'mongoose';
import Repair, { DAMAGE_TYPES, REPAIR_BY } from '../models/Repair.js';
import RepairVendor from '../models/RepairVendor.js';
import Trash from '../models/Trash.js';
import { vendorKey, mergeVendorOptions, vendorContactFields, vendorTombstone } from '../services/vendorDirectory.js';
import Assignment from '../models/Assignment.js';
import Item from '../models/Item.js';
import { returnItem } from '../services/stock.js';
import { closeRepair, details, recordFromReturn, recordFromStock, sendToRepair } from '../services/repairs.js';
import { notify, actorOf, TRASH_DAYS } from '../services/audit.js';
import { repairPhoto } from '../middleware/upload.js';
import { DEFAULT_ITEM_IMAGE } from '../utils/urls.js';
import { asyncHandler, escapeRegex, fmtDay, HttpError, pageParams, paged } from '../utils/http.js';

// Mounted at /api/repairs behind requireAuth + writePerm('inventoryEdit')
import { assetTransaction } from '../services/assetTransaction.js';
import { currentReturnDate } from '../services/returnDate.js';
const router = Router();

const TABS = {
  Damaged: ['Damaged'],
  'In repair': ['In repair'],
  Repaired: ['Repaired'],
  Scrapped: ['Scrapped', 'Lost'], // everything written off
  Done: ['Repaired', 'Scrapped', 'Lost'], // board column 3
};
const money = (n) => (n == null ? '—' : `₹${Number(n).toLocaleString('en-IN')}`);
const lean = (r) => (r.toJSON ? r.toJSON() : r);

// Every record also gets:
//   image          = the inventory item's picture (added in Add Inventory Item), as a full link;
//                    items without a picture get the default picture (server/public/default-item.png)
//   imageIsDefault = true when image is that default picture
// (the damage photo stays in "photo")
async function withImages(records) {
  const rows = records.map(lean);
  const ids = [...new Set(rows.map((r) => String(r.item)).filter(Boolean))];
  const items = ids.length ? await Item.find({ _id: { $in: ids } }).select('image').lean() : [];
  const pic = new Map(items.map((i) => [String(i._id), i.image || '']));
  return rows.map((r) => {
    const own = pic.get(String(r.item)) || '';
    return { ...r, image: own || DEFAULT_ITEM_IMAGE, imageIsDefault: !own };
  });
}

function listFilter({ status, search, department, item, from }) {
  const f = {};
  // from=YYYY-MM-DD: only records closed on/after that day (board "Done this month")
  if (from && !Number.isNaN(Date.parse(from))) f['result.date'] = { $gte: new Date(from) };
  if (status) {
    const s = TABS[status] || [status];
    f.status = { $in: s };
  }
  if (department && mongoose.isValidObjectId(department)) f.department = department;
  if (item && mongoose.isValidObjectId(item)) f.item = item;
  if (search) {
    const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
    f.$or = [{ itemName: rx }, { employeeName: rx }, { employeeCode: rx }, { 'repair.vendor': rx }, { damageType: rx }, { category: rx }];
  }
  return f;
}

// Options for the forms
router.get('/options', (req, res) => res.json({ damageTypes: DAMAGE_TYPES, repairBy: REPAIR_BY, responsible: ['Normal wear', 'Employee'] }));

// Counts for the cards on top of the Repairs page
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [byStatus, overdue, month, done] = await Promise.all([
      Repair.aggregate([{ $group: { _id: '$status', records: { $sum: 1 }, quantity: { $sum: '$quantity' } } }]),
      Repair.countDocuments({ status: 'In repair', 'repair.expectedAt': { $lt: new Date(new Date().setHours(0, 0, 0, 0)) } }),
      Repair.aggregate([
        { $match: { status: 'Repaired', 'result.date': { $gte: monthStart } } },
        { $group: { _id: null, records: { $sum: 1 }, spent: { $sum: { $ifNull: ['$result.finalCost', 0] } } } },
      ]),
      Repair.countDocuments({ status: { $in: ['Repaired', 'Scrapped', 'Lost'] }, 'result.date': { $gte: monthStart } }),
    ]);
    const n = Object.fromEntries(byStatus.map((s) => [s._id, s.records]));
    res.json({
      damaged: n.Damaged || 0,        // waiting, not sent yet
      inRepair: n['In repair'] || 0,
      overdue,                         // in repair, past expected date
      repairedThisMonth: month[0]?.records || 0,
      spentThisMonth: month[0]?.spent || 0,
      repaired: n.Repaired || 0,
      scrapped: n.Scrapped || 0,
      lost: n.Lost || 0,
      writtenOff: (n.Scrapped || 0) + (n.Lost || 0),
      doneThisMonth: done,               // board column 3 (repaired + scrapped + lost this month)
      needsAction: (n.Damaged || 0) + (n['In repair'] || 0), // badge on the menu
    });
  })
);

// Saved repair vendors and all previously used vendors (including retry history).
async function vendorOptions() {
  const [saved, current, attempts] = await Promise.all([
    RepairVendor.find().lean(),
    Repair.distinct('repair.vendor'),
    Repair.distinct('attempts.vendor'),
  ]);
  return mergeVendorOptions(saved, [...current, ...attempts]);
}
router.get('/vendors', asyncHandler(async (req, res) => {
  res.json((await vendorOptions()).filter(v => v.active !== false).map(v => ({ name: v.name })));
}));
const vendorFields = { contactPerson: 200, phone: 80, email: 254, address: 1000, notes: 2000 };
function vendorDetails(body) {
  const fields = {};
  for (const [key, max] of Object.entries(vendorFields)) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== 'string' || body[key].trim().length > max) throw new HttpError(400, `Invalid ${key}`);
    fields[key] = body[key].trim();
  }
  if (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) throw new HttpError(400, 'Invalid email address');
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') throw new HttpError(400, 'Invalid vendor status');
    fields.active = body.active;
  }
  return fields;
}
router.get('/vendor-directory', asyncHandler(async (req, res) => {
  const [vendors, repairs] = await Promise.all([
    vendorOptions(), Repair.find({ $or: [{ 'repair.vendor': { $exists: true, $ne: '' } }, { 'attempts.vendor': { $exists: true } }] })
      .select('itemName category quantity assignment employeeName employeeCode departmentName damageType description status repair attempts result reportedAt').lean(),
  ]);
  const groups = new Map(vendors.map(v => [vendorKey(v.name), { ...v, active: v.active !== false, records: [] }]));
  const assignmentIds = [...new Set(repairs.map(r => r.assignment).filter(Boolean).map(String))];
  const assignments = await Assignment.find({ _id: { $in: assignmentIds } }).select('serialNumber serialNumbers').lean();
  const serials = new Map(assignments.map(a => [String(a._id), a.serialNumber || a.serialNumbers?.join(', ') || '']));
  for (const r of repairs) {
    const push = (v, visit, status, cost, suffix) => {
      if (typeof v !== 'string' || !v.trim()) return;
      const group = groups.get(vendorKey(v));
      if (!group) return;
      group.records.push({ id: `${r._id}:${suffix}`, repairId: r._id, itemName: r.itemName, category: r.category,
        quantity: r.quantity, serialNumber: serials.get(String(r.assignment)) || '', employeeName: r.employeeName,
        departmentName: r.departmentName, damageType: r.damageType, description: r.description,
        sentAt: visit.sentAt, expectedAt: visit.expectedAt, estimatedCost: visit.estimatedCost, cost, status });
    };
    (r.attempts || []).forEach((a, i) => push(a.vendor, a, 'Not repaired', a.cost, i));
    if (r.repair?.vendor) push(r.repair.vendor, r.repair, r.status, r.result?.finalCost, 'current');
  }
  res.json([...groups.values()].map(v => ({ ...v, records: v.records.sort((a,b) => new Date(b.sentAt || 0) - new Date(a.sentAt || 0)) })));
}));
router.post('/vendors', asyncHandler(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 200) throw new HttpError(400, 'Vendor name must contain 1–200 characters');
  const normalizedName = vendorKey(name);
  const fields = vendorDetails(req.body);
  const stored = await RepairVendor.findOne({ normalizedName }).lean();
  if (stored?.deletedAt) {
    if (await Trash.exists({ kind: 'Vendor', originalId: stored._id })) {
      throw new HttpError(409, 'Vendor is in the Recycle Bin. Restore it first.');
    }
    // After the Recycle Bin entry has expired or been purged, an explicit Add
    // may reuse the name, but no old contact details are restored.
    const reset = Object.fromEntries(vendorContactFields.map(key => [key, '']));
    const vendor = await RepairVendor.findOneAndUpdate(
      { _id: stored._id, deletedAt: stored.deletedAt },
      { $set: { ...reset, active: true, ...fields, name }, $unset: { deletedAt: '' } },
      { new: true, runValidators: true }
    );
    if (!vendor) throw new HttpError(409, 'Vendor changed. Refresh and try again.');
    return res.status(201).json(vendor);
  }
  const existing = (await vendorOptions()).find(v => vendorKey(v.name) === normalizedName);
  // Keep the existing inline dropdown's idempotent create behavior. Directory edits are explicit.
  if (existing?._id && !req.body.directory) return res.json({ name: existing.name });
  if (existing?._id && req.body.directory) throw new HttpError(409, 'Vendor already exists; use Edit');
  try {
    const vendor = await RepairVendor.findOneAndUpdate({ normalizedName }, {
      $setOnInsert: { name: existing?.name || name, normalizedName, ...fields },
    }, { upsert: true, new: true, runValidators: true });
    if (vendor.deletedAt) throw new HttpError(409, 'Vendor was deleted. Refresh and try again.');
    res.status(201).json(vendor);
  } catch (err) {
    if (err.code !== 11000) throw err;
    throw new HttpError(409, 'Vendor already exists');
  }
}));
router.patch('/vendors/:id', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid vendor ID');
  const vendor = await RepairVendor.findOneAndUpdate({ _id: req.params.id, deletedAt: null }, { $set: vendorDetails(req.body || {}) }, { new: true, runValidators: true });
  if (!vendor) throw new HttpError(404, 'Vendor not found');
  res.json(vendor);
}));

// Delete a directory entry, not its repair records. The existing inventory
// and delete permissions are enforced by the /api/repairs route mount.
router.delete('/vendors', asyncHandler(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 200) throw new HttpError(400, 'Invalid vendor name');
  const normalizedName = vendorKey(name);
  await RepairVendor.init();
  const session = await mongoose.startSession();
  let removed;
  try {
    removed = await session.withTransaction(async () => {
      let vendor = await RepairVendor.findOne({ normalizedName }).session(session);
      if (vendor?.deletedAt) throw new HttpError(404, 'Vendor has already been deleted');
      if (!vendor) {
        // Older installations derive some vendors from repair history alone.
        const current = await Repair.distinct('repair.vendor').session(session);
        const attempts = await Repair.distinct('attempts.vendor').session(session);
        const historical = [...current, ...attempts].find(v => typeof v === 'string' && vendorKey(v) === normalizedName);
        if (!historical) throw new HttpError(404, 'Vendor not found');
        [vendor] = await RepairVendor.create([{ name: historical.trim(), normalizedName }], { session });
      }
      const snapshot = vendor.toObject();
      await Trash.create([{
        kind: 'Vendor', originalId: vendor._id, name: vendor.name,
        data: snapshot, deletedBy: actorOf(req),
        expiresAt: new Date(Date.now() + TRASH_DAYS * 86400000),
      }], { session });
      await RepairVendor.updateOne({ _id: vendor._id }, vendorTombstone(new Date()), { session });
      return snapshot;
    });
  } finally { await session.endSession(); }
  await notify(req, { action: 'deleted', entity: 'Vendor', entityId: removed._id, entityName: removed.name,
    message: `${req.user.name} moved vendor "${removed.name}" to the Recycle Bin` });
  res.json({ ok: true });
}));

// GET /api/repairs?status=Damaged|In repair|Repaired|Scrapped&department=<id>&search=&page=&limit=
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = listFilter(req.query);
    const p = pageParams(req.query);
    // photo is a short link now, so it is always included (withPhoto is no longer needed)
    const q = Repair.find(filter).sort({ reportedAt: -1, createdAt: -1 });
    if (!p) return res.json(await withImages(await q));
    const [rows, total] = await Promise.all([q.skip(p.skip).limit(p.limit), Repair.countDocuments(filter)]);
    res.json(paged(await withImages(rows), total, p));
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const r = await Repair.findById(req.params.id);
    if (!r) throw new HttpError(404, 'Repair record not found');
    res.json((await withImages([r]))[0]);
  })
);

// Report damage / loss.
// With assignmentId: the employee still has it -> taken back now as Damaged (or Lost).
// With itemId: found damaged / missing in office stock.
// Body: { assignmentId | itemId, quantity, lost?, damageType?, description?, responsible?, photo?, date? }
router.post(
  '/report',
  repairPhoto, // photo as a file (multipart, field "photo") or a data URL -> saved in uploads/repairs
  asyncHandler(async (req, res) => {
    const { assignmentId, itemId, quantity } = req.body;
    const lost = req.body.lost === true || req.body.lost === 'true'; // "false" (text) must NOT count as lost
    details(req.body, { needPhoto: !lost }); // photo required for damage
    const repair = await assetTransaction(async session => {
      if (assignmentId) {
        const before = await Assignment.findById(assignmentId).session(session);
        if (!before) throw new HttpError(404, 'Assignment not found');
        const date = currentReturnDate(req.body.date, before.issueDate);
        const a = await returnItem({
          assignmentId, quantity, returnDate: date, condition: lost ? 'Lost' : 'Damaged',
          notes: req.body.description || (lost ? 'Reported lost' : 'Reported damaged'),
        }, session);
        return recordFromReturn(a, a.returns[a.returns.length - 1], req.body, session);
      }
      if (itemId) {
        const date = currentReturnDate(req.body.date);
        return recordFromStock({ ...req.body, date, itemId, lost }, session);
      }
      throw new HttpError(400, 'Select an assigned asset or an asset in store');
    });
    const who = repair.employeeName ? `${repair.employeeName} (${repair.employeeCode})` : 'office stock';
    await notify(req, {
      action: lost ? 'lost' : 'damaged', entity: 'Repair', entityId: repair._id, entityName: repair.itemName,
      message: `${req.user.name} reported ${repair.quantity} × ${repair.itemName} ${lost ? 'lost' : 'damaged'} — from ${who}`,
      changes: [
        { field: 'Item', from: '—', to: `${repair.itemName} (${repair.category})` },
        { field: 'Quantity', from: '—', to: String(repair.quantity) },
        { field: 'From', from: '—', to: who },
        ...(repair.damageType ? [{ field: 'Damage type', from: '—', to: repair.damageType }] : []),
        { field: 'Responsible', from: '—', to: repair.responsible },
        { field: 'Status', from: assignmentId ? 'With employee' : 'In stock', to: lost ? 'Written off (lost)' : 'Damaged' },
        ...(repair.description ? [{ field: 'Notes', from: '—', to: repair.description }] : []),
      ],
    });
    res.status(201).json(repair);
  })
);

// Damaged -> In repair. Body: { by, vendor, contact?, jobNo?, sentAt?, expectedAt?, estimatedCost?, notes? }
router.post(
  '/:id/send',
  asyncHandler(async (req, res) => {
    const vendorName = typeof req.body?.vendor === 'string' ? req.body.vendor : '';
    if (vendorName.trim() && await RepairVendor.exists({ normalizedName: vendorKey(vendorName), active: false })) {
      throw new HttpError(400, 'This vendor is inactive. Select an active vendor.');
    }
    const r = await sendToRepair(req.params.id, req.body);
    await notify(req, {
      action: 'sent_to_repair', entity: 'Repair', entityId: r._id, entityName: r.itemName,
      message: `${req.user.name} sent ${r.quantity} × ${r.itemName} for repair to ${r.repair.vendor || r.repair.by}`,
      changes: [
        { field: 'Status', from: 'Damaged', to: 'In repair' },
        { field: 'Repair by', from: '—', to: r.repair.vendor ? `${r.repair.vendor} (${r.repair.by})` : r.repair.by },
        { field: 'Expected back', from: '—', to: r.repair.expectedAt ? fmtDay(r.repair.expectedAt) : '—' },
        { field: 'Estimated cost', from: '—', to: money(r.repair.estimatedCost) },
        ...(r.repair.jobNo ? [{ field: 'Job / ticket no.', from: '—', to: r.repair.jobNo }] : []),
      ],
    });
    res.json(r);
  })
);

// In repair / Damaged -> Repaired (back in stock) or Scrapped (written off).
// Body: { outcome: 'Repaired' | 'Not repaired' | 'Scrapped', date?, finalCost?, notes? }
// Not repaired = vendor gave it back unfixed -> back to Damaged (send again or scrap)
router.post(
  '/:id/result',
  asyncHandler(async (req, res) => {
    const before = await Repair.findById(req.params.id).select('status');
    const r = await closeRepair(req.params.id, req.body);
    if (r.status === 'Damaged') {
      const t = r.attempts[r.attempts.length - 1];
      await notify(req, {
        action: 'not_repaired', entity: 'Repair', entityId: r._id, entityName: r.itemName,
        message: `${req.user.name} got ${r.quantity} × ${r.itemName} back from ${t.vendor} NOT repaired — back to Damaged`,
        changes: [
          { field: 'Status', from: 'In repair', to: 'Damaged (not repaired)' },
          { field: 'Vendor', from: '—', to: t.vendor || '—' },
          ...(t.cost != null ? [{ field: 'Amount paid', from: '—', to: money(t.cost) }] : []),
          ...(t.notes ? [{ field: 'Notes', from: '—', to: t.notes }] : []),
        ],
      });
      return res.json(r);
    }
    const fixed = r.status === 'Repaired';
    await notify(req, {
      action: fixed ? 'repaired' : 'scrapped', entity: 'Repair', entityId: r._id, entityName: r.itemName,
      message: `${req.user.name} marked ${r.quantity} × ${r.itemName} ${fixed ? 'repaired — back in stock' : 'scrapped — written off'}`,
      changes: [
        { field: 'Status', from: before?.status || '—', to: r.status },
        { field: 'Stock', from: 'Not usable', to: fixed ? `${r.quantity} back in stock` : `${r.quantity} removed from total` },
        ...(r.result.finalCost != null ? [{ field: 'Final cost', from: money(r.repair?.estimatedCost), to: money(r.result.finalCost) }] : []),
        ...(r.result.notes ? [{ field: 'Notes', from: '—', to: r.result.notes }] : []),
      ],
    });
    res.json(r);
  })
);

router.delete('/:id', (req, res, next) => next(new HttpError(405, 'Repair records cannot be deleted')));
export default router;
