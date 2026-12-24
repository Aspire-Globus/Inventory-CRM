import { HttpError } from '../utils/http.js';

// Company-local dates; timestamps are stored in UTC.
export function companyDay(date = new Date()) {
  const d = new Date(date);
  if (!Number.isFinite(d.getTime())) throw new HttpError(400, 'Invalid date');
  return new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
}
export function currentReturnDate(value, issueDate, now = new Date()) {
  const today = companyDay(now);
  const raw = value === undefined || value === '' ? today : value;
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(raw))
    throw new HttpError(400, 'Invalid date');
  const date = raw.length === 10 ? raw : companyDay(raw);
  if (date !== today)
    throw new HttpError(400, 'Return or report date must be today');
  if (issueDate && date < companyDay(issueDate))
    throw new HttpError(400, 'Return cannot precede issue date');
  return new Date(date + 'T00:00:00.000Z');
}
