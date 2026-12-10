// Conservative invoice evidence: no plan/price-based guesses about renewal dates.
const monthNames='Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const md=`(?:${monthNames})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?`;
const dm=`\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${monthNames})\\.?`;
const date=`(?:\\d{4}-\\d{2}-\\d{2}|(?:${md}|${dm})(?:,?\\s+\\d{4})?|\\d{1,2}[/.]\\d{1,2}[/.]\\d{4})`;
export function evidenceDate(raw, year){
 let s=String(raw||'').trim().replace(/(\d)(st|nd|rd|th)\b/gi,'$1').replace(/([a-z])\./gi,'$1');
 if(/^\d{1,2}[/.]\d{1,2}[/.]\d{4}$/.test(s)){const [a,b,y]=s.split(/[/.]/).map(Number);if(a<=12&&b<=12&&a!==b)return;const [m,d]=a>12?[b,a]:[a,b];s=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
 if(!/\b\d{4}\b/.test(s)){if(!year)return;s+=' '+year;}
 const d=new Date(s+' UTC');if(!Number.isFinite(+d))return;const iso=d.toISOString().slice(0,10);if(/^\d{4}-/.test(s)&&iso!==s)return;return iso;
}
export function invoiceEvidence(text,provider,plan){
 const clean=String(text||'').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();
 const ranges=new Map();
 const re=new RegExp(`(${date})\\s*(?:to|through|until|[–—−-])\\s*(${date})`,'gi');
 for(const m of clean.matchAll(re)){
   const context=clean.slice(Math.max(0,m.index-150),m.index);
   // A date range must be tied to a billing label or the known subscription line item.
   const following=clean.slice(m.index+m[0].length,m.index+m[0].length+100);
   const escapeRx=v=>String(v).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
   const adjacentPlan=provider&&plan&&new RegExp('^\\s*(?:'+escapeRx(provider)+'\\s+)?'+escapeRx(plan)+'\\b','i').test(following);
   if(!adjacentPlan&&!/\b(?:billing|subscription|service|coverage|invoice)\s+(?:period|dates?)\b/i.test(context)&&!(provider&&plan&&context.toLowerCase().includes(String(plan).toLowerCase())&&context.toLowerCase().includes(String(provider).toLowerCase())))continue;
   let a=evidenceDate(m[1]),b=evidenceDate(m[2]);
   if(!a&&b){a=evidenceDate(m[1],b.slice(0,4));if(a&&a>b)a=evidenceDate(m[1],Number(b.slice(0,4))-1);}
   if(a&&!b){b=evidenceDate(m[2],a.slice(0,4));if(b&&b<a)b=evidenceDate(m[2],Number(a.slice(0,4))+1);}
   if(a&&b&&a<b)ranges.set(`${a}|${b}`,{periodStart:a,periodEnd:b});
 }
 const out=ranges.size===1?[...ranges.values()][0]:{};
 const labels=new RegExp(`\\b(?:next (?:billing|renewal|payment|charge)(?: date)?|renewal date|expiry date|expiration date|renews?(?: on)?|billing period end(?:s)?|service period end(?:s)?|valid until)\\s*[:–—-]?\\s*(?:on\\s+)?(${date})`,'gi');
 const dates=[...new Set([...clean.matchAll(labels)].map(m=>evidenceDate(m[1])).filter(Boolean))];
 if(dates.length===1)out.renewalDate=dates[0];
 const payment=new RegExp(`\\b(?:date paid|payment date|paid on|receipt date)\\s*[:–—-]?\\s*(${date})`,'gi');
 const paidDates=[...new Set([...clean.matchAll(payment)].map(m=>evidenceDate(m[1])).filter(Boolean))];
 if(paidDates.length===1)out.paymentDate=paidDates[0];
 const durations=new Set();
 const duration=/(?:\b(?:billing (?:cycle|frequency)|subscription (?:cycle|term)|billed|renews? every|recurring every)\s*[:–—-]?\s*(?:every\s+)?(\d+)\s*(months?|years?)\b|\b(?:billed|billing cycle\s*[:–—-]?|subscription\s*[:–—-]?)\s*(monthly|quarterly|annually|annual|yearly|semiannual(?:ly)?)\b)/gi;
 for(const m of clean.matchAll(duration)){const n=m[1]?Number(m[1])*(/^year/i.test(m[2])?12:1):({monthly:1,quarterly:3,annually:12,annual:12,yearly:12,semiannual:6,semiannually:6})[m[3].toLowerCase()];if(n>0&&n<=120)durations.add(n);}
 if(durations.size===1)out.billingMonths=[...durations][0];
 return out;
}
export const cycleLabel=n=>({1:'Monthly',3:'Quarterly',12:'Yearly'})[n]||(n>0?'Custom':undefined);
export function monthsFromPeriod(start,end,addMonths){if(!start||!end)return;for(let n=1;n<=120;n++){const expected=addMonths(start,n);if(expected&&Math.abs(Date.parse(end)-Date.parse(expected))<=86400000)return n;}}
