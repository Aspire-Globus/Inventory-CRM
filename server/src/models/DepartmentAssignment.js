import mongoose from 'mongoose';

// Separate collection: no employee records or fake employee IDs are created.
const schema = new mongoose.Schema({
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
  archivedItem: { type: mongoose.Schema.Types.Mixed, default: undefined }, // legacy group history
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
  departmentName: { type: String, required: true },
  itemName: { type: String, required: true },
  category: String,
  assignedItemName: { type: String, trim: true, maxlength: 200, default: '' },
  photo: { type: String, default: '' },
  serialNumber: { type: String, required: true, trim: true, maxlength: 200 },
  quantity: { type: Number, default: 1, enum: [1] },
  unitPrice: Number,
  issueDate: { type: Date, required: true },
  location: { type: String, default: '' },
  notes: { type: String, default: '' },
  status: { type: String, enum: ['Assigned', 'Returned', 'Damaged', 'Lost', 'Transferred'], default: 'Assigned' },
  closedAt: Date,
  closeNotes: String,
  transferredFrom: { type: mongoose.Schema.Types.ObjectId, ref: 'DepartmentAssignment' },
  transferredTo: { type: mongoose.Schema.Types.ObjectId, ref: 'DepartmentAssignment' },
  repair: { type: mongoose.Schema.Types.ObjectId, ref: 'Repair' },
}, { timestamps: true });
schema.index({ department: 1, status: 1 });
schema.index({ item: 1, status: 1 });
schema.index({ serialNumber: 1 }, { name: 'unique_department_active_serial', unique: true,
  collation: { locale: 'en', strength: 2 }, partialFilterExpression: { status: 'Assigned', $or: [{ serialNumber: { $lt: 'N/A' } }, { serialNumber: { $gt: 'N/A' } }] } });
export default mongoose.model('DepartmentAssignment', schema);
