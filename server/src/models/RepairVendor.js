import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  normalizedName: { type: String, required: true, unique: true },
}, { timestamps: true });

export default mongoose.model('RepairVendor', schema);
