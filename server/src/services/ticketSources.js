import {isTicketHandler,ticketScope} from './ticketAccess.js';
// Snapshot the role at creation; old tickets without a role use the stock
// request kind first, then the current requester account if it still exists.
export const TICKET_SOURCES=['staff','manager'];
export const sourceForRole=role=>role==='Staff'?'staff':'manager';
export function ticketSource(ticket,legacyRole){
  if(ticket.requesterRole)return sourceForRole(ticket.requesterRole);
  if(ticket.requestKind==='stock')return 'staff';
  return sourceForRole(legacyRole);
}
export function sourceFilters(users){
  const staffIds=users.filter(u=>sourceForRole(u.role)==='staff').map(u=>u._id);
  const staff={$or:[{requesterRole:'Staff'},{requesterRole:null,requestKind:'stock'},{requesterRole:null,requestKind:{$ne:'stock'},createdBy:{$in:staffIds}}]};
  // Keep all remaining department and historical requests in Manager Tickets.
  return {staff,manager:{$nor:[staff]}};
}
export function adminTicketSource(user,source){
  return user?.role==='Admin'?(source==='other'?'manager':TICKET_SOURCES.includes(source)?source:'staff'):null;
}
export function summarizeSourceUnread(groups,tickets,users){
  const counts={staff:0,manager:0};
  const roles=new Map(users.map(u=>[String(u._id),u.role]));
  const unreadIds=new Set(groups.filter(g=>g.count>0).map(g=>String(g._id)));
  for(const t of tickets)if(unreadIds.delete(String(t._id)))counts[ticketSource(t,roles.get(String(t.createdBy)))]+=1;
  return counts;
}

// IT Admin is a frontend label for Staff. Their own requests form a separate
// inbox, regardless of any later role changes. Incoming tabs require the
// existing IT-handler permission and are always intersected with ticketScope.
export function ticketInboxKeys(user){
  if(user?.role==='Admin')return TICKET_SOURCES;
  if(user?.role==='Staff')return isTicketHandler(user)?['mine','manager']:['mine'];
  return [];
}
export function ticketInboxSource(user,source){
  const keys=ticketInboxKeys(user);
  if(source==='other'&&keys.includes('manager'))return 'manager';
  return keys.includes(source)?source:keys[0]||null;
}
export function ticketInboxFilters(user,users){
  const keys=ticketInboxKeys(user),roleFilters=sourceFilters(users);
  const predicates=user?.role==='Staff'?{
    mine:{createdBy:user._id},
    // Restore the handler's previous incoming department queue, including
    // historical requests with no saved requester role. Scope still excludes
    // other Staff stock requests.
    manager:{createdBy:{$ne:user._id}},
  }:roleFilters;
  return Object.fromEntries(keys.map(key=>[key,{$and:[ticketScope(user),predicates[key]]}]));
}
export function ticketInboxSourceForTicket(user,ticket,legacyRole){
  if(user?.role==='Staff')return String(ticket.createdBy)===String(user._id)?'mine':'manager';
  return ticketSource(ticket,legacyRole);
}
export function summarizeInboxUnread(user,groups,tickets,users){
  const counts=Object.fromEntries(ticketInboxKeys(user).map(key=>[key,0]));
  const roles=new Map(users.map(u=>[String(u._id),u.role]));
  const unreadIds=new Set(groups.filter(g=>g.count>0).map(g=>String(g._id)));
  // The route provides only authorized tickets, so counts cannot leak private
  // stock requests or unrelated department tickets.
  for(const t of tickets){
    const key=ticketInboxSourceForTicket(user,t,roles.get(String(t.createdBy)));
    if(Object.hasOwn(counts,key)&&unreadIds.delete(String(t._id)))counts[key]+=1;
  }
  return counts;
}
