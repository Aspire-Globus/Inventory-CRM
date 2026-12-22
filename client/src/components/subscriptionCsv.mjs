export const subscriptionCsvColumns = [
  ['name','Software / Tool'], ['plan','Membership plan',true], ['accountEmail','Registered email'], ['phoneNumber','Phone number'],
  ['department','Department',true], ['employeeCodes','Employee IDs',true], ['amount','Amount per billing cycle'], ['currency','Currency'],
  ['cycle','Billing cycle'], ['billingMonths','Billing period (months)',true], ['seats','Number of licenses'],
  ['purchaseDate','Purchase date'], ['renewalDate','Next renewal date'], ['status','Status'], ['paymentRenewal','Payment renewal'], ['notes','Notes',true], ['assignmentType','Assignment type',true], ['superAdminNames','Super Admin names',true],
];
export const subscriptionCsvHeaders=subscriptionCsvColumns.map(c=>c[1]);
const norm=v=>String(v??'').replace(/^\uFEFF/,'').trim().toLowerCase();

export function subscriptionCsvRecords(table) {
  const first=table.findIndex(r=>r.some(c=>String(c??'').trim()));
  if(first<0) throw new Error('CSV is empty.');
  const headers=table[first].map(norm);
  if(new Set(headers).size!==headers.length) throw new Error('Duplicate column names. Download a fresh template.');
  const keys=headers.map(h=>subscriptionCsvColumns.find(c=>norm(c[1])===h)?.[0]);
  const missing=subscriptionCsvColumns.filter(([k,,optional])=>!optional&&!keys.includes(k)).map(c=>c[1]);
  if(missing.length) throw new Error('Missing columns: '+missing.join(', '));
  if(keys.some(k=>!k)) throw new Error('Unknown column names. Use the downloaded template without renaming headers.');
  const rows=[];
  for(const [j,cells] of table.slice(first+1).entries()){
    if(!cells.some(c=>String(c??'').trim())) continue;
    const row=first+j+2;
    if(cells.length!==headers.length) throw new Error(`CSV record ${row}: expected ${headers.length} columns, found ${cells.length}.`);
    rows.push({row,...Object.fromEntries(keys.map((k,i)=>[k,String(cells[i]??'').trim()]))});
  }
  if(!rows.length||rows.length>250) throw new Error('CSV must contain 1–250 data rows.');
  return rows;
}
