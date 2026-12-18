// The original ticket snapshot is authoritative, not the current inventory item.
export function ticketSerialLabel(ticket) {
  const items=ticket.assignedItems||[];
  if(items.length>1)return 'Multiple — see items below';
  return items[0]?.serialNumber||ticket.serialNumber||'Not provided';
}
