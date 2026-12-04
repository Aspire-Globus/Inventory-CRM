/* Merge duplicate assignment rows: the same item given to the same employee more than once
   (made before "add to the existing assignment" existed). Each set becomes ONE row with the total quantity.

   npm run assignments:merge            -> shows what would be merged (changes nothing)
   npm run assignments:merge -- --yes   -> merges them

   Only rows that are simple "Assigned" (nothing returned yet, not from a reassignment) are merged,
   so return / transfer / repair history is never touched. Stock counts don't change. */
import 'dotenv/config';
import mongoose from 'mongoose';
import Assignment from '../models/Assignment.js';
import Activity from '../models/Activity.js';
import Notification from '../models/Notification.js';

const YES = process.argv.includes('--yes');

async function main() {
  await mongoose.connect(process.env.MONGODB_URI, { family: 4 });
  const groups = await Assignment.aggregate([
    { $match: { status: 'Assigned', returnedQuantity: 0, transferredFrom: { $exists: false } } },
    { $sort: { issueDate: 1, createdAt: 1 } },
    { $group: { _id: { employee: '$employee', item: '$item' }, ids: { $push: '$_id' }, rows: { $push: '$$ROOT' }, total: { $sum: '$quantity' } } },
    { $match: { 'ids.1': { $exists: true } } },
  ]);

  if (!groups.length) {
    console.log('No duplicate assignments — nothing to merge.');
    return;
  }
  console.log(`${groups.length} employee + item pair(s) with more than one row:\n`);
  for (const g of groups) {
    const [keep] = g.rows;
    console.log(`  ${keep.employeeName} (${keep.employeeCode})  ·  ${keep.itemName}  ·  ${g.rows.length} rows -> 1 row, quantity ${g.total}`);
  }
  if (!YES) {
    console.log('\nNothing changed. Run again with --yes to merge.');
    return;
  }

  let removed = 0;
  for (const g of groups) {
    const [keep, ...extra] = g.rows;
    const extraIds = extra.map((r) => r._id);
    await Assignment.updateOne(
      { _id: keep._id },
      {
        $inc: { quantity: extra.reduce((n, r) => n + r.quantity, 0) },
        $push: { serialNumbers: { $each: extra.flatMap(r => r.serialNumbers || []) }, additions: { $each: extra.map((r) => ({ quantity: r.quantity, date: r.issueDate, notes: r.notes || 'Merged from a separate row' })) } },
      }
    );
    // Stock history and notifications now point at the kept row
    await Activity.updateMany({ assignment: { $in: extraIds } }, { $set: { assignment: keep._id } });
    await Notification.updateMany({ entity: 'Assignment', entityId: { $in: extraIds } }, { $set: { entityId: keep._id } });
    const r = await Assignment.deleteMany({ _id: { $in: extraIds } });
    removed += r.deletedCount;
  }
  console.log(`\nMerged: ${groups.length} pair(s), ${removed} extra row(s) folded in. Stock counts are unchanged.`);
}

main()
  .catch((err) => { console.error('\nStopped:', err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
