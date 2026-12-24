// Shared calendar rules for manually saved subscriptions.
export const indiaToday = (now = new Date()) => new Date(+now + 330 * 60000).toISOString().slice(0,10);
export function dateOnly(value) {
  const d = value instanceof Date ? (Number.isFinite(+value) ? value.toISOString().slice(0,10) : '') : String(value || '').slice(0,10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
  const t = Date.parse(d + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === d ? d : '';
}
export const daysUntil = (date, today) => dateOnly(date) && dateOnly(today) ? Math.round((Date.parse(dateOnly(date))-Date.parse(dateOnly(today)))/86400000) : NaN;
export function renewalCandidates(saved=[], today=indiaToday()) {
  return saved.filter(r=>r.status==='Active'&&r.cycle!=='Lifetime'&&r.billingType!=='Usage-based')
    .map(r=>({...r, alertDate:dateOnly(r.renewalDate), days:daysUntil(r.renewalDate,today)}))
    .filter(r=>r.days>=0&&r.days<=5).sort((a,b)=>a.days-b.days);
}
