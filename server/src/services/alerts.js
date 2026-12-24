// Automatic repair reminders; inventory low-stock alerts are disabled.
import Repair from '../models/Repair.js';
import { notify } from './audit.js';

const DAY = 24 * 60 * 60 * 1000;
const REMIND_DAYS = Math.max(1, Number(process.env.REPAIR_REMIND_DAYS || 3));
const EXPECTED_DAYS = Math.max(1, Number(process.env.REPAIR_EXPECTED_DAYS || 14));
const fmtDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const days = (from) => Math.floor((Date.now() - new Date(from).getTime()) / DAY);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export async function checkLowStock() { return 0; }
export function lowStockSoon() {}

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
    checkRepairs()
      .then((rep) => rep && console.log(`Alerts: ${rep} repair reminder(s)`))
      .catch((e) => console.error('Alerts failed:', e.message));
  run();
  setInterval(run, 60 * 60 * 1000).unref();
}
