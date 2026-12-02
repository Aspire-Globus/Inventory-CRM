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

export const DEFAULT_LOW_PERCENT = Math.min(100, Math.max(0, Number(process.env.LOW_STOCK_PERCENT ?? 20)));
export const LOW_PERCENT_EXPR = { $ifNull: ['$lowStockPercent', DEFAULT_LOW_PERCENT] };
// Low level as a whole number: percent of total, rounded (.5 goes up) — e.g. 20% of 3 = 0.6 -> 1, of 12 = 2.4 -> 2
const LOW_COUNT_EXPR = { $floor: { $add: [{ $divide: [{ $multiply: ['$totalQuantity', LOW_PERCENT_EXPR] }, 100] }, 0.5] } };
// Running low: on the shelf <= that count (e.g. 2 of 10 at 20%). Off when percent is -1 (or old lowStockAt -1).
export const IS_LOW_EXPR = {
  $and: [
    { $gt: ['$totalQuantity', 0] },
    { $gte: [LOW_PERCENT_EXPR, 0] },
    { $ne: [{ $ifNull: ['$lowStockAt', 0] }, -1] },
    { $lte: [AVAILABLE_EXPR, LOW_COUNT_EXPR] },
  ],
};

// Same rounding as LOW_COUNT_EXPR (.5 up). Small epsilon so e.g. 2.5 computed as 2.4999… still rounds up.
const lowCount = (total, pct) => Math.floor((total * pct) / 100 + 0.5 + 1e-9);
const lowPercentOf = (i) => (i.lowStockAt === -1 ? -1 : i.lowStockPercent ?? DEFAULT_LOW_PERCENT);
itemSchema.virtual('lowStockPercentLevel').get(function () {
  return lowPercentOf(this); // the % in use (-1 = no alert)
});
itemSchema.virtual('lowStockLevel').get(function () {
  const pct = lowPercentOf(this);
  return pct < 0 ? null : lowCount(this.totalQuantity, pct); // = "low at this many or fewer"
});
itemSchema.virtual('stockPercent').get(function () {
  return this.totalQuantity > 0 ? Math.round((this.availableQuantity / this.totalQuantity) * 100) : 0; // % of total on the shelf
});
itemSchema.virtual('isLowStock').get(function () {
  const pct = lowPercentOf(this);
  return this.status !== 'Inactive' && pct >= 0 && this.totalQuantity > 0 && this.availableQuantity <= lowCount(this.totalQuantity, pct);
});

// Speed up the inventory list and category / low-stock filters
itemSchema.index({ category: 1, status: 1 });
itemSchema.index({ createdAt: 1 });

export default mongoose.model('Item', itemSchema);
