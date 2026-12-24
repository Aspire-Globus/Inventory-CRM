import mongoose from 'mongoose';

const itemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true }, // name of a Category (managed in the portal)
    subCategory: { type: String, trim: true, default: '' }, // e.g. Laptop, Desktop
    serialNumber: { type: String, trim: true, maxlength: 200, required: true, default: 'N/A' },
    brand: { type: String, trim: true, default: '' },       // company, e.g. Dell
    model: { type: String, trim: true, default: '' },       // e.g. Latitude 5550
    specs: { type: Map, of: String, default: {} },          // category-specific: processor, ram, resolution…
    totalQuantity: { type: Number, required: true, min: 0, default: 1 },
    // Quantity currently out with employees. Available = total - assigned.
    assignedQuantity: { type: Number, required: true, min: 0, default: 0 },
    // Damaged + In repair: owned but can't be assigned. Available = total - assigned - outOfService.
    outOfServiceQuantity: { type: Number, min: 0, default: 0 },
    unit: { type: String, trim: true, default: 'pcs' },
    // "Running low" when what's on the shelf is this % of the total or less (missing = LOW_STOCK_PERCENT, default 20).
    // -1 = never alert. e.g. total 10 at 20% -> low at 2 or fewer on the shelf.
    lowStockPercent: { type: Number, min: -1, max: 100 },
    lowStockAt: { type: Number, min: -1 }, // older setting: only -1 ("no alert") is still used
    lowStockAlertedAt: { type: Date }, // set when the low-stock notification was sent; cleared when stock is back up
    vendor: { type: String, trim: true, default: '' },
    purchaseDate: { type: Date },
    warrantyUntil: { type: Date },
    unitPrice: { type: Number, min: 0 },
    description: { type: String, trim: true, default: '' },
    image: { type: String, default: '' }, // data URL or hosted URL
    // Items are never deleted. Inactive = retired: hidden from new assignments, history kept.
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

itemSchema.virtual('availableQuantity').get(function () {
  return this.totalQuantity - this.assignedQuantity - (this.outOfServiceQuantity || 0);
});

// Same formula for MongoDB queries ($expr)
export const AVAILABLE_EXPR = {
  $subtract: ['$totalQuantity', { $add: ['$assignedQuantity', { $ifNull: ['$outOfServiceQuantity', 0] }] }],
};

// Compatibility fields remain in API responses, but low-stock alerts are disabled.
export const IS_LOW_EXPR = { $eq: [1, 0] };
itemSchema.virtual('lowStockPercentLevel').get(() => -1);
itemSchema.virtual('lowStockLevel').get(() => null);
itemSchema.virtual('stockPercent').get(function () {
  return this.totalQuantity > 0 ? Math.round((this.availableQuantity / this.totalQuantity) * 100) : 0; // % of total on the shelf
});
itemSchema.virtual('isLowStock').get(() => false);

// Speed up the inventory list and category / low-stock filters
itemSchema.index({ category: 1, status: 1 });
itemSchema.index({ createdAt: 1 });
itemSchema.index({ serialNumber: 1 }, { unique: true, partialFilterExpression: { serialNumber: { $type: 'string' }, $or: [{ serialNumber: { $lt: 'N/A' } }, { serialNumber: { $gt: 'N/A' } }] }, collation: { locale: 'en', strength: 2 }, name: 'unique_inventory_serial_real_v2' });

export default mongoose.model('Item', itemSchema);
