import { HttpError } from '../utils/http.js';

const bad = message => { throw new HttpError(400,message); };
const dateValue = (value,label) => {
  if(value == null || value === '') bad(label+' is required');
  const day=value instanceof Date ? (Number.isFinite(value.getTime())?value.toISOString().slice(0,10):'') : String(value);
  const parsed=new Date(day+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==day) bad('Invalid '+label.toLowerCase());
  return parsed;
};
export async function validateSubscription(data, departmentExists) {
  for(const [key,label] of Object.entries({name:'Software / Tool',plan:'Membership plan',accountEmail:'Registered email',phoneNumber:'Phone number',department:'Department'})){
    if(typeof data[key]!=='string'||!data[key].trim()) bad(label+' is required');
    data[key]=data[key].trim();
  }
  if(data.notes == null) data.notes='';
  if(typeof data.notes!=='string'||data.notes.length>4000) bad('Notes must be text of up to 4000 characters');
  data.notes=data.notes.trim();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.accountEmail)) bad('Enter a valid registered email');
  const digits=data.phoneNumber.replace(/\D/g,'');
  if(!/^\+?[0-9 ()-]+$/.test(data.phoneNumber)||digits.length<7||digits.length>15||data.phoneNumber.length>32) bad('Enter a valid phone number (7–15 digits)');
  if(!await departmentExists(data.department)) bad('Select an existing department');
  if(!['INR','USD','EUR','GBP'].includes(data.currency)) bad('Currency is required');
  if(!['Monthly','Quarterly','Yearly','Lifetime','Custom'].includes(data.cycle)) bad('Billing cycle is required');
  if(!['Active','Cancelled','Expired'].includes(data.status)) bad('Status is required');
  if(typeof data.autoRenew!=='boolean') bad('Select automatic or manual payment renewal');
  if(!['number','string'].includes(typeof data.amount)||String(data.amount).trim()===''||!Number.isFinite(Number(data.amount))||Number(data.amount)<0) bad('Enter a valid amount');
  data.amount=Number(data.amount);
  if(!['number','string'].includes(typeof data.seats)||!Number.isSafeInteger(Number(data.seats))||Number(data.seats)<1) bad('Number of licenses must be a positive whole number');
  data.seats=Number(data.seats);
  if(data.cycle==='Custom'){
    if(!['number','string'].includes(typeof data.billingMonths)||!Number.isInteger(Number(data.billingMonths))||Number(data.billingMonths)<1||Number(data.billingMonths)>600) bad('Billing period must be 1–600 months');
    data.billingMonths=Number(data.billingMonths);
  }else data.billingMonths=null;
  data.purchaseDate=dateValue(data.purchaseDate,'Purchase date');
  if(data.cycle==='Lifetime'){
    if(data.autoRenew) bad('Lifetime subscriptions do not auto-renew');
    data.renewalDate=null;
  } else {
    data.renewalDate=dateValue(data.renewalDate,'Next renewal date');
    if(data.renewalDate<data.purchaseDate) bad('Renewal date cannot precede purchase date');
  }
  return data;
}
