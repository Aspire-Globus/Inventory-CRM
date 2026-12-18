// Keep the main bell and ticket sidebar count separate. Older servers sometimes
// return only { count }, so deduplicate paginated ticket notifications in that case.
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
    const ids=new Set();
    let page=1,pages=1;
    do {
      const result=await api.notifications({entity:'Ticket',unread:'true',page,limit:100});
      const pageCount=parseCount(result?.totalPages);
      if(!Array.isArray(result?.data)||pageCount===null||pageCount<1) throw new Error('Ticket notification count unavailable');
      pages=pageCount;
      for(const n of result.data)if(n.entityId)ids.add(String(n.entityId));
    } while(++page<=pages);
    ticketCount=ids.size;
  }
  return {count,ticketCount};
}
export const badgeText = count => count>99?'99+':String(count);
