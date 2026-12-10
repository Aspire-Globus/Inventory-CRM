/* Assignments, repairs and stock history keep a copy of the item's name and category (so lists are fast
   and old records still read well if an item is deleted). When an item is edited, those copies are
   updated here so every page shows the item's current name. */
import Item from '../models/Item.js';
import Assignment from '../models/Assignment.js';
import Repair from '../models/Repair.js';
import Activity from '../models/Activity.js';

const ops = (item) => [
  { updateMany: { filter: { item: item._id, $or: [{ itemName: { $ne: item.name } }, { category: { $ne: item.category } }] }, update: { $set: { itemName: item.name, category: item.category } } } },
];

/** After editing one item: update its name / category everywhere it is copied. */
export async function syncItemCopies(item, session = null) {
  if (session) {
    const a = await Assignment.bulkWrite(ops(item), { session });
    const r = await Repair.bulkWrite(ops(item), { session });
    const h = await Activity.updateMany({ item: item._id, itemName: { $ne: item.name } }, { $set: { itemName: item.name } }, { session });
    return { assignments: a.modifiedCount, repairs: r.modifiedCount, history: h.modifiedCount };
  }
  const [a, r, h] = await Promise.all([
    Assignment.bulkWrite(ops(item)),
    Repair.bulkWrite(ops(item)),
    Activity.updateMany({ item: item._id, itemName: { $ne: item.name } }, { $set: { itemName: item.name } }),
  ]);
  return { assignments: a.modifiedCount, repairs: r.modifiedCount, history: h.modifiedCount };
}

/** At start-up: fix records edited before this existed (one bulk write per collection). */
export async function syncAllItemCopies() {
  const items = await Item.find().select('name category').lean();
  if (!items.length) return 0;
  const all = items.flatMap(ops);
  const [a, r, h] = await Promise.all([
    Assignment.bulkWrite(all, { ordered: false }),
    Repair.bulkWrite(all, { ordered: false }),
    Activity.bulkWrite(items.map((i) => ({ updateMany: { filter: { item: i._id, itemName: { $ne: i.name } }, update: { $set: { itemName: i.name } } } })), { ordered: false }),
  ]);
  const n = a.modifiedCount + r.modifiedCount + h.modifiedCount;
  if (n) console.log(`Item names: updated ${a.modifiedCount} assignment(s), ${r.modifiedCount} repair(s), ${h.modifiedCount} history row(s) to match the inventory`);
  return n;
}
