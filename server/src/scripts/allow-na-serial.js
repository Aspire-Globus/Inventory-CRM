import 'dotenv/config';
import mongoose from 'mongoose';
import Assignment from '../models/Assignment.js';

const oldName = 'unique_active_serial';
const newName = 'unique_active_serial_real_v2';
async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing');
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false });
  const collection = Assignment.collection;
  const [keys, options] = Assignment.schema.indexes().find(([, o]) => o.name === newName);
  // Build replacement first. If this fails, leave old protection intact.
  await collection.createIndex(keys, options);
  const indexes = await collection.indexes();
  if (!indexes.some(i => i.name === newName && i.unique && i.partialFilterExpression)) throw new Error('Replacement index not verified');
  const old = indexes.find(i => i.name === oldName);
  if (old) {
    if (!old.unique || old.key.serialNumber !== 1 || Object.keys(old.key).length !== 1) throw new Error('Unexpected legacy index definition; refusing to drop');
    await collection.dropIndex(oldName);
  }
  console.log('Serial index migration complete. Existing assignment records unchanged.');
}
main().catch(e => { console.error('Serial migration failed:', e.codeName || e.name); process.exitCode = 1; }).finally(() => mongoose.disconnect());
