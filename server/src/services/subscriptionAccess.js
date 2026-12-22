export const canViewSubscriptions = u =>
  u?.role === 'Admin' ||
  (u?.permissions || []).includes('subscriptionsView');

export const canAddSubscriptions = u =>
  u?.role === 'Admin' ||
  (
    ['Staff', 'Manager'].includes(u?.role) &&
    canViewSubscriptions(u) &&
    (u.permissions || []).includes('subscriptionsAdd')
  );

export const subscriptionScope = (u, departmentNames = []) =>
  !canViewSubscriptions(u)
    ? { _id: { $exists: false } }
    : u?.role === 'Department User'
      ? { department: { $in: departmentNames } }
      : {};

export const subscriptionCreateDepartmentFilter = u => {
  if (!canAddSubscriptions(u)) {
    return { _id: { $exists: false } };
  }

  if (u.role === 'Manager') {
    return {
      _id: { $in: (u.departmentIds || []).map(String) }
    };
  }

  return {};
};

export const canAddSubscriptionToDepartment = (u, departmentId) =>
  canAddSubscriptions(u) &&
  Boolean(departmentId) &&
  (
    u.role !== 'Manager' ||
    (u.departmentIds || []).map(String).includes(String(departmentId))
  );
