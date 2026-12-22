import mongoose from 'mongoose';
import Department from '../models/Department.js';
import { isScoped,isTicketHandler,canTicket,ticketSettingsForAdminSave } from '../services/ticketAccess.js';
import { Router } from 'express';
import { canAssignRole } from '../services/userRoles.js';
import { listVisibleLoginAccounts } from '../services/userReadAccess.js';
import { requireAdmin } from '../middleware/auth.js';
import { normalizePermissions } from '../services/inventoryPermissions.js';
import User, { PERMISSIONS, ALL_PERMISSIONS } from '../models/User.js';
import { asyncHandler, HttpError, pageParams, paged, pageArray } from '../utils/http.js';
import { diff, moveToTrash, notify } from '../services/audit.js';

const USER_FIELDS = [
  ['departmentIds','Department access'], ['ticketHandler','IT ticket handler'], ['ticketPermissions','Ticket permissions',v=>(v||[]).join(', ')],
  ['name', 'Name'], ['email', 'Email'], ['role', 'Role'], ['status', 'Status'], ['designation', 'Designation'], ['phone', 'Phone'],
  ['permissions', 'Permissions', (v) => (v?.length ? v.join(', ') : 'None')],
];

const cleanPerms = (p, role) => {
  if (!Array.isArray(p)) return undefined;
  const permissions = normalizePermissions(p, ALL_PERMISSIONS.filter(x => x !== 'subscriptions' && x !== 'users'));
  return permissions.filter(x => x !== 'subscriptionsAdd' || (['Staff','Manager','Admin'].includes(role) && permissions.includes('subscriptionsView')));
};

// Only an Administrator can create Administrators or change an Administrator's account
const guardAdminChanges = (req, { targetRole, newRole }) => {
  if (req.user.role === 'Admin') return;
  if (targetRole === 'Admin' || newRole === 'Admin' || isScoped({role:targetRole}) || isScoped({role:newRole}))
    throw new HttpError(403, 'Only an Administrator can create or change privileged or department-scoped accounts');
};

async function scopeFields(req, role, previous) {
  if (req.user.role !== 'Admin') throw new HttpError(403,'Only administrators can edit accounts and ticket access');
  const raw = req.body.departmentIds ?? previous?.departmentIds ?? [];
  if (!Array.isArray(raw) || raw.some(id => !mongoose.isValidObjectId(id))) throw new HttpError(400,'Invalid department selection');
  const ids = [...new Set(raw.map(String))];
  if (isScoped({role}) && (!ids.length || await Department.countDocuments({_id:{$in:ids}}) !== ids.length)) throw new HttpError(400,'Select at least one valid department');
  if (req.body.raiseTickets!==undefined && typeof req.body.raiseTickets!=='boolean') throw new HttpError(400,'Invalid Raise tickets setting');
  const designation=req.body.designation ?? previous?.designation ?? '';
  if(typeof designation!=='string') throw new HttpError(400,'Invalid designation');
  // Only an admin can set this flag, by saving an IT designation. Ignore
  // stale clients' internal permission fields; they are not editable settings.
  const raises=req.body.raiseTickets ?? (previous ? canTicket(previous,'ticketsRaise') : false);
  return {departmentIds:isScoped({role})?ids:[],...ticketSettingsForAdminSave(designation,raises)};

}

// Mounted behind requireAuth; non-admin compatibility read is self-only.
const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.set('Cache-Control','private, no-store');
    const users = await listVisibleLoginAccounts(req.user, () => User.find().sort({ role: 1, name: 1 }));
    const p = pageParams(req.query);
    res.json(p ? pageArray(users, p) : users);
  })
);

// Everything except the self-only list requires Administrator access.
router.use(requireAdmin);
router.get('/permissions', (req, res) => { const { subscriptions, users, ...staffPermissions } = PERMISSIONS; res.json({...staffPermissions,ticketsRaise:'Raise tickets'}); });

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, email, password, role, phone, designation, status } = req.body;
    guardAdminChanges(req, { newRole: role });
    const permissions = cleanPerms(req.body.permissions, role || 'Staff');
    if (!password || String(password).length < 6) throw new HttpError(400, 'Password must be at least 6 characters');
    if (role !== undefined && !canAssignRole(role)) throw new HttpError(400, 'Select Administrator, Staff or Manager');
    const scope = await scopeFields(req, role || 'Staff');
    const user = await User.create({ name, email, password, role, phone, designation, status, ...scope, ...(permissions && { permissions }) });
    await notify(req, {
      action: 'created', entity: 'User', entityId: user._id, entityName: user.name,
      message: `${req.user.name} created ${user.role} login for ${user.name} (${user.email})`,
      changes: diff({}, user.toObject(), USER_FIELDS),
    });
    res.status(201).json(user);
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) throw new HttpError(404, 'User not found');
    const { name, email, role, status, phone, designation, password } = req.body;
    guardAdminChanges(req, { targetRole: user.role, newRole: role });
    if (role !== undefined && !canAssignRole(role, user.role)) throw new HttpError(400, 'Select Administrator, Staff or Manager');
    const permissions = cleanPerms(req.body.permissions, role || user.role);
    const isSelf = String(user._id) === String(req.user._id);
    const before = user.toObject();
    const scope = await scopeFields(req, role || user.role, user);

    // Never let the last active admin lock everyone out
    const demoting = (role && role !== 'Admin') || status === 'Inactive';
    if (user.role === 'Admin' && demoting) {
      if (isSelf) throw new HttpError(400, 'You cannot remove your own admin access or disable yourself');
      const admins = await User.countDocuments({ role: 'Admin', status: 'Active' });
      if (admins <= 1) throw new HttpError(400, 'At least one active administrator is required');
    }

    Object.assign(user, {
      ...scope,
      ...(name !== undefined && { name }),
      ...(email !== undefined && { email }),
      ...(role !== undefined && { role }),
      ...(status !== undefined && { status }),
      ...(phone !== undefined && { phone }),
      ...(designation !== undefined && { designation }),
      ...(permissions && { permissions }),
    });
    if (password) {
      if (String(password).length < 6) throw new HttpError(400, 'Password must be at least 6 characters');
      user.password = password; // hashed by the model
    }
    await user.save();
    const changes = diff(before, user.toObject(), USER_FIELDS);
    if (password) changes.push({ field: 'Password', from: '—', to: 'Reset by admin' });
    if (changes.length)
      await notify(req, {
        action: 'updated', entity: 'User', entityId: user._id, entityName: user.name,
        message: `${req.user.name} updated login for ${user.name} (${changes.map((c) => c.field).join(', ')})`,
        changes,
      });
    res.json(user);
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (String(req.params.id) === String(req.user._id)) throw new HttpError(400, 'You cannot delete your own account');
    const user = await User.findById(req.params.id).select('+password'); // keep hash so a restore can log in again
    if (!user) throw new HttpError(404, 'User not found');
    guardAdminChanges(req, { targetRole: user.role });
    if (isTicketHandler(user) && req.user.role !== 'Admin') throw new HttpError(403,'Only administrators can delete IT ticket handlers');
    if (user.role === 'Admin' && (await User.countDocuments({ role: 'Admin', status: 'Active' })) <= 1)
      throw new HttpError(400, 'At least one active administrator is required');
    await moveToTrash(req, 'User', user, `${user.name} (${user.email})`);
    await notify(req, {
      action: 'deleted', entity: 'User', entityId: user._id, entityName: user.name,
      message: `${req.user.name} deleted login for ${user.name} (${user.email}) — moved to Recycle Bin`,
    });
    res.json({ ok: true });
  })
);

export default router;
