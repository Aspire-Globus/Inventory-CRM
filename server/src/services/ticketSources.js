// Snapshot the role at creation; old tickets without a role use the stock
// request kind first, then the current requester account if it still exists.
export const TICKET_SOURCES=['staff','manager','other'];
export const sourceForRole=role=>role==='Staff'?'staff':['Manager','Department User'].includes(role)?'manager':'other';
export function ticketSource(ticket,legacyRole){
  if(ticket.requesterRole)return sourceForRole(ticket.requesterRole);
  if(ticket.requestKind==='stock')return 'staff';
  return sourceForRole(legacyRole);
}
export function sourceFilters(users){
  const staffIds=users.filter(u=>sourceForRole(u.role)==='staff').map(u=>u._id);
  const managerIds=users.filter(u=>sourceForRole(u.role)==='manager').map(u=>u._id);
  const staff={$or:[{requesterRole:'Staff'},{requesterRole:null,requestKind:'stock'},{requesterRole:null,requestKind:{$ne:'stock'},createdBy:{$in:staffIds}}]};
  const manager={$or:[{requesterRole:{$in:['Manager','Department User']}},{requesterRole:null,requestKind:{$ne:'stock'},createdBy:{$in:managerIds}}]};
  return {staff,manager,other:{$nor:[staff,manager]}};
}
export function adminTicketSource(user,source){
  return user?.role==='Admin'?(TICKET_SOURCES.includes(source)?source:'staff'):null;
}
export function summarizeSourceUnread(groups,tickets,users){
  const counts={staff:0,manager:0,other:0};
  const roles=new Map(users.map(u=>[String(u._id),u.role]));
  const groupCounts=new Map(groups.map(g=>[String(g._id),g.count]));
  for(const t of tickets)counts[ticketSource(t,roles.get(String(t.createdBy)))]+=groupCounts.get(String(t._id))||0;
  return counts;
}
