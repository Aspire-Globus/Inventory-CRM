import mongoose from 'mongoose';
const assignedEmployeeSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  name: { type: String, required: true },
  employeeCode: { type: String, default: '' },
}, { _id: false });
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  plan: { type: String, trim: true, maxlength: 200, default: '' },
  accountEmail: { type: String, trim: true, maxlength: 254, default: '' },
  phoneNumber: { type: String, trim: true, maxlength: 32, default: '' },
  // Keep older Unassigned records readable/restorable; form validation disallows new ones.
  assignmentType: { type: String, enum: ['Department','Super Admin','Unassigned'] },
  superAdminNames: { type: [String], default: undefined },
  superAdminName: { type: String, trim: true, maxlength: 200, default: '' },
  department: { type: String, trim: true, maxlength: 200, default: '' },
  assignedEmployees: { type: [assignedEmployeeSchema], default: [] },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, enum: ['INR','USD','EUR','GBP'], default: 'INR' },
  cycle: { type: String, enum: ['Monthly','Quarterly','Yearly','Lifetime','Custom'], required: true },
  billingMonths: { type: Number, min: 1, max: 600, validate: v => v == null || Number.isInteger(v) },
  seats: { type: Number, min: 1, validate: Number.isInteger, default: 1 },
  purchaseDate: Date, renewalDate: Date,
  status: { type: String, enum: ['Active','Cancelled','Expired'], default: 'Active' },
  autoRenew: { type: Boolean },
  url: { type: String, trim: true, maxlength: 1000, default: '', validate: v => !v || /^https?:\/\//i.test(v) },
  notes: { type: String, maxlength: 4000, default: '' },
}, { timestamps: true });
export default mongoose.model('Subscription', schema);
