import mongoose from 'mongoose';
import Trash from '../models/Trash.js';
import { actorOf, TRASH_DAYS, notify } from './audit.js';
import { HttpError } from '../utils/http.js';
// Atlas transaction: either both the archive and removal succeed or neither does.
export async function safeTrash(req, Model, kind, check = async () => {}) {
  let doc;
  await mongoose.connection.transaction(async session => {
    doc = await Model.findById(req.params.id).session(session);
    if (!doc) throw new HttpError(404, 'Record not found');
    await check(doc, session);
    await Trash.create([{ kind, originalId: doc._id, name: doc.name || doc.itemName,
      data: doc.toObject({ flattenMaps: true, virtuals: false, depopulate: true }),
      deletedBy: actorOf(req), expiresAt: new Date(Date.now() + TRASH_DAYS * 86400000) }], { session });
    await doc.deleteOne({ session });
  });
  await notify(req, { action: 'deleted', entity: kind, entityId: doc._id, entityName: doc.name || doc.itemName,
    message: `${req.user.name} moved ${kind.toLowerCase()} "${doc.name || doc.itemName}" to the Recycle Bin` });
}
