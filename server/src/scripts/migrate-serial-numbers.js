// Dry run by default. Run from server/; --apply converts only unambiguous records.
import 'dotenv/config';
import mongoose from 'mongoose';
import Assignment from '../models/Assignment.js';
import { normalizeSerial, ensureSerialAvailable } from '../services/serials.js';

const apply = process.argv.includes('--apply');
const active = ['Assigned', 'Partially Returned'];
async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing');
  await mongoose.connect(process.env.MONGODB_URI, { family: 4, autoIndex: apply });
  if (apply) await Assignment.init();
  let eligible = 0, migrated = 0, manual = 0;
  const cursor = Assignment.find({ serialNumbers: { $exists: true } }).lean().cursor();
  for await (const a of cursor) {
    const list = a.serialNumbers || [];
    // Never guess missing or multiple serials or overwrite an existing scalar.
    if (a.quantity !== 1 || list.length !== 1 || a.serialNumber) { manual++; continue; }
    let serialNumber;
    try { serialNumber = normalizeSerial(list[0]); } catch { manual++; continue; }
    if (active.includes(a.status) && serialNumber !== 'N/A') {
      const rx = new RegExp('^' + serialNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
      const conflict = await Assignment.exists({ _id: { $ne: a._id }, status: { $in: active }, $or: [{ serialNumber: rx }, { serialNumbers: rx }] });
      if (conflict) { manual++; console.log(`Duplicate active serial: assignment ${a._id}; skipped`); continue; }
    }
    eligible++;
    if (!apply) continue;
    try {
      if (active.includes(a.status)) await ensureSerialAvailable(serialNumber, a._id);
      const result = await Assignment.collection.updateOne({ _id: a._id, quantity: 1, serialNumbers: list, serialNumber: null, status: a.status, ...(a.updatedAt ? { updatedAt: a.updatedAt } : {}) }, { $set: { serialNumber, updatedAt: new Date() }, $unset: { serialNumbers: '' } });
      migrated += result.modifiedCount;
      if (!result.modifiedCount) manual++;
    } catch (err) { manual++; console.warn(`Skipped assignment ${a._id}: ${err.message}`); }
  }
  console.log({ mode: apply ? 'apply' : 'dry run (no records modified)', eligible, migrated, manualReview: manual });
}
main().catch(err => { console.error(err.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
