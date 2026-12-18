// Keep the main bell and ticket sidebar count separate. Older servers sometimes
// return only { count }, so request the exact paginated ticket total in that case.
function parseCount(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const n=Number(value);
  return Number.isSafeInteger(n)&&n>=0?n:null;
}
export async function loadNotificationBadgeCounts(api) {
  const data=await api.unreadCount();
  const count=parseCount(data?.count);
  if(count===null) throw new Error('Missing unread notification count');
  let ticketCount=parseCount(data?.ticketCount);
  if(ticketCount===null){
    const result=await api.notifications({entity:'Ticket',unread:'true',page:1,limit:1});
    ticketCount=parseCount(result?.total);
    if(ticketCount===null) throw new Error('Ticket notification count unavailable');
  }
  return {count,ticketCount};
}
export const badgeText = count => count>99?'99+':String(count);
