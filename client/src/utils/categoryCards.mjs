// Only ordering is predefined; names and stock are supplied by the APIs.
const groups = [
  ['system','systems','desktop system','desktop systems'],
  ['monitor','monitors','display monitor','display monitors'],
  ['keyboard','keyboards'], ['mouse','mice'],
  ['cable','cables','wire cable','wire cables','wired cable','wired cables','monitor cable','monitor cables'],
  ['headset','headsets'], ['voip headset wire'], ['voip phones','voip phone'],
];
const key = name => String(name ?? '').trim().toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ');
const rank = name => { const i = groups.findIndex(g => g.includes(key(name))); return i < 0 ? groups.length : i; };
const time = c => Date.parse(c?.createdAt) || 0;
export function mergeCategoryCards(categories = [], stock = []) {
  const rows = new Map();
  const ordered = [...categories].sort((a,b) => time(a)-time(b) || (a.order ?? 0)-(b.order ?? 0) || a.name.localeCompare(b.name));
  for (const c of ordered) rows.set(c.name, { category:c.name,total:0,assigned:0,available:0,repair:0,lowItems:0 });
  for (const c of stock) if (c.category) rows.set(c.category,{...c});
  return [...rows.values()].sort((a,b) => rank(a.category)-rank(b.category));
}
export function summarizeInventory(items = []) {
  const rows = new Map();
  for (const i of items) {
    if (i.status === 'Inactive' || !i.category) continue;
    const c = rows.get(i.category) || {category:i.category,total:0,assigned:0,available:0,repair:0,lowItems:0};
    c.total += i.totalQuantity ?? 0;
    c.assigned += i.assignedQuantity ?? 0;
    c.available += i.availableQuantity ?? 0;
    c.repair += i.outOfServiceQuantity ?? 0;
    if (i.isLowStock) c.lowItems++;
    rows.set(i.category,c);
  }
  return [...rows.values()];
}
