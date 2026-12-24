import test from 'node:test';
import assert from 'node:assert/strict';
import { isAvailableAsset } from '../src/components/availableAssets.mjs';
test('only active unassigned and usable inventory appears in assignments', () => {
 const rows = [
  {name:'available',status:'Active',availableQuantity:1},
  {name:'assigned',status:'Active',availableQuantity:0},
  {name:'damaged',status:'Active',availableQuantity:0},
  {name:'lost',status:'Active',availableQuantity:0},
  {name:'inactive',status:'Inactive',availableQuantity:1}
 ];
 assert.deepEqual(rows.filter(isAvailableAsset).map(r=>r.name),['available']);
});
