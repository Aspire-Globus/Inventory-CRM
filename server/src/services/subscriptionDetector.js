export function explicitRenewalDate(content){
  const m=content.match(/(?:next renewal(?: date)?|renewal date|next billing date|next payment date|renews on|will renew on|next charge on)\s*[:\s]*([0-9]{4}-[0-9]{2}-[0-9]{2}|[A-Za-z]+\s+[0-9]{1,2},?\s+[0-9]{4}|[0-9]{1,2}\s+[A-Za-z]+\s+[0-9]{4})/i);
  if(!m)return undefined;
  const d=new Date(m[1]+' UTC');return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):undefined;
}
const providers=[['ChatGPT', ['openai.com','chatgpt.com']],['Claude',['anthropic.com','claude.ai']],['Canva',['canva.com']],['Adobe',['adobe.com']],['GitHub',['github.com']],['Hostinger',['hostinger.com']],['Google Workspace',['google.com']],['Microsoft',['microsoft.com']],['Figma',['figma.com']],['Slack',['slack.com']],['Notion',['notion.so']],['Zoom',['zoom.us']],['Dropbox',['dropbox.com']],['Grammarly',['grammarly.com']],['GoDaddy',['godaddy.com']]];
export function detect({from='',subject='',text=''}){
  const domain=(from.match(/@([a-z0-9.-]+)(?:>|\s|$)/i)?.[1]||'').toLowerCase();
  const provider=providers.find(([,domains])=>domains.some(d=>domain===d||domain.endsWith('.'+d)));
  const content=subject+'\n'+text;
  if(!/\b(invoice|receipt|payment|billing|renewal|renewed|subscription|membership)\b/i.test(subject))return null;
  if(!provider&&!/\b(subscription|membership|renewal|renewed|recurring)\b/i.test(content))return null;
  const price=content.match(/(?:total paid|amount paid|payment amount|total amount|amount charged|total due)\s*[:\s]*\b(INR|USD|EUR|GBP)\s*([\d,]+(?:\.\d{1,2})?)/i)||content.match(/(?:total paid|amount paid|payment amount|total amount|amount charged|total due)\s*[:\s]*(₹|\$|€|£)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const currency=price?({'₹':'INR','$':'USD','€':'EUR','£':'GBP'}[price[1]]||price[1].toUpperCase()):undefined;
  return {renewalDate:explicitRenewalDate(content),name:provider?.[0]||domain||'Unknown provider',subject:subject.slice(0,300),amount:price?Number(price[2].replace(/,/g,'')):undefined,currency,cycle:/\b(annual|yearly|per year)\b/i.test(content)?'Yearly':/\b(monthly|per month)\b/i.test(content)?'Monthly':/\bquarterly\b/i.test(content)?'Quarterly':undefined};
}
