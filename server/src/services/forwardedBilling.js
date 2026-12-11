const addresses=s=>[...new Set((String(s||'').match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)||[]).map(x=>x.toLowerCase()))];
const single=s=>{const a=addresses(s);return a.length===1?a[0]:undefined;};
export function billingIdentity({header,text,email}){
 const subject=header('subject'), marker=/[- ]{2,}(?:forwarded message|original message)[- ]{2,}|\bbegin forwarded message\s*:/i;
 const forwarded=/^(?:fw|fwd)\s*:/i.test(subject)||marker.test(text)||Boolean(header('x-forwarded-to')||header('x-forwarded-for'));
 const block=marker.test(text)?text.split(marker)[1].slice(0,1800):'';
 const field=(label)=>block.match(new RegExp('(?:^|\\s)'+label+'\\s*:\\s*(.+?)(?=\\s+(?:From|Date|Sent|To|Cc|Subject|Reply-To)\\s*:|\\n|$)','i'))?.[1];
 const original=single(header('x-original-to'))||single(header('x-forwarded-for'))||single(field('To'))||single(header('to'));
 const billed=single(String(text).match(/\b(?:billing email|customer email|account email|billed to email)\s*:\s*([^\s]+@[^\s]+)/i)?.[1]);
 const candidate=billed||original;
 const owner=candidate&&(!forwarded||candidate!==email||billed)?candidate:forwarded?undefined:email;
 const originalDate=field('Date')||field('Sent');const parsed=originalDate&&new Date(originalDate.replace(/\s+at\s+/i,' '));
 return {from:field('From')||header('from'),subject:field('Subject')||subject.replace(/^(?:(?:fw|fwd)\s*:\s*)+/i,''),purchasingEmail:owner||null,forwarded:forwarded||Boolean(owner&&owner!==email),originalReceivedAt:parsed&&Number.isFinite(+parsed)?parsed:undefined};
}
