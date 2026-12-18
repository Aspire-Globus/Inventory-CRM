import { Router } from 'express';
import Subscription from '../models/Subscription.js';
import Department from '../models/Department.js';
import Employee from '../models/Employee.js';
import { resolveSubscriptionEmployees } from '../services/subscriptionEmployees.js';
import { prepareSubscriptionImport, MAX_SUBSCRIPTION_IMPORT_ROWS } from '../services/subscriptionImport.js';
import { validateSubscription } from '../services/subscriptionForm.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import {departmentScope} from '../services/ticketAccess.js';
import {subscriptionScope} from '../services/subscriptionAccess.js';
import { requireAdmin } from '../middleware/auth.js';
import { safeTrash } from '../services/safeTrash.js';
import { notify } from '../services/audit.js';
const router = Router();
// Only explicitly authorized users can read; all mutations remain admin-only.
router.use((req,res,next)=>req.method==='GET'?next():requireAdmin(req,res,next));
const fields = ['name','plan','accountEmail','phoneNumber','department','amount','currency','cycle','billingMonths','seats','purchaseDate','renewalDate','status','autoRenew','notes'];
function body(req) {
  const data = Object.fromEntries(fields.filter(k => Object.hasOwn(req.body || {}, k)).map(k => [k, req.body[k]]));
  for (const k of ['purchaseDate','renewalDate']) if (data[k] === '') data[k] = null;
  if ('amount' in data && (data.amount === '' || data.amount === null)) throw new HttpError(400, 'Amount is required');
  return data;
}
async function validateAndResolveDepartment(data) {
  let department;
  await validateSubscription(data, async name => {
    department = await Department.findOne({name}).select('_id').lean();
    return Boolean(department);
  });
  return department._id;
}
const findEmployees = (ids, departmentId) => Employee.find({
  _id: {$in: ids}, department: departmentId, status: 'Active',
}).select('_id name employeeId').lean();
router.get('/', asyncHandler(async (req,res) => {
  res.set('Cache-Control','private, no-store');
  const departments=req.user.role==='Department User'?await Department.find({_id:{$in:departmentScope(req.user)}}).select('name').lean():[];
  const filter=subscriptionScope(req.user,departments.map(d=>d.name));
  res.json(await Subscription.find(filter).sort({name:1,createdAt:-1}).lean());
}));
router.post('/import', asyncHandler(async (req,res) => {
  const {rows,dryRun}=req.body||{};
  if(typeof dryRun!=='boolean'||!Array.isArray(rows)||!rows.length||rows.length>MAX_SUBSCRIPTION_IMPORT_ROWS)
    throw new HttpError(400,'Send 1–250 rows with a preview or import flag.');
  const [departments,employees,existing]=await Promise.all([
    Department.find().select('_id name').lean(),
    Employee.find({status:'Active'}).select('_id name employeeId department status').lean(),
    Subscription.find().select('name plan accountEmail department purchaseDate').lean(),
  ]);
  const {prepared,results}=await prepareSubscriptionImport({rows,dryRun},{
    departments,employees,existing,validateDocument:data=>{
      const error=new Subscription(data).validateSync();
      if(error) throw error;
    },
  });
  const blocked=results.some(r=>r.status==='error');
  let created=0;
  if(!dryRun&&!blocked){
    for(const {data,result} of prepared){
      try{
        await Subscription.create(data);
        result.status='created';result.message='Imported';created++;
      }catch(error){
        result.status='error';result.message=error.name==='ValidationError'?error.message:'Could not save this row. Check the subscription list before retrying.';
      }
    }
    if(created) await notify(req,{action:'created',entity:'Subscription',entityName:'CSV import',message:`${req.user.name} imported ${created} subscription(s) from CSV`});
  }
  res.json({created,blocked,ready:results.filter(r=>r.status==='ready').length,failed:results.filter(r=>r.status==='error').length,skipped:results.filter(r=>r.status==='skipped').length,results});
}));
router.post('/', asyncHandler(async (req,res) => {
  const data=body(req);
  const departmentId = await validateAndResolveDepartment(data);
  data.assignedEmployees = await resolveSubscriptionEmployees({
    ids: Object.hasOwn(req.body || {}, 'employeeIds') ? req.body.employeeIds : [],
    departmentId, findEmployees,
  });
  const doc = await Subscription.create(data);
  await notify(req,{action:'created',entity:'Subscription',entityId:doc._id,entityName:doc.name,message:`${req.user.name} added subscription ${doc.name}`});
  res.status(201).json(doc);
}));
router.put('/:id', asyncHandler(async (req,res) => {
  const doc = await Subscription.findById(req.params.id);
  if (!doc) throw new HttpError(404,'Subscription not found');
  const data={...doc.toObject(),...body(req)};
  const departmentId = await validateAndResolveDepartment(data);
  const sameDepartment = data.department === doc.department;
  if (Object.hasOwn(req.body || {}, 'employeeIds')) {
    data.assignedEmployees = await resolveSubscriptionEmployees({
      ids: req.body.employeeIds, departmentId, findEmployees,
      previous: sameDepartment ? doc.toObject().assignedEmployees : [],
    });
  } else if (!sameDepartment) data.assignedEmployees = [];
  doc.set(Object.fromEntries([...fields,'assignedEmployees'].map(k=>[k,data[k]])));
  await doc.save();
  await notify(req,{action:'updated',entity:'Subscription',entityId:doc._id,entityName:doc.name,message:`${req.user.name} updated subscription ${doc.name}`});
  res.json(doc);
}));
router.delete('/:id', requireAdmin, asyncHandler(async (req,res) => { await safeTrash(req,Subscription,'Subscription'); res.json({ok:true}); }));
export default router;
