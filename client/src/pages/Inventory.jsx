import { useMemo, useState, lazy, Suspense, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, downloadCSV } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import { ActionMenu, Empty, Field, Modal, StatusBadge, useAsync, useToast } from '../components/ui.jsx';
import { ReportDamageForm } from '../components/RepairForms.jsx';
// Loaded only when Import is clicked (keeps the Excel/CSV code out of the first page load)
const ImportDialog = lazy(() => import('../components/ImportDialog.jsx'));
import { CategoryCards } from './Dashboard.jsx';
import { summarizeInventory } from '../utils/categoryCards.mjs';
import { useCategories } from '../categories.jsx';
import { BulkBar, CheckAll, CheckCell, Pagination, SortTh, usePagination, useSelection, useSort } from '../components/table.jsx';
import { tw } from '../components/tw.js';
import { TableSkeleton } from '../components/Skeleton.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import { useUrlParam } from '../components/useUrlParam.js';
import Img from '../components/Img.jsx';

// Item form -> multipart/form-data. The picture goes as a real file in field "image";
// specs (an object) is sent as a JSON string.
// Picture formats the server accepts (server/src/middleware/upload.js)
const IMAGE_TYPES = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WEBP', 'image/gif': 'GIF' };
const IMAGE_MAX_MB = 5;

function toFormData(body, file, removeImage) {
  const fd = new FormData();
  Object.entries(body).forEach(([k, v]) => {
    if (k === 'image' || v === undefined || v === null) return;
    fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  });
  if (file) fd.append('image', file);
  else if (removeImage) fd.append('removeImage', 'true'); // edit: picture removed
  return fd;
}

// Dropdown of the values set up in Inventory → Manage Categories (no free typing).
// An old value that is no longer in the list is kept as an option so editing never loses it.
function Pick({ value, options, onChange, placeholder = 'Select…', required, disabled }) {
  const opts = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <SearchSelect
      options={opts.map((o) => ({ value: o, label: o }))}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      required={required}
      disabled={disabled}
      emptyText="Nothing matches"
    />
  );
}

const toDateInput = (d) => (d ? String(d).slice(0, 10) : '');

export function ItemForm({ initial, selectedRow, onSaved, onCancel }) {
  const toast = useToast();
  const editing = Boolean(initial?._id);
  const shared = editing && Number(initial.totalQuantity) > 1;
  const serialLocked = editing && (
    Boolean(initial.serialNumber) ||
    initial.totalQuantity !== 1 ||
    Number(initial.assignedQuantity || 0) > 0 ||
    Number(initial.outOfServiceQuantity || 0) > 0
  );
  const [imageFile, setImageFile] = useState(null); // new picture chosen (sent as a file)
  const [form, setForm] = useState({
    category: initial?.category || '',
    subCategory: initial?.subCategory || '',
    serialNumber: initial?.serialNumber || '',
    brand: initial?.brand || '',
    model: initial?.model || '',
    name: initial?.name || '',
    specs: { ...(initial?.specs || {}) },
    totalQuantity: initial?.totalQuantity ?? 1,
    unit: initial?.unit || 'pcs',
    unitPrice: initial?.unitPrice ?? '',
    vendor: initial?.vendor || '',
    purchaseDate: toDateInput(initial?.purchaseDate),
    warrantyUntil: toDateInput(initial?.warrantyUntil),
    description: initial?.description || '',
    image: /\/static\/default-item\.png$/.test(initial?.image || '') ? '' : initial?.image || '', // missing file -> no picture
  });
  const [saving, setSaving] = useState(false);
  const { can } = useAuth();
  const cats = useCategories();
  const cfg = cats.byName(form.category) || { subCategories: [], brands: [], fields: [] };
  // Spec fields for this category; fields marked "Show for" appear only for those sub-categories
  const configuredFields = cats.fieldsFor(form.category, form.subCategory);
  // Keep existing specifications even if a category field was renamed/removed.
  const sameType = editing && form.category === initial.category && form.subCategory === (initial.subCategory || '');
  const knownFields = new Set(configuredFields.map(f => f.key));
  const legacyFields = sameType ? Object.keys(initial.specs || {})
    .filter(key => !knownFields.has(key))
    .map(key => ({
      key,
      label: initial.specDetails?.find(f => f.key === key)?.label || key,
      type: 'text'
    })) : [];
  const specFields = [...configuredFields, ...legacyFields];
  const update = (patch) => setForm((f) => ({ ...f, ...patch }));
  const set = (k) => (e) => update({ [k]: e.target.value });
  const setSpec = (k, v) => setForm((f) => ({ ...f, specs: { ...f.specs, [k]: v } }));

  const onCategory = (category) => update({ category, subCategory: '', brand: '', specs: {} });

  const submit = async (e) => {
    e.preventDefault();
    if (shared && !window.confirm(
      'Save these shared details for all ' + initial.totalQuantity + ' units of this inventory record?'
    )) return;
    setSaving(true);
    try {
      // Only send specs that belong to the chosen category / sub-category and have a value
      const specs = Object.fromEntries(specFields.map((f) => [f.key, form.specs[f.key]]).filter(([, v]) => v !== undefined && v !== ''));
      const body = { ...form, specs, totalQuantity: Number(form.totalQuantity) };
      // Never send a projected assignment serial or revalidate an unchanged legacy serial.
      if (editing && (serialLocked || !form.serialNumber.trim() || form.serialNumber === initial.serialNumber)) delete body.serialNumber;
      const payload = toFormData(body, imageFile, editing && !form.image && !!initial.image);
      const saved = editing ? await api.updateItem(initial._id, payload) : await api.createItem(payload);
      toast(editing ? 'Item updated' : 'Item added to inventory');
      onSaved(saved);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 !gap-[18px]">
      {selectedRow?.holderName && (
        <div className="rounded-xl border border-line bg-paper p-3 text-sm">
          <strong>Assigned to:</strong> {selectedRow.holderName}
          {selectedRow.holderCode && <> · {selectedRow.holderCode}</>}
          {selectedRow.departmentName && <> · {selectedRow.departmentName}</>}
        </div>
      )}
      {shared && (
        <div className="rounded-xl border border-line bg-paper p-3 text-sm">
          This is a shared inventory record for {initial.totalQuantity} units.
          Saving these details updates every unit linked to this record. Individual serials and assignments will not change.
        </div>
      )}
      {/* 1. What is it */}
      <div className="flex flex-col gap-3.5 p-4 border border-line rounded-xl [&_h4]:m-0 [&_h4]:flex [&_h4]:items-center [&_h4]:gap-2 [&_h4]:text-sm [&_h4]:font-semibold">
        <h4><span className="grid place-items-center w-[22px] h-[22px] rounded-full bg-brand text-white text-xs">1</span> Item Type</h4>
        <div className={tw.grid2}>
          <Field
            label="Category"
            required
            hint={(can('inventoryAdd') || can('inventoryEdit')) ? <>Missing one? <Link to="/inventory/categories">Manage categories</Link></> : undefined}
          >
            <Pick
              value={form.category}
              options={cats.names}
              onChange={onCategory}
              placeholder={cats.loading ? 'Loading…' : 'Select category…'}
              required
              disabled={editing && initial.assignedQuantity > 0}
            />
          </Field>
          <Field label="Sub-category" required>
            <Pick value={form.subCategory} options={cfg.subCategories} onChange={(v) => update({ subCategory: v })} required disabled={!form.category} />
          </Field>
          <Field label="Brand / Company" required={cfg.brands.length > 0}>
            {cfg.brands.length || !form.category ? (
              <Pick value={form.brand} options={cfg.brands} onChange={(v) => update({ brand: v })} required disabled={!form.category} />
            ) : (
              <input value={form.brand} onChange={set('brand')} placeholder="Optional" />
            )}
          </Field>
          <Field label="Serial Number" required={!editing} hint={serialLocked ? 'Existing serial is read-only; assignment and inventory identity are preserved.' : 'Unique number for this physical asset.'}>
            <input value={serialLocked ? (selectedRow?.serialNumber || form.serialNumber) : form.serialNumber} onChange={set('serialNumber')} required={!editing} readOnly={serialLocked} maxLength={200} placeholder={serialLocked ? 'Not recorded' : 'Enter unique serial number'} />
          </Field>
          <Field label="Model Number">
            <input value={form.model} onChange={set('model')} placeholder="e.g. Latitude 5550" />
          </Field>
          <Field label="Item Name" required>
            <input value={form.name} onChange={set('name')} required placeholder="Enter item name" />
          </Field>
        </div>
      </div>

      {/* 2. Category-specific specs */}
      {specFields.length > 0 && (
        <div className="flex flex-col gap-3.5 p-4 border border-line rounded-xl [&_h4]:m-0 [&_h4]:flex [&_h4]:items-center [&_h4]:gap-2 [&_h4]:text-sm [&_h4]:font-semibold">
          <h4><span className="grid place-items-center w-[22px] h-[22px] rounded-full bg-brand text-white text-xs">2</span> {form.category} Specifications</h4>
          <div className="grid grid-cols-3 gap-3.5 max-md:grid-cols-2 max-sm:grid-cols-1">
            {specFields.map((f) => (
              <Field key={f.key} label={f.label}>
                {f.type === 'select' ? (
                  <Pick value={form.specs[f.key] || ''} options={f.options} onChange={(v) => setSpec(f.key, v)} />
                ) : (
                  <input
                    type={f.type === 'number' ? 'number' : 'text'}
                    value={form.specs[f.key] || ''}
                    onChange={(e) => setSpec(f.key, e.target.value)}
                    placeholder={f.placeholder}
                  />
                )}
              </Field>
            ))}
          </div>
        </div>
      )}

      {/* 3. Stock & purchase */}
      <div className="flex flex-col gap-3.5 p-4 border border-line rounded-xl [&_h4]:m-0 [&_h4]:flex [&_h4]:items-center [&_h4]:gap-2 [&_h4]:text-sm [&_h4]:font-semibold">
        <h4><span className="grid place-items-center w-[22px] h-[22px] rounded-full bg-brand text-white text-xs">{specFields.length ? 3 : 2}</span> Stock & Purchase</h4>
        <div className="grid grid-cols-3 gap-3.5 max-md:grid-cols-2 max-sm:grid-cols-1">
          <Field
            label="Total Quantity"
            required
            hint={editing && initial.totalQuantity !== 1 ? 'Existing inventory quantity is preserved.' : 'One physical asset per record.'}
          >
            <input type="number" value={form.totalQuantity} readOnly required />
          </Field>
          <Field label="Unit">
            <select value={form.unit} onChange={set('unit')}>
              {['pcs', 'set', 'box', 'unit'].map((u) => <option key={u}>{u}</option>)}
            </select>
          </Field>
          <Field label="Unit Price (₹)" required>
            <input type="number" min="0" step="0.01" value={form.unitPrice} onChange={set('unitPrice')} placeholder="e.g. 65000" required />
          </Field>
          <Field label="Vendor / Supplier">
            <input value={form.vendor} onChange={set('vendor')} placeholder="Optional" />
          </Field>
          <Field label="Purchase Date">
            <input type="date" value={form.purchaseDate} onChange={set('purchaseDate')} />
          </Field>
          <Field label="Warranty Until">
            <input type="date" value={form.warrantyUntil} onChange={set('warrantyUntil')} min={form.purchaseDate || undefined} />
          </Field>

        </div>
      </div>

      {/* 4. Extras */}
      <div className="grid grid-cols-[1fr_170px] gap-5 max-md:grid-cols-1">
        <Field label="Description / Notes (Optional)">
          <textarea rows={5} value={form.description} onChange={set('description')} placeholder="Configuration notes…" />
        </Field>
        <div className="flex flex-col gap-1.5">
          <label className="flex flex-col items-center justify-center gap-2 h-[170px] p-3 rounded-xl border border-dashed border-[#C9D2CD] bg-paper text-muted text-center cursor-pointer hover:border-brand [&_img]:max-w-full [&_img]:max-h-[100px] [&_img]:object-contain">
            <Img src={form.image} fallback={<Icon name="image" size={40} />} />
            <span className="text-brand font-medium">{form.image ? 'Change Image' : 'Upload Image'}</span>
            <span className="text-[11.5px]">{Object.values(IMAGE_TYPES).join(', ')} · max {IMAGE_MAX_MB} MB</span>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
              hidden
              onChange={(e) => {
                const file = e.target.files[0];
                e.target.value = ''; // lets you pick the same file again after an error
                if (!file) return;
                if (!IMAGE_TYPES[file.type])
                  return toast(`"${file.name}" is not allowed. Use ${Object.values(IMAGE_TYPES).join(', ')} (iPhone HEIC photos: share or save them as JPG first).`, 'error');
                if (file.size > IMAGE_MAX_MB * 1024 * 1024)
                  return toast(`Image is ${(file.size / 1048576).toFixed(1)} MB — the limit is ${IMAGE_MAX_MB} MB`, 'error');
                setImageFile(file);
                setForm((f) => ({ ...f, image: URL.createObjectURL(file) })); // preview only; the file itself is sent as form-data
              }}
            />
          </label>
          {form.image && (
            <button type="button" className="self-center bg-transparent border-0 p-0 text-[12.5px] text-danger underline cursor-pointer"
              onClick={() => { setImageFile(null); setForm((f) => ({ ...f, image: '' })); }}>
              Remove image
            </button>
          )}
        </div>
      </div>

      <div className={tw.formActions}>
        <button type="button" className={tw.btn} onClick={onCancel}>Cancel</button>
        <button className={tw.btnPrimary} disabled={saving}>{saving ? 'Saving…' : 'Save Item'}</button>
      </div>
    </form>
  );
}

export default function Inventory() {
  const toast = useToast();
  const { can, isAdmin } = useAuth();
  const canManage = can('inventoryEdit');
  const canAdd = can('inventoryAdd');
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [brand, setBrand] = useState('');
  useUrlParam('search', setSearch); // from the global search
  useUrlParam('category', (v) => { setCategory(v); setBrand(''); });
  const [status, setStatus] = useState('Active'); // Active | Inactive | All
  useUrlParam('status', v => setStatus(v === 'Low' ? 'Active' : v));
  const [modal, setModal] = useState(null); // {type, item}
  // /inventory?add=<Category> (from Manage Categories): open "Add Inventory Item" with that category chosen
  const [urlParams, setUrlParams] = useSearchParams();
  useEffect(() => {
    const cat = urlParams.get('add');
    if (cat === null) return;
    if (canAdd) setModal({ type: 'form', category: cat });
    const next = new URLSearchParams(urlParams);
    next.delete('add');
    setUrlParams(next, { replace: true }); // so a refresh doesn't open it again
  }, [urlParams]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error, reload } = useAsync(api.inventoryAssetUnits);
  const items = data?.items;
  const unitRows = data?.rows || [];
  const sourceById = useMemo(()=>new Map((items||[]).map(i=>[i._id,i])),[items]);
  // Opened from another page with an item already chosen:
  //   ?stock=<id>  -> legacy links locate the item
  //   ?damage=<id> -> "Mark damaged / lost" form for that item
  //   ?open=<id>   -> show that item in the list (global search)
  useEffect(() => {
    if (!items) return;
    const keys = ['stock', 'damage', 'open'].filter((k) => urlParams.get(k));
    if (!keys.length) return;
    const next = new URLSearchParams(urlParams);
    keys.forEach((k) => {
      const item = items.find((i) => i._id === urlParams.get(k));
      next.delete(k);
      if (!item) return;
      if (k === 'damage') setModal({ type: 'damage', item });
      else {
        setSearch(item.serialNumber || item.name);
        setStatus(item.status === 'Inactive' ? 'Inactive' : 'Active');
        setCategory('All');
        setBrand('');
      }
    });
    setUrlParams(next, { replace: true });
  }, [items, urlParams]); // eslint-disable-line react-hooks/exhaustive-deps
  const { names, specSummary, icon } = useCategories();

  // Use actual item counters, including department allocations and repairs.
  const summary = useMemo(() => summarizeInventory(items || []), [items]);

  // Show each actual brand once, limited to the selected category.
  const brandOptions = useMemo(() => {
    if (!category || category === 'All') return [];
    const unique = new Map();
    for (const i of items || []) {
      if (i.category !== category) continue;
      const label = String(i.brand || '').trim();
      if (label && !unique.has(label.toLowerCase())) unique.set(label.toLowerCase(), label);
    }
    return [{ value: '', label: 'All Brands' }, ...[...unique.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }))];
  }, [items, category]);
  useEffect(() => {
    if (items && brand && !brandOptions.some((b) => b.value === brand)) setBrand('');
  }, [items, brand, brandOptions]);

  const filtered = useMemo(
    () => unitRows.filter(
      (i) =>
        (category === 'All' || i.category === category) &&
        (category === 'All' || !brand || String(i.brand || '').trim().toLowerCase() === brand) &&
        (status === 'All' || (i.status || 'Active') === status) &&
        [i.name, i.serialNumber, i.brand, i.model, i.holderName, i.holderCode, i.departmentName].some(v => String(v || '').toLowerCase().includes(search.toLowerCase()))
    ),
    [unitRows, category, brand, status, search]
  );
  const { sorted, sort, toggle } = useSort(filtered);
  const sel = useSelection(sorted);
  const pg = usePagination(sorted);

  const handleCategoryClick = (name) => {
    setCategory(name);
    setBrand('');
    setSearch('');
    setStatus('All');
    sel.clear();
    pg.setPage(1);
    const next = new URLSearchParams();
    next.set('category', name);
    next.set('status', 'All');
    next.set('search', '');
    setUrlParams(next);
    requestAnimationFrame(() => document.getElementById('inventory-items')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };


  // Inventory is never deleted: items are marked Inactive (kept with full history) and can be re-activated
  const setStatusFor = async (rows, to) => {
    if (rows.some(r=>r.legacyGrouped||r.needsReview)) return toast('Grouped legacy assets must be reconciled before individual status changes','error');
    if (!rows.length) return toast(`Selected items are already ${to}`, 'error');
    if (to === 'Inactive') {
      // Items still with employees can't be retired — they must be returned first
      const held = rows.filter((r) => r.assignedQuantity > 0);
      if (held.length) {
        toast(`${held.length === 1 ? `"${held[0].name}" is` : `${held.length} items are`} still with employees — get ${held.length === 1 ? 'it' : 'them'} returned before making ${held.length === 1 ? 'it' : 'them'} Inactive`, 'error');
        rows = rows.filter((r) => !r.assignedQuantity);
        if (!rows.length) return;
      }
    }
    if (to === 'Inactive' && !confirm(`Mark ${rows.length === 1 ? `"${rows[0].name}"` : `${rows.length} items`} Inactive?\n\nInactive items stay in the system with their history but can't be assigned until made Active again.`)) return;
    const results = await Promise.allSettled(rows.map((r) => api.setItemStatus(r._id, to)));
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    toast(ok === rows.length ? `${ok} item(s) marked ${to}` : `${ok} of ${rows.length} marked ${to}`, ok ? 'success' : 'error');
    sel.clear();
    reload();
  };

  const removeItem = async (i) => {
    if (!confirm(`Move "${i.name}" to the Recycle Bin?`)) return;
    try { await api.deleteItem(i._id); toast('Item moved to Recycle Bin'); sel.clear(); reload(); }
    catch (err) { toast(err.message,'error'); }
  };
  const bulkExport = () =>
    downloadCSV('inventory-selected.csv', sel.selectedRows.map((i) => ({
      Item: i.name, "Serial Number": i.serialNumber || '', Employee: i.holderName, 'Employee ID': i.holderCode, Department: i.departmentName, Category: i.category, Total: i.totalQuantity, Assigned: i.assignedQuantity, Available: i.availableQuantity, Unit: i.unit,
    })));

  const openInventoryEdit = (row) => {
    if (!canManage || row.status === 'Inactive' || row.needsReview) return;
    const item = sourceById.get(row.sourceItemId);
    if (!item || item.status === 'Inactive') {
      toast('Inventory record is unavailable. Refresh and try again.', 'error');
      return;
    }
    // The table can have synthetic row IDs. The form always saves the actual item ID.
    setModal({ type: 'form', item, selectedRow: row });
  };

  const close = () => setModal(null);
  const done = () => { close(); reload(); };

  return (
    <>
      <div className={tw.pageHead}>
        <h1>Inventory</h1>
        {(canManage || canAdd) && <div className="flex items-center gap-2.5 flex-wrap">
          <Link className={tw.btn} to="/inventory/categories">
            <Icon name="edit" size={18} /> Manage Categories
          </Link>
          {canAdd && <><button className={tw.btn} onClick={() => setModal({ type: 'import' })}>
            <Icon name="upload" size={18} /> Import
          </button>
          <button className={tw.btnPrimary} onClick={() => setModal({ type: 'form' })}>
            <Icon name="plus" size={18} /> Add Inventory Item
          </button></>}
        </div>}
      </div>

      <CategoryCards data={summary} onCategoryClick={handleCategoryClick} />

      <section id="inventory-items" className={`${tw.card} scroll-mt-24`}>
        <div className={tw.cardHead}>
          <h2>Inventory Items</h2>
          <div className={tw.filters}>
            <div className={tw.search}>
              <Icon name="search" size={16} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search item, serial or employee…" />
            </div>
            <div className="w-[200px] max-md:w-full">
              <SearchSelect options={[{ value: 'All', label: 'All Categories' }, ...names.map((c) => ({ value: c, label: c }))]} value={category} onChange={(v) => { setCategory(v || 'All'); setBrand(''); }} placeholder="All Categories" emptyText="No category matches" />
            </div>
            {category && category !== 'All' && (
              <div className="w-[180px] max-md:w-full">
                <SearchSelect options={brandOptions} value={brand} onChange={(v) => { setBrand(v || ''); sel.clear(); pg.setPage(1); }} placeholder="All Brands" emptyText="No brand matches" />
              </div>
            )}
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
              <option value="Active">Active items</option>
              <option value="Inactive">Inactive items</option>
              <option value="All">All statuses</option>
            </select>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : error ? (
          <div className="text-danger p-6">{error.message}</div>
        ) : !filtered.length ? (
          <Empty>{items.length ? (status === 'Inactive' ? 'No inactive items.' : 'No items match your filters.') : 'No inventory yet — add your first item.'}</Empty>
        ) : (
          <>
          <div className={tw.tableWrap}>
            <BulkBar sel={sel}>
              <button className={tw.btnSm} onClick={bulkExport}><Icon name="download" size={14} /> Export CSV</button>
              {canManage && sel.selectedRows.every(r=>!r.legacyGrouped&&!r.needsReview) && status !== 'Inactive' && <button className={tw.btnSm} onClick={() => setStatusFor(sel.selectedRows.filter((r) => r.status !== 'Inactive'), 'Inactive')}>Mark Inactive</button>}
              {canManage && sel.selectedRows.every(r=>!r.legacyGrouped&&!r.needsReview) && status !== 'Active' && <button className={tw.btnSm} onClick={() => setStatusFor(sel.selectedRows.filter((r) => r.status === 'Inactive'), 'Active')}>Mark Active</button>}
            </BulkBar>
            <table className={tw.table}>
              <thead>
                <tr>
                  <CheckAll sel={sel} />
                  <th>#</th>
                  <SortTh label="Item Name" field="name" sort={sort} onSort={toggle} />
                  <SortTh label="Serial Number" field="serialNumber" sort={sort} onSort={toggle} />
                  <SortTh label="Category" field="category" sort={sort} onSort={toggle} />
                  <SortTh label="Total Quantity" field="totalQuantity" sort={sort} onSort={toggle} className="text-right tabular-nums" />
                  <SortTh label="Assigned to" field="holderName" sort={sort} onSort={toggle} />
                  <SortTh label="Department" field="departmentName" sort={sort} onSort={toggle} />
                  <SortTh label="Available" field="availableQuantity" sort={sort} onSort={toggle} className="text-right tabular-nums" />
                  <th>Unit</th><th>Status</th><th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pg.pageRows.map((i, idx) => (
                  <tr key={i._id} className={`${sel.selected.has(i._id) ? 'selected' : ''} ${i.status === 'Inactive' ? 'opacity-60' : ''}`}>
                    <CheckCell sel={sel} id={i._id} />
                    <td className="text-muted">{(pg.page - 1) * pg.size + idx + 1}</td>
                    <td>
                      <div className={tw.itemCell}>
                        <Img src={i.image} fallback={<Icon name={icon(i.category)} size={22} className="text-brand" />} />
                        <div>
                          {i.name}
                          <small>{[i.subCategory, i.brand && i.model ? `${i.brand} ${i.model}` : i.brand].filter(Boolean).join(' · ')}</small>
                          {specSummary(i) && <small>{specSummary(i)}</small>}
                        </div>
                      </div>
                    </td>
                    <td>{i.serialNumber || <span className="text-muted">Not recorded</span>}{i.serialConflict && <small className="block text-danger">Duplicate serial — review</small>}</td>
                    <td>{i.category}</td>
                    <td className="text-right tabular-nums">{i.totalQuantity}</td>
                    <td>
                      {i.holderCode ? <Link to={`/employees/${encodeURIComponent(i.holderCode)}`}>{i.holderName}<small className="block text-muted">{i.holderCode}</small></Link> : i.holderName || '—'}
                      {i.needsReview && <small className="block text-danger">Verify existing counts</small>}
                    </td>
                    <td>{i.departmentName || '—'}</td>
                    <td className={`text-right tabular-nums font-semibold ${i.availableQuantity <= 0 ? 'text-danger' : 'text-ok'}`}>
                      {i.availableQuantity}
                      {i.outOfServiceQuantity > 0 && <small className="block text-[11.5px] font-normal text-warn whitespace-nowrap">{i.outOfServiceQuantity} in repair</small>}
                    </td>
                    <td>{i.unit}</td>
                    <td>{i.status === 'Inactive' ? <StatusBadge status='Inactive' /> : <span className={i.assetState==='Available'?'text-ok':i.assetState==='Assigned'?'text-brand':'text-warn'}>{i.assetState}</span>}</td>
                    <td className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                     {i.assetState === 'Assigned' && i.holderCode ? (
                      <Link
                        className={tw.btnSm}
                        to={`/employees/${encodeURIComponent(i.holderCode)}`}
                      >
                        View employee
                      </Link>
                    ) : i.legacyGrouped || i.needsReview ? (
                        i.needsReview ? <span className="text-xs text-muted">Needs review</span> :
                        can('assignments') && i.status !== 'Inactive' && i.availableQuantity > 0 ? <button className={tw.btnSm} onClick={()=>navigate(`/assignments/new?item=${i.sourceItemId}`)}>Assign</button> :
                        i.holderCode ? <Link className={tw.btnSm} to={`/employees/${encodeURIComponent(i.holderCode)}`}>View employee</Link> :
                        <span className="text-xs text-muted">Legacy record</span>
                      ) : <ActionMenu
                        actions={
                          i.status === 'Inactive'
                            ? // Inactive = frozen: nothing can be done until it's made Active again
                              [canManage && { label: 'Mark Active', icon: 'check', onClick: () => setStatusFor([i], 'Active') }, isAdmin && { label: 'Delete', icon: 'trash', danger: true, onClick: () => removeItem(i) }]
                            : [
                                can('assignments') && i.availableQuantity > 0 && { label: 'Assign to employee', icon: 'arrow', onClick: () => navigate(`/assignments/new?item=${i._id}`) },
                                canManage && (i.availableQuantity > 0 || i.assignedQuantity > 0) && { label: 'Mark damaged / lost', icon: 'alert', onClick: () => setModal({ type: 'damage', item: i }) },
                                canManage && { label: 'Edit', icon: 'edit', onClick: () => openInventoryEdit(i) },
                                canManage && (i.assignedQuantity > 0
                                  ? { label: `Mark Inactive (return ${i.assignedQuantity} first)`, icon: 'x', disabled: true, title: 'Still with employees — get it returned before making it Inactive' }
                                  : { label: 'Mark Inactive', icon: 'x', danger: true, onClick: () => setStatusFor([i], 'Inactive') }),
                                isAdmin && { label: 'Delete (mark Inactive first)', icon: 'trash', disabled: true, danger: true },
                              ]
                        }
                      />}
                      {canManage && i.status !== 'Inactive' && !i.needsReview &&
                        (i.legacyGrouped || (i.assetState === 'Assigned' && i.holderCode)) &&
                        sourceById.has(i.sourceItemId) && (
                          <button type="button" className={tw.btnSm} onClick={() => openInventoryEdit(i)}>
                            {i.legacyGrouped ? 'Edit shared' : 'Edit'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination pg={pg} label="items" />
          </>
        )}
      </section>

      {modal?.type === 'form' && (modal.item ? canManage : canAdd) && (
        <Modal title={modal.item ? (modal.item.totalQuantity > 1 ? 'Edit Shared Inventory Details' : 'Edit Inventory Item') : 'Add Inventory Item'} onClose={close} width={820}>
          <ItemForm
            initial={modal.item || (modal.category ? { category: modal.category } : undefined)}
            selectedRow={modal.selectedRow}
            onSaved={done}
            onCancel={close}
          />
        </Modal>
      )}
      {modal?.type === 'import' && canAdd && (
        <Modal title="Import from Excel / CSV" onClose={close} width={760}>
          <Suspense fallback={<div className="text-muted text-[13px]">Loading…</div>}>
            <ImportDialog initialKind="items" onDone={reload} onClose={close} />
          </Suspense>
        </Modal>
      )}
      {modal?.type === 'damage' && canManage && (
        <Modal title="Mark as damaged or lost" onClose={close} width={500}>
          <ReportDamageForm itemId={modal.item._id} onCancel={close} onDone={done} />
        </Modal>
      )}
    </>
  );
}
