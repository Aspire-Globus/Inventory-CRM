import { useState } from 'react';
import { api } from '../api.js';
import { Field, useToast } from './ui.jsx';
import { tw } from './tw.js';
import SearchSelect from './SearchSelect.jsx';
import { useCategories } from '../categories.jsx';

// Edit only the selected inventory item's configuration; category and stock stay fixed.
export default function ConfigurationForm({ item, assignment, onSerialSaved, onSaved, onCancel }) {
  const cats = useCategories();
  const toast = useToast();
  const cfg = cats.byName(item.category);
  const [form, setForm] = useState({ subCategory: item.subCategory || '', brand: item.brand || '', model: item.model || '', name: item.name, specs: { ...item.specs } });
  const [serialText, setSerialText] = useState(assignment?.serialNumber || (assignment?.serialNumbers?.length === 1 ? assignment.serialNumbers[0] : ''));
  const [serialSaving, setSerialSaving] = useState(false);
  const saveSerials = async () => {
    if (serialSaving || saving || !assignment) return;
    setSerialSaving(true);
    try {
      const serialNumber = serialText.trim();
      if (!serialNumber) throw new Error('Serial Number is required');
      await api.updateAssignmentSerial(assignment._id, serialNumber);
      toast('Serial number updated');
      await onSerialSaved?.();
    } catch (err) { toast(err.message, 'error'); }
    finally { setSerialSaving(false); }
  };
  const [saving, setSaving] = useState(false);
  const fields = cats.fieldsFor(item.category, form.subCategory);
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const pick = (value, options, onChange, required = false) => (
    <SearchSelect value={value} options={[...new Set([...(value ? [value] : []), ...(options || [])])].map((v) => ({ value: v, label: v }))} onChange={onChange} required={required} placeholder="Select…" />
  );
  const submit = async (e) => {
    e.preventDefault();
    if (saving || serialSaving || !cfg) return;
    if ((cfg.subCategories?.length && !form.subCategory) || !form.name.trim() || (cfg.brands?.length && !form.brand)) return toast('Complete the required item details', 'error');
    // Keep legacy specification values; remove known fields that no longer apply.
    const allowed = new Set(fields.map((f) => f.key));
    const known = new Set((cfg.fields || []).map((f) => f.key));
    const specs = Object.fromEntries(Object.entries(form.specs).filter(([k, v]) => (allowed.has(k) || !known.has(k)) && String(v ?? '').trim() !== ''));
    setSaving(true);
    try {
      const updated = await api.updateItem(item._id, { ...form, specs });
      toast('Item configuration updated');
      await onSaved(updated);
    } catch (err) { toast(err.message, 'error'); }
    finally { setSaving(false); }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="m-0 p-3 rounded-lg bg-warn-soft text-warn text-sm">This updates the shared inventory item for all units and existing holders. Stock quantities will not change.</p>
      <div className={tw.grid2}>
        <Field label="Category"><input value={item.category} readOnly className="readonly" /></Field>
        <Field label="Sub-category" required={Boolean(cfg?.subCategories?.length)}>{pick(form.subCategory, cfg?.subCategories, (v) => change('subCategory', v), Boolean(cfg?.subCategories?.length))}</Field>
        <Field label="Brand / Company" required={Boolean(cfg?.brands?.length)}>{cfg?.brands?.length ? pick(form.brand, cfg.brands, (v) => change('brand', v), true) : <input value={form.brand} onChange={(e) => change('brand', e.target.value)} />}</Field>
        <Field label="Model"><input value={form.model} onChange={(e) => change('model', e.target.value)} /></Field>
      </div>
      <Field label="Item Name" required><input value={form.name} onChange={(e) => change('name', e.target.value)} required /></Field>
      {fields.length > 0 && <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">{fields.map((f) => {
        const value = form.specs[f.key] ?? '';
        const setValue = (v) => setForm((old) => ({ ...old, specs: { ...old.specs, [f.key]: v } }));
        return <Field key={f.key} label={f.label}>{f.type === 'select' ? pick(value, f.options, setValue) : <input type={f.type === 'number' ? 'number' : 'text'} value={value} placeholder={f.placeholder} onChange={(e) => setValue(e.target.value)} />}</Field>;
      })}</div>}
      {assignment && <div className="border-t border-line pt-3 flex flex-col gap-2">
        {(assignment.quantity !== 1 || (assignment.serialNumbers || []).length > 1) && <p className="text-sm text-danger">Legacy multi-unit record: reconcile its units before editing a single serial number.</p>}
        <Field label="Serial Number" required hint="Applies only to this assigned unit.">
          <input type="text" maxLength={200} value={serialText} onChange={e => setSerialText(e.target.value)} placeholder="Enter serial number" disabled={serialSaving || saving || assignment.quantity !== 1 || (assignment.serialNumbers || []).length > 1} />
        </Field>
        <button type="button" className={tw.btn} onClick={saveSerials} disabled={serialSaving || saving || !serialText.trim() || assignment.quantity !== 1 || (assignment.serialNumbers || []).length > 1}>{serialSaving ? 'Saving…' : 'Save Serial Number'}</button>
      </div>}
      {!cfg && <p className="text-danger text-sm">Category settings are unavailable. Reload before editing.</p>}
      <div className={tw.formActions}><button type="button" className={tw.btn} onClick={onCancel} disabled={saving || serialSaving}>Cancel</button><button className={tw.btnPrimary} disabled={saving || serialSaving || !cfg}>{saving ? 'Saving…' : 'Save Configuration'}</button></div>
    </form>
  );
}

