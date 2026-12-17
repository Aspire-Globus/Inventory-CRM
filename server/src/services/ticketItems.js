// Validate every requested assigned unit against current holdings, not client-supplied names/serials.
import {HttpError} from '../utils/http.js';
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
    return {assignment:a._id,assignmentKind:a.kind,itemName:a.itemName,category:a.category,serialNumber:a.serialNumber,quantity:n};
  });
  if(rows.reduce((n,r)=>n+r.quantity,0)!==quantity)throw new HttpError(400,'Quantity must match the total selected assigned units');
  return rows;
}
export function ticketItemSummary(rows) {
  const names=[...new Set(rows.map(r=>r.itemName))];
  return names.length>1?(names[0].slice(0,160)+' + '+(names.length-1)+' more item'+(names.length===2?'':'s')):names[0];
}
