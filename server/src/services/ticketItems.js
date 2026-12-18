// Validate every requested assigned unit against current holdings, not client-supplied names/serials.
import {HttpError} from '../utils/http.js';
// Preserve recorded serials for older employee assignments as well as newer single-unit rows.
export function assignedSerialLabel(asset) {
  return asset.serialNumber || (Array.isArray(asset.serialNumbers)?asset.serialNumbers.filter(v=>typeof v==='string'&&v.trim()).join(', '):'') || undefined;
}
export function resolveTicketSerial(body,rows) {
  // Linked tickets always use the authorised assignment snapshot, never a client override.
  if(['Repair','Replacement'].includes(body.type))return rows.length===1?rows[0].serialNumber:undefined;
  const value=body.serialNumber;
  if(value==null||value==='')return undefined;
  if(typeof value!=='string'||value.trim().length>200||/[\r\n]/.test(value))throw new HttpError(400,'Enter a serial number of up to 200 characters');
  return value.trim()||undefined;
}
export function resolveTicketItems(body,assets,employeeId) {
  const quantity=Number(body.quantity);
  if(!Number.isInteger(quantity)||quantity<1||quantity>100)throw new HttpError(400,'Enter a quantity from 1 to 100');
  const linked=['Repair','Replacement'].includes(body.type);
  if(!linked)return [];
  let inputs;
  if(body.assignedItems!==undefined){
    try{inputs=typeof body.assignedItems==='string'?JSON.parse(body.assignedItems):body.assignedItems;}catch{throw new HttpError(400,'Invalid assigned items');}
  }else inputs=body.assignment?[{assignment:body.assignment,assignmentKind:body.assignmentKind,quantity}]:[];
  if(!Array.isArray(inputs)||!inputs.length||inputs.length>100)throw new HttpError(400,'Select assigned items for repair or replacement');
  const seen=new Set();
  const rows=inputs.map(row=>{
    const id=row?.assignment,kind=row?.assignmentKind,n=Number(row?.quantity);
    const key=kind+':'+id;
    if(typeof id!=='string'||!['employee','department'].includes(kind)||seen.has(key)||!Number.isInteger(n)||n<1)throw new HttpError(400,'Select each assigned item once with a valid quantity');
    seen.add(key);
    const a=assets.find(x=>String(x._id)===id&&x.kind===kind&&String(x.employee||'')===String(employeeId||''));
    if(!a||n>Number(a.quantity))throw new HttpError(400,'An assigned item is unavailable or does not belong to this employee or department');
    return {assignment:a._id,assignmentKind:a.kind,itemName:a.itemName,category:a.category,serialNumber:assignedSerialLabel(a),quantity:n};
  });
  if(rows.reduce((n,r)=>n+r.quantity,0)!==quantity)throw new HttpError(400,'Quantity must match the total selected assigned units');
  return rows;
}
export function ticketItemSummary(rows) {
  const names=[...new Set(rows.map(r=>r.itemName))];
  return names.length>1?(names[0].slice(0,160)+' + '+(names.length-1)+' more item'+(names.length===2?'':'s')):names[0];
}
