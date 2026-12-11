const date = '(?:\\d{1,2}\\s+[A-Za-z]{3,9}\\s+\\d{4}|[A-Za-z]{3,9}\\s+\\d{1,2},?\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2})';
const iso = s => { const d = new Date(s+' UTC'); return Number.isFinite(+d)?d.toISOString().slice(0,10):undefined; };
const money = '(?:(USD|INR|EUR|GBP)\\s*([\\d,]+\\.\\d{2})|([\\d,]+\\.\\d{2})\\s*(USD|INR|EUR|GBP))';
const readMoney = m => m ? {amount:Number((m[2]||m[3]).replace(/,/g,'')),currency:(m[1]||m[4]).toUpperCase()} : {};
export function parseInvoice(text, provider){
 const clean=text.replace(/\s+/g,' ');
 const receiptNumber=clean.match(/\bReceipt\s*(?:number|no\.?|#|:)\s*([A-Z0-9][A-Z0-9-]{4,})\b/i)?.[1];
 const invoiceNumber=clean.match(/\bInvoice\s*(?:number|no\.?|#|:)?\s*([A-Z][A-Z0-9]*[_-][A-Z0-9_-]+|\d{5,})\b/i)?.[1]||receiptNumber;
 const total=readMoney(clean.match(new RegExp('(?:total(?:\\s+(?:order|cost|paid|amount|due))?|amount paid|invoice total)\\s*[:–-]?\\s*'+money,'i')));
 const items=[];
 if(provider==='Hostinger'){
 const rx=/\b(KVM\s*\d+|Daily Backup|(?:Business|Premium|Single) Web Hosting|Cloud (?:Startup|Professional|Enterprise))\s*\(\s*(\d+)\s*(years?|months?)\s*\)/gi;
 const hits=[...clean.matchAll(rx)];
 for(let i=0;i<hits.length;i++){
 const h=hits[i], tail=clean.slice(h.index+h[0].length,Math.min(hits[i+1]?.index??clean.length,h.index+h[0].length+220)).split(/\b(?:subtotal|total(?:\s+(?:paid|cost|amount|due))?|tax|VAT|discount)\b/i)[0];
 const range=tail.match(new RegExp('('+date+')\\s*(?:to|through|[–—-])\\s*('+date+')','i'));
 const start=range&&iso(range[1]),end=range&&iso(range[2]);
 const price=readMoney(tail.match(new RegExp(money,'i')));
 const item={plan:h[1],billingMonths:Number(h[2])*(/^year/i.test(h[3])?12:1),periodStart:start||undefined,periodEnd:end||undefined,...price};
 const old=items.findIndex(x=>x.plan.toLowerCase()===item.plan.toLowerCase()&&x.billingMonths===item.billingMonths);
 if(old<0)items.push(item);else if(item.periodStart||item.amount!=null)items[old]={...items[old],...Object.fromEntries(Object.entries(item).filter(([,v])=>v!==undefined))};
 }
 }
 return {invoiceNumber,invoiceTotal:total.amount,invoiceCurrency:total.currency,lineItems:items.length?items:undefined};
}
