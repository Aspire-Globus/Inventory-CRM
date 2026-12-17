import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, fmtDate, today } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Field, Modal, Empty, useToast } from '../components/ui.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import { tw } from '../components/tw.js';

const rowsOf = data => Array.isArray(data) ? data : data?.data || [];
const dateValue = value => value ? String(value).slice(0, 10) : today();
const fields = { departmentId: '', itemId: '', serialNumber: '', issueDate: today(), location: '', notes: '', condition: 'Good', returnDate: today(), photo: '' };

function AssignmentForm({ mode, row, departments, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => ({ ...fields, issueDate: today(), returnDate: today(), ...(row && mode === 'edit' ? { serialNumber: row.serialNumber, location: row.location || '', notes: row.notes || '' } : {}) }));
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(mode === 'add');
  const [saving, setSaving] = useState(false);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (mode !== 'add') return; let alive = true; api.items().then(data => { if (alive) setItems(rowsOf(data).filter(i => i.status === 'Active' && i.availableQuantity > 0)); }).catch(e => { if (alive) setError(e.message); }).finally(() => { if (alive) setLoading(false); }); return () => { alive = false; }; }, [mode]);
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const item = items.find(i => i._id === form.itemId);
  const submit = async e => {
    e.preventDefault(); if (saving || readingPhoto) return;
    setSaving(true); setError('');
    try {
      if (mode === 'add') await api.assignDepartment({ ...form, quantity: 1 });
      else if (mode === 'edit') await api.editDepartmentAssignment(row._id, form);
      else if (mode === 'transfer') await api.transferDepartmentAssignment(row._id, form);
      else await api.returnDepartmentAssignment(row._id, form);
      toast('Department assignment updated successfully', 'success'); onSaved();
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };
  const photoChange = e => {
    const file = e.target.files?.[0]; set('photo', ''); if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) { setError('Choose a PNG, JPEG or WebP photo smaller than 2 MB.'); return; }
    setReadingPhoto(true); setError(''); const reader = new FileReader();
    reader.onload = () => { set('photo', String(reader.result)); setReadingPhoto(false); };
    reader.onerror = () => { setReadingPhoto(false); setError('Unable to read photo'); }; reader.readAsDataURL(file);
  };
  return <Modal title={{add:'Assign item to department',edit:'Edit department assignment',transfer:'Transfer to department',return:'Return / report item'}[mode]} onClose={() => { if (!saving) onClose(); }}>
    <form onSubmit={submit} className={tw.form}>
      {row && <div className={tw.infoBox}><strong>{row.itemName}</strong><div>{row.departmentName} · {row.serialNumber}</div></div>}
      {(mode === 'add' || mode === 'transfer') && <Field label={mode === 'transfer' ? 'Destination department' : 'Department'} required><SearchSelect required value={form.departmentId} onChange={v => set('departmentId', v)} options={departments.filter(d => mode !== 'transfer' || d._id !== row.department).map(d => ({value:d._id,label:d.name}))} placeholder="Search departments…" /></Field>}
      {mode === 'add' && <><Field label="Inventory item" required><SearchSelect required loading={loading} value={form.itemId} onChange={v => set('itemId',v)} options={items.map(i => ({value:i._id,label:i.name,sub:`${i.category} · ${i.availableQuantity} available`}))} placeholder="Search inventory…" /></Field>{item && <div className={tw.infoBox}>{item.availableQuantity} available · Unit price: {item.unitPrice == null ? '—' : `₹${Number(item.unitPrice).toFixed(2)}`}</div>}<p className="text-sm text-muted">One physical unit per assignment, matching the existing serial-number policy.</p></>}
      {(mode === 'add' || mode === 'edit') && <Field label="Serial Number" required hint="Use N/A if the unit has no serial number."><input required maxLength={200} value={form.serialNumber} onChange={e => set('serialNumber',e.target.value)} /></Field>}
      {(mode === 'add' || mode === 'transfer') && <Field label="Issue date" required><input type="date" required value={form.issueDate} min={row ? dateValue(row.issueDate) : undefined} max={today()} onChange={e => set('issueDate',e.target.value)} /></Field>}
      {mode !== 'return' && <Field label="Assigned location"><input value={form.location} onChange={e => set('location',e.target.value)} placeholder="Common area, meeting room…" /></Field>}
      {mode === 'return' && <><Field label="Return date" required><input type="date" required min={dateValue(row.issueDate)} max={today()} value={form.returnDate} onChange={e => set('returnDate',e.target.value)} /></Field><Field label="Condition" required><select value={form.condition} onChange={e => set('condition',e.target.value)}><option>Good</option><option>Damaged</option><option>Lost</option></select></Field>{form.condition === 'Damaged' && <Field label="Damage photo" required hint="PNG, JPEG or WebP, up to 2 MB"><input type="file" accept="image/png,image/jpeg,image/webp" required onChange={photoChange} /></Field>}</>}
      <Field label="Notes"><textarea rows={3} value={form.notes} onChange={e => set('notes',e.target.value)} /></Field>
      {error && <p role="alert" className="text-danger text-sm">{error}</p>}
      <div className={tw.formActions}><button type="button" className={tw.btn} disabled={saving} onClick={onClose}>Cancel</button><button className={tw.btnPrimary} disabled={saving || loading || readingPhoto || (mode === 'return' && form.condition === 'Damaged' && !form.photo)}>{saving ? 'Saving…' : mode === 'add' ? 'Assign Item' : mode === 'edit' ? 'Save Changes' : mode === 'transfer' ? 'Transfer Item' : 'Confirm Return'}</button></div>
    </form>
  </Modal>;
}

export default function DepartmentAssignments({ assignmentTabs } = {}) {
  const { can } = useAuth(); const writable = can('assignments');
  const [departments,setDepartments] = useState([]);
  const [params,setParams] = useSearchParams();
  const dept = params.get('department') || '';
  const setDept = value => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (value) next.set('department', value);
    else next.delete('department');
    return next;
  }, {replace:true});
  const [search,setSearch] = useState(''); const [status,setStatus] = useState('Assigned');
  const [page,setPage] = useState(1); const [data,setData] = useState({data:[],total:0,totalPages:1});
  const [loading,setLoading] = useState(true); const [error,setError] = useState(''); const [version,setVersion] = useState(0);
  const [modal,setModal] = useState(null);
  useEffect(() => { setPage(1); }, [dept]);
  useEffect(() => { let alive = true; api.departments().then(r => { if (alive) setDepartments(rowsOf(r)); }).catch(e => { if (alive) setError(e.message); }); return () => { alive = false; }; }, []);
  useEffect(() => { let alive = true; setLoading(true); setError(''); const timer = setTimeout(() => api.departmentAssignments({ department:dept, search, status, page, limit:25 }).then(r => { if (alive) setData(r); }).catch(e => { if (alive) setError(e.message); }).finally(() => { if (alive) setLoading(false); }), 180); return () => { alive = false; clearTimeout(timer); }; }, [dept,search,status,page,version]);
  const filters = (setter,value) => { setter(value); setPage(1); };
  const saved = () => { setModal(null); setPage(1); setVersion(v => v+1); };
  return <div className="flex flex-col gap-5">
    <div className={tw.pageHead}><div><h1 className="text-2xl font-semibold">Assignments</h1><p className="text-muted text-sm mt-1">Shared inventory assigned directly to departments, separate from employees.</p></div>{writable && <button className={tw.btnPrimary} onClick={() => setModal({mode:'add'})}>+ Assign Item</button>}</div>
    <div className={tw.card}>{assignmentTabs}<div className={tw.tabs}>{[['Assigned','Assigned Items'],['History','History'],['','All Assignments']].map(([v,label]) => <button key={label} className={status===v?'active':''} onClick={() => filters(setStatus,v)}>{label}</button>)}</div>
      <div className={tw.cardHead}><div className={tw.filters}><div className={tw.search}><input aria-label="Search assignments" placeholder="Search item, serial, location…" value={search} onChange={e => filters(setSearch,e.target.value)} /></div><div className="w-64"><SearchSelect value={dept} onChange={v => filters(setDept,v)} options={[{value:'',label:'All Departments'},...departments.map(d=>({value:d._id,label:d.name}))]} placeholder="All Departments" /></div></div><span className="text-muted text-sm">{data.total} records</span></div>
      {error ? <p role="alert" className="p-5 text-danger">{error} <button className={tw.btnSm} onClick={() => setVersion(v=>v+1)}>Retry</button></p> : loading ? <div className={tw.loading}>Loading…</div> : !data.data.length ? <Empty>No department assignments found.</Empty> : <div className={tw.tableWrap}><table className={tw.table}><thead><tr>{['Department','Item','Category','Serial Number','Qty','Price','Location','Issue Date','Status','Notes','Action'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.data.map(r=><tr key={r._id}><td className="font-medium">{r.departmentName}</td><td>{r.itemName}</td><td>{r.category}</td><td>{r.serialNumber}</td><td>{r.quantity}</td><td>{r.unitPrice==null?'—':`₹${Number(r.unitPrice).toFixed(2)}`}</td><td>{r.location||'—'}</td><td>{fmtDate(r.issueDate)}</td><td><span className={`rounded px-2 py-1 text-xs ${r.status==='Assigned'?'bg-brand-soft text-brand':r.status==='Damaged'||r.status==='Lost'?'bg-warn-soft text-warn':'bg-paper text-muted'}`}>{r.status}</span>{r.closedAt&&<small className="block text-muted mt-1">{fmtDate(r.closedAt)}</small>}</td><td className="max-w-52 break-words">{[r.notes,r.closeNotes].filter(Boolean).join(' · ')||'—'}</td><td>{writable && r.status==='Assigned' ? <div className="flex flex-wrap gap-1"><button className={tw.btnSm} onClick={()=>setModal({mode:'edit',row:r})}>Edit</button><button className={tw.btnSm} onClick={()=>setModal({mode:'transfer',row:r})}>Transfer</button><button className={tw.btnSm} onClick={()=>setModal({mode:'return',row:r})}>Return / damage</button></div> : '—'}</td></tr>)}</tbody></table></div>}
      <div className="flex justify-end items-center gap-3 px-5 pb-4"><button className={tw.btnSm} disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><span className="text-sm">{page} / {data.totalPages||1}</span><button className={tw.btnSm} disabled={page>=data.totalPages||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div>
    </div>
    {modal && <AssignmentForm {...modal} departments={departments} onClose={()=>setModal(null)} onSaved={saved} />}
  </div>;
}
