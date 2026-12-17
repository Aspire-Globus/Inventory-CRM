import DepartmentAssignment from '../models/DepartmentAssignment.js';
import Assignment from '../models/Assignment.js';
import { HttpError } from '../utils/http.js';

export function normalizeSerial(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 200 || /[\r\n]/.test(value))
    throw new HttpError(400, 'A single serial number is required (maximum 200 characters)');
  return ['NA', 'N/A'].includes(value.trim().toUpperCase()) ? 'N/A' : value.trim();
}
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
