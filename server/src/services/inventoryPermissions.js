// Legacy inventory access meant both create and edit. Preserve that grant for
// existing accounts, but never re-grant removed department/employee access.
export const LEGACY_PERMISSIONS = ['inventory', 'departments', 'employees'];
export function normalizePermissions(permissions, allowed) {
  const values = Array.isArray(permissions) ? permissions : [];
  const expanded = values.flatMap(p => p === 'inventory' ? ['inventoryAdd', 'inventoryEdit'] : [p]);
  return [...new Set(expanded.filter(p => !LEGACY_PERMISSIONS.includes(p) && allowed.includes(p)))];
}
export function staffCan(permissions, perm, allowed) {
  const normalized = normalizePermissions(permissions, allowed);
  if (perm === 'inventory') return normalized.includes('inventoryAdd') && normalized.includes('inventoryEdit');
  return !['subscriptions', 'users'].includes(perm) && normalized.includes(perm);
}
export function inventoryWritePermission(method) {
  if (method === 'GET' || method === 'HEAD') return null;
  return method === 'POST' ? 'inventoryAdd' : 'inventoryEdit';
}
