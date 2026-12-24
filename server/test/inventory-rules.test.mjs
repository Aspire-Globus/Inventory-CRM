import test from 'node:test';
import assert from 'node:assert/strict';
import { inventorySerial, optionalInventorySerial, assetQuantity, normalizeSerial } from '../src/services/inventoryRules.js';

test('new assets require a real trimmed unique serial', () => {
  assert.equal(inventorySerial('  ASSET-001  '), 'ASSET-001');
  for (const serial of [undefined, '', ' ', 'N/A', 'na', 'X\nY', 'A'.repeat(201)]) {
    assert.throws(() => inventorySerial(serial));
  }
  assert.equal(normalizeSerial('na'), 'N/A'); // legacy assignment compatibility
});
test('new assets allow exactly one unit', () => {
  assert.equal(assetQuantity(), 1);
  assert.equal(assetQuantity('1'), 1);
  for (const n of [0, 2, -1, '', 1.5, null, 'abc']) assert.throws(() => assetQuantity(n));
});

test('optional inventory serial omits blank and legacy placeholders, but validates actual serials', () => {
  for (const v of [undefined,null,'','  ','N/A','na','—','-']) assert.equal(optionalInventorySerial(v), undefined);
  assert.equal(optionalInventorySerial('  Actual-01 '), 'Actual-01');
  assert.throws(() => optionalInventorySerial('x\ny'));
  assert.throws(() => optionalInventorySerial('A'.repeat(201)));
});
