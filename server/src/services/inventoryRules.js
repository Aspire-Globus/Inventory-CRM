import { HttpError } from '../utils/http.js';
export function normalizeSerial(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 200 || /[\r\n]/.test(value))
    throw new HttpError(400, 'A single serial number is required (maximum 200 characters)');
  return ['NA', 'N/A', '-', '—'].includes(value.trim().toUpperCase()) ? 'N/A' : value.trim();
}
export function inventorySerial(value) {
  const serial = normalizeSerial(value);
  if (serial === 'N/A') throw new HttpError(400, 'Enter a unique inventory serial number, not N/A');
  return serial;
}
// Inventory input must contain a real value or the explicit N/A placeholder.
export function requiredInventorySerial(value) {
  const serial = normalizeSerial(value);
  return ['-', '—'].includes(serial) ? 'N/A' : serial;
}
// Internal helper: unknown placeholders are not registered physical serials.
export function optionalInventorySerial(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return undefined;
  if (typeof value === 'string' && ['NA','N/A','-','—'].includes(value.trim().toUpperCase())) return undefined;
  return inventorySerial(value);
}
export function assetQuantity(value = 1) {
  if ((typeof value !== 'number' && typeof value !== 'string') || Number(value) !== 1) throw new HttpError(400, 'Register one physical asset per record (quantity must be 1)');
  return 1;
}
