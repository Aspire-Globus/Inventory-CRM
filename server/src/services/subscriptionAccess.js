// Use a new opt-in key: old "subscriptions" grants were intentionally admin-only.
export const canViewSubscriptions=u=>u?.role==='Admin'||(u?.permissions||[]).includes('subscriptionsView');
// Managers and Staff with the explicit permission may read all departments.
// Retired Department User accounts keep their existing restricted access.
export const subscriptionScope=(u,departmentNames=[])=>!canViewSubscriptions(u)?{_id:{$exists:false}}:u?.role==='Department User'
  ? {department:{$in:departmentNames}} : {};

// Creating a subscription is an explicit additional grant, never a consequence of viewing.
export const canAddSubscriptions = u => u?.role === 'Admin' ||
  (['Staff','Manager'].includes(u?.role) && canViewSubscriptions(u) && (u.permissions || []).includes('subscriptionsAdd'));

// Managers may register new subscriptions for their assigned departments only.
// Existing company-wide subscription viewing remains unchanged.
export const subscriptionCreateDepartmentFilter = u => !canAddSubscriptions(u)
  ? {_id:{$exists:false}}
  : u.role === 'Manager' ? {_id:{$in:(u.departmentIds || []).map(String)}} : {};

export const canAddSubscriptionToDepartment = (u, departmentId) => canAddSubscriptions(u) &&
  Boolean(departmentId) && (u.role !== 'Manager' || (u.departmentIds || []).map(String).includes(String(departmentId)));
