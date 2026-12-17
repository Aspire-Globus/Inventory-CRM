import { HttpError } from '../utils/http.js';

export const vendorKey = name => name.trim().replace(/\s+/g, ' ').toLowerCase();

// Deleted vendors remain as name-only markers, so historical repairs cannot
// accidentally put them back into the active vendor directory.
export function mergeVendorOptions(saved, historicalNames) {
  const map = new Map(saved.map(v => [vendorKey(v.name), v]));
  for (const name of historicalNames) {
    if (typeof name !== 'string' || !name.trim()) continue;
    const key = vendorKey(name);
    if (!map.has(key)) map.set(key, { name: name.trim() });
  }
  return [...map.values()].filter(v => !v.deletedAt).sort((a,b) => a.name.localeCompare(b.name));
}

export const vendorContactFields = ['contactPerson','phone','email','address','notes'];
export function vendorTombstone(now) {
  return {
    $set: { deletedAt: now, active: false },
    $unset: Object.fromEntries(vendorContactFields.map(field => [field, ''])),
  };
}

// Limit bulk deletion to explicitly selected, valid Recycle Bin IDs.
export function bulkTrashIds(ids) {
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 ||
      ids.some(id => typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id))) {
    throw new HttpError(400, 'Select 1–100 valid Recycle Bin records');
  }
  return [...new Set(ids.map(id => id.toLowerCase()))];
}
