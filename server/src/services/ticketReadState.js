import { TICKET_STATUSES, ticketNotificationScope } from './ticketAccess.js';

export const unreadTicketAlerts = user => ({
  $and:[ticketNotificationScope(user),{entity:'Ticket',readBy:{$ne:user._id}}],
});

export function ticketReadFilter(user,ticketId,through) {
  return {$and:[unreadTicketAlerts(user),{entityId:ticketId,createdAt:{$lte:through}}]};
}

// Counts represent notifications, not tickets with at least one notification.
export function summarizeTicketTabs(totals,unreadGroups,tickets) {
  const counts=Object.fromEntries(TICKET_STATUSES.map((s,i)=>[s,totals[i]||0]));
  const unread=Object.fromEntries(TICKET_STATUSES.map(s=>[s,0]));
  const grouped=new Map(unreadGroups.map(r=>[String(r._id),r.count]));
  const unreadByTicket={};
  for(const ticket of tickets){
    const id=String(ticket._id), n=grouped.get(id)||0;
    if(!Object.hasOwn(unread,ticket.status)||!n)continue;
    unread[ticket.status]+=n;
    unreadByTicket[id]=n;
  }
  return {counts:{...counts,all:Object.values(counts).reduce((a,b)=>a+b,0)},unread:{...unread,all:Object.values(unread).reduce((a,b)=>a+b,0)},unreadByTicket};
}
