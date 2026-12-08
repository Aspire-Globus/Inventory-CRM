// Keep paid billing evidence even when the coverage date is missing or historical.
// An invoice alone is not proof of payment; renewal reminders are not receipts.
const failure = /\b(?:billing failure|payment fail(?:ed|ure)?|failed (?:payment|charge)|declined|past due|unpaid|payment overdue|update your .*payment method|payment method .*update|cancel(?:led|ed|lation)|subscription (?:expired|ended|terminated)|refund(?:ed)?|unsuccessful|payment required|payment due|action required)\b/i;
const reminder = /\b(?:renewal reminder|will renew|renews? soon|upcoming renewal|upcoming payment|renew your|renewal due|subscription reminder|renewal notice|payment reminder|invoice due)\b/i;
const paidSubject = /\b(?:receipt|payment successful|payment received|payment confirmation|payment completed|payment processed|renewal order.*complete|invoice (?:paid|payment successful)|successfully (?:paid|renewed)|paid invoice)\b/i;
export function activeBillingRows(records) {
  return (Array.isArray(records) ? records : []).filter(r => {
    if (!r || !r.email || !r.name) return false;
    const subject = String(r.subject || '');
    if (failure.test(subject) || reminder.test(subject)) return false;
    if (r.paidReceipt === true || paidSubject.test(subject)) return true;
    return false;
  }).sort((a,b)=>(Date.parse(b.receivedAt)||0)-(Date.parse(a.receivedAt)||0));
}

export const statusTabs=[['all','All'],['active','Active'],['expiring','Expiring soon'],['due','Due today'],['expired','Expired'],['history','Paid history']];
export const indiaToday=()=>new Date(Date.now()+330*60000).toISOString().slice(0,10);
export function renewalState(row,today=indiaToday(),saved=false){
 if(saved && row.status==='Expired')return 'expired';
 if(saved && row.status!=='Active')return 'history';
 const raw=row.renewalDate||row.periodEnd;
 if(!raw && row.cycle==='Lifetime')return 'active';
 const date=String(raw||'').slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return 'review';
 const days=Math.round((Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
 if(!Number.isFinite(days))return 'review';
 return days<0?'expired':days===0?'due':days<=5?'expiring':'active';
}
export function latestPaidRows(records){
 const seen=new Set();return activeBillingRows(records).filter(r=>{
 const key=[r.email,r.name,r.plan||'',r.subscriptionId||''].map(v=>String(v).trim().toLowerCase()).join('|');
 if(seen.has(key))return false;seen.add(key);return true;
 });
}
export function billingStatusRows(records,tab,today=indiaToday()){
 if(tab==='all'||tab==='history')return activeBillingRows(records);
 return latestPaidRows(records).filter(r=>renewalState(r,today)===tab);
}
