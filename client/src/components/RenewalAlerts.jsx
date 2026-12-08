import { indiaToday, latestPaidRows } from './activeBilling.mjs';
export const membershipKey = (r,saved=false) => [saved?r.accountEmail:r.email,r.name,r.plan||''].map(v=>String(v||'').trim().toLowerCase()).join('|');
export function renewalAlerts(saved=[],detections=[],today=indiaToday()){
 const keys=new Set(saved.map(r=>membershipKey(r,true)));
 const rows=[...saved.filter(r=>r.status==='Active'&&r.cycle!=='Lifetime').map(r=>({...r,verified:true})),...latestPaidRows(detections).filter(r=>!keys.has(membershipKey(r))&&r.cycle!=='Lifetime')];
 return rows.map(r=>({...r,days:Math.round((Date.parse(String(r.renewalDate||r.periodEnd||'').slice(0,10))-Date.parse(today))/86400000)})).filter(r=>r.days>=0&&r.days<=5).sort((a,b)=>a.days-b.days);
}
export default function RenewalAlerts({saved,detections}){
 const alerts=renewalAlerts(saved,detections);
 if(!alerts.length)return null;
 return <section aria-label="Upcoming renewal alerts" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"><div className="flex items-center gap-3 mb-3"><span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full bg-red-100 text-red-700 font-bold">!</span><div><h2 className="font-semibold text-base">Upcoming renewals ({alerts.length})</h2><p className="text-xs text-red-800">Memberships due within 5 days. Verify email-based dates before paying.</p></div></div><div className="grid gap-2">{alerts.map(r=><div key={`${r.verified?'saved':'email'}-${r._id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-white px-3 py-2"><div><strong>{r.name}{r.plan?' · '+r.plan:''}</strong><div className="text-xs text-red-800">{r.verified?'Saved renewal':'Email-based estimate · verify'} · {String(r.renewalDate||r.periodEnd).slice(0,10).split('-').reverse().join('-')}</div></div><span className="rounded-md bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800">{r.days===0?'Due today':`${r.days} day${r.days===1?'':'s'} left`}</span></div>)}</div></section>;
}
