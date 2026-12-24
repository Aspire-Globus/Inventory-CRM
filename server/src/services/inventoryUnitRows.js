// Inventory list projection only. Never use a synthetic row ID for a database mutation.
const id = x => String(x?._id ?? x ?? '');
const qty = x => Number.isSafeInteger(Number(x)) && Number(x) >= 0 ? Number(x) : null;
const serial = x => typeof x === 'string' ? x.trim() : '';
const real = s => s && !['NA','N/A','—','-'].includes(s.toUpperCase());
const byItem = rows => {
  const map = new Map();
  for (const a of rows) {
    const k=id(a.item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(a);
  }
  return map;
};
// A partial return on a grouped assignment does not identify which serial came back.
function heldSerials(a, count, department) {
  if (!department && Number(a.returnedQuantity || 0) > 0) return Array(count).fill('');
  const list = Array.isArray(a.serialNumbers) ? a.serialNumbers.map(serial) : [];
  if (list.length && list.length <= count) return Array.from({length:count},(_,i)=>list[i]||'');
  if (list.length) return Array(count).fill('');
  return Array.from({length:count}, (_,i)=>i===0 ? serial(a.serialNumber) : '');
}
export function inventoryUnitRows(items, employeeAssignments=[], departmentAssignments=[], repairs=[]) {
  const em=byItem(employeeAssignments), de=byItem(departmentAssignments), re=byItem(repairs);
  const rows=[];
  for (const item of items) {
    const sourceItemId=id(item);
    const total=qty(item.totalQuantity), assigned=qty(item.assignedQuantity), damaged=qty(item.outOfServiceQuantity ?? 0);
    const available=qty(item.availableQuantity);
    const groups=[
      ...(em.get(sourceItemId)||[]).map(a=>({a,kind:'employee',count:qty(Number(a.quantity)-Number(a.returnedQuantity||0))})),
      ...(de.get(sourceItemId)||[]).map(a=>({a,kind:'department',count:qty(a.quantity)})),
    ];
    const damageGroups=(re.get(sourceItemId)||[]).map(a=>({a,count:qty(a.quantity)}));
    const countHeld=groups.reduce((n,g)=>n+(g.count||0),0);
    const countDamaged=damageGroups.reduce((n,g)=>n+(g.count||0),0);
    const mismatch=[total,assigned,damaged,available].some(v=>v===null)||groups.some(g=>g.count===null)||damageGroups.some(g=>g.count===null)||assigned+damaged+available!==total||countHeld!==assigned||countDamaged!==damaged;
    // Preserve actual counters rather than inventing units when legacy data disagree.
    if (mismatch || total===0 || total>10000) {
      rows.push({...item,sourceItemId,legacyGrouped:total>1||mismatch,needsReview:mismatch||total>10000,holderName:'',holderCode:'',departmentName:'',assetState:mismatch||total>10000?'Needs review':'Unavailable'});
      continue;
    }
    const add=(key,state,details={})=>{
      const stored=total===1?serial(item.serialNumber):'';
      rows.push({...item,...details,_id:total===1?sourceItemId:sourceItemId+':'+key,sourceItemId,legacyGrouped:total>1,needsReview:false,
        totalQuantity:1,assignedQuantity:state==='Assigned'?1:0,availableQuantity:state==='Available'?1:0,outOfServiceQuantity:state==='In repair'?1:0,
        holderName:details.holderName||'',holderCode:details.holderCode||'',departmentName:details.departmentName||'',
        serialNumber:real(stored)?stored:real(serial(details.serialNumber))?serial(details.serialNumber):'N/A',assetState:state});
    };
    for(const {a,kind,count} of groups) {
      const serials=heldSerials(a,count,kind==='department');
      for(let i=0;i<count;i++) add(kind+':'+id(a)+':'+i,'Assigned',{
        holderName:kind==='employee'?a.employeeName||'':'Department', holderCode:kind==='employee'?a.employeeCode||'':'',
        departmentName:a.departmentName||'',serialNumber:serials[i],issueDate:a.issueDate,
      });
    }
    for(const {a,count} of damageGroups) for(let i=0;i<count;i++) add('repair:'+id(a)+':'+i,'In repair',{holderName:a.employeeName||'',holderCode:a.employeeCode||'',departmentName:a.departmentName||''});
    for(let i=0;i<available;i++) add('available:'+i,'Available');
  }
  // Duplicate reported serials are visible, not silently treated as distinct verified assets.
  const serialCounts=new Map();
  for(const r of rows) if(real(r.serialNumber)) {const k=r.serialNumber.toLowerCase();serialCounts.set(k,(serialCounts.get(k)||0)+1);}
  return rows.map(r=>({...r,serialConflict:real(r.serialNumber)&&serialCounts.get(r.serialNumber.toLowerCase())>1}));
}
