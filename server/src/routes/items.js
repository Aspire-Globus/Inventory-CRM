import { inventoryUnitRows } from '../services/inventoryUnitRows.js';
import { assetTransaction } from '../services/assetTransaction.js';
import DepartmentAssignment from '../models/DepartmentAssignment.js';
import mongoose from 'mongoose';
import { normalizeSerial, ensureSerialAvailable, serialConflict, optionalInventorySerial, requiredInventorySerial, assetQuantity, assetAssignmentSerial, ensureInventorySerial } from '../services/serials.js';
import { Router } from 'express';
import Repair, { OPEN_REPAIR } from '../models/Repair.js';
import { requireAdmin } from '../middleware/auth.js';
import { safeTrash } from '../services/safeTrash.js';
import Item, { IS_LOW_EXPR } from '../models/Item.js';
import Category from '../models/Category.js';
import Assignment, { CLOSED } from '../models/Assignment.js';
import Activity from '../models/Activity.js';
import { asyncHandler, HttpError, escapeRegex, pageParams, paged, pageArray } from '../utils/http.js';
import { diff, notify } from '../services/audit.js';
import { itemForm, removeUpload } from '../middleware/upload.js';
import { syncItemCopies } from '../services/itemCopies.js';
import { importRows, same, toDate, toNumber, txt } from '../utils/importRows.js';

// If saving fails, delete the image file that was just uploaded
const cleanup = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (err) {
    if (req.file) removeUpload(req.body?.image);
    throw err;
  }
};

const ITEM_FIELDS = [
  ['serialNumber', 'Serial Number'], ['name', 'Name'], ['category', 'Category'], ['subCategory', 'Sub-category'], ['brand', 'Brand'], ['model', 'Model'],
  ['specs', 'Specifications'], ['totalQuantity', 'Total quantity'], ['unit', 'Unit'], ['unitPrice', 'Unit price'],
  ['vendor', 'Vendor'], ['purchaseDate', 'Purchase date'], ['warrantyUntil', 'Warranty until'],
  ['description', 'Description'], ['image', 'Image', (v) => (v ? 'Image' : '—')], ['status', 'Status'],
];
const plain = (doc) => doc.toObject({ flattenMaps: true, virtuals: false });

const router = Router();

const pick = (b) => ({
  name: b.name,
  category: b.category,
  subCategory: b.subCategory,
  brand: b.brand,
  model: b.model,
  specs: b.specs,
  unit: b.unit,
  vendor: b.vendor,
  purchaseDate: b.purchaseDate === undefined ? undefined : b.purchaseDate || null,
  warrantyUntil: b.warrantyUntil === undefined ? undefined : b.warrantyUntil || null,
  unitPrice: b.unitPrice === '' || b.unitPrice == null ? undefined : Number(b.unitPrice),
  description: b.description,
  image: b.image,
  status: ['Active', 'Inactive'].includes(b.status) ? b.status : undefined,
});

// Unit price is required: on create always; on edit whenever it is sent (it can't be cleared)
function checkPrice(b, creating) {
  const v = b.unitPrice;
  if (v === undefined && !creating) return;
  if (v === '' || v == null) throw new HttpError(400, 'Unit price is required');
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new HttpError(400, 'Unit price must be a number (0 or more)');
}

// Category names (full details with sub-categories, brands and fields: GET /api/categories)
router.get(
  '/categories',
  asyncHandler(async (req, res) => res.json((await Category.find().sort({ order: 1, name: 1 }).lean()).map((c) => c.name)))
);

async function checkCategory(name) {
  if (name !== undefined && !(await Category.exists({ name })))
    throw new HttpError(400, `Category "${name}" does not exist — add it in Inventory → Manage Categories`);
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search, category, status } = req.query;
    const filter = {};
    if (category && category !== 'All') filter.category = category;
    // status=Active | Inactive (leave out or "All" for both). Items saved before statuses existed count as Active.
    if (status === 'Active') filter.status = { $ne: 'Inactive' };
    else if (status === 'Inactive') filter.status = 'Inactive';
    else if (status === 'Low') Object.assign(filter, { status: { $ne: 'Inactive' }, $expr: IS_LOW_EXPR }); // running low (each item's own level)
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: 'i' };
      filter.$or = [{ name: rx }, { serialNumber: rx }, { brand: rx }, { model: rx }, { subCategory: rx }];
    }
    const p = pageParams(req.query);
    // All four queries run at the same time: one wait for the database instead of three in a row
    const [rows, total, usage, cats] = await Promise.all([
      // Newest item first
      p ? Item.find(filter).sort({ createdAt: -1, _id: -1 }).skip(p.skip).limit(p.limit) : Item.find(filter).sort({ createdAt: -1, _id: -1 }),
      p ? Item.countDocuments(filter) : 0,
      usageQuery(null),
      Category.find().lean(),
    ]);
    const out = await withUsage(rows, { usage, cats });
    res.json(p ? paged(out, total, p) : out);
  })
);

// Explicit list-only view; existing /items API and inventory IDs remain unchanged.
router.get('/asset-units', asyncHandler(async (req,res) => {
  res.set('Cache-Control','private, no-store');
  const [docs, employees, departments, repairs, cats] = await Promise.all([
    Item.find().sort({createdAt:-1,_id:-1}),
    Assignment.find({status:{$in:['Assigned','Partially Returned']}}).select('item employeeName employeeCode departmentName quantity returnedQuantity serialNumber serialNumbers issueDate').lean(),
    DepartmentAssignment.find({status:'Assigned'}).select('item departmentName quantity serialNumber issueDate').lean(),
    Repair.find({status:{$in:OPEN_REPAIR}}).select('item quantity employeeName employeeCode departmentName').lean(),
    Category.find().lean(),
  ]);
  const items=await withDetails(docs,cats);
  res.json({items,rows:inventoryUnitRows(items,employees,departments,repairs)});
}));

// Every item answer also carries "specDetails": its specs as { key, label, value } rows, in the order
// set in Manage Categories, so an app can show "Processor: Intel Core i5" without hard-coding labels.
export async function withDetails(items, preCats) {
  const one = !Array.isArray(items);
  const list = (one ? [items] : items).map((i) => (i.toJSON ? i.toJSON() : i));
  const cats = preCats || (await Category.find({ name: { $in: [...new Set(list.map((i) => i.category))] } }).lean());
  const byName = Object.fromEntries(cats.map((c) => [c.name, c]));
  const out = list.map((i) => {
    const specs = i.specs || {};
    const fields = (byName[i.category]?.fields || []).filter((f) => !f.appliesTo?.length || f.appliesTo.includes(i.subCategory));
    const known = new Set(fields.map((f) => f.key));
    const specDetails = [
      ...fields.map((f) => ({ key: f.key, label: f.label, value: specs[f.key] ?? '' })),
      // values saved under a field that was later removed from the category
      ...Object.keys(specs).filter((k) => !known.has(k)).map((k) => ({ key: k, label: k, value: specs[k] })),
    ];
    return { ...i, specDetails };
  });
  return one ? out[0] : out;
}

// Who has each item right now: number of employees and units per department
// Who holds what, per item and department. ids = null -> every item (so it can run at the same time as the item query)
const usageQuery = (ids) =>
  Assignment.aggregate([
    { $match: { ...(ids && { item: { $in: ids } }), status: { $nin: CLOSED } } },
    { $project: { item: 1, employee: 1, departmentName: 1, qty: { $subtract: ['$quantity', '$returnedQuantity'] } } },
    { $group: { _id: { item: '$item', dep: '$departmentName' }, quantity: { $sum: '$qty' }, employees: { $addToSet: '$employee' } } },
    { $sort: { quantity: -1 } },
  ]);

// pre = { usage, cats } already fetched in parallel by the caller (saves database trips)
async function withUsage(items, pre = {}) {
  if (!items.length) return [];
  const [usage, cats] = await Promise.all([
    pre.usage || usageQuery(items.map((i) => i._id)),
    pre.cats || Category.find({ name: { $in: [...new Set(items.map((i) => i.category))] } }).lean(),
  ]);
  const byItem = {};
  for (const u of usage) {
    const k = String(u._id.item);
    byItem[k] ??= { employees: new Set(), departments: [] };
    u.employees.forEach((e) => byItem[k].employees.add(String(e)));
    byItem[k].departments.push({ name: u._id.dep || '—', quantity: u.quantity, employees: u.employees.length });
  }
  return withDetails(
    items.map((i) => {
      const u = byItem[String(i._id)];
      return { ...i.toJSON(), usage: { employees: u ? u.employees.size : 0, departments: u ? u.departments : [] } };
    }),
    cats
  );
}

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const item = await Item.findById(req.params.id);
    if (!item) throw new HttpError(404, 'Item not found');
    const [holders, detailed] = await Promise.all([
      Assignment.find({ item: item._id, status: { $nin: CLOSED } }).sort({ issueDate: -1 }),
      withDetails(item),
    ]);
    res.json({ item: detailed, holders });
  })
);

// Body: JSON, or multipart/form-data with the picture in field "image" (specs as a JSON string)
router.post(
  '/',
  itemForm,
  asyncHandler(cleanup(async (req, res) => {
    const total = assetQuantity(req.body.totalQuantity);
    const serialNumber = requiredInventorySerial(req.body.serialNumber);
    checkPrice(req.body, true);
    await checkCategory(req.body.category ?? '');
    await ensureInventorySerial(serialNumber);
    const item = await Item.create({ ...pick(req.body), serialNumber, totalQuantity: total, assignedQuantity: 0 });
    await Activity.create({ type: 'STOCK_ADD', item: item._id, itemName: item.name, quantity: total, notes: 'Item created' });
    await notify(req, {
      action: 'created', entity: 'Item', entityId: item._id, entityName: item.name,
      message: `${req.user.name} added new item "${item.name}" (${item.category}) with ${total} ${item.unit}`,
      changes: diff({}, plain(item), ITEM_FIELDS),
    });
    res.status(201).json(await withDetails(item));
  }))
);

router.put(
  '/:id',
  itemForm,
  asyncHandler(cleanup(async (req, res) => {
    // One atomic request for shared configuration and this unit's serial.
    if (req.body.assignmentSerial !== undefined) {
      if (!req.user?.can('assignments')) throw new HttpError(403, 'You do not have permission to edit assignments');
      const { assignmentId, serialNumber: rawSerial } = req.body.assignmentSerial || {};
      if (!mongoose.isValidObjectId(assignmentId) || !mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid assignment or item ID');
      if (req.file) throw new HttpError(400, 'Image uploads are not supported in combined configuration edits');
      const serialNumber = normalizeSerial(rawSerial);
      await Assignment.init();
      const session = await mongoose.startSession();
      let updated, assignment, changes, beforeSerial;
      try {
        await session.withTransaction(async () => {
          const item = await Item.findById(req.params.id).session(session);
          if (!item || item.status === 'Inactive') throw new HttpError(400, 'Item is unavailable or inactive');
          if (item.totalQuantity !== 1) throw new HttpError(409, 'Convert this grouped inventory record to individual assets before editing');
          assignment = await Assignment.findOne({ _id: assignmentId, item: item._id }).session(session);
          if (!assignment || assignment.quantity !== 1 || assignment.returnedQuantity >= assignment.quantity || (assignment.serialNumbers || []).length > 1 || CLOSED.includes(assignment.status)) throw new HttpError(409, 'Assignment is closed or cannot be edited');
          await assetAssignmentSerial(item, serialNumber, session);
          await ensureSerialAvailable(serialNumber, assignment._id, session);
          const before = plain(item);
          const update = {};
          for (const key of ['name', 'subCategory', 'brand', 'model', 'specs']) {
            if (req.body[key] !== undefined) update[key] = req.body[key];
          }
          beforeSerial = assignment.serialNumber || (assignment.serialNumbers || []).join(', ');
          updated = await Item.findByIdAndUpdate(item._id, { $set: update }, { new: true, runValidators: true, session });
          await Assignment.updateOne({ _id: assignment._id }, { $set: { serialNumber }, $unset: { serialNumbers: 1 } }, { session, runValidators: true });
          if (before.name !== updated.name) await syncItemCopies(updated, session);
          changes = diff(before, plain(updated), ITEM_FIELDS);
        });
      } catch (err) { throw serialConflict(err); }
      finally { await session.endSession(); }
      // Audit after commit; a logging failure must not report the committed save as failed.
      try {
        if (changes.length) await notify(req, { action: 'updated', entity: 'Item', entityId: updated._id, entityName: updated.name, message: `${req.user.name} edited item configuration`, changes });
        if (beforeSerial !== serialNumber) await notify(req, { action: 'updated', entity: 'Assignment', entityId: assignment._id, entityName: updated.name, message: `${req.user.name} updated serial number for ${updated.name}`, changes: [{ field: 'Serial Number', from: beforeSerial || '—', to: serialNumber }] });
      } catch { console.warn('[configuration] Audit notification failed after committed update'); }
      return res.json(updated);
    }
    const item = await Item.findById(req.params.id);
    if (!item) throw new HttpError(404, 'Item not found');
    if (item.status === 'Inactive') throw new HttpError(400, `${item.name} is Inactive — make it Active before changing it`);
    if (item.totalQuantity !== 1) throw new HttpError(409, 'Convert this inventory record to individual assets before editing');
    const before = plain(item);
    const report = async (updated) => {
      // Multiple individual assets may still reference the original migrated photo.
      if (before.image && before.image !== updated.image) {
        try {
          const stillUsed = await Item.exists({ image: before.image, _id: { $ne: updated._id } });
          const archived = await mongoose.connection.db.collection('inventory_unit_migrations')
            .findOne({ 'originalItem.image': before.image }, { projection: { _id: 1 } });
          if (!stillUsed && !archived) removeUpload(before.image);
        } catch {
          console.warn('[inventory] Retained previous photo: reference check failed');
        }
      }
      // Name / category changed: update the copies in assignments, repairs and history
      if (before.name !== updated.name || before.category !== updated.category) await syncItemCopies(updated);
      const changes = diff(before, plain(updated), ITEM_FIELDS);
      if (changes.length)
        await notify(req, {
          action: 'updated', entity: 'Item', entityId: item._id, entityName: updated.name,
          message: `${req.user.name} edited item "${updated.name}" (${changes.map((c) => c.field).join(', ')})`,
          changes,
        });
    };
    checkPrice(req.body, false);
    const update = pick(req.body);
    Object.keys(update).forEach((k) => update[k] === undefined && delete update[k]);
    if (update.category !== before.category) await checkCategory(update.category);
    if (req.body.totalQuantity !== undefined && Number(req.body.totalQuantity) !== item.totalQuantity)
      throw new HttpError(400, 'Inventory quantity cannot be changed. Register a new asset instead.');
    // Partial API edits may omit the serial; an explicitly blank serial is invalid.
    const requested = requiredInventorySerial(req.body.serialNumber === undefined ? (item.serialNumber || 'N/A') : req.body.serialNumber);
    const serial = optionalInventorySerial(requested);
    const registered = optionalInventorySerial(item.serialNumber);
    if (registered && (!serial || serial.toLowerCase() !== registered.toLowerCase()))
      throw new HttpError(400, 'Registered serial numbers cannot be changed');
    let updated;
    if (serial && !registered) {
      // Register a missing number and synchronize the current holder in one transaction.
      await Item.init();
      await Assignment.init();
      await DepartmentAssignment.init();
      try {
        updated = await assetTransaction(async session => {
          const current = await Item.findById(item._id).session(session);
          if (!current || current.status === 'Inactive' || current.totalQuantity !== 1 || current.outOfServiceQuantity)
            throw new HttpError(409, 'Serial registration requires one active asset that is not under repair');
          const currentSerial = optionalInventorySerial(current.serialNumber);
          if (currentSerial && currentSerial.toLowerCase() !== serial.toLowerCase())
            throw new HttpError(409, 'A serial number was registered by another user');
          const employees = await Assignment.find({ item: current._id, status: { $nin: CLOSED } }).session(session);
          const departments = await DepartmentAssignment.find({ item: current._id, status: 'Assigned' }).session(session);
          if (employees.length + departments.length !== current.assignedQuantity ||
              employees.length + departments.length > 1 ||
              employees.some(a => a.status !== 'Assigned' || a.quantity !== 1 || a.returnedQuantity || (a.serialNumbers || []).length > 1) ||
              departments.some(a => a.quantity !== 1))
            throw new HttpError(409, 'Current assignment must be reconciled before registering a serial number');
          const holder = employees[0] || departments[0];
          const oldSerials = holder ? [holder.serialNumber, ...(holder.serialNumbers || [])].map(optionalInventorySerial).filter(Boolean) : [];
          if (oldSerials.some(s => s.toLowerCase() !== serial.toLowerCase()))
            throw new HttpError(409, 'The current assignment already has a different serial number. Verify the physical asset first.');
          if (await Item.exists({ serialNumber: serial, _id: { $ne: current._id } }).collation({ locale:'en', strength:2 }).session(session))
            throw new HttpError(409, 'This inventory serial number already exists');
          await ensureSerialAvailable(serial, holder?._id, session);
          const saved = await Item.findByIdAndUpdate(current._id, { $set: { ...update, serialNumber: currentSerial || serial } }, { new:true, runValidators:true, session });
          if (employees[0]) await Assignment.updateOne({ _id:holder._id }, { $set:{serialNumber: saved.serialNumber}, $unset:{serialNumbers:1} }, {session,runValidators:true});
          if (departments[0]) await DepartmentAssignment.updateOne({ _id:holder._id }, { $set:{serialNumber: saved.serialNumber} }, {session,runValidators:true});
          return saved;
        });
      } catch (err) { throw serialConflict(err); }
    } else {
      updated = await Item.findByIdAndUpdate(item._id, { $set: update }, { new: true, runValidators: true });
    }
    // The item has already been committed; an audit error cannot roll it back.
    try { await report(updated); } catch { console.warn('[inventory] Item saved; audit synchronization failed'); }
    res.json(updated);
  }))
);

// Add stock (e.g. new purchase)
/* ---------- Bulk import: Excel / CSV (the app reads the file and sends the rows) ----------
   POST /api/items/import
   { rows: [{ name, category, subCategory, brand, model, totalQuantity, unit, unitPrice, vendor,
              purchaseDate, warrantyUntil, description, specs: { "<field label or key>": "value" }, row }],
     duplicates: 'skip',   // skip existing serial numbers
     dryRun: true }                     // true = only check, save nothing (preview)
   Each row gets a result: created / skipped / error, with the reason. */
router.post(
  '/import',
  asyncHandler(async (req, res) => {
    const { rows, dryRun } = importRows(req.body);
    if (req.body.duplicates === 'addStock') throw new HttpError(400, 'Stock addition is disabled');
    await Item.init();
    const [cats, existing] = await Promise.all([Category.find().lean(), Item.find().select('serialNumber').lean()]);
    const catBy = new Map(cats.map((c) => [c.name.toLowerCase(), c]));
    const itemBy = new Map(existing.filter(i => i.serialNumber).map((i) => [i.serialNumber.toLowerCase(), i]));

    const results = [];
    const creates = new Map(); // serial number -> distinct asset


    for (const [i, r] of rows.entries()) {
      const row = Number(r.row) || i + 2; // row number in the sheet (1 = header)
      const name = txt(r.name);
      try {
        if (!name) throw new Error('Item name is empty');
        const cat = catBy.get(txt(r.category).toLowerCase());
        if (!cat) throw new Error(txt(r.category) ? `Category "${txt(r.category)}" does not exist — add it first (Manage Categories or import categories)` : 'Category is empty');
        let sub = txt(r.subCategory);
        if (cat.subCategories.length) {
          const m = cat.subCategories.find((x) => same(x, sub));
          if (!m) throw new Error(`${sub ? `"${sub}" is not a sub-category of ${cat.name}` : 'Sub-category is empty'} — use one of: ${cat.subCategories.join(', ')}`);
          sub = m;
        }
        const qty = assetQuantity(txt(r.totalQuantity) === '' ? 1 : toNumber(r.totalQuantity));
        const serialNumber = requiredInventorySerial(txt(r.serialNumber));
        if (txt(r.unitPrice) === '') throw new Error('Unit price is empty');
        const price = toNumber(r.unitPrice);
        if (!Number.isFinite(price) || price < 0) throw new Error(`Unit price "${txt(r.unitPrice)}" is not a number`);
        let brand = txt(r.brand);
        if (brand && cat.brands.length) {
          const m = cat.brands.find((b) => same(b, brand));
          if (!m) throw new Error(`Brand "${brand}" is not set up for ${cat.name} — use one of: ${cat.brands.join(', ')}`);
          brand = m;
        }
        // Spec columns: matched to this category's fields by label or key; columns of other categories are ignored
        const specs = {};
        const fields = cat.fields.filter((f) => !f.appliesTo?.length || f.appliesTo.includes(sub));
        for (const [col, raw] of Object.entries(r.specs || {})) {
          const value = txt(raw);
          if (!value) continue;
          const f = fields.find((x) => same(x.label, col) || same(x.key, col));
          if (!f) continue;
          if (f.type === 'select') {
            const opt = f.options.find((o) => same(o, value));
            if (!opt) throw new Error(`${f.label} "${value}" is not an option — use one of: ${f.options.join(', ')}`);
            specs[f.key] = opt;
          } else if (f.type === 'number' && !Number.isFinite(toNumber(value))) throw new Error(`${f.label} must be a number`);
          else specs[f.key] = value;
        }
        const doc = {
          name, serialNumber, category: cat.name, subCategory: sub, brand, model: txt(r.model), specs,
          totalQuantity: qty, assignedQuantity: 0, unit: txt(r.unit) || 'pcs', unitPrice: price,
          vendor: txt(r.vendor), purchaseDate: toDate(r.purchaseDate, 'Purchase date'),
          warrantyUntil: toDate(r.warrantyUntil, 'Warranty until'), description: txt(r.description),
        };

        const realSerial = optionalInventorySerial(serialNumber);
        const key = realSerial ? realSerial.toLowerCase() : Symbol('N/A');
        if (realSerial && (itemBy.has(key) || creates.has(key))) {
          results.push({ row, name, status: 'skipped', message: 'Serial number already exists — skipped' });
          continue;
        }
        if (realSerial) await ensureSerialAvailable(realSerial);
        creates.set(key, doc);
        results.push({ row, name, status: 'created', message: `New item · ${qty} ${doc.unit} · ₹${price.toLocaleString('en-IN')}` });
      } catch (err) {
        results.push({ row, name, status: 'error', message: err.message });
      }
    }

    const count = (s) => results.filter((x) => x.status === s).length;
    const summary = { dryRun, total: rows.length, created: creates.size, updated: 0, skipped: count('skipped'), failed: count('error'), results };
    if (dryRun || !creates.size) return res.json(summary);

    const made = await Item.insertMany([...creates.values()]);
    await Activity.insertMany(made.map(it => ({ type: 'STOCK_ADD', item: it._id, itemName: it.name, quantity: 1, notes: 'Imported from file' })));
    await notify(req, {
      action: 'created', entity: 'Item', entityName: 'Import',
      message: `${req.user.name} imported inventory from a file: ${made.length} new item(s)${summary.skipped ? `, ${summary.skipped} skipped` : ''}${summary.failed ? `, ${summary.failed} row(s) with errors left out` : ''}`,
      changes: [
        { field: 'New items', from: '—', to: made.map((x) => x.name).slice(0, 20).join(', ') + (made.length > 20 ? ` … (+${made.length - 20})` : '') || '—' },
      ],
    });
    res.status(201).json(summary);
  })
);

router.post('/:id/stock', asyncHandler(async () => {
  throw new HttpError(410, 'Stock additions are disabled. Register each physical asset separately.');
}));

// Activate / deactivate. Inactive items keep their history and can be archived by an administrator
// but can't be assigned to anyone until it is made Active again.
router.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const status = req.body.status;
    if (!['Active', 'Inactive'].includes(status)) throw new HttpError(400, 'status must be "Active" or "Inactive"');
    const item = await Item.findById(req.params.id);
    if (!item) throw new HttpError(404, 'Item not found');
    const before = item.status || 'Active';
    if (before === status) return res.json(await withDetails(item));
    // Can't retire an item while employees still hold it — get it returned first
    if (status === 'Inactive' && item.assignedQuantity > 0)
      throw new HttpError(400, `${item.name} can't be made Inactive: ${item.assignedQuantity} ${item.unit} still with employees. Get it returned first.`);
    item.status = status;
    await item.save();
    await notify(req, {
      action: 'updated', entity: 'Item', entityId: item._id, entityName: item.name,
      message: `${req.user.name} marked item "${item.name}" ${status}${status === 'Inactive' && item.assignedQuantity ? ` (${item.assignedQuantity} ${item.unit} still with employees)` : ''}`,
      changes: [{ field: 'Status', from: before, to: status }],
    });
    res.json(await withDetails(item));
  })
);

router.delete('/:id', requireAdmin, asyncHandler(async (req,res) => {
  await safeTrash(req, Item, 'Item', async (item, session) => {
    if (item.status !== 'Inactive')
      throw new HttpError(409, 'Mark this item Inactive before deleting it.');
    if (item.assignedQuantity > 0 || await DepartmentAssignment.exists({ item: item._id, status: 'Assigned' }).session(session) || await Assignment.exists({item:item._id, $or:[{status:{$nin:CLOSED}}, {$expr:{$gt:['$quantity',{$ifNull:['$returnedQuantity',0]}]}}]}).session(session))
      throw new HttpError(409, 'This item is still assigned. Return all units first.');
    if ((item.outOfServiceQuantity || 0) > 0 || await Repair.exists({item:item._id,status:{$in:OPEN_REPAIR}}).session(session))
      throw new HttpError(409, 'This item has damaged stock or an open repair. Complete the repair workflow first.');
    // Keep the configuration and price for closed assignments even after the bin expires.
    // Stock activity, returned assignments and completed repairs are retained unchanged.
    const snapshot = { _id: item._id, name: item.name, category: item.category,
      subCategory: item.subCategory, brand: item.brand, model: item.model,
      specs: item.toObject({flattenMaps:true}).specs, status:'Inactive', unitPrice:item.unitPrice };
    await Assignment.updateMany({item:item._id}, {$set:{archivedItem:snapshot}}, {session});
  });
  res.json({ok:true});
}));

export default router;
