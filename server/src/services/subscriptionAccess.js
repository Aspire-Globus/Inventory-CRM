// Use a new opt-in key: old "subscriptions" grants were intentionally admin-only.
export const canViewSubscriptions=u=>u?.role==='Admin'||(u?.permissions||[]).includes('subscriptionsView');
export const subscriptionScope=(u,departmentNames=[])=>!canViewSubscriptions(u)?{_id:{$exists:false}}:['Manager','Department User'].includes(u?.role)
  ? {department:{$in:departmentNames}} : {};
