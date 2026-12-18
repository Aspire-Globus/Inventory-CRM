import {Router} from 'express';
import Department from '../models/Department.js';
import Employee from '../models/Employee.js';
import Assignment from '../models/Assignment.js';
import DepartmentAssignment from '../models/DepartmentAssignment.js';
import {isScoped,departmentScope,canViewDepartment} from '../services/ticketAccess.js';
import {asyncHandler,HttpError} from '../utils/http.js';
import mongoose from 'mongoose';
import {assignedSerialLabel} from '../services/ticketItems.js';
const router=Router();
export async function allowedDepartments(user) {
  return Department.find(isScoped(user)?{_id:{$in:departmentScope(user)}}:{}).select('name').sort('name').lean();
}
export async function departmentAssets(user,id) {
  if (!mongoose.isValidObjectId(id)||!canViewDepartment(user,id)) throw new HttpError(403,'Department access denied');
  const dept=await Department.findById(id).select('name').lean();
  if(!dept) throw new HttpError(404,'Department not found');
  const employees=await Employee.find({department:id}).select('name employeeId status').sort('name').lean();
  // Use current CRM department membership, not stale historical assignment department snapshots.
  const [ea,da]=await Promise.all([
    Assignment.find({employee:{$in:employees.map(e=>e._id)},status:{$in:['Assigned','Partially Returned']}}).select('itemName category employee employeeName employeeCode serialNumber serialNumbers quantity returnedQuantity issueDate').lean(),
    DepartmentAssignment.find({department:id,status:'Assigned'}).select('itemName assignedItemName category serialNumber quantity issueDate location').lean()
  ]);
  const names=new Map(employees.map(e=>[String(e._id),e.name]));
  return {department:dept, employees, assets:[
    ...ea.filter(a=>a.quantity>a.returnedQuantity).map(a=>({...a,employeeName:names.get(String(a.employee)),serialNumber:assignedSerialLabel(a),quantity:a.quantity-a.returnedQuantity,kind:'employee'})),
    ...da.map(a=>({...a,itemName:a.assignedItemName||a.itemName,kind:'department'}))
  ]};
}
router.get('/',asyncHandler(async(req,res)=>res.json(await allowedDepartments(req.user))));
router.get('/:id',asyncHandler(async(req,res)=>res.json(await departmentAssets(req.user,req.params.id))));
export default router;
