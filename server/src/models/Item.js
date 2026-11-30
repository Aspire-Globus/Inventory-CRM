import mongoose from 'mongoose';

const itemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true }, // name of a Category (managed in the portal)
    subCategory: { type: String, trim: true, default: '' }, // e.g. Laptop, Desktop
    brand: { type: String, trim: true, default: '' },       // company, e.g. Dell
    model: { type: String, trim: true, default: '' },       // e.g. Latitude 5550
    specs: { type: Map, of: String, default: {} },          // category-specific: processor, ram, resolution…
    totalQuantity: { type: Number, required: true, min: 0, default: 0 },
    // Quantity currently out with employees. Available = total - assigned.
    assignedQuantity: { type: Number, required: true, min: 0, default: 0 },
    // Damaged + In repair: owned but can't be assigned. Available = total - assigned - outOfService.
    outOfServiceQuantity: { type: Number, min: 0, default: 0 },
    unit: { type: String, trim: true, default: 'pcs' },
    // "Running low" when this many or fewer are on the shelf (missing = DEFAULT_LOW_STOCK, -1 = never alert).
    // e.g. laptops 5, a projector you only ever need 1 of: 0 (alert only when none are left)
    lowStockAt: { type: Number, min: -1 },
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

export const DEFAULT_LOW_STOCK = Number(process.env.LOW_STOCK_DEFAULT ?? 5);
export const LOW_LEVEL_EXPR = { $ifNull: ['$lowStockAt', DEFAULT_LOW_STOCK] };
// Item is running low (its own level; -1 = alerts off)
export const IS_LOW_EXPR = { $and: [{ $gte: [LOW_LEVEL_EXPR, 0] }, { $lte: [AVAILABLE_EXPR, LOW_LEVEL_EXPR] }] };

itemSchema.virtual('lowStockLevel').get(function () {
  return this.lowStockAt ?? DEFAULT_LOW_STOCK;
});
itemSchema.virtual('isLowStock').get(function () {
  const level = this.lowStockAt ?? DEFAULT_LOW_STOCK;
  return this.status !== 'Inactive' && level >= 0 && this.availableQuantity <= level;
});

// Speed up the inventory list and category / low-stock filters
itemSchema.index({ category: 1, status: 1 });
itemSchema.index({ createdAt: 1 });

export default mongoose.model('Item', itemSchema);
