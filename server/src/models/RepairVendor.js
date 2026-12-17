import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  contactPerson: { type: String, trim: true, default: '', maxlength: 200 },
  phone: { type: String, trim: true, default: '', maxlength: 80 },
  email: { type: String, trim: true, default: '', maxlength: 254 },
  address: { type: String, trim: true, default: '', maxlength: 1000 },
  notes: { type: String, trim: true, default: '', maxlength: 2000 },
  active: { type: Boolean, default: true },
  deletedAt: { type: Date },
  normalizedName: { type: String, required: true, unique: true },
}, { timestamps: true });

export default mongoose.model('RepairVendor', schema);
