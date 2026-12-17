import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, fmtDate, today } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Field, Modal, Empty, useToast } from '../components/ui.jsx';
import Icon from '../components/Icons.jsx';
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
      if (mode === 'edit') {
        // Do not send defaults from the add form or an empty photo value when editing.
        const original = {
          serialNumber: row.serialNumber,
          assignedItemName: row.assignedItemName || row.itemName,
          location: row.location || '',
          notes: row.notes || '',
        };
        for (const key of Object.keys(original)) {
          if (String(form[key] ?? '') !== String(original[key] ?? '')) {
            payload.append(key, String(form[key] ?? ''));
          }
        }
      } else {
        for(const [key,value] of Object.entries(form))payload.append(key,String(value??''));
      }
      if(mode==='add')payload.append('serialNumbers',JSON.stringify(serials));
      if(photo&&(mode==='add'||mode==='edit'||(mode==='return'&&form.condition==='Damaged')))payload.append('photo',photo);
      if (mode === 'add') await api.assignDepartment(payload);
      else if (mode === 'edit') {
        if ([...payload.keys()].length) await api.editDepartmentAssignment(row._id, payload);
      }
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
  const photoField=(label,required=false)=><Field label={label} required={required} hint="JPG, PNG or WebP · Max 5 MB"><input type="file" accept="image/png,image/jpeg,image/webp" required={required} onChange={photoChange} className="!h-auto !py-2 file:mr-2 file:rounded-md file:border-0 file:bg-brand-soft file:px-3 file:py-1 file:text-brand file:font-medium cursor-pointer"/></Field>;
  const departmentField=<Field label={mode==='transfer'?'Destination department':'Department'} required><SearchSelect required value={form.departmentId} onChange={v=>set('departmentId',v)} options={departments.filter(d=>mode!=='transfer'||d._id!==row.department).map(d=>({value:d._id,label:d.name}))} placeholder="Search departments…"/></Field>;
  const nameField=<Field label="Assigned item name" required><input required maxLength={200} value={form.assignedItemName} onChange={e=>set('assignedItemName',e.target.value)} placeholder="Enter item name"/></Field>;
  const issueField=<Field label="Issue date" required><input type="date" required value={form.issueDate} min={row?dateValue(row.issueDate):undefined} max={today()} onChange={e=>set('issueDate',e.target.value)}/></Field>;
  const locationField=<Field label="Assigned location"><input value={form.location} onChange={e=>set('location',e.target.value)} placeholder="Common area, meeting room…"/></Field>;
  const notesField=<Field label="Notes (optional)"><textarea rows={2} value={form.notes} onChange={e=>set('notes',e.target.value)} placeholder="Additional details"/></Field>;
  const serialInput=(serial,i)=><input required maxLength={200} placeholder="Serial number or N/A" value={serial} onChange={e=>setSerials(old=>old.map((v,j)=>j===i?e.target.value:v))}/>;
  return <Modal width={mode==='add'?820:640} title={{add:'Assign item to department',edit:'Edit department assignment',transfer:'Transfer to department',return:'Return / report item'}[mode]} onClose={()=>{if(!saving&&!stockBusy)onClose();}}>
    <form onSubmit={submit} className="flex flex-col gap-4">
      {row&&<div className="rounded-lg border border-line bg-paper px-3 py-2.5"><strong>{row.assignedItemName||row.itemName}</strong><div className="text-xs text-muted">{row.departmentName} · {row.serialNumber}</div></div>}
      {mode==='add'&&<>
        <section className="rounded-xl border border-line p-4 space-y-3">
          <h4 className="font-semibold text-sm">Inventory details</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
            {departmentField}
            <Field label="Inventory item" required><SearchSelect required loading={loading} disabled={stockBusy||saving} value={form.itemId} onChange={selectItem} options={items.map(i=>({value:i._id,label:i.name,sub:`${i.category} · ${i.availableQuantity} available`}))} placeholder="Search inventory…"/></Field>
            {nameField}
            <Field label="Quantity" required><input type="number" required min="1" max={MAX_QUANTITY} step="1" value={form.quantity} onChange={e=>changeQuantity(e.target.value)}/></Field>
          </div>
          {item&&<div className={`rounded-lg border p-3 ${shortage>0?'border-danger/20 bg-danger-soft':'border-line bg-paper'}`}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-5 flex-wrap">
                <div><div className="text-xs text-muted">Available stock</div><strong className={`text-lg ${shortage>0?'text-danger':'text-brand'}`}>{item.availableQuantity}</strong></div>
                <div className="border-l border-line pl-5"><div className="text-xs text-muted">Unit price</div><strong>{item.unitPrice==null?'—':`₹${Number(item.unitPrice).toFixed(2)}`}</strong></div>
              </div>
              {can('inventory')&&shortage===0&&<button type="button" className={tw.btnSm} onClick={()=>{setShowStock(v=>!v);setStockQty('1');}} disabled={stockBusy||saving}>{showStock?'Cancel stock addition':'+ Increase stock'}</button>}
            </div>
            {shortage>0&&<p className="text-danger text-sm mt-2">{shortage} more unit{shortage===1?'':'s'} required.</p>}
            {(showStock||shortage>0)&&can('inventory')&&<div className="mt-3 border-t border-line pt-3">
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
                <Field label="Stock to add"><input type="number" min="1" max="100000" step="1" value={stockQty||shortage||1} onChange={e=>setStockQty(e.target.value)} disabled={stockBusy||saving}/></Field>
                <button type="button" className={tw.btnPrimary} onClick={increaseStock} disabled={stockBusy||saving}>{stockBusy?'Adding…':'Add stock'}</button>
              </div>
              <p className="mt-2 text-xs text-muted">Adds actual units to inventory immediately.</p>
            </div>}
          </div>}
        </section>
        <section className="rounded-xl border border-line p-4 space-y-3">
          <h4 className="font-semibold text-sm">Assignment details</h4>
          {validQty&&(qty===1?
            <Field label="Serial Number" required hint="Use N/A if there is no serial number.">{serialInput(serials[0]||'',0)}</Field>:
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-sm">Serial numbers <span className="text-danger">*</span></span><button type="button" className={tw.btnSm} onClick={()=>setSerials(Array(qty).fill('N/A'))}>Use N/A for all</button></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{serials.map((serial,i)=><Field key={i} label={`Unit ${i+1}`}>{serialInput(serial,i)}</Field>)}</div>
              <p className="text-xs text-muted">Enter one serial per unit. N/A may be reused.</p>
            </div>)}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">{issueField}{locationField}{photoField('Item photo')}{notesField}</div>
        </section>
      </>}
      {mode==='edit'&&<>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {nameField}
          <Field label="Serial Number" required hint="Use N/A if there is no serial number."><input required maxLength={200} value={form.serialNumber} onChange={e=>set('serialNumber',e.target.value)}/></Field>
          {locationField}
        </div>
        <section className="rounded-lg border border-line p-3 space-y-3">
          {row.photo && <div className="flex items-center gap-3">
            <a href={row.photo} target="_blank" rel="noreferrer" className="shrink-0">
              <img src={row.photo} alt="Current assigned item" className="w-16 h-16 object-cover rounded-md border border-line"/>
            </a>
            <div className="min-w-0">
              <div className="font-medium text-sm">Current item photo</div>
              <a href={row.photo} target="_blank" rel="noreferrer" className="text-brand text-xs">View photo</a>
              <p className="text-muted text-xs mt-1">{photo ? 'The selected file will replace this photo when you save.' : 'This photo will be kept when you save changes.'}</p>
            </div>
          </div>}
          {photoField(row.photo?'Replace photo (optional)':'Item photo (optional)')}
          {photo && <p className="text-xs text-brand break-all">Selected: {photo.name}</p>}
        </section>
        {notesField}
      </>}
      {mode==='transfer'&&<>{departmentField}<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{issueField}{locationField}</div>{notesField}</>}
      {mode==='return'&&<><div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><Field label="Return date" required><input type="date" required min={dateValue(row.issueDate)} max={today()} value={form.returnDate} onChange={e=>set('returnDate',e.target.value)}/></Field><Field label="Condition" required><select value={form.condition} onChange={e=>{set('condition',e.target.value);setPhoto(null);}}><option>Good</option><option>Damaged</option><option>Lost</option></select></Field></div>{form.condition==='Damaged'&&photoField('Damage photo',true)}{notesField}</>}
      {error&&<p role="alert" className="text-danger text-sm">{error}</p>}
      <div className="sticky bottom-0 z-10 flex justify-end gap-2 border-t border-line bg-white py-3 -mb-3">
        <button type="button" className={tw.btn} disabled={saving||stockBusy} onClick={onClose}>Cancel</button>
        <button className={tw.btnPrimary} disabled={saving||stockBusy||loading||(mode==='add'&&(!item||!validQty||shortage>0))||(mode==='return'&&form.condition==='Damaged'&&!photo)}>{saving?'Saving…':mode==='add'?'Assign Item':mode==='edit'?'Save Changes':mode==='transfer'?'Transfer Item':'Confirm Return'}</button>
      </div>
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
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
        <h1>Assignments</h1>
        {assignmentTabs}
      </div>
      {writable && <button className={tw.btnPrimary} onClick={() => setModal({mode:'add'})}><Icon name="plus" size={18}/> Assign Item</button>}
    </div>
    <div className={tw.card}><div className={tw.tabs}>{[['Assigned','Assigned Items'],['History','History'],['','All Assignments']].map(([v,label]) => <button key={label} className={status===v?'active':''} onClick={() => filters(setStatus,v)}>{label}</button>)}</div>
      <div className={tw.cardHead}><div className={tw.filters}><div className={tw.search}><input aria-label="Search assignments" placeholder="Search item, serial, location…" value={search} onChange={e => filters(setSearch,e.target.value)} /></div><div className="w-64"><SearchSelect value={dept} onChange={v => filters(setDept,v)} options={[{value:'',label:'All Departments'},...departments.map(d=>({value:d._id,label:d.name}))]} placeholder="All Departments" /></div></div><span className="text-muted text-sm">{data.total} records</span></div>
      {error ? <p role="alert" className="p-5 text-danger">{error} <button className={tw.btnSm} onClick={() => setVersion(v=>v+1)}>Retry</button></p> : loading ? <div className={tw.loading}>Loading…</div> : !data.data.length ? <Empty>No department assignments found.</Empty> : <div className={tw.tableWrap}><table className={tw.table}><thead><tr>{['Department','Item','Assigned item name','Photo','Category','Serial Number','Qty','Price','Location','Issue Date','Status','Notes','Action'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.data.map(r=><tr key={r._id}><td className="font-medium">{r.departmentName}</td><td>{r.itemName}</td><td>{r.assignedItemName||r.itemName}</td><td>{r.photo?<a href={r.photo} target='_blank' rel='noreferrer'><img src={r.photo} alt='Assigned item' className='w-10 h-10 rounded object-cover'/></a>:'—'}</td><td>{r.category}</td><td>{r.serialNumber}</td><td>{r.quantity}</td><td>{r.unitPrice==null?'—':`₹${Number(r.unitPrice).toFixed(2)}`}</td><td>{r.location||'—'}</td><td>{fmtDate(r.issueDate)}</td><td><span className={`rounded px-2 py-1 text-xs ${r.status==='Assigned'?'bg-brand-soft text-brand':r.status==='Damaged'||r.status==='Lost'?'bg-warn-soft text-warn':'bg-paper text-muted'}`}>{r.status}</span>{r.closedAt&&<small className="block text-muted mt-1">{fmtDate(r.closedAt)}</small>}</td><td className="max-w-52 break-words">{[r.notes,r.closeNotes].filter(Boolean).join(' · ')||'—'}</td><td>{writable && r.status==='Assigned' ? <div className="flex flex-wrap gap-1"><button className={tw.btnSm} onClick={()=>setModal({mode:'edit',row:r})}>Edit</button><button className={tw.btnSm} onClick={()=>setModal({mode:'transfer',row:r})}>Transfer</button><button className={tw.btnSm} onClick={()=>setModal({mode:'return',row:r})}>Return / damage</button></div> : '—'}</td></tr>)}</tbody></table></div>}
      <div className="flex justify-end items-center gap-3 px-5 pb-4"><button className={tw.btnSm} disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><span className="text-sm">{page} / {data.totalPages||1}</span><button className={tw.btnSm} disabled={page>=data.totalPages||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div>
    </div>
    {modal && <AssignmentForm {...modal} departments={departments} initialDepartment={dept} onClose={()=>setModal(null)} onSaved={saved} />}
  </div>;
}
