/* Read-only export API for other systems (ERP, accounts, BI, Google Sheets…), protected by an API key.

   Header:  x-api-key: <EXPORT_API_KEY>         (or ?apiKey=<key> — e.g. for a Google Sheets / Excel link)
   GET /api/export                    -> list of what can be exported
   GET /api/export/inventory          -> every item with stock numbers
   GET /api/export/assignments        -> who holds what (?status=Assigned|Returned|Transferred|all, default all)
   GET /api/export/employees          -> employees with how many items they hold
   GET /api/export/repairs            -> damaged / in repair / repaired / scrapped / lost
   Answers with a CSV file (opens in Excel) by default; add ?format=json for JSON.
   Optional ?from=YYYY-MM-DD&to=YYYY-MM-DD (by issue / report / created date).

   The key is set in the server's environment as EXPORT_API_KEY (several keys: separate with commas).
   It only reads — nothing can be changed with it. */
import { Router } from 'express';
import crypto from 'node:crypto';
import Item from '../models/Item.js';
import Assignment from '../models/Assignment.js';
import Employee from '../models/Employee.js';
import Repair from '../models/Repair.js';
import { asyncHandler, HttpError } from '../utils/http.js';

const router = Router();

const keys = () => String(process.env.EXPORT_API_KEY || '').split(',').map((k) => k.trim()).filter(Boolean);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// API-key check (no user login needed)
router.use((req, res, next) => {
  const allowed = keys();
  if (!allowed.length) return next(new HttpError(503, 'Export API is turned off: set EXPORT_API_KEY on the server'));
  const given = String(req.get('x-api-key') || req.query.apiKey || '').trim();
  if (!given || !allowed.some((k) => same(k, given))) return next(new HttpError(401, 'Missing or wrong API key (send it in the x-api-key header)'));
  next();
});

const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
function dateRange(q, field) {
  const f = {};
  if (q.from) f.$gte = new Date(q.from);
  if (q.to) f.$lte = new Date(`${q.to}T23:59:59.999Z`);
  if (Object.values(f).some((d) => isNaN(d))) throw new HttpError(400, 'from / to must be dates like 2026-12-01');
  return Object.keys(f).length ? { [field]: f } : {};
}

function csv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v) => {
    const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n'); // BOM: Excel reads ₹ / names correctly
}

function send(req, res, name, rows) {
  if (String(req.query.format || 'csv').toLowerCase() !== 'json') { // CSV unless ?format=json
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}-${day(new Date())}.csv"`);
    return res.send(csv(rows));
  }
  res.json({ exportedAt: new Date().toISOString(), count: rows.length, data: rows });
}

const EXPORTS = {
  async inventory(q) {
    const items = await Item.find(q.status && q.status !== 'all' ? { status: q.status === 'Inactive' ? 'Inactive' : { $ne: 'Inactive' } } : {})
      .select('-image').sort({ category: 1, name: 1 });
    return items.map((i) => ({
      id: String(i._id), name: i.name, serialNumber: i.serialNumber || '', category: i.category, subCategory: i.subCategory || '', brand: i.brand || '', model: i.model || '',
      specs: Object.entries(i.specs instanceof Map ? Object.fromEntries(i.specs) : i.specs || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('; '),
      total: i.totalQuantity, withEmployees: i.assignedQuantity, damagedOrInRepair: i.outOfServiceQuantity || 0, available: i.availableQuantity,
      percentAvailable: i.stockPercent, unit: i.unit, unitPrice: i.unitPrice ?? '',
      vendor: i.vendor || '', purchaseDate: day(i.purchaseDate), warrantyUntil: day(i.warrantyUntil), status: i.status || 'Active',
      createdAt: day(i.createdAt),
    }));
  },
  async assignments(q) {
    const filter = { ...dateRange(q, 'issueDate') };
    if (q.status && q.status !== 'all') filter.status = q.status === 'Assigned' ? { $in: ['Assigned', 'Partially Returned'] } : q.status;
    const list = await Assignment.find(filter).sort({ issueDate: -1, createdAt: -1 }).lean();
    return list.map((a) => ({
      id: String(a._id), issueDate: day(a.issueDate), item: a.itemName, category: a.category,
      employeeId: a.employeeCode, employee: a.employeeName, department: a.departmentName,
      serialNumber: a.serialNumber || (a.serialNumbers || []).join(', '), issued: a.quantity, returned: a.returnedQuantity, holding: a.quantity - a.returnedQuantity, status: a.status,
      transferredFrom: a.transferredFrom ? `${a.transferredFrom.employeeName} (${a.transferredFrom.employeeCode})` : '',
      lastReturn: a.returns?.length ? day(a.returns[a.returns.length - 1].returnDate) : '', notes: a.notes || '',
    }));
  },
  async employees() {
    const [emps, holding] = await Promise.all([
      Employee.find().populate('department', 'name').sort({ name: 1 }).lean(),
      Assignment.aggregate([
        { $match: { status: { $in: ['Assigned', 'Partially Returned'] } } },
        { $group: { _id: '$employee', items: { $sum: { $subtract: ['$quantity', '$returnedQuantity'] } } } },
      ]),
    ]);
    const held = Object.fromEntries(holding.map((h) => [String(h._id), h.items]));
    return emps.map((e) => ({
      employeeId: e.employeeId, name: e.name, department: e.department?.name || '', designation: e.designation || '',
      location: e.location || '', email: e.email || '', phone: e.phone || '', status: e.status, itemsHeld: held[String(e._id)] || 0,
    }));
  },
  async repairs(q) {
    const list = await Repair.find(dateRange(q, 'reportedAt')).select('-photo').sort({ reportedAt: -1 }).lean();
    return list.map((r) => ({
      id: String(r._id), reportedAt: day(r.reportedAt), item: r.itemName, category: r.category || '', quantity: r.quantity,
      status: r.status, damageType: r.damageType || '', from: r.employeeName ? `${r.employeeName} (${r.employeeCode})` : 'Office stock',
      vendor: r.repair?.vendor || r.repair?.by || '', sentAt: day(r.repair?.sentAt), expectedBack: day(r.repair?.expectedAt),
      outcome: r.result?.outcome || '', cost: r.result?.finalCost ?? '', closedAt: day(r.result?.date),
    }));
  },
};

router.get('/', (req, res) =>
  res.json({
    exports: Object.keys(EXPORTS).map((k) => ({ name: k, csv: `/api/export/${k}`, json: `/api/export/${k}?format=json` })),
    options: { format: 'csv (default) | json', from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', status: 'assignments: Assigned | Returned | Transferred | all; inventory: Active | Inactive | all' },
  })
);

router.get(
  '/:what',
  asyncHandler(async (req, res) => {
    const make = EXPORTS[req.params.what];
    if (!make) throw new HttpError(404, `Unknown export "${req.params.what}". Use: ${Object.keys(EXPORTS).join(', ')}`);
    send(req, res, req.params.what, await make(req.query));
  })
);

export default router;
