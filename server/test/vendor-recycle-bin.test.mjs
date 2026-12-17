import test from 'node:test';
import assert from 'node:assert/strict';
import { vendorKey, mergeVendorOptions, vendorTombstone, bulkTrashIds } from '../src/services/vendorDirectory.js';

test('deleted vendor not resurrected from historical repairs, including case and whitespace variants', () => {
  const saved = [
    { name:'Keseri', active:false, deletedAt:new Date() },
    { name:'Spur Link', active:true, phone:'123' },
  ];
  const history = [' KESERI ', 'keseri', 'SPUR   LINK', 'Legacy shop', '', null];
  assert.deepEqual(mergeVendorOptions(saved,history), [
    { name:'Legacy shop' }, { name:'Spur Link', active:true, phone:'123' },
  ]);
  assert.equal(vendorKey(' SPUR   LINK '),'spur link');
});

test('inactive but not deleted vendors remain in directory for editing', () => {
  const saved = [{ name:'Inactive', active:false }];
  assert.deepEqual(mergeVendorOptions(saved,['INACTIVE']),saved);
});

test('restoring a vendor makes it visible with its saved details again', () => {
  const restored = { name:'Keseri', phone:'123', active:true };
  assert.deepEqual(mergeVendorOptions([restored],['keseri']),[restored]);
});

test('tombstone clears all contact details but preserves name identity and has no repair updates', () => {
  const now = new Date();
  const patch = vendorTombstone(now);
  assert.deepEqual(patch.$set,{ deletedAt:now,active:false });
  assert.deepEqual(Object.keys(patch.$unset),['contactPerson','phone','email','address','notes']);
  assert.equal('name' in patch.$unset,false);
  assert.equal('normalizedName' in patch.$unset,false);
});

test('bulk purge uses only explicit unique valid ids', () => {
  const a = 'abcdef0123456789abcdef01', b = '0123456789abcdef01234567';
  assert.deepEqual(bulkTrashIds([a,b,a.toUpperCase()]),[a,b]);
});
test('bulk purge rejects empty, invalid, oversized and query injection inputs', () => {
  for (const value of [undefined,{},[],['not-id'],[{$ne:null}],Array(101).fill('abcdef0123456789abcdef01')]) {
    assert.throws(()=>bulkTrashIds(value), /Select 1–100 valid/);
  }
});
