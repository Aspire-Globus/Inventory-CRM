// Use a new opt-in key: old "subscriptions" grants were intentionally admin-only.
export const canViewSubscriptions=u=>u?.role==='Admin'||(u?.permissions||[]).includes('subscriptionsView');
// Managers and Staff with the explicit permission may read all departments.
// Retired Department User accounts keep their existing restricted access.
export const subscriptionScope=(u,departmentNames=[])=>!canViewSubscriptions(u)?{_id:{$exists:false}}:u?.role==='Department User'
  ? {department:{$in:departmentNames}} : {};
