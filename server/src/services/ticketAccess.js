// Authorization helpers shared by tickets, notification visibility and legacy route guards.
export const SCOPED_ROLES = ['Manager', 'Department User'];
export const isScoped = u => SCOPED_ROLES.includes(u?.role);
export const TICKET_PERMISSIONS = {
  ticketsView: 'View tickets',
  ticketsRaise: 'Raise tickets',
  ticketsComment: 'Add ticket comments',
  ticketsManage: 'Manage all department tickets (IT handler)',
  ticketsNotifications: 'Receive ticket notifications',
};
export const STANDARD_TICKET_PERMISSIONS=['ticketsView','ticketsRaise','ticketsComment','ticketsNotifications'];
export const TICKET_PERMISSION_KEYS=Object.keys(TICKET_PERMISSIONS);
// The single visible switch is Raise tickets. The internal permissions remain
// separate so all existing ticket routes can continue enforcing authorization.
export const isITDesignation = value => typeof value==='string' && value.trim().toLowerCase()==='it';
export const HANDLER_TICKET_PERMISSIONS=['ticketsView','ticketsComment','ticketsManage','ticketsNotifications'];
export function ticketSettingsForAdminSave(designation,raiseTickets) {
  const ticketHandler=isITDesignation(designation);
  const ticketPermissions=[...new Set([
    ...(raiseTickets?STANDARD_TICKET_PERMISSIONS:[]),
    ...(ticketHandler?HANDLER_TICKET_PERMISSIONS:[]),
  ])];
  return {ticketHandler,ticketPermissions};
}
export function ticketPermissionsFor(u) {
  if (!u) return [];
  if (u.role==='Admin') return TICKET_PERMISSION_KEYS.filter(p=>p!=='ticketsRaise');
  // Old accounts without configured settings had the standard Raise Ticket access.
  const raises=Array.isArray(u.ticketPermissions)
    ? u.ticketPermissions.includes('ticketsView')&&u.ticketPermissions.includes('ticketsRaise')
    : true;
  // Designation alone cannot authorize a handler. The flag must have been saved
  // by an administrator, and the designation must still be IT.
  const handler=u.ticketHandler===true&&isITDesignation(u.designation);
  return [...new Set([
    ...(raises?STANDARD_TICKET_PERMISSIONS:[]),
    ...(handler?HANDLER_TICKET_PERMISSIONS:[]),
  ])];
}
export const canTicket = (u,p) => ticketPermissionsFor(u).includes(p);
export const isTicketHandler = u => canTicket(u,'ticketsManage');
export const departmentScope = u => (u?.departmentIds || []).map(String);
export const canViewDepartment = (u, id) => !isScoped(u) || departmentScope(u).includes(String(id));
const none=()=>({_id:{$exists:false}});
// Stock requests go to administrators only; IT handlers can still see their own
// stock requests and continue handling the regular department tickets.
export const canManageTicket=(u,t)=>isTicketHandler(u)&&(u.role==='Admin'||(t.requestKind!=='stock'&&!(u.role==='Staff'&&String(t.createdBy)===String(u._id))));
export const ticketScope = u => !canTicket(u,'ticketsView') ? none() : u.role==='Admin' ? {} : isTicketHandler(u) ? {$nor:[{requestKind:'stock',createdBy:{$ne:u._id}}]} : u.role === 'Manager'
  ? { department: { $in: departmentScope(u) } }
  : { createdBy: u._id, ...(isScoped(u) ? { department: { $in: departmentScope(u) } } : {}) };
export const ticketNotificationScope = u => !canTicket(u,'ticketsNotifications') ? none() : u.role==='Admin' ? {entity:'Ticket'} : isTicketHandler(u) ? {entity:'Ticket',$nor:[{'meta.requestKind':'stock','meta.requesterId':{$ne:String(u._id)}}]} : {
  entity:'Ticket', 'meta.requesterId':String(u._id),
  ...(isScoped(u)?{'meta.departmentId':{$in:departmentScope(u)}}:{})
};
export const canReceiveNotifications = u => u?.role==='Admin'||canTicket(u,'ticketsNotifications')||(!isScoped(u)&&(u?.permissions||[]).includes('notifications'));
export const TICKET_STATUSES = ['Open','Approved','In Progress','Resolved','Rejected'];
export const TICKET_TRANSITIONS = { Open:['Approved','Rejected','In Progress'], Approved:['In Progress','Resolved','Rejected'], 'In Progress':['Resolved','Rejected'], Resolved:[], Rejected:[] };
