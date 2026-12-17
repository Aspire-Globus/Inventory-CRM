import {Router} from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import Ticket,{REQUEST_TYPES,PRIORITIES} from '../models/Ticket.js';
import Category from '../models/Category.js';
import Item from '../models/Item.js';
import {departmentPhoto} from '../middleware/departmentUpload.js';
import {departmentAssets,allowedDepartments} from './scopedInventory.js';
import {canTicket,isTicketHandler,ticketScope,TICKET_STATUSES,TICKET_TRANSITIONS} from '../services/ticketAccess.js';
import {asyncHandler,HttpError,escapeRegex,pageParams,paged} from '../utils/http.js';
import {notify} from '../services/audit.js';
const router=Router();
const requireTicketPerm=perm=>(req,res,next)=>canTicket(req.user,perm)?next():next(new HttpError(403,'You do not have permission for this ticket action'));
router.use(requireTicketPerm('ticketsView'));
const text=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const scopedTicket=async(req,extra={})=>{
  if(!mongoose.isValidObjectId(req.params.id))throw new HttpError(404,'Ticket not found');
  const ticket=await Ticket.findOne({_id:req.params.id,...ticketScope(req.user)}).select(extra.attachment?'+attachment':'');
  if(!ticket)throw new HttpError(404,'Ticket not found');
  return ticket;
};
const alert=async(req,t,action,message)=>notify(req,{action,entity:'Ticket',entityId:t._id,entityName:t.code,message,meta:{link:'/tickets?open='+t._id,requesterId:String(t.createdBy),departmentId:String(t.department)}});
router.get('/options',asyncHandler(async(req,res)=>{
  const [departments,categories,items]=await Promise.all([allowedDepartments(req.user),Category.find().select('name').sort('name').lean(),Item.find({status:'Active'}).select('name category').sort('name').lean()]);
  // Catalog names only, no stock levels, pricing or other departments' assignments.
  res.json({departments,categories,items});
}));
router.get('/',asyncHandler(async(req,res)=>{
  const f={...ticketScope(req.user)};
  if(TICKET_STATUSES.includes(req.query.status))f.status=req.query.status;
  if(PRIORITIES.includes(req.query.priority))f.priority=req.query.priority;
  if(REQUEST_TYPES.includes(req.query.type))f.type=req.query.type;
  if(req.query.department&&mongoose.isValidObjectId(req.query.department))f.$and=[{department:req.query.department}];
  if(req.query.from||req.query.to){
    const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v));
    if(req.query.from&&!validDay(req.query.from)||req.query.to&&!validDay(req.query.to))throw new HttpError(400,'Invalid date filter');
    f.createdAt={};
    if(req.query.from)f.createdAt.$gte=new Date(req.query.from+'T00:00:00+05:30');
    if(req.query.to)f.createdAt.$lt=new Date(new Date(req.query.to+'T00:00:00+05:30').getTime()+86400000);
  }
  if(req.query.search){const q=new RegExp(escapeRegex(String(req.query.search).slice(0,100)),'i');f.$or=[{code:q},{itemName:q},{departmentName:q},{requesterName:q},{employeeName:q}]}
  const p=pageParams({...req.query,page:req.query.page||1});
  const [rows,total]=await Promise.all([Ticket.find(f).select('-history').sort({createdAt:-1}).skip(p.skip).limit(p.limit).lean(),Ticket.countDocuments(f)]);
  res.json(paged(rows,total,p));
}));
router.post('/',requireTicketPerm('ticketsRaise'),departmentPhoto,asyncHandler(async(req,res)=>{
  const b=req.body, type=b.type, priority=b.priority;
  if(!REQUEST_TYPES.includes(type)||!PRIORITIES.includes(priority))throw new HttpError(400,'Select a valid request type and priority');
  const {department,employees,assets}=await departmentAssets(req.user,b.department);
  const employee=b.employee?employees.find(e=>String(e._id)===b.employee):null;
  if(b.employee&&!employee)throw new HttpError(400,'Employee is not in this department');
  const existing=b.assignment?assets.find(a=>String(a._id)===b.assignment&&a.kind===b.assignmentKind):null;
  if(b.assignment&&!existing)throw new HttpError(400,'Select an assigned item in this department');
  if(['Repair','Replacement'].includes(type)&&!existing)throw new HttpError(400,'Select the item requiring repair or replacement');
  if(existing&&String(existing.employee||'')!==String(employee?._id||''))throw new HttpError(400,'Selected item does not belong to the selected employee or department');
  const itemName=existing?.itemName||text(b.itemName,200),description=text(b.description,3000),quantity=Number(b.quantity);
  if(!itemName||!description||!Number.isInteger(quantity)||quantity<1||quantity>100||(existing&&quantity>existing.quantity))throw new HttpError(400,'Enter an item, description and valid quantity');
  const t=await Ticket.create({code:'TKT-'+crypto.randomBytes(6).toString('hex').toUpperCase(),department:department._id,departmentName:department.name,createdBy:req.user._id,requesterName:req.user.name,employee:employee?._id,employeeName:employee?.name||'Department',assignment:existing?._id,assignmentKind:existing?.kind,serialNumber:existing?.serialNumber,category:existing?.category||text(b.category,200),type,priority,itemName,description,quantity,attachment:req.file?.buffer,attachmentType:req.file?.mimetype,history:[{actor:req.user.name,action:'Raised'}]});
  await alert(req,t,'ticket_created',t.code+' — '+department.name+' requested '+itemName);
  res.status(201).json({_id:t._id,code:t.code,status:t.status});
}));
router.get('/:id',asyncHandler(async(req,res)=>res.json(await scopedTicket(req))));
router.get('/:id/attachment',asyncHandler(async(req,res)=>{
  const t=await scopedTicket(req,{attachment:true});if(!t.attachment)throw new HttpError(404,'No attachment');
  res.set({'Content-Type':t.attachmentType,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'attachment; filename="ticket-photo.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[t.attachmentType]||'bin')+'"'});
  res.send(t.attachment);
}));
router.patch('/:id/status',asyncHandler(async(req,res)=>{
  if(!isTicketHandler(req.user))throw new HttpError(403,'Only IT ticket handlers and administrators can change status');
  const t=await scopedTicket(req);const status=req.body.status,note=text(req.body.note,2000);
  if(!TICKET_TRANSITIONS[t.status]?.includes(status)||!note)throw new HttpError(400,'Choose a valid next status and add an update note');
  const updated=await Ticket.findOneAndUpdate({_id:t._id,status:t.status},{$set:{status},$push:{history:{actor:req.user.name,action:status,note,at:new Date()}}},{new:true,runValidators:true});
  if(!updated)throw new HttpError(409,'Ticket changed. Reload and try again.');
  await alert(req,updated,'ticket_updated',updated.code+' — '+status);
  res.json(updated);
}));
router.post('/:id/comments',requireTicketPerm('ticketsComment'),asyncHandler(async(req,res)=>{
  const t=await scopedTicket(req),note=text(req.body.note,2000);
  if(!note)throw new HttpError(400,'Enter a comment');
  await Ticket.updateOne({_id:t._id},{$push:{history:{actor:req.user.name,action:'Comment',note,at:new Date()}}});
  await alert(req,t,'ticket_comment',t.code+' — new comment from '+req.user.name);
  res.json({ok:true});
}));
export default router;
