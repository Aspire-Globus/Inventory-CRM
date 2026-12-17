import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, fmtDate, today } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Field, Modal, Empty, useToast } from '../components/ui.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import { tw } from '../components/tw.js';

const rowsOf = data => Array.isArray(data) ? data : data?.data || [];
const dateValue = value => value ? String(value).slice(0, 10) : today();
const fields = { departmentId: '', itemId: '', assignedItemName:'', quantity:1, serialNumber: '', issueDate: today(), location: '', notes: '', condition: 'Good', returnDate: today() };
const MAX_QUANTITY=100;
function AssignmentForm({ mode, row, departments, initialDepartment, onClose, onSaved }) {
  const toast = useToast(); const {can}=useAuth();
  const [form, setForm] = useState(() => ({ ...fields, departmentId:mode==='add'?initialDepartment||'':'', issueDate: today(), returnDate: today(), ...(row && mode === 'edit' ? { serialNumber: row.serialNumber, assignedItemName:row.assignedItemName||row.itemName, location: row.location || '', notes: row.notes || '' } : {}) }));
  const [serials,setSerials]=useState(['']);
  const [photo,setPhoto]=useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(mode === 'add');
  const [saving, setSaving] = useState(false);
  const [stockBusy,setStockBusy]=useState(false);
  const [stockQty,setStockQty]=useState('');
  const [showStock,setShowStock]=useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (mode !== 'add') return; let alive = true; api.items().then(data => { if (alive) setItems(rowsOf(data).filter(i => i.status === 'Active')); }).catch(e => { if (alive) setError(e.message); }).finally(() => { if (alive) setLoading(false); }); return () => { alive = false; }; }, [mode]);
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const item = items.find(i => i._id === form.itemId);
  const qty=Number(form.quantity), validQty=Number.isInteger(qty)&&qty>=1&&qty<=MAX_QUANTITY;
  const shortage=mode==='add'&&item&&validQty?Math.max(0,qty-Number(item.availableQuantity||0)):0;
  const selectItem=id=>{
    const selected=items.find(i=>i._id===id);
    setForm(f=>({...f,itemId:id,assignedItemName:selected?.name||'',quantity:1}));
    setSerials(['']);setStockQty('');setShowStock(false);setError('');
  };
  const changeQuantity=value=>{
    set('quantity',value);
    const n=Number(value);
    if(Number.isInteger(n)&&n>=1&&n<=MAX_QUANTITY)setSerials(old=>Array.from({length:n},(_,i)=>old[i]||''));
  };
  const increaseStock=async()=>{
    if(stockBusy||saving||!item||!can('inventory'))return;
    const n=Number(stockQty||shortage||1);
    if(!Number.isSafeInteger(n)||n<1||n>100000){setError('Enter a valid stock quantity (1–100000)');return;}
    if(!confirm(`Add ${n} actual units of ${item.name} to inventory? This increases total stock immediately, even if you cancel this assignment.`))return;
    setStockBusy(true);setError('');
    try {
      const updated=await api.addStock(item._id,{quantity:n,notes:'Stock added from department assignment form'});
      setItems(old=>old.map(x=>x._id===item._id?updated:x));
      setShowStock(false);setStockQty('');toast('Stock updated', 'success');
    }catch(e){setError(e.message);}finally{setStockBusy(false);}
  };
  const submit = async e => {
    e.preventDefault(); if (saving || stockBusy) return;
    if(mode==='add'&&(!item||!validQty||shortage||serials.length!==qty||serials.some(v=>!v.trim()))){setError('Select an item, enter a valid available quantity and one serial number or N/A per unit.');return;}
    if((mode==='add'||mode==='edit')&&!form.assignedItemName.trim()){setError('Assigned item name is required');return;}
    setSaving(true); setError('');
    try {
      const payload=new FormData();
      for(const [key,value] of Object.entries(form))payload.append(key,String(value??''));
      if(mode==='add')payload.append('serialNumbers',JSON.stringify(serials));
      if(photo&&(mode==='add'||mode==='edit'||(mode==='return'&&form.condition==='Damaged')))payload.append('photo',photo);
      if (mode === 'add') await api.assignDepartment(payload);
      else if (mode === 'edit') await api.editDepartmentAssignment(row._id, payload);
      else if (mode === 'transfer') await api.transferDepartmentAssignment(row._id, form);
      else await api.returnDepartmentAssignment(row._id, payload);
      toast(mode==='add'?`${qty} item(s) assigned successfully`:'Department assignment updated successfully', 'success'); onSaved();
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };
  const photoChange = e => {
    const file=e.target.files?.[0];setPhoto(null);if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024){e.target.value='';setError('Choose a PNG, JPEG or WebP photo up to 5 MB.');return;}
    setPhoto(file);setError('');
  };
  const photoField=(label,required=false)=><Field label={label} required={required} hint="PNG, JPEG or WebP, up to 5 MB"><input type="file" accept="image/png,image/jpeg,image/webp" required={required} onChange={photoChange}/>{photo&&<small className="text-muted">{photo.name}</small>}</Field>;
  return <Modal title={{add:'Assign item to department',edit:'Edit department assignment',transfer:'Transfer to department',return:'Return / report item'}[mode]} onClose={() => { if (!saving&&!stockBusy) onClose(); }}>
    <form onSubmit={submit} className={tw.form}>
      {row && <div className={tw.infoBox}><strong>{row.assignedItemName||row.itemName}</strong><div>{row.departmentName} · {row.serialNumber}</div></div>}
      {(mode === 'add' || mode === 'transfer') && <Field label={mode === 'transfer' ? 'Destination department' : 'Department'} required><SearchSelect required value={form.departmentId} onChange={v => set('departmentId', v)} options={departments.filter(d => mode !== 'transfer' || d._id !== row.department).map(d => ({value:d._id,label:d.name}))} placeholder="Search departments…" /></Field>}
      {mode === 'add' && <>
        <Field label="Inventory item" required><SearchSelect required loading={loading} disabled={stockBusy||saving} value={form.itemId} onChange={selectItem} options={items.map(i=>({value:i._id,label:i.name,sub:`${i.category} · ${i.availableQuantity} available`}))} placeholder="Search inventory…"/></Field>
        {item&&<div className={tw.infoBox}><div className="flex flex-wrap justify-between items-center gap-2"><span><strong>{item.availableQuantity}</strong> available · Unit price: {item.unitPrice==null?'—':`₹${Number(item.unitPrice).toFixed(2)}`}</span>{can('inventory')&&<button type="button" className={tw.btnSm} onClick={()=>{setShowStock(v=>!v);setStockQty(String(shortage||1));}} disabled={stockBusy||saving}>+ Increase Stock</button>}</div>
        {shortage>0&&<p className="text-danger text-sm mt-2">Insufficient stock — add {shortage} more actual unit(s) or reduce quantity.</p>}
        {(showStock||shortage>0)&&can('inventory')&&<div className="flex flex-wrap items-end gap-2 mt-3"><label className="flex-1 text-sm min-w-32">Stock to add<input type="number" min="1" max="100000" step="1" value={stockQty||shortage||1} onChange={e=>setStockQty(e.target.value)} disabled={stockBusy||saving}/></label><button type="button" className={tw.btnPrimary} onClick={increaseStock} disabled={stockBusy||saving}>{stockBusy?'Adding…':'Add Stock'}</button><p className="text-xs text-muted w-full">Add Stock records actual newly available units immediately.</p></div>}
        </div>}
        <Field label="Quantity" required><input type="number" required min="1" max={MAX_QUANTITY} step="1" value={form.quantity} onChange={e=>changeQuantity(e.target.value)}/></Field>
      </>}
      {(mode==='add'||mode==='edit')&&<Field label="Assigned item name" required hint="Defaults to the inventory name. Customize the assignment label without renaming inventory."><input required maxLength={200} value={form.assignedItemName} onChange={e=>set('assignedItemName',e.target.value)}/></Field>}
      {mode==='add'&&validQty&&<div className="space-y-2"><div className="flex items-center justify-between"><span className="font-medium text-sm">Serial numbers *</span>{qty>1&&<button type="button" className={tw.btnSm} onClick={()=>setSerials(Array(qty).fill('N/A'))}>Use N/A for all</button>}</div>{serials.map((serial,i)=><Field key={i} label={qty===1?'Serial Number':`Unit ${i+1}`} required><input required maxLength={200} placeholder="Serial number or N/A" value={serial} onChange={e=>setSerials(old=>old.map((v,j)=>j===i?e.target.value:v))}/></Field>)}<small className="text-muted">One serial per physical unit. N/A may be reused. Each unit will appear separately in the assignment list.</small></div>}
      {mode==='edit'&&<Field label="Serial Number" required hint="Use N/A if the unit has no serial number."><input required maxLength={200} value={form.serialNumber} onChange={e=>set('serialNumber',e.target.value)}/></Field>}
      {(mode === 'add' || mode === 'transfer') && <Field label="Issue date" required><input type="date" required value={form.issueDate} min={row ? dateValue(row.issueDate) : undefined} max={today()} onChange={e => set('issueDate',e.target.value)} /></Field>}
      {mode !== 'return' && <Field label="Assigned location"><input value={form.location} onChange={e => set('location',e.target.value)} placeholder="Common area, meeting room…" /></Field>}
      {(mode==='add'||mode==='edit')&&<>{mode==='edit'&&row.photo&&<a href={row.photo} target="_blank" rel="noreferrer" className="text-brand">View current item photo</a>}{photoField('Item photo')}</>}
      {mode === 'return' && <><Field label="Return date" required><input type="date" required min={dateValue(row.issueDate)} max={today()} value={form.returnDate} onChange={e => set('returnDate',e.target.value)} /></Field><Field label="Condition" required><select value={form.condition} onChange={e => {set('condition',e.target.value);setPhoto(null);}}><option>Good</option><option>Damaged</option><option>Lost</option></select></Field>{form.condition === 'Damaged' && photoField('Damage photo',true)}</>}
      <Field label="Notes"><textarea rows={3} value={form.notes} onChange={e => set('notes',e.target.value)} /></Field>
      {error && <p role="alert" className="text-danger text-sm">{error}</p>}
      <div className={tw.formActions}><button type="button" className={tw.btn} disabled={saving||stockBusy} onClick={onClose}>Cancel</button><button className={tw.btnPrimary} disabled={saving || stockBusy || loading || (mode==='add'&&(!item||!validQty||shortage>0)) || (mode === 'return' && form.condition === 'Damaged' && !photo)}>{saving ? 'Saving…' : mode === 'add' ? 'Assign Item' : mode === 'edit' ? 'Save Changes' : mode === 'transfer' ? 'Transfer Item' : 'Confirm Return'}</button></div>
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
      {error ? <p role="alert" className="p-5 text-danger">{error} <button className={tw.btnSm} onClick={() => setVersion(v=>v+1)}>Retry</button></p> : loading ? <div className={tw.loading}>Loading…</div> : !data.data.length ? <Empty>No department assignments found.</Empty> : <div className={tw.tableWrap}><table className={tw.table}><thead><tr>{['Department','Item','Assigned item name','Photo','Category','Serial Number','Qty','Price','Location','Issue Date','Status','Notes','Action'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.data.map(r=><tr key={r._id}><td className="font-medium">{r.departmentName}</td><td>{r.itemName}</td><td>{r.assignedItemName||r.itemName}</td><td>{r.photo?<a href={r.photo} target='_blank' rel='noreferrer'><img src={r.photo} alt='Assigned item' className='w-10 h-10 rounded object-cover'/></a>:'—'}</td><td>{r.category}</td><td>{r.serialNumber}</td><td>{r.quantity}</td><td>{r.unitPrice==null?'—':`₹${Number(r.unitPrice).toFixed(2)}`}</td><td>{r.location||'—'}</td><td>{fmtDate(r.issueDate)}</td><td><span className={`rounded px-2 py-1 text-xs ${r.status==='Assigned'?'bg-brand-soft text-brand':r.status==='Damaged'||r.status==='Lost'?'bg-warn-soft text-warn':'bg-paper text-muted'}`}>{r.status}</span>{r.closedAt&&<small className="block text-muted mt-1">{fmtDate(r.closedAt)}</small>}</td><td className="max-w-52 break-words">{[r.notes,r.closeNotes].filter(Boolean).join(' · ')||'—'}</td><td>{writable && r.status==='Assigned' ? <div className="flex flex-wrap gap-1"><button className={tw.btnSm} onClick={()=>setModal({mode:'edit',row:r})}>Edit</button><button className={tw.btnSm} onClick={()=>setModal({mode:'transfer',row:r})}>Transfer</button><button className={tw.btnSm} onClick={()=>setModal({mode:'return',row:r})}>Return / damage</button></div> : '—'}</td></tr>)}</tbody></table></div>}
      <div className="flex justify-end items-center gap-3 px-5 pb-4"><button className={tw.btnSm} disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><span className="text-sm">{page} / {data.totalPages||1}</span><button className={tw.btnSm} disabled={page>=data.totalPages||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div>
    </div>
    {modal && <AssignmentForm {...modal} departments={departments} initialDepartment={dept} onClose={()=>setModal(null)} onSaved={saved} />}
  </div>;
}
