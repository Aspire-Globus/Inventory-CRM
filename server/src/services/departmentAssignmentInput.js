import { HttpError } from '../utils/http.js';
import { normalizeSerial } from './serials.js';
export const MAX_ASSIGNMENT_BATCH=100;
export function assignmentBatch(body) {
  const quantity=Number(body.quantity??1);
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>MAX_ASSIGNMENT_BATCH)
    throw new HttpError(400,'Quantity must be a whole number from 1 to 100');
  let serials=body.serialNumbers;
  if(typeof serials==='string') {
    try {serials=JSON.parse(serials);}catch{throw new HttpError(400,'Invalid serial numbers');}
  }
  if(serials==null&&quantity===1) serials=[body.serialNumber];
  if(!Array.isArray(serials)||serials.length!==quantity)
    throw new HttpError(400,'Enter one serial number (or N/A) for each unit');
  const normalized=serials.map(normalizeSerial);
  const real=normalized.filter(v=>v!=='N/A').map(v=>v.toLowerCase());
  if(new Set(real).size!==real.length) throw new HttpError(400,'Real serial numbers must be unique within this assignment');
  return {quantity,serials:normalized};
}
export function assignedName(value,fallback='') {
  if(value==null) return fallback;
  if(typeof value!=='string'||!value.trim()||value.trim().length>200)
    throw new HttpError(400,'Assigned item name is required (maximum 200 characters)');
  return value.trim();
}
