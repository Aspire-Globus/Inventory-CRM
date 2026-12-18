// Both badges count only notifications the current user is allowed to see.
// Intersect with Ticket rather than replacing any existing entity restrictions.
export function unreadNotificationFilters(visibility, userId) {
  const total = { ...visibility, readBy: { $ne: userId } };
  return { total, tickets: { $and: [total, { entity: 'Ticket' }] } };
}
