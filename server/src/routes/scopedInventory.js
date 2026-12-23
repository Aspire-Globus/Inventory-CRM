import {Router} from 'express';
import Department from '../models/Department.js';
import Employee from '../models/Employee.js';
import Assignment from '../models/Assignment.js';
import DepartmentAssignment from '../models/DepartmentAssignment.js';
import Repair from '../models/Repair.js';
import {departmentInventoryHistory} from '../services/departmentInventoryHistory.js';
import {currentEmployeeAsset,currentDepartmentAsset,departmentInventorySummary} from '../services/departmentInventorySummary.js';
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
    Assignment.find({employee:{$in:employees.map(e=>e._id)},status:{$in:['Assigned','Partially Returned']}}).select('itemName category employee employeeName employeeCode serialNumber serialNumbers quantity returnedQuantity issueDate status').lean(),
    DepartmentAssignment.find({department:id,status:'Assigned'}).select('itemName assignedItemName category serialNumber quantity issueDate location').lean()
  ]);
  const names=new Map(employees.map(e=>[String(e._id),e.name]));
  return {department:dept, employees, assets:[
    ...ea.map(a=>currentEmployeeAsset(a,names.get(String(a.employee)),assignedSerialLabel(a))).filter(Boolean),
    ...da.map(currentDepartmentAsset).filter(Boolean)
  ]};
}
router.get('/',asyncHandler(async(req,res)=>res.json(await allowedDepartments(req.user))));
router.get('/:id',asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const data=await departmentAssets(req.user,req.params.id);
  // Preserve the active assets response used by tickets. History is supplemental.
  if(isScoped(req.user)||req.user.role==='Admin') {
    const department=data.department._id;
    const [assignments,departmentAssignments,repairs]=await Promise.all([
      Assignment.find({department}).select('department itemName category employeeName serialNumber serialNumbers issueDate returns.quantity returns.returnDate returns.condition returns.transfer.assignment returns.transfer.employee returns._id').lean(),
      DepartmentAssignment.find({department,status:{$ne:'Assigned'}}).select('department itemName assignedItemName category serialNumber quantity issueDate location status closedAt updatedAt repair').lean(),
      Repair.find({department}).select('department assignment employee employeeName itemName category quantity reportedAt status responsible damageType').lean()
    ]);
    data.history=departmentInventoryHistory(department,assignments,departmentAssignments,repairs);
    data.summary=departmentInventorySummary(data);
  }
  res.json(data);
}));
export default router;
