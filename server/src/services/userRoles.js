// Only these roles may be assigned to new accounts or when changing an account.
export const ASSIGNABLE_ROLES = ['Admin', 'Staff', 'Manager'];
export const LEGACY_ROLE = 'Department User';

// Legacy records must still load, authenticate, and retain their restricted
// permissions. Never silently promote one to Manager (broader ticket access).
export const STORED_ROLES = [...ASSIGNABLE_ROLES, LEGACY_ROLE];

export function canAssignRole(role, previousRole) {
  return ASSIGNABLE_ROLES.includes(role) ||
    (role === LEGACY_ROLE && previousRole === LEGACY_ROLE);
}
