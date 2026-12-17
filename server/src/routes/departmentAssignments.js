import { Router } from 'express';
import mongoose from 'mongoose';
import DepartmentAssignment from '../models/DepartmentAssignment.js';
import Department from '../models/Department.js';
import Item, { AVAILABLE_EXPR } from '../models/Item.js';
import Repair from '../models/Repair.js';
import { normalizeSerial, ensureSerialAvailable } from '../services/serials.js';
import { details } from '../services/repairs.js';
import { notify } from '../services/audit.js';
import { lowStockSoon } from '../services/alerts.js';
import { asyncHandler, HttpError, escapeRegex, pageParams, paged } from '../utils/http.js';
const router = Router();
const clean = (value) => String(value ?? '').trim().slice(0, 2000);
const validId = (id) => { if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid record ID'); return id; };
const dateOf = (value) => { const d = value ? new Date(value) : new Date(); if (!Number.isFinite(d.getTime())) throw new HttpError(400, 'Invalid date'); return d; };
async function transaction(fn) {
  await DepartmentAssignment.init();
  const session = await mongoose.startSession();
  try { return await session.withTransaction(() => fn(session)); } finally { await session.endSession(); }
}
async function department(id, session) {
  const dep = await Department.findById(validId(id)).session(session);
  if (!dep) throw new HttpError(404, 'Department not found');
  return dep;
}
async function active(id, session) {
  const row = await DepartmentAssignment.findOne({ _id: validId(id), status: 'Assigned' }).session(session);
  if (!row) throw new HttpError(409, 'Assignment is no longer active');
  return row;
}
async function announce(req, action, row, message) {
  await notify(req, { action, entity: 'DepartmentAssignment', entityId: row._id, entityName: row.itemName,
    message: `${req.user.name} ${message}`, meta: { link: '/assignments?tab=department' } });
  lowStockSoon();
}
router.get('/', asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.department) q.department = validId(req.query.department);
  if (req.query.status === 'History') q.status = { $ne: 'Assigned' };
  else if (req.query.status) q.status = req.query.status;
  if (req.query.search) { const rx = new RegExp(escapeRegex(clean(req.query.search)), 'i'); q.$or = ['itemName', 'category', 'departmentName', 'serialNumber', 'location'].map(key => ({ [key]: rx })); }
  const p = pageParams(req.query) || { page: 1, limit: 25, skip: 0 };
  const [rows, total] = await Promise.all([DepartmentAssignment.find(q).sort({ issueDate: -1, _id: -1 }).skip(p.skip).limit(p.limit).lean(), DepartmentAssignment.countDocuments(q)]);
  res.json(paged(rows, total, p));
}));
router.post('/', asyncHandler(async (req, res) => {
  const serial = normalizeSerial(req.body.serialNumber);
  if (Number(req.body.quantity ?? 1) !== 1) throw new HttpError(400, 'Assign one physical unit per serial number');
  const row = await transaction(async session => {
    const dep = await department(req.body.departmentId, session);
    await ensureSerialAvailable(serial, null, session);
    const item = await Item.findOneAndUpdate({ _id: validId(req.body.itemId), status: 'Active', $expr: { $gte: [AVAILABLE_EXPR, 1] } }, { $inc: { assignedQuantity: 1 } }, { new: true, session });
    if (!item) throw new HttpError(409, 'Item unavailable or out of stock');
    const [created] = await DepartmentAssignment.create([{ item: item._id, itemName: item.name, category: item.category, department: dep._id, departmentName: dep.name, serialNumber: serial, unitPrice: item.unitPrice, issueDate: dateOf(req.body.issueDate), location: clean(req.body.location), notes: clean(req.body.notes) }], { session });
    return created;
  });
  await announce(req, 'assigned', row, `assigned ${row.itemName} to department ${row.departmentName}`);
  res.status(201).json(row);
}));
router.patch('/:id', asyncHandler(async (req, res) => {
  const serial = normalizeSerial(req.body.serialNumber);
  const row = await transaction(async session => {
    const a = await active(req.params.id, session);
    await ensureSerialAvailable(serial, a._id, session);
    a.serialNumber = serial; a.location = clean(req.body.location); a.notes = clean(req.body.notes);
    return a.save({ session });
  });
  await announce(req, 'updated', row, `updated department assignment for ${row.itemName}`);
  res.json(row);
}));
router.post('/:id/return', asyncHandler(async (req, res) => {
  const condition = req.body.condition || 'Good';
  if (!['Good','Damaged','Lost'].includes(condition)) throw new HttpError(400, 'Invalid condition');
  const row = await transaction(async session => {
    const a = await active(req.params.id, session);
    const date = dateOf(req.body.returnDate);
    if (date < a.issueDate) throw new HttpError(400, 'Return cannot precede issue date');
    const inc = { assignedQuantity: -1, ...(condition === 'Damaged' ? { outOfServiceQuantity: 1 } : condition === 'Lost' ? { totalQuantity: -1 } : {}) };
    const result = await Item.updateOne({ _id: a.item, assignedQuantity: { $gte: 1 }, ...(condition === 'Lost' ? { totalQuantity: { $gte: 1 } } : {}) }, { $inc: inc }, { session });
    if (!result.matchedCount) throw new HttpError(409, 'Stock mismatch; contact administrator');
    if (condition !== 'Good') {
      if (condition === 'Damaged' && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(req.body.photo || '')) throw new HttpError(400, 'Add a PNG, JPEG or WebP damage photo');
      const [r] = await Repair.create([{ item: a.item, itemName: a.itemName, category: a.category, quantity: 1, department: a.department, departmentName: a.departmentName, ...details(req.body, { needPhoto: condition === 'Damaged' }), responsible: 'Normal wear', reportedAt: date, status: condition, ...(condition === 'Lost' ? { result: { outcome: 'Lost', date, notes: clean(req.body.notes) } } : {}) }], { session });
      a.repair = r._id;
    }
    a.status = condition === 'Good' ? 'Returned' : condition; a.closedAt = date; a.closeNotes = clean(req.body.notes);
    return a.save({ session });
  });
  await announce(req, 'returned', row, `recorded ${row.status.toLowerCase()} for ${row.itemName} from ${row.departmentName}`);
  res.json(row);
}));
router.post('/:id/transfer', asyncHandler(async (req, res) => {
  const row = await transaction(async session => {
    const a = await active(req.params.id, session);
    const dep = await department(req.body.departmentId, session);
    if (String(dep._id) === String(a.department)) throw new HttpError(400, 'Select a different department');
    const date = dateOf(req.body.issueDate);
    if (date < a.issueDate) throw new HttpError(400, 'Transfer cannot precede issue date');
    // Transfer in place, keeping a history snapshot. Stock never moves to the shelf.
    const [previous] = await DepartmentAssignment.create([{ item: a.item, itemName: a.itemName, category: a.category, department: a.department, departmentName: a.departmentName, serialNumber: a.serialNumber, unitPrice: a.unitPrice, issueDate: a.issueDate, location: a.location, notes: a.notes, transferredFrom: a.transferredFrom, status: 'Transferred', closedAt: date, closeNotes: clean(req.body.notes), transferredTo: a._id }], { session });
    a.department = dep._id; a.departmentName = dep.name; a.issueDate = date; a.location = clean(req.body.location); a.notes = clean(req.body.notes); a.transferredFrom = previous._id;
    return a.save({ session });
  });
  await announce(req, 'assigned', row, `transferred ${row.itemName} to ${row.departmentName}`);
  res.json(row);
}));
export default router;
