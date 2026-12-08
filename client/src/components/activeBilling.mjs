// A Gmail receipt is evidence of coverage, not a provider-confirmed membership status.
const norm = v => String(v || '').trim().toLowerCase();
const date = v => /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0,10) : '';
const stamp = r => Date.parse(r.receivedAt) || 0;
const failure = r => /\b(?:billing failure|payment fail(?:ed|ure)?|failed (?:payment|charge)|declined|past due|unpaid|payment overdue|update your .*payment method|payment method .*update|cancel(?:led|ed|lation)|subscription (?:expired|ended|terminated)|refund(?:ed)?|unsuccessful)\b/i.test(r.subject || '');
const reminder = r => /\b(?:renewal reminder|will renew|renews? soon|upcoming renewal|upcoming payment)\b/i.test(r.subject || '');
const explicit = r => r.renewalSource === 'email';
const paid = r => !failure(r) && !reminder(r) && (r.paidReceipt === true || /\b(?:receipt for subscription payment|payment successful|renewal order.*complete)\b/i.test(r.subject || ''));
export function activeBillingRows(records, today = new Date(Date.now()+330*60000).toISOString().slice(0,10)) {
 const providers = new Map();
 for (const r of records) {
  if (!r.email || !r.name) continue;
  const key=JSON.stringify([norm(r.email),norm(r.name)]);
  if(!providers.has(key)) providers.set(key,[]);
  providers.get(key).push(r);
 }
 const output=[];
 for (const rows of providers.values()) {
  const plans=[...new Set(rows.map(r=>norm(r.plan)).filter(Boolean))];
  const groups=plans.length ? plans.map(p=>rows.filter(r=>norm(r.plan)===p || (plans.length===1&&!norm(r.plan)))) : [rows];
  for(const group of groups) {
   const receipts=group.filter(paid).sort((a,b)=>stamp(b)-stamp(a));
   const latest=receipts[0]; if(!latest) continue;
   // A newer failure or cancellation overrides older paid evidence. Unknown-plan
   // warnings are treated conservatively as potentially applicable to this provider.
   if(rows.some(r=>failure(r)&&stamp(r)>=stamp(latest)&&(!norm(r.plan)||!norm(latest.plan)||norm(r.plan)===norm(latest.plan)))) continue;
   const nextNotice=group.filter(r=>reminder(r)&&explicit(r)&&stamp(r)>=stamp(latest)&&date(r.renewalDate)>=today).sort((a,b)=>stamp(b)-stamp(a))[0];
   const due=nextNotice ? date(nextNotice.renewalDate) : date(latest.renewalDate)||date(latest.periodEnd);
   if(!due||due<today) continue;
   // Prefer a later explicit renewal notice over inferred receipt dates/cycles.
   output.push({...latest,...(nextNotice?{renewalDate:due,renewalSource:'email',cycle:nextNotice.cycle||latest.cycle,billingMonths:nextNotice.billingMonths||({Monthly:1,Quarterly:3,Yearly:12})[nextNotice.cycle]||latest.billingMonths,cycleSource:nextNotice.cycle?'email':latest.cycleSource}:{}),renewalDate:due});
  }
 }
 return output.sort((a,b)=>stamp(b)-stamp(a));
}
