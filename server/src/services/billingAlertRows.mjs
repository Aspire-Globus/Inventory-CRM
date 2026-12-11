// Keep paid billing evidence even when the coverage date is missing or historical.
// An invoice alone is not proof of payment; renewal reminders are not receipts.
const failure = /\b(?:billing failure|payment fail(?:ed|ure)?|failed (?:payment|charge)|declined|past due|unpaid|payment overdue|update your .*payment method|payment method .*update|cancel(?:led|ed|lation)|subscription (?:expired|ended|terminated)|refund(?:ed)?|unsuccessful|payment required|payment due|action required)\b/i;
const reminder = /\b(?:renewal reminder|will renew|renews? soon|upcoming renewal|upcoming payment|renew your|renewal due|subscription reminder|renewal notice|payment reminder|invoice due)\b/i;
const paidSubject = /\b(?:receipt|payment successful|payment received|payment confirmation|payment completed|payment processed|renewal order.*complete|invoice (?:paid|payment successful)|successfully (?:paid|renewed)|paid invoice)\b/i;
export function activeBillingRows(records) {
  const seen=new Set();return (Array.isArray(records) ? records : []).filter(r => {
    if (!r || !r.email || !r.name) return false;
    const subject = String(r.subject || '');
    if (failure.test(subject) || reminder.test(subject)) return false;
    if (r.paidReceipt === true || paidSubject.test(subject)) return true;
    return false;
  }).sort((a,b)=>Number(Boolean(b.purchasingEmail))-Number(Boolean(a.purchasingEmail))||Number(Boolean(a.forwarded))-Number(Boolean(b.forwarded))||(Date.parse(b.receivedAt)||0)-(Date.parse(a.receivedAt)||0)).filter(r=>{if(!r.invoiceNumber||!owner(r)||r.amount==null||!r.currency)return true;const k=JSON.stringify([owner(r),norm(r.name),norm(r.invoiceNumber),planKey(r),r.amount,norm(r.currency)]);if(seen.has(k))return false;seen.add(k);return true;}).sort((a,b)=>(Date.parse(b.receivedAt)||0)-(Date.parse(a.receivedAt)||0));
}

export const statusTabs=[['all','All'],['active','Active'],['expiring','Expiring soon'],['due','Due today'],['expired','Expired'],['history','Paid history']];
export const indiaToday=()=>new Date(Date.now()+330*60000).toISOString().slice(0,10);
export function renewalState(row,today=indiaToday(),saved=false){
 if(!saved && row.forwarded && !row.purchasingEmail)return 'review';
 if(saved && row.status==='Expired')return 'expired';
 if(saved && row.status!=='Active')return 'history';
 const raw=row.renewalDate||row.periodEnd;
 if(!raw && row.cycle==='Lifetime')return 'active';
 const date=raw instanceof Date?raw.toISOString().slice(0,10):String(raw||'').slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return 'review';
 const days=Math.round((Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
 if(!Number.isFinite(days))return 'review';
 return days<0?'expired':days===0?'due':days<=5?'expiring':'active';
}
const norm=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
const owner=r=>norm(r.purchasingEmail||(!r.forwarded?r.email:''));
const identity=r=>owner(r)||`unverified:${r.email}:${r.messageId||r._id}`;
const planKey=r=>{const plan=norm(r.plan),name=norm(r.name);return plan.startsWith(name+' ')?plan.slice(name.length+1):plan;};
export const paidMembershipKey=r=>JSON.stringify([identity(r),norm(r.name),planKey(r),norm(r.subscriptionId)]);
const day=v=>{const d=v instanceof Date?v.toISOString().slice(0,10):String(v||'').slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))?d:'';};
function plusMonths(raw,n){const d=new Date(raw);if(!Number.isFinite(+d))return;const original=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n);d.setUTCDate(Math.min(original,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return d.toISOString().slice(0,10);}
const months=r=>r.billingMonths||({Monthly:1,Quarterly:3,Yearly:12})[r.cycle];
export function latestPaidRows(records){
 const groups=new Map();for(const r of activeBillingRows(records)){const key=paidMembershipKey(r);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 return [...groups.values()].map(group=>{
 group.sort((a,b)=> (Date.parse(b.paymentDate||b.originalReceivedAt||(!b.forwarded&&b.receivedAt)||b.periodStart)||0)-(Date.parse(a.paymentDate||a.originalReceivedAt||(!a.forwarded&&a.receivedAt)||a.periodStart)||0)||(Date.parse(b.receivedAt)||0)-(Date.parse(a.receivedAt)||0));
 const r={...group[0]};
 // Infer only from same account, plan, amount and currency; never across users.
 if(!months(r)&&r.amount>0&&r.currency&&planKey(r)){
 const candidates=group.slice(1).filter(x=>x.amount===r.amount&&norm(x.currency)===norm(r.currency)&&months(x)&&x.cycleSource!=='pattern');
 const known=[...new Set(candidates.map(months))];if(known.length===1){r.billingMonths=known[0];r.cycle=({1:'Monthly',3:'Quarterly',12:'Yearly'})[known[0]]||'Custom';r.cycleSource='pattern';}
 }
 const anchor=day(r.paymentDate||r.originalReceivedAt||(!r.forwarded&&r.receivedAt));const end=day(r.periodEnd), start=day(r.periodStart);if(start&&end>start&&(!anchor||end>=anchor)){r.renewalDate=end;r.renewalSource='email';}else if(anchor&&(!day(r.renewalDate)||day(r.renewalDate)<anchor)){r.renewalDate=months(r)&&r.cycle!=='Lifetime'?plusMonths(anchor,months(r)):null;r.renewalSource=r.renewalDate?'receipt':null;if(end<anchor)r.periodEnd=null;}
 const siblings=[...groups.values()].map(g=>g[0]).filter(x=>identity(x)===identity(r)&&norm(x.name)===norm(r.name));
 const notice=records.filter(x=>identity(x)===identity(r)&&norm(x.name)===norm(r.name)&&x.paidReceipt!==true&&x.renewalSource==='email'&&/\b(?:renewal reminder|will renew|upcoming renewal|renews? soon)\b/i.test(x.subject||'')&&!failure.test(x.subject||'')&&+new Date(x.receivedAt)>+new Date(r.receivedAt)&&day(x.renewalDate)&&day(x.renewalDate)>=day(r.receivedAt)&&(planKey(x)?planKey(x)===planKey(r)&&siblings.filter(y=>planKey(y)===planKey(r)).length===1:siblings.length===1)).sort((a,b)=>+new Date(b.receivedAt)-+new Date(a.receivedAt))[0];
 if(notice&&(!day(r.renewalDate)||['pattern','receipt'].includes(r.renewalSource))){r.renewalDate=notice.renewalDate;r.renewalSource='email';}
 return r;
 });
}
export function enrichedBillingRows(records){const latest=new Map(latestPaidRows(records).map(r=>[r._id??`${r.email}|${r.messageId}`,r]));return activeBillingRows(records).map(r=>latest.get(r._id??`${r.email}|${r.messageId}`)||r);}
export function billingStatusRows(records,tab,today=indiaToday()){
 if(tab==='all'||tab==='history')return enrichedBillingRows(records);
 return latestPaidRows(records).filter(r=>renewalState(r,today)===tab);
}
