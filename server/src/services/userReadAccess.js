import {canReceiveNotifications} from './ticketAccess.js';
import {HttpError} from '../utils/http.js';

// Mobile clients historically call GET /users even when opening notifications.
// Preserve its response shape without letting a non-admin list other logins.
export async function listVisibleLoginAccounts(user, loadAll) {
  if (user?.role === 'Admin') return loadAll();
  if (user?._id && canReceiveNotifications(user)) return [user];
  throw new HttpError(403, 'You do not have permission to do this');
}
