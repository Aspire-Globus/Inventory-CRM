// Both badges use only notifications the current user is allowed to see.
// Intersect with Ticket rather than replacing any existing entity restrictions.
import {ticketScope} from './ticketAccess.js';

export function unreadNotificationFilters(visibility, userId) {
  const total = { ...visibility, readBy: { $ne: userId } };
  return { total, tickets: { $and: [total, { entity: 'Ticket' }] } };
}

// Exclude missing/deleted and inaccessible tickets, and count each ID once.
// The ordinary bell still counts individual unread notification records.
export async function countUnreadTickets(user, notificationFilter, findDistinctIds, countTickets) {
  const ids=(await findDistinctIds(notificationFilter)).filter(id=>id!=null);
  if(!ids.length)return 0;
  return countTickets({$and:[ticketScope(user),{_id:{$in:ids}}]});
}
