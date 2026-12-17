// Pure authorization helpers shared by tickets, notification visibility and legacy route guards.
export const SCOPED_ROLES = ['Manager', 'Department User'];
export const isScoped = u => SCOPED_ROLES.includes(u?.role);
export const isTicketHandler = u => u?.role === 'Admin' || u?.ticketHandler === true;
export const departmentScope = u => (u?.departmentIds || []).map(String);
export const canViewDepartment = (u, id) => !isScoped(u) || departmentScope(u).includes(String(id));
export const ticketScope = u => isTicketHandler(u) ? {} : u.role === 'Manager'
  ? { department: { $in: departmentScope(u) } }
  : { createdBy: u._id, ...(isScoped(u) ? { department: { $in: departmentScope(u) } } : {}) };
export const ticketNotificationScope = u => isTicketHandler(u) ? {entity:'Ticket'} : {
  entity:'Ticket', 'meta.requesterId':String(u._id),
  ...(isScoped(u)?{'meta.departmentId':{$in:departmentScope(u)}}:{})
};
export const TICKET_STATUSES = ['Open','Approved','In Progress','Resolved','Rejected'];
export const TICKET_TRANSITIONS = { Open:['Approved','Rejected','In Progress'], Approved:['In Progress','Resolved','Rejected'], 'In Progress':['Resolved','Rejected'], Resolved:[], Rejected:[] };
