import assert from 'node:assert/strict';
import { mergeCategoryCards, summarizeInventory } from '../src/utils/categoryCards.mjs';
const cats = [{name:'New category',createdAt:'2026-12-11'},{name:'Printer',createdAt:'2026-01-01'},{name:'Mouse'},{name:'Desktop System'}];
const items = [{category:'Mouse',totalQuantity:10,assignedQuantity:3,outOfServiceQuantity:2,availableQuantity:5,isLowStock:true},{category:'Mouse',totalQuantity:100,status:'Inactive'},{category:'New category',totalQuantity:4,assignedQuantity:1,availableQuantity:3}];
const rows=mergeCategoryCards(cats,summarizeInventory(items));
assert.deepEqual(rows.map(r=>r.category),['Desktop System','Mouse','Printer','New category']);
assert.equal(rows[0].total,0); assert.equal(rows[0].lowItems,0); assert.equal(rows[1].assigned,3); assert.equal(rows[1].repair,2); assert.equal(rows[1].available,5); assert.equal(rows[1].total,10); assert.equal(rows[3].total,4);
assert.equal(mergeCategoryCards([...cats,{name:'Another',createdAt:'2026-12-12'}],[]).at(-1).category,'Another');
console.log('9 category assertions passed');
