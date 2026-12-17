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
export function ticketPermissionsFor(u) {
  if (!u) return [];
  if (u.role==='Admin') return [...TICKET_PERMISSION_KEYS];
  // Old accounts retain their previous access until an administrator explicitly saves ticket permissions.
  const p=Array.isArray(u.ticketPermissions)?u.ticketPermissions:
    [...STANDARD_TICKET_PERMISSIONS,...(u.ticketHandler===true?['ticketsManage']:[])];
  if (!p.includes('ticketsView')) return [];
  return TICKET_PERMISSION_KEYS.filter(k=>p.includes(k));
}
export const canTicket = (u,p) => ticketPermissionsFor(u).includes(p);
export const isTicketHandler = u => canTicket(u,'ticketsManage');
export const departmentScope = u => (u?.departmentIds || []).map(String);
export const canViewDepartment = (u, id) => !isScoped(u) || departmentScope(u).includes(String(id));
const none=()=>({_id:{$exists:false}});
export const ticketScope = u => !canTicket(u,'ticketsView') ? none() : isTicketHandler(u) ? {} : u.role === 'Manager'
  ? { department: { $in: departmentScope(u) } }
  : { createdBy: u._id, ...(isScoped(u) ? { department: { $in: departmentScope(u) } } : {}) };
export const ticketNotificationScope = u => !canTicket(u,'ticketsNotifications') ? none() : isTicketHandler(u) ? {entity:'Ticket'} : {
  entity:'Ticket', 'meta.requesterId':String(u._id),
  ...(isScoped(u)?{'meta.departmentId':{$in:departmentScope(u)}}:{})
};
export const canReceiveNotifications = u => u?.role==='Admin'||canTicket(u,'ticketsNotifications')||(!isScoped(u)&&(u?.permissions||[]).includes('notifications'));
export const TICKET_STATUSES = ['Open','Approved','In Progress','Resolved','Rejected'];
export const TICKET_TRANSITIONS = { Open:['Approved','Rejected','In Progress'], Approved:['In Progress','Resolved','Rejected'], 'In Progress':['Resolved','Rejected'], Resolved:[], Rejected:[] };
