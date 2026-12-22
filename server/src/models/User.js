import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import {canViewSubscriptions,canAddSubscriptions} from '../services/subscriptionAccess.js';
import { isScoped, ticketPermissionsFor, TICKET_PERMISSION_KEYS, canReceiveNotifications } from '../services/ticketAccess.js';
import { LEGACY_PERMISSIONS, normalizePermissions, staffCan } from '../services/inventoryPermissions.js';
import { STORED_ROLES } from '../services/userRoles.js';
export const ROLES = STORED_ROLES;

// What a Staff user can be allowed to do. Administrators always have everything.
export const PERMISSIONS = {
  subscriptions: 'View and manage software subscriptions',
  subscriptionsView: 'View subscriptions',
  subscriptionsAdd: 'Add subscriptions',
  inventoryAdd: 'Add inventory items and categories',
  inventoryEdit: 'Edit inventory items and categories',
  assignments: 'Assign and return items',
  delete: 'Delete records (moves them to the Recycle Bin)',
  notifications: 'Receive change notifications',
  recycleBin: 'View and restore from the Recycle Bin (only Administrators can permanently delete)',
  users: 'Manage Staff login accounts',
};
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS);
export const DEFAULT_STAFF_PERMISSIONS = ['inventoryAdd', 'inventoryEdit', 'assignments', 'delete'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    password: { type: String, required: true, minlength: 6, select: false },
    role: { type: String, enum: ROLES, default: 'Staff' },
    permissions: { type: [{ type: String, enum: [...ALL_PERMISSIONS, ...LEGACY_PERMISSIONS] }], default: () => [...DEFAULT_STAFF_PERMISSIONS] },
    departmentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Department' }],
    ticketHandler: { type: Boolean, default: false }, // legacy compatibility
    ticketPermissions: { type: [{type:String,enum:TICKET_PERMISSION_KEYS}], default: undefined },
    phone: { type: String, trim: true, default: '' },
    designation: { type: String, trim: true, default: '' },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
    lastLogin: { type: Date },
    // "Clear all" in the bell: notifications up to this time are hidden from THIS user's bell (others still see them)
    notificationsClearedAt: { type: Date },
  },
  { timestamps: true }
);

// Hash password whenever it is set or changed
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.checkPassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.methods.can = function (perm) {
  if (perm === 'subscriptionsView') return canViewSubscriptions(this);
  if (perm === 'subscriptionsAdd') return canAddSubscriptions(this);
  if (perm === 'users') return this.role === 'Admin';
  if (perm === 'notifications') return canReceiveNotifications(this);
  if (TICKET_PERMISSION_KEYS.includes(perm)) return ticketPermissionsFor(this).includes(perm);
  if (isScoped(this)) return false;
  return this.role === 'Admin' || staffCan(this.permissions, perm, ALL_PERMISSIONS);
};

userSchema.methods.toJSON = function () {
  const o = this.toObject();
  delete o.password;
  o.permissions = normalizePermissions(o.permissions, ALL_PERMISSIONS);
  o.effectiveTicketPermissions = ticketPermissionsFor(this);
  o.effectivePermissions = [...ALL_PERMISSIONS,...TICKET_PERMISSION_KEYS].filter(p=>this.can(p));
  return o;
};

export default mongoose.model('User', userSchema);
