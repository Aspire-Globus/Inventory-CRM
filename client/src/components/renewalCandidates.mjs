// Shared calendar and evidence selection (also used by the dashboard banner).
export const indiaToday = (now = new Date()) => new Date(+now + 330 * 60000).toISOString().slice(0,10);
export function dateOnly(value) {
  const d = value instanceof Date ? (Number.isFinite(+value) ? value.toISOString().slice(0,10) : '') : String(value || '').slice(0,10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
  const t = Date.parse(d + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === d ? d : '';
}
export const daysUntil = (date, today) => dateOnly(date) && dateOnly(today) ? Math.round((Date.parse(dateOnly(date))-Date.parse(dateOnly(today)))/86400000) : NaN;
const norm = v => String(v||'').trim().toLowerCase();
export const membershipKey = (r,saved=false) => [saved?r.accountEmail:(r.purchasingEmail||(!r.forwarded?r.email:`unverified:${r.email}:${r.messageId||r._id}`)),r.name,r.plan].map(norm).join('|');
export function renewalCandidates(saved, detections, latestPaidRows, today=indiaToday()) {
  const rows=[];
  const savedKeys=new Set(saved.filter(r=>r.status!=='Active'||dateOnly(r.renewalDate)||r.cycle==='Lifetime').map(r=>membershipKey(r,true)));
  for(const r of saved) if(r.status==='Active'&&r.cycle!=='Lifetime') rows.push({...r,verified:true,alertDate:dateOnly(r.renewalDate),alertKey:membershipKey(r,true)});
  const paid=latestPaidRows(detections);
  for(const r of paid){
    const key=membershipKey(r);
    if(savedKeys.has(key)||r.cycle==='Lifetime'||(r.forwarded&&!r.purchasingEmail))continue;
    let date=dateOnly(r.renewalDate)||dateOnly(r.periodEnd);
    rows.push({...r,verified:false,alertDate:date,alertKey:key});
  }
  return rows.map(r=>({...r,days:daysUntil(r.alertDate,today)})).filter(r=>r.days>=0&&r.days<=5).sort((a,b)=>a.days-b.days);
}
