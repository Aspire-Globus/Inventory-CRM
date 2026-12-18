import mongoose from 'mongoose';
import { TICKET_STATUSES } from '../services/ticketAccess.js';
import {REQUEST_TYPES} from '../services/stockTickets.js';
export {REQUEST_TYPES};
export const PRIORITIES=['Low','Normal','High','Urgent'];
const oid=mongoose.Schema.Types.ObjectId;
const schema=new mongoose.Schema({
  code:{type:String,required:true,unique:true},
  requestKind:{type:String,enum:['department','stock'],default:'department'},
  inventoryItem:{type:oid,ref:'Item'}, availableAtRequest:Number,totalAtRequest:Number,
  department:{type:oid,ref:'Department',required:function(){return this.requestKind!=='stock';}}, departmentName:{type:String,required:true},
  createdBy:{type:oid,ref:'User',required:true}, requesterName:String, requesterRole:{type:String,enum:['Admin','Staff','Manager','Department User']},
  employee:{type:oid,ref:'Employee'}, employeeName:String,
  assignment:{type:oid}, assignmentKind:{type:String,enum:['employee','department']},
  assignedItems:{type:[{_id:false,assignment:{type:oid,required:true},assignmentKind:{type:String,enum:['employee','department'],required:true},itemName:{type:String,required:true},category:String,serialNumber:String,quantity:{type:Number,min:1,max:100,required:true}}],default:undefined},
  serialNumber:String, category:String, categoryRequested:Boolean, type:{type:String,enum:REQUEST_TYPES,required:true},
  itemName:{type:String,required:true,maxlength:200}, quantity:{type:Number,min:1,max:100,required:true},
  priority:{type:String,enum:PRIORITIES,default:'Normal'},
  description:{type:String,required:true,maxlength:3000},
  status:{type:String,enum:TICKET_STATUSES,default:'Open'},
  attachment:{type:Buffer,select:false}, attachmentType:String,
  history:[{_id:false, actor:String, action:String, note:{type:String,maxlength:2000}, at:{type:Date,default:Date.now}}],
},{timestamps:true});
schema.index({department:1,status:1,createdAt:-1});
schema.index({createdBy:1,createdAt:-1});
schema.index({requesterRole:1,status:1,createdAt:-1});
export default mongoose.model('Ticket',schema);
