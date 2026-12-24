import { Router } from 'express';
import mongoose from 'mongoose';
import DepartmentAssignment from '../models/DepartmentAssignment.js';
import Department from '../models/Department.js';
import Item, { AVAILABLE_EXPR } from '../models/Item.js';
import Repair from '../models/Repair.js';
import { normalizeSerial, assetAssignmentSerial, ensureSerialAvailable } from '../services/serials.js';
import { assignmentBatch, assignedName } from '../services/departmentAssignmentInput.js';
import { departmentAssignmentEditPatch } from '../services/departmentAssignmentEdit.js';
import { departmentPhoto, withDepartmentPhoto } from '../middleware/departmentUpload.js';
import { details } from '../services/repairs.js';
import { notify } from '../services/audit.js';
import { assetTransaction } from '../services/assetTransaction.js';
import { currentReturnDate } from '../services/returnDate.js';
import { asyncHandler, HttpError, escapeRegex, pageParams, paged } from '../utils/http.js';
const router = Router();
const clean = (value) => String(value ?? '').trim().slice(0, 2000);
const validId = (id) => { if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid record ID'); return id; };
const dateOf = (value) => { const d = value ? new Date(value) : new Date(); if (!Number.isFinite(d.getTime())) throw new HttpError(400, 'Invalid date'); return d; };
async function transaction(fn) {
  await DepartmentAssignment.init();
  return assetTransaction(fn);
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
}
router.get('/', asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.department) q.department = validId(req.query.department);
  if (req.query.status === 'History') q.status = { $ne: 'Assigned' };
  else if (req.query.status) q.status = req.query.status;
  if (req.query.search) { const rx = new RegExp(escapeRegex(clean(req.query.search)), 'i'); q.$or = ['itemName', 'assignedItemName', 'category', 'departmentName', 'serialNumber', 'location'].map(key => ({ [key]: rx })); }
  const p = pageParams(req.query) || { page: 1, limit: 25, skip: 0 };
  const [rows, total] = await Promise.all([DepartmentAssignment.find(q).sort({ issueDate: -1, _id: -1 }).skip(p.skip).limit(p.limit).lean(), DepartmentAssignment.countDocuments(q)]);
  res.json(paged(rows, total, p));
}));
router.post('/', departmentPhoto, asyncHandler(async (req, res) => {
  const {quantity,serials}=assignmentBatch(req.body);
  if (quantity !== 1) throw new HttpError(400, 'Assign one physical asset at a time');
  const rows=await withDepartmentPhoto(req,'department-assignments',photo=>transaction(async session => {
    const dep=await department(req.body.departmentId,session);
    for(const serial of serials) await ensureSerialAvailable(serial,null,session);
    const item=await Item.findOneAndUpdate({_id:validId(req.body.itemId),status:'Active',$expr:{$gte:[AVAILABLE_EXPR,quantity]}},{$inc:{assignedQuantity:quantity}},{new:true,session});
    if(!item) throw new HttpError(409,'Not enough available inventory. Select another asset.');
    if (item.serialNumber && quantity !== 1) throw new HttpError(400, 'Register and assign one physical asset per serial number');
    for(const serial of serials) await assetAssignmentSerial(item, serial, session);
    const name=assignedName(req.body.assignedItemName,item.name);
    const common={item:item._id,itemName:item.name,assignedItemName:name,photo,category:item.category,department:dep._id,departmentName:dep.name,unitPrice:item.unitPrice,issueDate:dateOf(req.body.issueDate),location:clean(req.body.location),notes:clean(req.body.notes)};
    return DepartmentAssignment.create(serials.map(serialNumber=>({...common,serialNumber,quantity:1})),{session,ordered:true});
  }));
  await announce(req,'assigned',rows[0],`assigned ${quantity} × ${rows[0].assignedItemName} to department ${rows[0].departmentName}`);
  res.status(201).json(quantity===1?rows[0]:{quantity,assignments:rows});
}));
router.patch('/:id', departmentPhoto, asyncHandler(async (req, res) => {
  const row = await withDepartmentPhoto(req,'department-assignments',photo=>transaction(async session => {
    const a = await active(req.params.id, session);
    const patch = departmentAssignmentEditPatch(req.body || {}, photo, { normalizeSerial, assignedName });
    if (patch.serialNumber !== undefined && patch.serialNumber !== a.serialNumber) {
      const item = await Item.findById(a.item).session(session);
      if (!item) throw new HttpError(404, 'Item not found');
      await assetAssignmentSerial(item, patch.serialNumber, session);
      await ensureSerialAvailable(patch.serialNumber, a._id, session);
    }
    if (!Object.keys(patch).length) return a;
    // Explicit $set: no replacement of the entire assignment, no empty photo write.
    return DepartmentAssignment.findOneAndUpdate(
      { _id: a._id, status: 'Assigned' },
      { $set: patch },
      { new: true, runValidators: true, session }
    );
  }));
  await announce(req, 'updated', row, `updated department assignment for ${row.itemName}`);
  res.json(row);
}));
router.post('/:id/return', departmentPhoto, asyncHandler(async (req, res) => {
  const condition = req.body.condition || 'Good';
  if (!['Good','Damaged','Lost'].includes(condition)) throw new HttpError(400, 'Invalid condition');
  if(condition==='Damaged'&&!req.file)throw new HttpError(400,'Add a damage photo');
  if(condition!=='Damaged'&&req.file)throw new HttpError(400,'Photo is only needed for damaged returns');
  const row = await withDepartmentPhoto(req,'repairs',photo=>transaction(async session => {
    const a = await active(req.params.id, session);
    const date = currentReturnDate(req.body.returnDate, a.issueDate);
    const inc = { assignedQuantity: -1, ...(condition === 'Damaged' ? { outOfServiceQuantity: 1 } : condition === 'Lost' ? { totalQuantity: -1 } : {}) };
    const result = await Item.updateOne({ _id: a.item, assignedQuantity: { $gte: 1 }, ...(condition === 'Lost' ? { totalQuantity: { $gte: 1 } } : {}) }, { $inc: inc }, { session });
    if (!result.matchedCount) throw new HttpError(409, 'Stock mismatch; contact administrator');
    if (condition !== 'Good') {
      const [r] = await Repair.create([{ item: a.item, itemName: a.itemName, category: a.category, quantity: 1, department: a.department, departmentName: a.departmentName, ...details({...req.body,photo}, { needPhoto: condition === 'Damaged' }), responsible: 'Normal wear', reportedAt: date, status: condition, ...(condition === 'Lost' ? { result: { outcome: 'Lost', date, notes: clean(req.body.notes) } } : {}) }], { session });
      a.repair = r._id;
    }
    a.status = condition === 'Good' ? 'Returned' : condition; a.closedAt = date; a.closeNotes = clean(req.body.notes);
    return a.save({ session });
  }));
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
    const [previous] = await DepartmentAssignment.create([{ item: a.item, itemName: a.itemName, assignedItemName:a.assignedItemName, photo:a.photo, category: a.category, department: a.department, departmentName: a.departmentName, serialNumber: a.serialNumber, unitPrice: a.unitPrice, issueDate: a.issueDate, location: a.location, notes: a.notes, transferredFrom: a.transferredFrom, status: 'Transferred', closedAt: date, closeNotes: clean(req.body.notes), transferredTo: a._id }], { session });
    a.department = dep._id; a.departmentName = dep.name; a.issueDate = date; a.location = clean(req.body.location); a.notes = clean(req.body.notes); a.transferredFrom = previous._id;
    return a.save({ session });
  });
  await announce(req, 'assigned', row, `transferred ${row.itemName} to ${row.departmentName}`);
  res.json(row);
}));
export default router;
