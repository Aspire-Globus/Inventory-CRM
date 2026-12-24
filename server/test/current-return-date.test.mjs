import test from 'node:test';
import assert from 'node:assert/strict';
import { companyDay, currentReturnDate } from '../src/services/returnDate.js';
const now = new Date('2026-12-22T19:00:00Z');
test('local date is India date and date-only submission stays stable', () => {
  assert.equal(companyDay(now), '2026-12-23');
  assert.equal(currentReturnDate('2026-12-23', '2026-12-22', now).toISOString(), '2026-12-23T00:00:00.000Z');
  assert.equal(currentReturnDate(undefined, null, now).toISOString(), '2026-12-23T00:00:00.000Z');
  assert.equal(currentReturnDate('2026-12-22T19:00:00Z', null, now).toISOString(), '2026-12-23T00:00:00.000Z');
});
test('past, future, invalid and before-issue dates are rejected', () => {
  for(const date of ['2026-12-22','2026-12-24','invalid','2026-12-23Tinvalid',null])
    assert.throws(() => currentReturnDate(date, null, now), { status: 400 });
  assert.throws(() => currentReturnDate('2026-12-23','2026-12-24',now),{status:400});
});
