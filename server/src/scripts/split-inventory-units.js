// Dry run by default. No credentials are printed or stored in the report.
import 'dotenv/config';
import mongoose from 'mongoose';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { activeEmployee, id, int, clean, real, key, planGroup } from '../services/inventoryUnitMigration.js';
export { planGroup } from '../services/inventoryUnitMigration.js';
const args = new Set(process.argv.slice(2));
function groupByItem(rows) {
  const map = new Map();
  for (const row of rows) { const k = id(row.item); if (!map.has(k)) map.set(k, []); map.get(k).push(row); }
  return map;
}
function addOwner(map, serial, owner) {
  if (!real(serial)) return;
  const k = key(serial);
  if (!map.has(k)) map.set(k, []);
  if (!map.get(k).includes(owner)) map.get(k).push(owner);
}
async function readPlan(db, session = undefined) {
  const opt = session ? { session } : {};
  // Sequential reads are intentional: MongoDB sessions cannot run parallel operations in one transaction.
  const allItems = await db.collection('items').find({}, opt).toArray();
  const groups = allItems.filter(i => typeof i.totalQuantity === 'number' && i.totalQuantity > 1);
  const ids = groups.map(i => i._id);
  const employees = await db.collection('assignments').find({ $or: [{ item: { $in: ids } }, { status: { $in: [...activeEmployee] } }] }, opt).toArray();
  const departments = await db.collection('departmentassignments').find({ $or: [{ item: { $in: ids } }, { status: 'Assigned' }] }, opt).toArray();
  const repairs = await db.collection('repairs').find({ item: { $in: ids } }, { ...opt, projection: { item: 1, status: 1, quantity: 1, assignment: 1, reportedAt: 1 } }).toArray();
  const tickets = await db.collection('tickets').find({ inventoryItem: { $in: ids } }, { ...opt, projection: { inventoryItem: 1 } }).toArray();
  const trash = await db.collection('trashes').find({ $or: [{ kind: 'Item', originalId: { $in: ids } }, { 'data.item': { $in: ids } }] }, { ...opt, projection: { originalId: 1, kind: 1, 'data.item': 1 } }).toArray();
  const em = groupByItem(employees);
  const dep = groupByItem(departments);
  const rep = groupByItem(repairs);
  const serialOwners = new Map(), itemSerialOwners = new Map();
  for (const a of employees) if (activeEmployee.has(a.status)) {
    addOwner(serialOwners, a.serialNumber, 'employee:' + id(a._id));
    for (const s of Array.isArray(a.serialNumbers) ? a.serialNumbers : []) addOwner(serialOwners, s, 'employee:' + id(a._id));
  }
  for (const a of departments) if (a.status === 'Assigned') addOwner(serialOwners, a.serialNumber, 'department:' + id(a._id));
  for (const i of allItems) addOwner(itemSerialOwners, i.serialNumber, id(i._id));
  const multiIds = employees.filter(a => activeEmployee.has(a.status) && a.quantity > 1 && ids.some(i => id(i) === id(a.item))).map(a=>a._id);
  const linkedMulti = new Set();
  if (multiIds.length) {
    // A ticket, transfer, repair or recycle-bin reference to a multi-unit issue
    // cannot safely be reassigned to one arbitrary physical asset.
    const multiSet = new Set(multiIds.map(id));
    const mark = v => { if (multiSet.has(id(v))) linkedMulti.add(id(v)); };
    const linkedTickets = await db.collection('tickets').find({$or:[{assignment:{$in:multiIds}},{'assignedItems.assignment':{$in:multiIds}}]}, {...opt, projection:{assignment:1,'assignedItems.assignment':1}}).toArray();
    for (const t of linkedTickets) { mark(t.assignment); for(const a of t.assignedItems || []) mark(a.assignment); }
    const linkedRepairs = await db.collection('repairs').find({assignment:{$in:multiIds}}, {...opt,projection:{assignment:1}}).toArray();
    for(const r of linkedRepairs) mark(r.assignment);
    const linkedTransfers = await db.collection('assignments').find({$or:[{'transferredFrom.assignment':{$in:multiIds}},{'returns.transfer.assignment':{$in:multiIds}}]}, {...opt,projection:{'transferredFrom.assignment':1,'returns.transfer.assignment':1}}).toArray();
    for(const a of linkedTransfers) { mark(a.transferredFrom?.assignment); for(const r of a.returns||[]) mark(r.transfer?.assignment); }
    const linkedTrash = await db.collection('trashes').find({$or:[{originalId:{$in:multiIds}},{'data._id':{$in:multiIds}}]}, {...opt,projection:{originalId:1,'data._id':1}}).toArray();
    for(const a of linkedTrash) { mark(a.originalId); mark(a.data?._id); }
  }
  const plans = groups.map(item => ({
    item,
    employeeRows: em.get(id(item._id)) || [],
    departmentRows: dep.get(id(item._id)) || [],
    repairRows: rep.get(id(item._id)) || [],
    ...planGroup(item, em.get(id(item._id)) || [], dep.get(id(item._id)) || [], {
      repairs: rep.get(id(item._id)) || [],
      tickets: tickets.filter(t => id(t.inventoryItem) === id(item._id)).length,
      trash: trash.filter(t => id(t.data?.item) === id(item._id) || (t.kind === 'Item' && id(t.originalId) === id(item._id))).length,
      serialOwners, itemSerialOwners, linkedMulti,
    }),
  }));
  // Check for conflicts between proposed units in different groups, including
  // open repairs whose serial is not in the active-assignment index.
  const proposed = new Map();
  for(const p of plans) for(const u of p.units) if(real(u.serial)) {
    const k=key(u.serial);
    if(!proposed.has(k)) proposed.set(k,new Set());
    proposed.get(k).add(p);
  }
  for(const set of proposed.values()) if(set.size>1) for(const p of set) p.reasons.push('Duplicate serial across proposed groups');
  const invalidQuantities = allItems.filter(i => !int(i.totalQuantity) || !int(i.assignedQuantity ?? 0) ||
    !int(i.outOfServiceQuantity ?? 0) || (i.assignedQuantity??0)+(i.outOfServiceQuantity??0)>i.totalQuantity).length;
  const holdings = new Map();
  const addHolding = (kind, holder, department, category, qty) => {
    const k = JSON.stringify([kind,id(holder),id(department),category||'']);
    holdings.set(k,(holdings.get(k)||0)+qty);
  };
  for(const a of employees) if(activeEmployee.has(a.status)) addHolding('employee',a.employee,a.department,a.category,a.quantity-(a.returnedQuantity??0));
  for(const a of departments) if(a.status==='Assigned') addHolding('department',a.department,a.department,a.category,a.quantity??1);
  const holderTotals = [...holdings.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
  const totals = allItems.reduce((sum, i) => ({
    quantity: sum.quantity + (i.totalQuantity ?? 0),
    assigned: sum.assigned + (i.assignedQuantity ?? 0),
    inRepair: sum.inRepair + (i.outOfServiceQuantity ?? 0),
  }), { quantity: 0, assigned: 0, inRepair: 0 });
  return { plans, totalRecords: allItems.length, invalidQuantities, totals, holderTotals };
}
const employeeDetail = a => ({
  assignmentId: id(a._id), status: a.status, quantity: a.quantity,
  returnedQuantity: a.returnedQuantity ?? 0, transferredQuantity: a.transferredQuantity ?? 0,
  serialNumber: a.serialNumber, serialNumbers: a.serialNumbers, issueDate: a.issueDate,
  transferredFrom: a.transferredFrom?.assignment,
  returns: (a.returns || []).map(r => ({
    returnId: id(r._id), quantity: r.quantity, condition: r.condition,
    returnDate: r.returnDate, transferAssignment: r.transfer?.assignment,
  })),
  additions: (a.additions || []).map(r => ({ quantity: r.quantity, date: r.date })),
});
const departmentDetail = a => ({
  assignmentId: id(a._id), status: a.status, quantity: a.quantity,
  serialNumber: a.serialNumber, issueDate: a.issueDate, closedAt: a.closedAt,
  transferredFrom: a.transferredFrom, transferredTo: a.transferredTo, repair: a.repair,
});
function report(result) {
  const rows = result.plans.map(p => ({
    itemId: id(p.item._id), name: p.item.name, quantity: p.item.totalQuantity,
    assigned: p.item.assignedQuantity ?? 0, inRepair: p.item.outOfServiceQuantity ?? 0,
    status: p.reasons.length ? 'REVIEW' : 'READY', reasons: p.reasons,
    units: p.reasons.length ? 0 : p.units.length,
    knownSerials: p.reasons.length ? 0 : p.units.filter(u => real(u.serial)).length,
    closedEmployeeRecords: p.closed.length,
    closedDepartmentRecords: p.closedDepartments.length,
    splitEmployeeRecords: p.multi.length,
    repairUnits: p.units.filter(u=>u.kind==='repair').length,
    hasPhoto: Boolean(p.item.image),
    ...(p.reasons.length ? {
      originalSerial: p.item.serialNumber,
      employeeAssignments: p.employeeRows.map(employeeDetail),
      departmentAssignments: p.departmentRows.map(departmentDetail),
      repairs: p.repairRows.map(r => ({
        repairId: id(r._id), status: r.status, quantity: r.quantity,
        assignmentId: r.assignment, reportedAt: r.reportedAt,
      })),
    } : {}),
  }));
  return { mode: 'MIGRATION_V3',
    totalRecords: result.totalRecords, totals: result.totals, groupedRecords: rows.length,
    readyUnits: rows.filter(r => r.status === 'READY').reduce((sum, r) => sum + r.quantity, 0),
    blockedUnits: rows.filter(r => r.status === 'REVIEW').reduce((sum, r) => sum + r.quantity, 0),
    ready: rows.filter(r => r.status === 'READY').length, blocked: rows.filter(r => r.status === 'REVIEW').length,
    invalidQuantities: result.invalidQuantities, rows };
}

const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const newId = () => new mongoose.Types.ObjectId();
function snapshot(item) {
  const { _id,name,category,subCategory,brand,model,specs,unitPrice,image,status }=item;
  return {_id,name,category,subCategory,brand,model,specs,unitPrice,image,status};
}
async function migrateOne(db,p,session) {
  const {item,units,closed,closedDepartments,multi}=p, opt={session}, now=new Date();
  if(units.length!==item.totalQuantity) throw Error('Unexpected unit count');
  const copies=units.map(u=>{
    const {_id,serialNumber,lowStockAlertedAt,...details}=item;
    const copy={...details,_id:newId(),totalQuantity:1,assignedQuantity:['employee','department','multi'].includes(u.kind)?1:0,
      outOfServiceQuantity:u.kind==='repair'?1:0,updatedAt:now};
    if(real(u.serial)) copy.serialNumber=clean(u.serial);
    return copy;
  });
  const multiMap=new Map(multi.map(a=>[id(a._id),a]));
  const mapped=units.map((u,i)=>({
    item:copies[i]._id,kind:u.kind,originalAssignment:u.kind==='repair'?u.assignment:u.ref??null,
    assignment:u.kind==='multi'?(u.keepOriginal?u.ref:newId()):u.kind==='available'?null:u.kind==='repair'?u.assignment:u.ref,
    ...(u.kind==='repair'?{repair:u.ref}:{})
  }));
  const archive=db.collection('inventory_unit_migrations');
  await archive.insertOne({_id:item._id,originalItem:item,migratedAt:now,units:mapped},opt);
  const assignmentBackups=db.collection('inventory_unit_assignment_backups');
  if(multi.length) await assignmentBackups.insertMany(multi.map(a=>({_id:a._id,originalItem:item._id,originalAssignment:a,migratedAt:now})),opt);
  const employeeOps=[],departmentOps=[],repairOps=[],activityOps=[];
  const snap=snapshot(item);
  const repairAssignments=new Map(units.flatMap((u,i)=>u.kind==='repair'?[[id(u.assignment),copies[i]._id]]:[]));
  for(const a of closed) {
    const target=repairAssignments.get(id(a._id));
    employeeOps.push({updateOne:{filter:{_id:a._id,item:item._id,status:a.status},update:{$set:{
      archivedItem:a.archivedItem??snap,...(target?{item:target}:{})
    }}}});
    if(target) activityOps.push({updateMany:{filter:{item:item._id,assignment:a._id},update:{$set:{item:target}}}});
  }
  // Closed department records keep their original group ID and historical snapshots.
  // In particular, missing serial numbers cannot identify which current unit was returned.
  for(const a of closedDepartments) departmentOps.push({updateOne:{filter:{_id:a._id,item:item._id,status:a.status},
    update:{$set:{archivedItem:a.archivedItem??snap}}}});
  for(const a of multi) if(a.returnedQuantity>0) {
    // Retain the original assignment ID for actual historical return events.
    // The full pre-split issue and additions are preserved in assignmentBackups.
    employeeOps.push({updateOne:{filter:{_id:a._id,item:item._id,status:a.status,quantity:a.quantity},
      update:{$set:{archivedItem:snap,quantity:a.returnedQuantity,status:'Returned',additions:[],updatedAt:now}}}});
  }
  for(let i=0;i<units.length;i++) {
    const u=units[i], target=copies[i]._id;
    if(u.kind==='available') continue;
    if(u.kind==='repair') {
      repairOps.push({updateOne:{filter:{_id:u.ref,item:item._id,quantity:1,status:{$in:['Damaged','In repair']}},
        update:{$set:{item:target}}}}); continue;
    }
    if(u.kind==='multi') {
      const a=multiMap.get(id(u.ref));
      const patch={item:target,quantity:1,returnedQuantity:0,transferredQuantity:0,status:'Assigned',
        serialNumber:'N/A',returns:[],additions:[],updatedAt:now};
      if(u.keepOriginal) employeeOps.push({updateOne:{filter:{_id:a._id,item:item._id,status:'Assigned',quantity:a.quantity},
        update:{$set:patch,$unset:{serialNumbers:1,archivedItem:1}}}});
      else {
        const {_id,serialNumbers,archivedItem,...original}=a;
        // Individual issue dates are unknown. Retain the original issue date as
        // the legacy issue reference, not a guessed per-physical-unit date.
        employeeOps.push({insertOne:{document:{...original,...patch,_id:mapped[i].assignment}}});
      }
      // Group-level historical activities remain unchanged, rather than attributing
      // the entire old quantity to whichever child happens to retain an ID.
      continue;
    }
    const ops=u.kind==='employee'?employeeOps:departmentOps;
    ops.push({updateOne:{filter:{_id:u.ref,item:item._id,status:'Assigned',quantity:1},
      update:{$set:{item:target}}}});
    if(u.kind==='employee') activityOps.push({updateMany:{filter:{item:item._id,assignment:u.ref},update:{$set:{item:target}}}});
  }
  // Delete and replace atomically inside this transaction; no intermediate state
  // is visible to the application. Old data remains in the migration archives.
  const deleted=await db.collection('items').deleteOne({_id:item._id,totalQuantity:item.totalQuantity},opt);
  if(deleted.deletedCount!==1) throw Error('Original item changed');
  await db.collection('items').insertMany(copies,{...opt,ordered:true});
  for(const [name,ops] of [['assignments',employeeOps],['departmentassignments',departmentOps],['repairs',repairOps]]) {
    if(!ops.length) continue;
    const result=await db.collection(name).bulkWrite(ops,{...opt,ordered:true});
    const expected=ops.filter(o=>o.updateOne).length;
    if(result.matchedCount!==expected || result.insertedCount!==ops.filter(o=>o.insertOne).length)
      throw Error('Linked '+name+' changed during migration');
  }
  if(activityOps.length) await db.collection('activities').bulkWrite(activityOps,{...opt,ordered:true});
  // Verify every newly created physical unit and its live assignment or repair link.
  const ids=copies.map(c=>c._id);
  const actual=await db.collection('items').find({_id:{$in:ids}},opt).toArray();
  if(actual.length!==copies.length || actual.some(a=>a.totalQuantity!==1)) throw Error('New item check failed');
  const ea=await db.collection('assignments').find({item:{$in:ids},status:{$in:[...activeEmployee]}},opt).toArray();
  const da=await db.collection('departmentassignments').find({item:{$in:ids},status:'Assigned'},opt).toArray();
  const rr=await db.collection('repairs').find({item:{$in:ids},status:{$in:['Damaged','In repair']}},opt).toArray();
  for(const a of actual) {
    const em=ea.filter(e=>id(e.item)===id(a._id)), dep=da.filter(e=>id(e.item)===id(a._id));
    const repairs=rr.filter(e=>id(e.item)===id(a._id));
    if(em.length+dep.length!==a.assignedQuantity || repairs.length!==a.outOfServiceQuantity ||
       [...em,...dep,...repairs].some(e=>e.quantity!==1) || em.some(e=>(e.returnedQuantity??0)!==0))
      throw Error('Per-unit assignment or repair check failed');
  }
}

async function main() {
  const apply=args.has('--apply');
  if([...args].some(a=>!['--apply','--confirm-backup-and-maintenance'].includes(a)))
    throw Error('Unknown command option');
  if(apply&&!args.has('--confirm-backup-and-maintenance')) throw Error('Apply requires verified backup, deployed photo guard and maintenance confirmation');
  if(!process.env.MONGODB_URI) throw Error('MONGODB_URI is missing. Run from server/.');
  await mongoose.connect(process.env.MONGODB_URI,{autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:10000});
  const db=mongoose.connection.db;
  const initial=await readPlan(db), result=report(initial);
  const reportPath='inventory-unit-migration-report-v3.json';
  if(apply) {
    if(!fs.existsSync(reportPath)) throw Error('Run and review the V3 preview first.');
    if(!same(JSON.parse(fs.readFileSync(reportPath,'utf8')),result))
      throw Error('Database differs from the saved preview. Run the preview again and review before apply.');
  } else fs.writeFileSync(reportPath,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({...result,rows:undefined},null,2));
  console.log('Detailed report: inventory-unit-migration-report-v3.json');
  if(!apply) return console.log('DRY RUN: no database records changed.');
  if(result.blocked||result.invalidQuantities) throw Error('Review required. No migration applied.');
  if(!result.groupedRecords) return console.log('No grouped inventory records found.');
  // Transactions are required. Run one group at a time, permitting safe restart
  // after a failure. Confirm that every group is ready before doing any writes.
  // Explicitly create the archive collections outside the transactions, for
  // deployments that do not allow implicit collection creation in a transaction.
  for(const name of ['inventory_unit_migrations','inventory_unit_assignment_backups']) {
    try { await db.createCollection(name); }
    catch(e) { if(e.code!==48) throw e; } // NamespaceExists
  }
  let done=0;
  for(const p of initial.plans) {
    const session=await mongoose.startSession();
    try {
      await session.withTransaction(async()=>{
        const current=await readPlan(db,session);
        if(!same(current.totals,initial.totals)||!same(current.holderTotals,initial.holderTotals)||
            current.invalidQuantities||current.plans.some(p=>p.reasons.length)) throw Error('Data changed or a group is blocked. Stop and review.');
        const target=current.plans.find(x=>id(x.item._id)===id(p.item._id));
        if(!target || !same(report({...current,plans:[target]}).rows,report({...initial,plans:[p]}).rows))
          throw Error('Group changed after preview. Stop and review.');
        await migrateOne(db,target,session);
        const after=await readPlan(db,session);
        if(after.plans.some(x=>id(x.item._id)===id(p.item._id)) ||
          after.totalRecords!==current.totalRecords-1+p.item.totalQuantity ||
          !same(after.totals,initial.totals)||!same(after.holderTotals,initial.holderTotals))
          throw Error('Inventory totals or holdings changed. Group transaction rolled back.');
      },{readConcern:{level:'snapshot'},writeConcern:{w:'majority'}});
      done++;
      console.log('Committed group '+done+'/'+initial.plans.length+' ('+p.item.name+')');
    } catch(err) {
      console.error('Migration stopped. Previously committed groups: '+done+'. Do not restore individual files or repeat until reviewing the new preview.');
      throw err;
    } finally {await session.endSession();}
  }
  const after=report(await readPlan(db));
  fs.writeFileSync('inventory-unit-migration-result-v3.json',JSON.stringify(after,null,2)+'\n');
  console.log(JSON.stringify({...after,rows:undefined},null,2));
  if(after.groupedRecords||!same(after.totals,result.totals)) throw Error('Final verification failed');
  console.log('Migration completed. No grouped inventory records remain.');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>mongoose.disconnect());
}
