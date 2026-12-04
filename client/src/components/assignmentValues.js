export const money = value => value == null || !Number.isFinite(Number(value)) ? '—' : new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'}).format(Number(value));
export const serialLabel = a => a.serialNumber || (a.serialNumbers || []).join(', ') || '—';
export const assignmentPrice = (a, quantity) => { const price = a.item?.unitPrice ?? a.unitPrice; return price == null ? '—' : money(price * quantity); };
