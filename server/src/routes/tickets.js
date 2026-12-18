import {isStockRequester,requestTypesFor,stockCatalogItem,stockTicketFields,validateStockCategory} from '../services/stockTickets.js';
import {resolveTicketItems,resolveTicketSerial,ticketItemSummary} from '../services/ticketItems.js';
import {Router} from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import Ticket,{REQUEST_TYPES,PRIORITIES} from '../models/Ticket.js';
import User from '../models/User.js';
import {ticketInboxKeys,ticketInboxSource,ticketInboxFilters,ticketInboxSourceForTicket,summarizeInboxUnread} from '../services/ticketSources.js';
import Notification from '../models/Notification.js';
import { unreadTicketAlerts, ticketReadFilter, summarizeTicketTabs } from '../services/ticketReadState.js';
import Category from '../models/Category.js';
import Item from '../models/Item.js';
import {departmentPhoto} from '../middleware/departmentUpload.js';
import {departmentAssets,allowedDepartments} from './scopedInventory.js';
import {canTicket,canManageTicket,ticketScope,TICKET_STATUSES,TICKET_TRANSITIONS} from '../services/ticketAccess.js';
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
const alert=async(req,t,action,message)=>notify(req,{action,entity:'Ticket',entityId:t._id,entityName:t.code,message,meta:{link:'/tickets?open='+t._id,requesterId:String(t.createdBy),requestKind:t.requestKind||'department',...(t.department?{departmentId:String(t.department)}:{})}});
router.get('/options',asyncHandler(async(req,res)=>{
  const staff=isStockRequester(req.user);
  const [departments,categories,items]=await Promise.all([allowedDepartments(req.user),Category.find().select('name').sort('name').lean(),Item.find({status:'Active'}).select(staff?'name category subCategory model totalQuantity assignedQuantity outOfServiceQuantity':'name category').sort('name').lean()]);
  // Stock values are returned only to Staff, who already have inventory visibility.
  // Manager catalog remains names only; no prices or assignment data.
  res.json({departments,categories,items:staff?items.map(stockCatalogItem):items});
}));
router.get('/',asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const f={...ticketScope(req.user)};
  const source=ticketInboxSource(req.user,req.query.source);
  const sourceKeys=ticketInboxKeys(req.user);
  // Admin and IT Admin inbox tabs use server-side filters. Keep authorization
  // separate from search, department, and status filters.
  const legacyUsers=req.user.role==='Admin'?await User.find({role:{$in:['Staff','Manager','Department User']}}).select('_id role').lean():[];
  const groups=source?ticketInboxFilters(req.user,legacyUsers):null;
  if(source)f.$and=[groups[source]];
  if(PRIORITIES.includes(req.query.priority))f.priority=req.query.priority;
  if(REQUEST_TYPES.includes(req.query.type))f.type=req.query.type;
  if(req.query.department==='stock')f.requestKind='stock';
  else if(req.query.department&&mongoose.isValidObjectId(req.query.department))(f.$and??=[]).push({department:req.query.department});
  if(req.query.from||req.query.to){
    const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v));
    if(req.query.from&&!validDay(req.query.from)||req.query.to&&!validDay(req.query.to))throw new HttpError(400,'Invalid date filter');
    f.createdAt={};
    if(req.query.from)f.createdAt.$gte=new Date(req.query.from+'T00:00:00+05:30');
    if(req.query.to)f.createdAt.$lt=new Date(new Date(req.query.to+'T00:00:00+05:30').getTime()+86400000);
  }
  if(req.query.search){const q=new RegExp(escapeRegex(String(req.query.search).slice(0,100)),'i');f.$or=[{code:q},{itemName:q},{departmentName:q},{requesterName:q},{employeeName:q},{serialNumber:q},{'assignedItems.itemName':q},{'assignedItems.serialNumber':q}]}
  const p=pageParams({...req.query,page:req.query.page||1});
  // Tab counts respect all filters except the selected status, and all existing authorization.
  const selected=TICKET_STATUSES.includes(req.query.status)?{...f,status:req.query.status}:f;
  const [rows,totals,unreadGroups]=await Promise.all([
    Ticket.find(selected).select('-history').sort({createdAt:-1}).skip(p.skip).limit(p.limit).lean(),
    Promise.all(TICKET_STATUSES.map(status=>Ticket.countDocuments({...f,status}))),
    canTicket(req.user,'ticketsNotifications')?Notification.aggregate([
      {$match:unreadTicketAlerts(req.user)},{$group:{_id:'$entityId',count:{$sum:1}}},{$match:{_id:{$ne:null}}},
    ]):[],
  ]);
  // Only match notifications to tickets within current authorization and filters.
  const visibleUnread=unreadGroups.length?await Ticket.find({$and:[f,{_id:{$in:unreadGroups.map(r=>r._id)}}]}).select('_id status').lean():[];
  const {counts,unread,unreadByTicket}=summarizeTicketTabs(totals,unreadGroups,visibleUnread);
  const total=TICKET_STATUSES.includes(req.query.status)?counts[req.query.status]:counts.all;
  let summary={};
  if(source){
    const [sourceTotals,unreadTickets]=await Promise.all([
      Promise.all(sourceKeys.map(s=>Ticket.countDocuments(groups[s]))),
      unreadGroups.length?Ticket.find({$and:[ticketScope(req.user),{_id:{$in:unreadGroups.map(r=>r._id)}}]}).select('_id requesterRole requestKind createdBy').lean():[],
    ]);
    summary={source,sourceCounts:Object.fromEntries(sourceKeys.map((s,i)=>[s,sourceTotals[i]])),sourceUnread:summarizeInboxUnread(req.user,unreadGroups,unreadTickets,legacyUsers)};
  }
  res.json({...paged(rows.map(r=>({...r,unreadCount:unreadByTicket[String(r._id)]||0})),total,p),statusCounts:counts,statusUnread:unread,...summary});
}));
router.post('/',requireTicketPerm('ticketsRaise'),departmentPhoto,asyncHandler(async(req,res)=>{
  const b=req.body, type=b.type, priority=b.priority;
  if(!requestTypesFor(req.user).includes(type)||!PRIORITIES.includes(priority))throw new HttpError(400,'Select a valid request type and priority');
  if(isStockRequester(req.user)){
    if(type==='Low stock'&&!mongoose.isValidObjectId(b.itemId))throw new HttpError(400,'Select an inventory item');
    const item=type==='Low stock'?await Item.findOne({_id:b.itemId,status:'Active'}).select('name category status totalQuantity assignedQuantity outOfServiceQuantity').lean():null;
    const fields=stockTicketFields(b,item);
    if(type==='New inventory')validateStockCategory(fields,await Category.exists({name:fields.category}));
    const t=await Ticket.create({...fields,code:'TKT-'+crypto.randomBytes(6).toString('hex').toUpperCase(),createdBy:req.user._id,requesterName:req.user.name,requesterRole:req.user.role,priority,attachment:req.file?.buffer,attachmentType:req.file?.mimetype,history:[{actor:req.user.name,action:'Raised'}]});
    await alert(req,t,'ticket_created',t.code+' — '+req.user.name+' requested '+fields.itemName+' × '+fields.quantity+' ('+type+')');
    return res.status(201).json({_id:t._id,code:t.code,status:t.status});
  }
  const {department,employees,assets}=await departmentAssets(req.user,b.department);
  const employee=b.employee?employees.find(e=>String(e._id)===b.employee):null;
  if(b.employee&&!employee)throw new HttpError(400,'Employee is not in this department');
  const assignedItems=resolveTicketItems(b,assets,employee?._id);
  const first=assignedItems[0];
  const itemName=first?ticketItemSummary(assignedItems):text(b.itemName,200);
  const description=text(b.description,3000),quantity=Number(b.quantity);
  if(!itemName||!description)throw new HttpError(400,'Enter an item and description');
  const t=await Ticket.create({code:'TKT-'+crypto.randomBytes(6).toString('hex').toUpperCase(),department:department._id,departmentName:department.name,createdBy:req.user._id,requesterName:req.user.name,requesterRole:req.user.role,employee:employee?._id,employeeName:employee?.name||'Department',assignment:assignedItems.length===1?first.assignment:undefined,assignmentKind:assignedItems.length===1?first.assignmentKind:undefined,serialNumber:resolveTicketSerial(b,assignedItems),assignedItems:assignedItems.length?assignedItems:undefined,category:first?.category||text(b.category,200),type,priority,itemName,description,quantity,attachment:req.file?.buffer,attachmentType:req.file?.mimetype,history:[{actor:req.user.name,action:'Raised'}]});
  await alert(req,t,'ticket_created',t.code+' — '+department.name+' requested '+itemName);
  res.status(201).json({_id:t._id,code:t.code,status:t.status});
}));
router.get('/:id',asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const readThrough=new Date();
  const ticket=await scopedTicket(req);
  let source;
  if(ticketInboxKeys(req.user).length){
    const role=req.user.role==='Admin'?(ticket.requesterRole|| (ticket.requestKind==='stock'?'Staff':(await User.findById(ticket.createdBy).select('role').lean())?.role)):undefined;
    source=ticketInboxSourceForTicket(req.user,ticket,role);
  }
  res.json({...ticket.toObject(),source,notificationReadThrough:readThrough.toISOString()});
}));
// Mark only notifications for this viewed ticket and this account. The cutoff
// comes from the detail response so a newer update arriving later stays unread.
router.post('/:id/read',asyncHandler(async(req,res)=>{
  const ticket=await scopedTicket(req);
  const value=req.body?.readThrough;
  if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))throw new HttpError(400,'Invalid ticket view timestamp');
  const through=new Date(Math.min(Date.parse(value),Date.now()));
  if(canTicket(req.user,'ticketsNotifications'))await Notification.updateMany(ticketReadFilter(req.user,ticket._id,through),{$addToSet:{readBy:req.user._id}});
  res.json({ok:true});
}));
router.get('/:id/attachment',asyncHandler(async(req,res)=>{
  const t=await scopedTicket(req,{attachment:true});if(!t.attachment)throw new HttpError(404,'No attachment');
  res.set({'Content-Type':t.attachmentType,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'attachment; filename="ticket-photo.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[t.attachmentType]||'bin')+'"'});
  res.send(t.attachment);
}));
router.patch('/:id/status',asyncHandler(async(req,res)=>{
  const t=await scopedTicket(req);
  if(!canManageTicket(req.user,t))throw new HttpError(403,t.requestKind==='stock'?'Only administrators can change stock request status':req.user.role==='Staff'&&String(t.createdBy)===String(req.user._id)?'You cannot approve or change the status of your own request':'Only IT ticket handlers and administrators can change status');
  const status=req.body.status,note=text(req.body.note,2000);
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
