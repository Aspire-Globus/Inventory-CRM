import {useState} from 'react';
import {api} from '../api.js';
import {Field,Modal,useAsync,useToast} from './ui.jsx';
import SearchSelect from './SearchSelect.jsx';
import {tw} from './tw.js';

const TYPES=['New inventory','Low stock'];
const PRIORITIES=['Low','Normal','High','Urgent'];
export default function StaffStockTicket({onClose,onSaved}){
  const toast=useToast();
  const {data:catalog,loading,error:catalogError}=useAsync(api.ticketOptions);
  const [form,setForm]=useState({type:'New inventory',priority:'Normal',category:'',categoryMode:'existing',itemName:'',itemId:'',quantity:'1',description:''});
  const [photo,setPhoto]=useState(null),[error,setError]=useState(''),[saving,setSaving]=useState(false);
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  const restock=form.type==='Low stock';
  const selected=(catalog?.items||[]).find(i=>i._id===form.itemId);
  const quantity=Number(form.quantity);
  const valid=Number.isInteger(quantity)&&quantity>=1&&quantity<=100&&form.description.trim()&&(restock?selected:form.itemName.trim()&&form.category.trim());
  const submit=async e=>{
    e.preventDefault();if(saving||!valid)return;
    setSaving(true);setError('');
    try{
      const body=new FormData();
      for(const k of ['type','priority','quantity','description'])body.append(k,form[k]);
      if(restock)body.append('itemId',form.itemId);
      else{body.append('itemName',form.itemName.trim());body.append('category',form.category.trim());body.append('categoryMode',form.categoryMode);}
      if(photo)body.append('photo',photo);
      await api.createTicket(body);toast('Inventory request sent to administrators');onSaved();
    }catch(e){setError(e.message)}finally{setSaving(false)}
  };
  return <Modal title="Raise Inventory Ticket" width={700} onClose={onClose}>
    <form onSubmit={submit} className="space-y-4">
      <div className="bg-brand-soft border border-line rounded-lg px-4 py-3 text-sm flex justify-between items-center gap-2"><span>Send to</span><strong>Administrators</strong></div>
      <section className="border border-line rounded-xl p-4 space-y-4">
        <div className={tw.grid2}>
          <Field label="Request type" required><select value={form.type} onChange={e=>{setForm(f=>({...f,type:e.target.value,category:'',categoryMode:'existing',itemId:'',itemName:''}));setError('')}}>{TYPES.map(t=><option key={t}>{t}</option>)}</select></Field>
          <Field label="Priority" required><select value={form.priority} onChange={e=>set('priority',e.target.value)}>{PRIORITIES.map(t=><option key={t}>{t}</option>)}</select></Field>
        </div>
        {restock?<><Field label="Inventory item" required><SearchSelect required loading={loading} value={form.itemId} onChange={v=>set('itemId',v)} placeholder="Search inventory…" options={(catalog?.items||[]).map(i=>({value:i._id,label:i.name,sub:[i.category,i.model,i.availableQuantity+' available'].filter(Boolean).join(' · ')}))}/></Field>
          {selected&&<div className="grid grid-cols-2 gap-4 rounded-lg bg-paper border border-line px-4 py-3">
            <div><div className="text-xs text-muted">Available stock</div><strong className={selected.availableQuantity<=0?'text-danger text-lg':'text-lg'}>{selected.availableQuantity}</strong></div>
            <div><div className="text-xs text-muted">Total stock</div><strong className="text-lg">{selected.totalQuantity}</strong></div>
          </div>}</>:<div className={tw.grid2}>
          <div className="space-y-1">
            {form.categoryMode==='new'?<Field label="New category name" required><input autoFocus required maxLength={200} value={form.category} onChange={e=>set('category',e.target.value)} placeholder="Enter new category name"/></Field>:<Field label="Category" required><SearchSelect required loading={loading} value={form.category} onChange={v=>set('category',v)} placeholder="Select category" options={(catalog?.categories||[]).map(c=>({value:c.name,label:c.name}))} action={{label:'Request new category',onClick:value=>setForm(f=>({...f,categoryMode:'new',category:value.slice(0,200)}))}}/></Field>}
            <button type="button" className="text-brand text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline" onClick={()=>setForm(f=>({...f,categoryMode:f.categoryMode==='new'?'existing':'new',category:''}))}>{form.categoryMode==='new'?'Select existing category':'+ Request new category'}</button>
          </div>
          <Field label="Inventory item name" required><input required maxLength={200} value={form.itemName} onChange={e=>set('itemName',e.target.value)} placeholder="e.g. Logitech wireless mouse"/></Field>
        </div>}
        <Field label="Quantity required" required><input type="number" required min="1" max="100" step="1" value={form.quantity} onChange={e=>set('quantity',e.target.value)}/></Field>
      </section>
      <Field label="Reason / requirement" required><textarea required rows={3} maxLength={3000} value={form.description} onChange={e=>set('description',e.target.value)} placeholder={restock?'Explain why more stock is needed':'Describe the inventory needed'}/></Field>
      <Field label="Photo (optional)" hint="JPG, PNG or WebP · max 5 MB"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f?.size>5*1024*1024){e.target.value='';setPhoto(null);setError('Maximum photo size is 5 MB');return}setPhoto(f||null);setError('')}}/></Field>
      {(error||catalogError)&&<p className="text-danger" role="alert">{error||catalogError?.message}</p>}
      <div className={tw.formActions}><button type="button" className={tw.btn} onClick={onClose}>Cancel</button><button className={tw.btnPrimary} disabled={saving||loading||!valid}>{saving?'Sending…':'Send to Admin'}</button></div>
    </form>
  </Modal>;
}
