import { Router } from 'express';
import mongoose from 'mongoose';
import RepairVendor from '../models/RepairVendor.js';
import { bulkTrashIds } from '../services/vendorDirectory.js';
import Repair from '../models/Repair.js';
import Subscription from '../models/Subscription.js';
import Trash from '../models/Trash.js';
import Item from '../models/Item.js';
import Department from '../models/Department.js';
import Employee from '../models/Employee.js';
import User from '../models/User.js';
import Category from '../models/Category.js';
import { asyncHandler, HttpError, pageParams } from '../utils/http.js';
import { notify, TRASH_DAYS } from '../services/audit.js';
import { requireAdmin } from '../middleware/auth.js';

// Mounted behind requireAuth + requirePerm(...)
const router = Router();
const MODELS = { Item, Department, Employee, User, Category, Repair, Subscription, Vendor: RepairVendor };
const DAY = 24 * 60 * 60 * 1000;

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = req.query.kind ? { kind: req.query.kind } : {};
    if (req.user.role !== 'Admin') filter.$nor = [{ kind: 'Subscription' }];
    const p = pageParams(req.query);
    const query = Trash.find(filter).sort({ createdAt: -1 });
    const [list, total] = await Promise.all([
      (p ? query.skip(p.skip).limit(p.limit) : query).lean(),
      p ? Trash.countDocuments(filter) : 0,
    ]);
    const items = list.map(({ data, ...t }) => ({
      ...t,
      daysLeft: Math.max(0, Math.ceil((new Date(t.expiresAt) - Date.now()) / DAY)),
      summary: summarize(t.kind, data),
    }));
    // Paged: same shape plus page, limit, total, totalPages
    res.json(p
      ? { retentionDays: TRASH_DAYS, items, page: p.page, limit: p.limit, total, totalPages: Math.max(1, Math.ceil(total / p.limit)) }
      : { retentionDays: TRASH_DAYS, items });
  })
);

function summarize(kind, d = {}) {
  if (kind === 'Vendor') return [d.phone, d.email].filter(Boolean).join(' · ');
  if (kind === 'Subscription') return [d.plan, d.currency, d.amount, d.cycle].filter(x => x != null).join(' · ');
  if (kind === 'Repair') return [d.status, d.damageType, d.repair?.vendor].filter(Boolean).join(' · ');
  if (kind === 'Item') return [d.category, d.brand, d.model, `Total ${d.totalQuantity ?? 0}`].filter(Boolean).join(' · ');
  if (kind === 'Employee') return [d.employeeId, d.designation, d.location].filter(Boolean).join(' · ');
  if (kind === 'Department') return d.code || '';
  if (kind === 'User') return [d.email, d.role].filter(Boolean).join(' · ');
  if (kind === 'Category') return (d.subCategories || []).slice(0, 4).join(', ');
  return '';
}

router.post(
  '/:id/restore',
  asyncHandler(async (req, res) => {
    const t = await Trash.findById(req.params.id);
    if (!t) throw new HttpError(404, 'Not found in Recycle Bin (it may have expired)');
    if (['Item','Repair','Subscription','User','Employee','Department'].includes(t.kind) && req.user.role !== 'Admin') throw new HttpError(403, 'Only administrators can restore this record');
    if (t.kind === 'Repair' && !(await Item.exists({_id:t.data.item}))) throw new HttpError(409,'Restore the linked inventory item first');
    const Model = MODELS[t.kind];
    if (t.kind === 'Vendor') {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const entry = await Trash.findById(t._id).session(session);
          if (!entry) throw new HttpError(404, 'Vendor is no longer in the Recycle Bin');
          const result = await RepairVendor.replaceOne(
            { _id: entry.originalId, deletedAt: { $ne: null } },
            { ...entry.data, updatedAt: new Date() }, { session, runValidators: true }
          );
          if (!result.matchedCount) throw new HttpError(409, 'Vendor already exists or its archive is missing');
          await Trash.deleteOne({ _id: entry._id }, { session });
        });
      } finally { await session.endSession(); }
    } else {
      if (await Model.exists({ _id: t.originalId })) throw new HttpError(409, `${t.kind} already exists`);
      if (t.kind === 'Employee' && t.data.department && !(await Department.exists({ _id: t.data.department })))
        throw new HttpError(400, 'This employee’s department was also deleted — restore the department first');

      // Insert the original document as-is (keeps the same _id so history links work)
      await Model.collection.insertOne({ ...t.data, updatedAt: new Date() });
      await t.deleteOne();
    }

    await notify(req, {
      action: 'restored',
      entity: t.kind,
      entityId: t.originalId,
      entityName: t.name,
      message: `${req.user.name} restored ${t.kind.toLowerCase()} "${t.name}" from the Recycle Bin`,
      meta: { deletedBy: t.deletedBy?.name, deletedAt: t.createdAt },
    });
    res.json({ ok: true });
  })
);

// Permanently delete selected entries — never affects unselected records.
router.delete('/bulk', requireAdmin, asyncHandler(async (req, res) => {
  const ids = bulkTrashIds(req.body?.ids);
  const { deletedCount } = await Trash.deleteMany({ _id: { $in: ids } });
  if (deletedCount) await notify(req, {
    action: 'purged', entity: 'Recycle Bin',
    message: `${req.user.name} permanently deleted ${deletedCount} selected Recycle Bin record(s)`,
  });
  res.json({ ok: true, deletedCount });
}));

// Permanently delete one entry — Administrators only (Staff can soft-delete and restore)
router.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const t = await Trash.findByIdAndDelete(req.params.id);
    if (!t) throw new HttpError(404, 'Not found in Recycle Bin');
    await notify(req, {
      action: 'purged',
      entity: t.kind,
      entityId: t.originalId,
      entityName: t.name,
      message: `${req.user.name} permanently deleted ${t.kind.toLowerCase()} "${t.name}"`,
    });
    res.json({ ok: true });
  })
);

// Empty the whole bin — Administrators only
router.delete(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { deletedCount } = await Trash.deleteMany({});
    if (deletedCount)
      await notify(req, {
        action: 'purged',
        entity: 'Recycle Bin',
        message: `${req.user.name} emptied the Recycle Bin (${deletedCount} record${deletedCount === 1 ? '' : 's'} permanently deleted)`,
      });
    res.json({ ok: true, deletedCount });
  })
);

export default router;
