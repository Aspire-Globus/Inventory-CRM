export const canViewSubscriptions = u =>
  u?.role === 'Admin' ||
  (u?.permissions || []).includes('subscriptionsView');

// Restrict subscription viewing for Managers.
export const subscriptionScope = (u, departmentNames = []) => {
  if (!canViewSubscriptions(u)) {
    return { _id: { $exists: false } };
  }

  if (u.role === 'Manager') {
    return {
      department: { $in: departmentNames },
      assignmentType: { $in: ['Department', null] }
    };
  }

  if (u.role === 'Department User') {
    return {
      department: { $in: departmentNames }
    };
  }

  return {};
};

// Add subscription permission.
export const canAddSubscriptions = u =>
  u?.role === 'Admin' ||
  (
    ['Staff', 'Manager'].includes(u?.role) &&
    canViewSubscriptions(u) &&
    (u.permissions || []).includes('subscriptionsAdd')
  );

// Managers can add subscriptions for assigned departments only.
export const subscriptionCreateDepartmentFilter = u =>
  !canAddSubscriptions(u)
    ? { _id: { $exists: false } }
    : u.role === 'Manager'
      ? { _id: { $in: (u.departmentIds || []).map(String) } }
      : {};

export const canAddSubscriptionToDepartment = (u, departmentId) =>
  canAddSubscriptions(u) &&
  Boolean(departmentId) &&
  (
    u.role !== 'Manager' ||
    (u.departmentIds || []).map(String).includes(String(departmentId))
  );
