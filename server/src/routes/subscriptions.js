import { Router } from 'express';
import Subscription from '../models/Subscription.js';
import Department from '../models/Department.js';
import { validateSubscription } from '../services/subscriptionForm.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { requireAdmin } from '../middleware/auth.js';
import { safeTrash } from '../services/safeTrash.js';
import { notify } from '../services/audit.js';
const router = Router();
router.use(requireAdmin);
const fields = ['name','plan','accountEmail','phoneNumber','department','amount','currency','cycle','billingMonths','seats','purchaseDate','renewalDate','status','autoRenew','notes'];
function body(req) {
  const data = Object.fromEntries(fields.filter(k => Object.hasOwn(req.body || {}, k)).map(k => [k, req.body[k]]));
  for (const k of ['purchaseDate','renewalDate']) if (data[k] === '') data[k] = null;
  if ('amount' in data && (data.amount === '' || data.amount === null)) throw new HttpError(400, 'Amount is required');
  return data;
}
router.get('/', asyncHandler(async (req,res) => res.json(await Subscription.find().sort({name:1,createdAt:-1}).lean())));
router.post('/', asyncHandler(async (req,res) => {
  const data=body(req);
  await validateSubscription(data, name=>Department.exists({name}));
  const doc = await Subscription.create(data);
  await notify(req,{action:'created',entity:'Subscription',entityId:doc._id,entityName:doc.name,message:`${req.user.name} added subscription ${doc.name}`});
  res.status(201).json(doc);
}));
router.put('/:id', asyncHandler(async (req,res) => {
  const doc = await Subscription.findById(req.params.id);
  if (!doc) throw new HttpError(404,'Subscription not found');
  const data={...doc.toObject(),...body(req)};
  await validateSubscription(data, name=>Department.exists({name}));
  doc.set(Object.fromEntries(fields.map(k=>[k,data[k]]))); await doc.save();
  await notify(req,{action:'updated',entity:'Subscription',entityId:doc._id,entityName:doc.name,message:`${req.user.name} updated subscription ${doc.name}`});
  res.json(doc);
}));
router.delete('/:id', requireAdmin, asyncHandler(async (req,res) => { await safeTrash(req,Subscription,'Subscription'); res.json({ok:true}); }));
export default router;
