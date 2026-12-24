import {isScoped,ticketNotificationScope} from '../services/ticketAccess.js';
import { Router } from 'express';
import { unreadNotificationFilters, countUnreadTickets } from '../services/notificationCounts.js';
import Notification from '../models/Notification.js';
import Ticket from '../models/Ticket.js';
import User from '../models/User.js';
import { asyncHandler, pageParams, paged, pageArray } from '../utils/http.js';

// Mounted behind requireAuth + requirePerm(...)
const router = Router();
// Notification counts and lists must never come from a browser/proxy cache.
router.use((req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
// Subscription activity is confidential to administrators.
const visibility = (req) => {
  const u=req.user;
  const tickets=ticketNotificationScope(u);
  if (isScoped(u)) return tickets;
  if (u.role==='Admin') return {action:{$ne:'low_stock'},$nor:[{action:'subscription_renewal',entity:'Subscription','meta.estimated':true}]};
  // Legacy audit access is unchanged; every account can see its authorized ticket notifications only.
  if (!(u.permissions||[]).includes('notifications')) return tickets;
  return {action:{$ne:'low_stock'},$or:[tickets,{entity:{$nin:['Ticket','Subscription']},action:{$ne:'subscription_renewal'},'meta.link':{$ne:'/subscriptions'}}]};
};

// Users with notification permission receive their own changes as well.
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const me = req.user._id;
    const { unread, entity, limit = 100 } = req.query;
    const filter = visibility(req);
    // ?hideCleared=1 (the bell): leave out what this user cleared with "Clear all"
    if (req.query.hideCleared === '1') {
      const u = await User.findById(me).select('notificationsClearedAt').lean();
      if (u?.notificationsClearedAt) filter.createdAt = { $gt: u.notificationsClearedAt };
    }
    if (unread === 'true') filter.readBy = { $ne: me };
    if (entity) filter.$and = [{entity:String(entity)}];
    const p = pageParams(req.query);
    const query = Notification.find(filter).sort({ createdAt: -1 });
    const [list, total] = await Promise.all([
      (p ? query.skip(p.skip).limit(p.limit) : query.limit(Math.min(Number(limit) || 100, 500))).lean(),
      p ? Notification.countDocuments(filter) : 0,
    ]);
    const rows = list.map(({ readBy, ...n }) => ({ ...n, read: readBy.some((id) => String(id) === String(me)) }));
    res.json(p ? paged(rows, total, p) : rows);
  })
);

router.get(
  '/unread-count',
  asyncHandler(async (req, res) => {
    const { total, tickets } = unreadNotificationFilters(visibility(req), req.user._id);
    const [count, ticketCount] = await Promise.all([
      Notification.countDocuments(total),
      countUnreadTickets(req.user,tickets,filter=>Notification.distinct('entityId',filter),filter=>Ticket.countDocuments(filter)),
    ]);
    res.json({ count, ticketCount });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await Notification.updateMany({ ...visibility(req), readBy: { $ne: req.user._id } }, { $addToSet: { readBy: req.user._id } });
    res.json({ ok: true });
  })
);

// "Clear all" in the bell: hide everything up to now from MY bell and mark it read.
// Nothing is deleted — other users still see these, and the Notifications page keeps the full history.
router.post(
  '/clear',
  asyncHandler(async (req, res) => {
    const now = new Date();
    await Promise.all([
      User.updateOne({ _id: req.user._id }, { $set: { notificationsClearedAt: now } }),
      Notification.updateMany({ ...visibility(req), readBy: { $ne: req.user._id } }, { $addToSet: { readBy: req.user._id } }),
    ]);
    res.json({ ok: true, clearedAt: now });
  })
);

router.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    await Notification.updateOne({ $and:[visibility(req), {_id:req.params.id}] }, { $addToSet: { readBy: req.user._id } });
    res.json({ ok: true });
  })
);

export default router;
