import { HttpError } from '../utils/http.js';
import { validateSubscription } from './subscriptionForm.js';

export const MAX_SUBSCRIPTION_IMPORT_ROWS = 250;
const txt = v => typeof v==='string' ? v.trim() : '';
const lower = v => txt(v).toLowerCase();
const choice = (v, options) => options.find(x=>lower(x)===lower(v)) || txt(v);
const day = v => {
  const s = txt(v);
  if (!s) return '';
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}` : s;
};
const dateKey = v => v instanceof Date ? v.toISOString().slice(0,10) : String(v||'').slice(0,10);
export const subscriptionImportKey = r => JSON.stringify([lower(r.name),lower(r.plan),lower(r.accountEmail),lower(r.department),dateKey(r.purchaseDate)]);

export async function prepareSubscriptionImport({rows, dryRun}, {departments,employees,existing,validateDocument=()=>{}}) {
  if (typeof dryRun!=='boolean') throw new HttpError(400,'Specify whether this is a preview or import.');
  if (!Array.isArray(rows)||!rows.length||rows.length>MAX_SUBSCRIPTION_IMPORT_ROWS) throw new HttpError(400,'Import between 1 and 250 subscription rows.');
  const departmentMap = new Map(departments.map(d=>[lower(d.name),d]));
  const employeeMap = new Map(employees.filter(e=>e.status==='Active').map(e=>[lower(e.employeeId),e]));
  const seen = new Set(existing.map(subscriptionImportKey));
  const prepared=[],results=[];
  for (const [i,r] of rows.entries()) {
    const result={row:Number.isSafeInteger(r?.row)&&r.row>=2?r.row:i+2,name:txt(r?.name).slice(0,200),status:'error',message:''};
    results.push(result);
    try {
      if (!r||typeof r!=='object'||Array.isArray(r)) throw new Error('Invalid row.');
      const dep=departmentMap.get(lower(r.department));
      if (!dep) throw new Error('Department must match an existing department.');
      const payment=lower(r.paymentRenewal);
      if (!['automatic','manual','automatic renewal','manual renewal','manual renewal / no auto-renewal'].includes(payment)) throw new Error('Payment renewal must be Automatic or Manual.');
      const data={
        name:txt(r.name),plan:txt(r.plan),accountEmail:txt(r.accountEmail),phoneNumber:txt(r.phoneNumber),
        department:dep.name,amount:txt(r.amount),currency:choice(r.currency,['INR','USD','EUR','GBP']),
        cycle:choice(r.cycle,['Monthly','Quarterly','Yearly','Lifetime','Custom']),billingMonths:txt(r.billingMonths),seats:txt(r.seats),
        purchaseDate:day(r.purchaseDate),renewalDate:day(r.renewalDate),status:choice(r.status,['Active','Cancelled','Expired']),
        autoRenew:payment.startsWith('automatic'),notes:txt(r.notes),
      };
      await validateSubscription(data, name=>name===dep.name);
      const codeText=txt(r.employeeCodes);
      const codes=[...new Set(codeText.split(/[;,]/).map(lower).filter(Boolean))];
      if (codes.length>1000) throw new Error('Maximum 1000 employees per subscription.');
      data.assignedEmployees=codes.map(code=>{
        const e=employeeMap.get(code);
        if(!e||String(e.department)!==String(dep._id)) throw new Error(`Employee ID ${code} is not active in ${dep.name}.`);
        return {employee:e._id,name:e.name,employeeCode:e.employeeId};
      });
      validateDocument(data);
      const key=subscriptionImportKey(data);
      if(seen.has(key)){result.status='skipped';result.message='Matching subscription already exists or is repeated in this file.';continue;}
      seen.add(key);
      result.status='ready'; result.message='Ready to import';
      prepared.push({data,result});
    } catch(error) { result.message=error.message || 'Invalid row'; }
  }
  return {prepared,results};
}
