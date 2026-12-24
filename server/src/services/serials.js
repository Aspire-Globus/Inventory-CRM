import Item from '../models/Item.js';
import DepartmentAssignment from '../models/DepartmentAssignment.js';
import Assignment from '../models/Assignment.js';
import { HttpError } from '../utils/http.js';
import { normalizeSerial, optionalInventorySerial } from './inventoryRules.js';
export { normalizeSerial, inventorySerial, optionalInventorySerial, requiredInventorySerial, assetQuantity } from './inventoryRules.js';

export async function ensureSerialAvailable(serial, excludeId, session = null) {
  // Wait for the unique index; fail closed if existing data prevents its creation.
  if (!session) await Assignment.init();
  if (serial.toUpperCase() === 'N/A') return;
  const escaped = serial.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp(`^${escaped}$`, 'i');
  const conflict = await Assignment.exists({ status: { $in: ['Assigned', 'Partially Returned'] },
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    $or: [{ serialNumber: rx }, { serialNumbers: rx }] }).session(session);
  if (conflict) throw new HttpError(409, 'This serial number is already assigned to an employee');
  if (await DepartmentAssignment.exists({ status: 'Assigned', serialNumber: rx, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).session(session)) throw new HttpError(409, 'This serial number is already assigned to a department');
}
export function serialConflict(err) {
  if (err?.code === 11000 && (err.keyPattern?.serialNumber || String(err.message).includes('unique_active_serial')))
    return new HttpError(409, 'This serial number is already assigned to an employee');
  return err;
}


// Registered assets have a permanent serial; legacy inventory retains its original assignment flow.
export async function assetAssignmentSerial(item, value, session = null) {
  const registered = optionalInventorySerial(item.serialNumber);
  const serial = normalizeSerial(value == null || value === '' ? (registered || 'N/A') : value);
  if (registered && serial.toLowerCase() !== registered.toLowerCase())
    throw new HttpError(400, 'Serial number must match the registered inventory asset');
  if (serial !== 'N/A' && await Item.exists({ serialNumber: serial, _id: { $ne: item._id } }).collation({ locale: 'en', strength: 2 }).session(session))
    throw new HttpError(409, 'Serial number belongs to another inventory asset');
  return registered || serial;
}
export async function ensureInventorySerial(serial) {
  await Item.init();
  if (!optionalInventorySerial(serial)) return;
  if (await Item.exists({ serialNumber: serial }).collation({ locale: 'en', strength: 2 }))
    throw new HttpError(409, 'This inventory serial number already exists');
  await ensureSerialAvailable(serial);
}
