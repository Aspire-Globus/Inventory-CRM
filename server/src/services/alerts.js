/* Automatic alerts (bell + Notifications page, shown to everyone with the Notifications permission):

   1. Low stock — what's on the shelf drops to the item's "Low stock alert at" % of its total or less
      (default 20%; -1 = never). Sent once; it can alert again only after the stock went back above the level.
   2. Damaged but not sent — a damaged item has waited REPAIR_REMIND_DAYS (default 3) without being sent
      for repair (or scrapped). Repeats every REPAIR_REMIND_DAYS until its status changes.
   3. Repair overdue — an item in repair is past its "Expected back" date (or, with no date, has been away
      REPAIR_EXPECTED_DAYS, default 14). Repeats every REPAIR_REMIND_DAYS until it comes back.

   Low stock is checked a moment after any stock change; repairs once an hour. Both are light queries. */
import Item, { IS_LOW_EXPR } from '../models/Item.js';
import Repair from '../models/Repair.js';
import { notify } from './audit.js';

const DAY = 24 * 60 * 60 * 1000;
const REMIND_DAYS = Math.max(1, Number(process.env.REPAIR_REMIND_DAYS || 3));
const EXPECTED_DAYS = Math.max(1, Number(process.env.REPAIR_EXPECTED_DAYS || 14));
const fmtDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const days = (from) => Math.floor((Date.now() - new Date(from).getTime()) / DAY);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------------- 1. Low stock ---------------- */
export async function checkLowStock() {
  const low = await Item.find({ status: { $ne: 'Inactive' }, lowStockAlertedAt: null, $expr: IS_LOW_EXPR }).select('-image');
  if (low.length) {
    if (low.length > 5) {
      // Many at once (e.g. the first run after this update): one summary instead of a flood
      await notify(null, {
        action: 'low_stock', entity: 'Item', entityName: `${low.length} items`,
        message: `${low.length} items are running low on stock`,
        changes: low.slice(0, 15).map((i) => ({ field: i.name, from: `alert at ${i.lowStockPercentLevel}%`, to: `${i.availableQuantity} of ${i.totalQuantity} left (${i.stockPercent}%)` })),
        meta: { link: '/inventory?status=Low' },
      });
    } else {
      for (const i of low) {
        const left = i.availableQuantity;
        await notify(null, {
          action: 'low_stock', entity: 'Item', entityId: i._id, entityName: i.name,
          message: left <= 0 ? `${i.name} is out of stock — none left on the shelf` : `${i.name} is running low — only ${left} of ${i.totalQuantity} ${i.unit} left (${i.stockPercent}%)`,
          changes: [
            { field: 'On the shelf', from: '—', to: `${left} ${i.unit}` },
            { field: 'Alert level', from: '—', to: `${i.lowStockPercentLevel}% of total (${i.lowStockLevel} or fewer)` },
            { field: 'Category', from: '—', to: i.category },
            { field: 'With employees', from: '—', to: String(i.assignedQuantity) },
          ],
          meta: { link: `/inventory?stock=${i._id}` },
        });
      }
    }
    await Item.updateMany({ _id: { $in: low.map((i) => i._id) } }, { $set: { lowStockAlertedAt: new Date() } }, { timestamps: false });
  }
  // Stock back above the level (or item retired): reset, so the next drop alerts again
  await Item.updateMany(
    { lowStockAlertedAt: { $ne: null }, $or: [{ status: 'Inactive' }, { $expr: { $not: [IS_LOW_EXPR] } }] },
    { $unset: { lowStockAlertedAt: 1 } },
    { timestamps: false }
  );
  return low.length;
}

// Many changes in a row (bulk import, several assignments) -> one check shortly after the last one
let lowTimer = null;
export function lowStockSoon() {
  clearTimeout(lowTimer);
  lowTimer = setTimeout(() => checkLowStock().catch((e) => console.error('Low-stock check failed:', e.message)), 1500);
  lowTimer.unref?.();
}

/* ---------------- 2 + 3. Repairs not moving ---------------- */
export async function checkRepairs() {
  const now = Date.now();
  const open = await Repair.find({ status: { $in: ['Damaged', 'In repair'] } }).select('-photo').lean();
  let sent = 0;
  for (const r of open) {
    // Already reminded about THIS status recently
    if (r.remindedAt && r.remindedStatus === r.status && now - new Date(r.remindedAt).getTime() < REMIND_DAYS * DAY) continue;
    const who = r.employeeName ? `from ${r.employeeName} (${r.employeeCode})` : 'from office stock';

    if (r.status === 'Damaged') {
      // Damaged since: reported, or the last time it came back from a vendor not repaired
      const since = [r.reportedAt, ...(r.attempts || []).map((a) => a.returnedAt)].filter(Boolean).map((d) => new Date(d)).sort((a, b) => b - a)[0] || r.createdAt;
      const waited = days(since);
      if (waited < REMIND_DAYS) continue;
      await notify(null, {
        action: 'repair_pending', entity: 'Repair', entityId: r._id, entityName: r.itemName,
        message: `${r.quantity} × ${r.itemName} has been damaged for ${plural(waited, 'day')} and is not sent for repair yet`,
        changes: [
          { field: 'Status', from: '—', to: 'Damaged — waiting' },
          { field: 'Damaged since', from: '—', to: fmtDay(since) },
          { field: 'From', from: '—', to: who.replace(/^from /, '') },
          ...(r.damageType ? [{ field: 'Damage type', from: '—', to: r.damageType }] : []),
        ],
        meta: { link: `/repairs?send=${r._id}` },
      });
    } else {
      const due = r.repair?.expectedAt ? new Date(r.repair.expectedAt) : r.repair?.sentAt ? new Date(new Date(r.repair.sentAt).getTime() + EXPECTED_DAYS * DAY) : null;
      if (!due || due.getTime() > now) continue;
      const late = Math.max(1, days(due));
      const vendor = r.repair?.vendor || r.repair?.by || 'the vendor';
      await notify(null, {
        action: 'repair_overdue', entity: 'Repair', entityId: r._id, entityName: r.itemName,
        message: `${r.quantity} × ${r.itemName} is ${plural(late, 'day')} overdue from repair at ${vendor}`,
        changes: [
          { field: 'Status', from: '—', to: 'In repair — overdue' },
          { field: 'Sent on', from: '—', to: r.repair?.sentAt ? fmtDay(r.repair.sentAt) : '—' },
          { field: r.repair?.expectedAt ? 'Expected back' : `Expected (${EXPECTED_DAYS} days)`, from: '—', to: fmtDay(due) },
          { field: 'Vendor', from: '—', to: vendor },
          ...(r.repair?.contact ? [{ field: 'Contact', from: '—', to: r.repair.contact }] : []),
          ...(r.repair?.jobNo ? [{ field: 'Job / ticket no.', from: '—', to: r.repair.jobNo }] : []),
        ],
        meta: { link: `/repairs?result=${r._id}` },
      });
    }
    await Repair.updateOne({ _id: r._id }, { $set: { remindedAt: new Date(), remindedStatus: r.status } }, { timestamps: false });
    sent++;
  }
  return sent;
}

/** Start the checks: once now, then repairs every hour (no timer for low stock — it follows stock changes). */
export function startAlerts() {
  const run = () =>
    Promise.all([checkLowStock(), checkRepairs()])
      .then(([low, rep]) => (low || rep) && console.log(`Alerts: ${low} low-stock, ${rep} repair reminder(s)`))
      .catch((e) => console.error('Alerts failed:', e.message));
  run();
  setInterval(run, 60 * 60 * 1000).unref();
}
