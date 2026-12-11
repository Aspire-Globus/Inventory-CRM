import {invoiceEvidence,cycleLabel,monthsFromPeriod} from './billingEvidence.js';
import {parseInvoice} from './invoiceParser.js';
const months='January February March April May June July August September October November December'.split(' ');
const monthPattern=months.map(m=>m.slice(0,3)+'(?:'+m.slice(3)+')?').join('|');
const datePattern=String.raw`(?:\d{4}-\d{2}-\d{2}|(?:${monthPattern})\.?\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:${monthPattern})\.?[,]?\s+\d{4})`;
export function explicitRenewalDate(content){
  const clean=content.replace(/\u00a0/g,' ').replace(/\s+/g,' ');
  const label=String.raw`(?:next\s+(?:renewal|billing|payment|charge)(?:\s+date)?|(?:subscription\s+)?(?:renewal|expiration|expiry|end)\s+date|(?:will\s+)?(?:auto[- ]?)?renews?|(?:will\s+)?expire[sd]?|(?:valid|active|coverage|paid)\s+(?:until|through)|(?:current\s+)?(?:billing|subscription)\s+period\s+ends?|next\s+(?:invoice|payment|charge|billing)\s+(?:is\s+)?(?:due|scheduled))`;
  const rx=new RegExp(label+String.raw`\s*(?:(?:is|on|at|for|due)\s+|[:–—-]\s*){0,4}(`+datePattern+')','gi');
  const dates=new Set();for(const m of clean.matchAll(rx)){
    const raw=m[1].replace(/(\d)(st|nd|rd|th)\b/gi,'$1').replace(/\./g,'');
    const d=new Date(raw+' UTC');if(!Number.isFinite(+d))continue;
    if(/^\d{4}-/.test(raw)&&d.toISOString().slice(0,10)!==raw)continue;
    dates.add(d.toISOString().slice(0,10));
  }if(!dates.size){const range=new RegExp(String.raw`(?:billing|subscription|service)\s+period\s*[:–—-]?\s*`+datePattern+String.raw`\s*(?:to|through|[–—-])\s*(`+datePattern+')','gi');for(const m of clean.matchAll(range)){const d=new Date(m[1].replace(/(\d)(st|nd|rd|th)\b/gi,'$1')+' UTC');if(Number.isFinite(+d))dates.add(d.toISOString().slice(0,10));}}return dates.size===1?[...dates][0]:undefined;
}
export function htmlToText(html){return html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&(?:nbsp|#160|#xA0);/gi,' ').replace(/&(?:ndash|#8211);/gi,'–').replace(/&(?:mdash|#8212);/gi,'—').replace(/&(?:minus|#8722);/gi,'−').replace(/&(?:amp|#38);/gi,'&').replace(/&(?:dollar|#36);/gi,'$').replace(/&#(\d+);/g,(m,n)=>Number(n)<=0x10ffff?String.fromCodePoint(Number(n)):m).replace(/&#x([a-f0-9]+);/gi,(m,n)=>parseInt(n,16)<=0x10ffff?String.fromCodePoint(parseInt(n,16)):m).replace(/\s+/g,' ').trim();}
export function addMonths(value,n){const d=new Date(value);if(!Number.isFinite(+d))return undefined;const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.toISOString().slice(0,10);}
export function inferReceiptCycle(rows){
  const dates=[...new Set(rows.map(r=>new Date(r.paymentDate||r.originalReceivedAt||(!r.forwarded?r.receivedAt:null)||NaN)).filter(d=>Number.isFinite(+d)).map(d=>d.toISOString().slice(0,10)))].sort();
  if(dates.length<3)return undefined;const last=dates.slice(-3);for(const [cycle,n] of [['Monthly',1],['Quarterly',3],['Yearly',12]]){
    if(last.slice(1).every((d,i)=>Math.abs(Date.parse(d)-Date.parse(addMonths(last[i],n)))<=2*86400000))return {cycle,renewalDate:addMonths(last[2],n),latest:last[2]};
  }return undefined;
}
const providers=[['ChatGPT', ['openai.com','chatgpt.com']],['Claude',['anthropic.com','claude.ai']],['Canva',['canva.com']],['Adobe',['adobe.com']],['GitHub',['github.com']],['Hostinger',['hostinger.com']],['ACF PRO',['advancedcustomfields.com']],['Google Workspace',['google.com']],['Microsoft',['microsoft.com']],['Figma',['figma.com']],['Slack',['slack.com']],['Notion',['notion.so']],['Zoom',['zoom.us']],['Dropbox',['dropbox.com']],['Grammarly',['grammarly.com']],['GoDaddy',['godaddy.com']]];
// Only recognize explicit product-plan names, not a generic mention of a tier.
export function billingDetails(content,provider){
  const text=content.replace(/\s+/g,' ');
  const rules={ChatGPT:/\bChatGPT\s+(?:subscription\s*[:–-]?\s*)?(Plus|Pro|Go|Business|Team|Enterprise|Edu)\b/gi,Claude:/\bClaude\s+(?:subscription\s*[:–-]?\s*)?(Pro|Max(?:\s+(?:5x|20x))?|Team|Enterprise)\b/gi,'ACF PRO':/\b(?:ACF|Advanced Custom Fields)\s+PRO\s*[-–:]?\s*(Personal|Freelancer|Agency)\b/gi,Hostinger:/\b(Premium Web Hosting|Business Web Hosting|Cloud Startup|Cloud Professional|Cloud Enterprise|Single Web Hosting)\b/gi};
  const matches=rules[provider]?[...text.matchAll(rules[provider])].map(m=>m[1].trim()):[];
  const unique=[...new Map(matches.map(x=>[x.toLowerCase(),x])).values()];
  const plan=unique.length===1?unique[0]:undefined;
  const parse=raw=>{const d=new Date(raw.replace(/(\d)(st|nd|rd|th)\b/gi,'$1')+' UTC');return Number.isFinite(+d)?d.toISOString().slice(0,10):undefined;};
  const rx=new RegExp('(?:billing|subscription|service|invoice)\\s+period\\s*[:–—-]?\\s*('+datePattern+')\\s*(?:to|through|[–—-])\\s*('+datePattern+')','gi');
  const ranges=[...text.matchAll(rx)].map(m=>[parse(m[1]),parse(m[2])]).filter(([a,b])=>a&&b&&a<b);
  const distinct=[...new Set(ranges.map(x=>x.join('|')))];
  const [periodStart,periodEnd]=distinct.length===1?distinct[0].split('|'):[];
  return {plan,periodStart,periodEnd};
}

// Stripe-style line item periods may omit the year from the first date.
export function receiptPeriod(content,provider){
  if(!['Claude','ChatGPT'].includes(provider))return {};
  const text=content.replace(/\s+/g,' ');
  const md=String.raw`(?:${monthPattern})\.?\s+\d{1,2}`;
  const re=new RegExp(String.raw`(?:\b(?:Claude\s+(?:Pro|Max|Team)|ChatGPT\s+(?:Plus|Pro|Go|Business|Team)|(?:billing|subscription|service)\s+period)\b)\s*[:–—-]?\s*(?:\([^)]{1,60}\)\s*)?(`+md+String.raw`(?:,?\s+\d{4})?)\s*(?:to|through|[–—-])\s*(`+md+String.raw`,?\s+\d{4})`,'gi');
  const periods=new Map();
  for(const m of text.matchAll(re)){
    const end=new Date(m[2].replace(/\./g,'')+' UTC');
    if(!Number.isFinite(+end))continue;
    const raw=m[1].replace(/\./g,'');
    const hasYear=/\d{4}/.test(raw);
    const start=new Date(raw+(hasYear?'':` ${end.getUTCFullYear()}`)+' UTC');
    if(!Number.isFinite(+start))continue;
    if(!hasYear&&start>end)start.setUTCFullYear(start.getUTCFullYear()-1);
    if(start>=end)continue;
    const a=start.toISOString().slice(0,10),b=end.toISOString().slice(0,10);
    periods.set(a+'|'+b,{periodStart:a,periodEnd:b});
  }
  return periods.size===1?[...periods.values()][0]:{};
}
export function cycleFromPeriod(start,end){
  if(!start||!end)return undefined;
  for(const [cycle,n] of [['Monthly',1],['Quarterly',3],['Yearly',12]]){
    if(Math.abs(Date.parse(end)-Date.parse(addMonths(start,n)))<=86400000)return cycle;
  }
}

export function detect({from='',subject='',text='',attachmentText=''}){
  const domain=(from.match(/@([a-z0-9.-]+)(?:>|\s|$)/i)?.[1]||'').toLowerCase();
  let provider=providers.find(([,domains])=>domains.some(d=>domain===d||domain.endsWith('.'+d)));
  const content=(subject+'\n'+text+'\n'+(attachmentText&& !text.includes(attachmentText)?attachmentText:'')).replace(/\s+/g,' ');
  if(!provider&&(domain==='stripe.com'||domain.endsWith('.stripe.com'))&&/\b(?:Claude\s+(?:Pro|Max|Team)|Anthropic)\b/i.test(content)&&/\b(?:invoice|receipt|payment)\b/i.test(subject))provider=providers[1];
  if(!provider&&/\b(?:ChatGPT|OpenAI)\b/i.test(content)&&(/stripe\.com$/.test(domain)||/\b(?:invoice|receipt)\b/i.test(subject)))provider=providers[0];
  if(!/\b(invoice|receipt|payment|billing|renewal|renewed|subscription|membership|renew|charged|order|purchase|plan)\b/i.test(subject+' '+attachmentText)&&!(provider?.[0]==='Hostinger'&&/\b(?:order summary|we got your payment)\b/i.test(content)))return null;
  if(/\b(?:holiday season game plan|wealth of tools|developer’s guide|developer's guide|pre-order|preorder|pricing changes|at current pricing|take \d+% off|save \d+%|special offer|newsletter|webinar|introducing|save on|discount|take advantage|improve subscription retention)\b/i.test(subject)||/^(?:news|marketing)\./i.test(domain))return null;
  if(!provider&&!/\b(subscription|membership|renewal|renewed|recurring)\b/i.test(content))return null;
  let price=content.match(/(?:total paid|amount paid|payment amount|total amount|amount charged|total due|invoice total)\s*[:\s]*\b(INR|USD|EUR|GBP)\s*([\d,]+(?:\.\d{1,2})?)/i)||content.match(/(?:total paid|amount paid|payment amount|total amount|amount charged|total due|invoice total)\s*[:\s]*(₹|\$|€|£)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if(!price){const suffix=content.match(/(?:total paid|amount paid|payment amount|total amount|amount charged|invoice total)\s*[:\s]*([\d,]+(?:\.\d{1,2})?)\s*(INR|USD|EUR|GBP)\b/i);if(suffix)price=[suffix[0],suffix[2],suffix[1]];}
  const currency=price?({'₹':'INR','$':'USD','€':'EUR','£':'GBP'}[price[1]]||price[1].toUpperCase()):undefined;
  const details=billingDetails(content,provider?.[0]); if(!details.periodStart||!details.periodEnd)Object.assign(details,receiptPeriod(content,provider?.[0])); const evidence=invoiceEvidence(content,provider?.[0],details.plan); for(const [k,v] of Object.entries(evidence))if(v!=null)details[k]=v; const renewalDate=explicitRenewalDate(content)||evidence.renewalDate||details.periodEnd; let paid=(/\b(?:receipt|payment successful|payment received|payment confirmation|renewal order.*complete|invoice paid|paid invoice)\b/i.test(subject)||(/\binvoice\b/i.test(subject)&&/\b(?:payment successful|payment received|paid on|date paid|amount paid)\b/i.test(text)&&!/\b(?:unpaid|payment due|past due|amount paid\s*[:]?\s*(?:INR|USD|EUR|GBP|[$₹€£])?\s*0(?:\.00)?\b)\b/i.test(text)))&&!/\b(?:failed|declined|refund|update.*payment|cancel)\b/i.test(subject);
  // Attachment-only invoices need positive payment evidence, not just an invoice total.
  const proof=(attachmentText||text).replace(/\s+/g,' ');
  const positivePaid=/\b(?:amount paid|total paid|paid amount)\s*[:–-]?\s*(?:(?:USD|INR|EUR|GBP|US\$|[$₹€£])\s*)?([\d,]+(?:\.\d{1,2})?)/i.exec(proof);
  const paidProof=Boolean(positivePaid&&Number(positivePaid[1].replace(/,/g,''))>0)||/\b(?:payment (?:successful|received|completed)|paid on|date paid|invoice paid|paid in full)\b/i.test(proof);
  if(paidProof&&!/\b(?:unpaid|past due|payment failed|payment declined|refund(?:ed)?|amount paid\s*:?\s*(?:USD|INR|EUR|GBP|[$₹€£])?\s*0(?:\.00)?(?![\d.]))\b/i.test(proof)&&!/\b(?:failed|declined|refund|cancel)\b/i.test(subject))paid=true;
  const invoice=parseInvoice(content,provider?.[0]); const primary=invoice.lineItems?.find(x=>x.periodEnd)||invoice.lineItems?.[0];
  const result={...details,...invoice,renewalDate,renewalSource:renewalDate?'email':undefined,paidReceipt:paid,name:provider?.[0]||domain||'Unknown provider',subject:subject.slice(0,300),amount:price?Number(price[2].replace(/,/g,'')):undefined,currency};
  if(primary){for(const k of ['plan','periodStart','periodEnd','billingMonths','amount','currency'])if(primary[k]!=null)result[k]=primary[k];if(primary.periodEnd){result.renewalDate=primary.periodEnd;result.renewalSource='email';}}
  result.billingMonths=monthsFromPeriod(result.periodStart,result.periodEnd,addMonths)||result.billingMonths;
  result.cycle=cycleLabel(result.billingMonths)||cycleFromPeriod(result.periodStart,result.periodEnd)||(/\b(annual(?:ly)?|yearly|per year|every year|12 months|\/year)\b/i.test(content)?'Yearly':/\b(monthly|per month|every month|1 month|\/\s*month)\b/i.test(content)?'Monthly':/\bquarterly\b/i.test(content)?'Quarterly':undefined);
  return result;
}
