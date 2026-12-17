import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { useSelection, CheckCell, CheckAll, BulkBar } from './table.jsx';
import { api, fmtDate } from '../api.js';
import { Empty, Modal, useAsync, useToast } from './ui.jsx';
import { tw } from './tw.js';
import Icon from './Icons.jsx';
import { money } from './RepairForms.jsx';

const fields = [['name','Vendor / company name'],['contactPerson','Contact person'],['phone','Phone number'],['email','Email address'],['address','Address'],['notes','Notes']];
const keyOf = v => v.name.trim().replace(/\s+/g, ' ').toLowerCase();
function VendorForm({ vendor, close, saved }) {
  const [form, setForm] = useState(() => ({...Object.fromEntries(fields.map(([k]) => [k, vendor?.[k] || ''])), active: vendor?.active !== false}));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (vendor?._id) await api.updateRepairVendor(vendor._id, form);
      else await api.createRepairVendor({...form, directory: true});
      toast('Vendor saved'); saved();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <Modal title={vendor ? 'Edit vendor' : 'Add vendor'} onClose={() => !busy && close()}>
    <form className={tw.form} onSubmit={submit}>
      {fields.map(([k,label]) => <label key={k} className="grid gap-1 text-sm font-medium">{label}{k==='name' || k==='phone' ? ' *' : ''}
        {k==='address' || k==='notes' ? <textarea className="border border-line rounded-lg p-2" rows={2} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})} maxLength={k==='notes'?2000:1000}/> : <input className="border border-line rounded-lg p-2" type={k==='email'?'email':k==='phone'?'tel':'text'} required={k==='name'||k==='phone'} readOnly={k==='name' && !!vendor} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})} maxLength={k==='phone'?80:k==='email'?254:200}/>}
      </label>)}
      {vendor && <p className="text-xs text-muted">Vendor names are retained to preserve links to historical repair records.</p>}
      <label className="flex gap-2 items-center"><input type="checkbox" checked={form.active} onChange={e=>setForm({...form,active:e.target.checked})}/> Active vendor</label>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <div className={tw.formActions}><button type="button" className={tw.btn} onClick={close} disabled={busy}>Cancel</button><button className={tw.btnPrimary} disabled={busy}>{busy?'Saving…':'Save Vendor'}</button></div>
    </form>
  </Modal>;
}
export default function RepairVendors({ canEdit, reloadKey, onView }) {
  const {data, loading, error, reload} = useAsync(api.repairVendorDirectory,[reloadKey]);
  const { can } = useAuth();
  const canDelete = canEdit && can('delete');
  const toast = useToast();
  const [deleting,setDeleting] = useState(false);
  const [search,setSearch] = useState('');
  const [selected,setSelected] = useState('');
  const [status,setStatus] = useState('');
  const [editor,setEditor] = useState(null);
  const vendors = data || [];
  const vendor = vendors.find(v=>keyOf(v)===selected);
  const filtered = vendors.filter(v=>[v.name,v.contactPerson,v.phone,v.email].some(t=>String(t||'').toLowerCase().includes(search.trim().toLowerCase())));
  const selectable = filtered.map(v => ({ ...v, _id: keyOf(v) }));
  const sel = useSelection(selectable);
  async function deleteVendors(rows) {
    if (deleting || !canDelete || !rows.length) return;
    const label = rows.length === 1 ? `"${rows[0].name}"` : `${rows.length} selected vendors`;
    if (!confirm(`Move ${label} to the Recycle Bin? Existing repair records and ongoing repairs will not be deleted.`)) return;
    setDeleting(true);
    let deleted = 0;
    const failures = [];
    try {
      for (const v of rows) {
        try {
          await api.deleteRepairVendor(v.name);
          deleted++;
          if (selected === keyOf(v)) setSelected('');
        } catch (err) { failures.push(`${v.name}: ${err.message}`); }
      }
      if (deleted) toast(`${deleted} vendor(s) moved to the Recycle Bin`);
      if (failures.length) toast(failures.join('; '),'error');
    } finally {
      sel.clear();
      reload();
      setDeleting(false);
    }
  }
  const records = (vendor?.records || []).filter(r=>!status || r.status===status);
  const count = (v,s) => v.records.filter(r=>s.includes(r.status)).length;
  const paid = v=>v.records.filter(r=>r.cost!=null).reduce((total,r)=>total+Number(r.cost||0),0);
  return <>
    <section className={tw.card}>
      <div className={tw.cardHead}><div><h3>Repair Vendors ({vendors.length})</h3><p className="text-muted text-sm m-0">Manage vendors and track their repair visits.</p></div><div className={tw.filters}><div className={tw.search}><Icon name="search" size={16}/><input aria-label="Search vendors" placeholder="Search vendors…" value={search} disabled={deleting} onChange={e=>{sel.clear();setSearch(e.target.value);}}/></div>{canEdit && <button className={tw.btnPrimary} disabled={deleting} onClick={()=>setEditor({})}><Icon name="plus" size={16}/> Add Vendor</button>}</div></div>
      {canDelete && !loading && !error && <div className="px-5"><BulkBar sel={sel}><button className={tw.btnSmDanger} disabled={deleting} onClick={()=>deleteVendors(sel.selectedRows)}><Icon name="trash" size={14}/> {deleting?'Deleting…':'Delete selected'}</button></BulkBar></div>}
      {loading ? <p className={tw.loading}>Loading vendors…</p> : error ? <div className="p-5 text-danger">{error.message} <button className={tw.btnSm} onClick={reload}>Retry</button></div> : !filtered.length ? <Empty>No vendors found.</Empty> : <div className={tw.tableWrap}><table className={tw.table}><thead><tr>{canDelete && <CheckAll sel={sel}/>} {['Vendor','Contact','Repair visits','At repair shop','Done','Not repaired','Total paid','Status','Action'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{filtered.map(v=><tr key={keyOf(v)} className={selected===keyOf(v)?'selected':''}>{canDelete && <CheckCell sel={sel} id={keyOf(v)} disabled={deleting}/>}<td><b>{v.name}</b><small className="block text-muted">{v.email}</small></td><td>{v.contactPerson||'—'}<small className="block text-muted">{v.phone}</small></td><td>{v.records.length}</td><td>{count(v,['In repair'])}</td><td>{count(v,['Repaired','Scrapped','Lost'])}</td><td>{count(v,['Not repaired'])}</td><td>{money(paid(v))}</td><td><span className={v.active?'text-ok':'text-muted'}>{v.active?'Active':'Inactive'}</span></td><td><div className="flex gap-2"><button className={tw.btnSm} onClick={()=>{setSelected(keyOf(v));setStatus('')}}>View items</button>{canEdit&&<button className={tw.btnSm} disabled={deleting} onClick={()=>setEditor({vendor:v})}>Edit</button>}{canDelete&&<button className={tw.btnSmDanger} disabled={deleting} onClick={()=>deleteVendors([v])}><Icon name="trash" size={14}/> Delete</button>}</div></td></tr>)}</tbody></table></div>}
    </section>
    {vendor && <section className={tw.card}><div className={tw.cardHead}><div><h3>{vendor.name} — Repair Items</h3><p className="text-muted text-sm m-0">Each repair attempt is listed separately.</p></div><div className={tw.filters}><select aria-label="Repair status" value={status} onChange={e=>setStatus(e.target.value)}>{['','In repair','Repaired','Not repaired','Scrapped','Lost','Damaged'].map(s=><option key={s} value={s}>{s||'All statuses'}</option>)}</select><button className={tw.btn} onClick={()=>setSelected('')}>Close</button></div></div>
      {!records.length?<Empty>No matching repair items.</Empty>:<div className={tw.tableWrap}><table className={tw.table}><thead><tr>{['Item / serial','Employee / department','Issue','Sent on','Expected back','Estimate','Paid','Status','Action'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{records.map(r=><tr key={r.id}><td><b>{r.quantity} × {r.itemName}</b><small className="block text-muted">{r.serialNumber||'Serial unavailable'}</small></td><td>{r.employeeName||'Office stock'}<small className="block text-muted">{r.departmentName}</small></td><td>{r.damageType||r.description||'—'}</td><td>{r.sentAt?fmtDate(r.sentAt):'—'}</td><td>{r.expectedAt?fmtDate(r.expectedAt):'—'}</td><td>{money(r.estimatedCost)}</td><td>{money(r.cost)}</td><td><span className={r.status==='In repair'?'text-[#1D4ED8]':r.status==='Repaired'?'text-ok':'text-warn'}>{r.status}</span></td><td><button className={tw.btnSm} onClick={()=>onView(r.repairId)}>View history</button></td></tr>)}</tbody></table></div>}
    </section>}
    {editor && <VendorForm vendor={editor.vendor} close={()=>setEditor(null)} saved={()=>{setEditor(null);reload()}}/>}
  </>;
}
