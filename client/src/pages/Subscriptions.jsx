import RenewalAlerts from '../components/RenewalAlerts.jsx';
import { useState, useEffect } from 'react';
import { api, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Modal, useAsync, useToast } from '../components/ui.jsx';
import { tw } from '../components/tw.js';
import SubscriptionBadge from '../components/SubscriptionBadge.jsx';
import SubscriptionStatusTabs from '../components/SubscriptionStatusTabs.jsx';
import {renewalState,statusTabs} from '../components/activeBilling.mjs';
import GmailSubscriptions from '../components/GmailSubscriptions.jsx';
import Icon from '../components/Icons.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import SubscriptionFilters,{emptyFilters,matchesSubscription} from '../components/SubscriptionFilters.jsx';
const blank = {name:'',plan:'',accountEmail:'',phoneNumber:'',department:'',amount:'',currency:'INR',cycle:'Monthly',billingMonths:'',seats:1,purchaseDate:'',renewalDate:'',status:'Active',autoRenew:'',notes:''};
const fmt = (n,c) => new Intl.NumberFormat('en-IN',{style:'currency',currency:c}).format(n);
const formControl={border:'1px solid #d5ddda',borderRadius:8,padding:'9px 12px',minHeight:42,background:'#fff',width:'100%'};
const dateOnly = d => d ? String(d).slice(0,10) : '';
function Form({initial,prefill,detection,onClose,onSaved}) {
  const [form,setForm] = useState(()=>({...blank,...prefill,...initial,purchaseDate:dateOnly(initial?.purchaseDate||prefill?.purchaseDate),renewalDate:dateOnly(initial?.renewalDate||prefill?.renewalDate),autoRenew:(initial?.cycle||prefill?.cycle)==='Lifetime'?'false':typeof initial?.autoRenew==='boolean'?String(initial.autoRenew):''}));
  const [busy,setBusy] = useState(false); const [error,setError] = useState('');
  const {data:departments,loading:departmentsLoading,error:departmentError,reload:reloadDepartments}=useAsync(api.departments);
  const departmentOptions=(departments||[]).map(d=>({value:d.name,label:d.name}));
  const set = (k,v)=>setForm(s=>({...s,[k]:v}));
  const field = (k,label,type='text',required=true,extra={}) => <label className="flex flex-col gap-1.5 text-sm font-medium">{label}{required?' *':''}<input style={formControl} type={type} required={required} value={form[k]??''} onChange={e=>set(k,e.target.value)} {...extra}/></label>;
  const select = (k,label,opts) => <label className="flex flex-col gap-1.5 text-sm font-medium">{label} *<select required style={formControl} value={form[k]} onChange={e=>{set(k,e.target.value);if(k==='cycle'&&e.target.value==='Lifetime')setForm(s=>({...s,renewalDate:'',autoRenew:'false'}));}}>{opts.map(o=><option key={o}>{o}</option>)}</select></label>;
  async function save(e) {
    e.preventDefault(); if(busy)return; setError('');
    if(!departmentOptions.some(d=>d.value===form.department)){setError('Please select a department from the CRM list.');return;}
    if(!['true','false'].includes(form.autoRenew)){setError('Select whether payment renews automatically.');return;}
    if(!['name','plan','accountEmail','phoneNumber','notes'].every(k=>String(form[k]??'').trim())){setError('Complete all required fields.');return;}
    if(form.cycle!=='Lifetime'&&(!form.renewalDate||form.renewalDate<form.purchaseDate)){setError('Enter a renewal date on or after the purchase date.');return;}
    const digits=String(form.phoneNumber).replace(/\D/g,'');
    if(!/^\+?[0-9 ()-]+$/.test(form.phoneNumber.trim())||digits.length<7||digits.length>15){setError('Enter a valid phone number (7–15 digits, including country code if applicable).');return;}
    setBusy(true);
    try {
      const {url,_id,createdAt,updatedAt,__v,...values}=form;
      const data={...values,autoRenew:form.autoRenew==='true',amount:Number(form.amount),billingMonths:form.cycle==='Custom'?Number(form.billingMonths):null,seats:Number(form.seats),renewalDate:form.cycle==='Lifetime'?null:form.renewalDate};
      await (initial?api.updateSubscription(initial._id,data):api.createSubscription(data)); onSaved();
    } catch(e){setError(e.message);} finally {setBusy(false);}
  }
  return <form onSubmit={save} className="flex flex-col gap-4">
    {detection&&<section className="rounded-lg border border-line p-3 text-sm"><h3 className="font-semibold mb-2">Detected billing details</h3><p className="text-muted mb-2">{detection.subject}</p><div className="grid grid-cols-2 gap-2">{[['Plan',detection.plan],['Amount',detection.amount==null?null:`${detection.currency||''} ${detection.amount}`],['Billing cycle',detection.billingMonths?`${detection.billingMonths} months`:detection.cycle],['Invoice number',detection.invoiceNumber],['Invoice total',detection.invoiceTotal==null?null:`${detection.invoiceCurrency||''} ${detection.invoiceTotal}`],['Billing period start',dateOnly(detection.periodStart)],['Billing period end',dateOnly(detection.periodEnd)],['Next renewal / expiry',dateOnly(detection.renewalDate)]].map(([label,value])=><div key={label}><span className="text-muted text-xs">{label}</span><div>{value||'—'}</div></div>)}</div>{detection.lineItems?.length>0&&<div className="mt-3 border-t border-line pt-3"><h4 className="font-semibold">Invoice services</h4>{detection.lineItems.map((line,i)=><div key={i} className="border-b border-line py-2"><strong>{line.plan}</strong><div className="text-muted">{line.billingMonths} months · {line.amount==null?'—':`${line.currency||''} ${line.amount}`} · {dateOnly(line.periodStart)||'—'} to {dateOnly(line.periodEnd)||'—'}</div><button type="button" className={tw.btnSm} onClick={()=>setForm(s=>({...s,plan:line.plan,amount:line.amount??'',currency:line.currency||s.currency,cycle:({1:'Monthly',3:'Quarterly',12:'Yearly'})[line.billingMonths]||'Custom',billingMonths:line.billingMonths,purchaseDate:dateOnly(line.periodStart),renewalDate:dateOnly(line.periodEnd)}))}>Use this service</button></div>)}</div>}<p className="text-muted text-xs mt-2">Verify these details before saving. {['pattern','receipt'].includes(detection.renewalSource)?'Renewal date is estimated.':''}</p></section>}
    <section className="rounded-xl border border-line p-4"><h3 className="font-semibold mb-3">Subscription details</h3><div className="grid grid-cols-2 max-sm:grid-cols-1 gap-4">
      {field('name','Software / Tool','text')}{field('plan','Membership plan')}
      {field('accountEmail','Registered email','email')}{field('phoneNumber','Phone number','tel',true,{maxLength:32,placeholder:'+91 98765 43210'})}
      <div className="flex flex-col gap-1.5 text-sm font-medium"><span>Department *</span><SearchSelect required value={form.department} onChange={v=>set('department',v)} options={departmentOptions} loading={departmentsLoading} placeholder="Search departments…" emptyText="No departments found"/>{departmentError&&<div className="text-danger text-xs">Could not load departments. <button type="button" onClick={reloadDepartments} className={tw.btnSm}>Retry</button></div>}</div>
      </div></section><section className="rounded-xl border border-line p-4"><h3 className="font-semibold mb-3">Billing &amp; renewal</h3><div className="grid grid-cols-2 max-sm:grid-cols-1 gap-4">{field('amount','Amount per billing cycle','number',true,{min:0,step:'0.01'})}{select('currency','Currency',['INR','USD','EUR','GBP'])}
      {select('cycle','Billing cycle',['Monthly','Quarterly','Yearly','Lifetime','Custom'])}{form.cycle==='Custom'&&field('billingMonths','Billing period (months)','number',true,{min:1,max:600,step:1})}{field('seats','Number of licenses','number',true,{min:1,step:1})}
      {field('purchaseDate','Purchase date','date')}{form.cycle!=='Lifetime'&&field('renewalDate','Next renewal date','date',true,{min:form.purchaseDate||undefined})}
      {select('status','Status',['Active','Cancelled','Expired'])}<label className="flex flex-col gap-1.5 text-sm font-medium">Payment renewal *
      <select style={formControl} required value={form.autoRenew} onChange={e=>set('autoRenew',e.target.value)} disabled={form.cycle==='Lifetime'}><option value="">Select renewal method</option><option value="true">Automatic renewal</option><option value="false">Manual renewal / No auto-renewal</option></select></label>
    </div></section>

    <label className="flex flex-col gap-1.5 text-sm">Notes *<textarea required maxLength={4000} placeholder="Enter notes, or N/A if none" style={formControl} rows={3} value={form.notes} onChange={e=>set('notes',e.target.value)}/></label>
    {error && <p className="text-danger" role="alert">{error}</p>}
    <div className="flex justify-end gap-2"><button type="button" className={tw.btn} onClick={onClose}>Cancel</button><button disabled={busy||departmentsLoading||!!departmentError} className={tw.btnPrimary}>{busy?'Saving…':'Save Subscription'}</button></div>
  </form>;
}
export default function Subscriptions() {
  const {isAdmin}=useAuth(); const toast=useToast(); const {data,loading,error,reload}=useAsync(api.subscriptions);
  const [savedStatus,setSavedStatus]=useState('all');
  const [gmailVersion,setGmailVersion]=useState(0);
  const [billingEvidence,setBillingEvidence]=useState([]);
  useEffect(()=>{if(!isAdmin){setBillingEvidence([]);return;}let live=true;const load=()=>api.gmailDetections().then(d=>{if(live)setBillingEvidence(d)}).catch(()=>{});load();const t=setInterval(load,15000);return()=>{live=false;clearInterval(t)};},[isAdmin,gmailVersion]);
  const [filters,setFilters]=useState(emptyFilters); const [tab,setTab]=useState(isAdmin?'billing':'saved'); const [modal,setModal]=useState(null); const [busy,setBusy]=useState(false);
  const [page,setPage]=useState(1),[size,setSize]=useState(10);
  useEffect(()=>{const t=setInterval(reload,60000);return()=>clearInterval(t);},[reload]);
  const all=data||[]; const today=new Date(Date.now()+330*60000).toISOString().slice(0,10); const end=new Date(Date.parse(today+'T00:00:00Z')+5*86400000).toISOString().slice(0,10);
  const statusCounts=Object.fromEntries(statusTabs.map(([key])=>[key,all.filter(x=>key==='all'||renewalState(x,today,true)===key).length]));
  const selectedSaved=all.filter(x=>savedStatus==='all'||renewalState(x,today,true)===savedStatus);
  const rows=selectedSaved.filter(x=>matchesSubscription(x,filters,'purchaseDate','accountEmail'));
  const pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.min(page,pages);
  async function remove(x){if(busy||!confirm(`Move ${x.name} to Recycle Bin? This does not cancel the actual membership.`))return;setBusy(true);try{await api.deleteSubscription(x._id);toast('Subscription moved to Recycle Bin');reload();}catch(e){toast(e.message,'error');}finally{setBusy(false);}}
  return <><div className={tw.pageHead}><h1>Subscriptions &amp; Memberships</h1><button className={tw.btnPrimary} onClick={()=>setModal({})}><Icon name="plus" size={18}/> Add Subscription</button></div>
    <RenewalAlerts saved={all} detections={isAdmin?billingEvidence:[]}/>
    <div className="flex flex-wrap gap-2 mb-4 rounded-xl border border-line bg-white p-2">{isAdmin&&<button type="button" className={tab==='billing'?tw.btnPrimary:tw.btn} onClick={()=>setTab('billing')}>Billing emails</button>}<button type="button" className={tab==='saved'?tw.btnPrimary:tw.btn} onClick={()=>setTab('saved')}>Saved subscriptions ({all.length})</button></div>
    {tab==='billing'&&isAdmin&&<GmailSubscriptions version={gmailVersion} onReview={d=>{const matches=all.filter(x=>x.name.toLowerCase()===d.name.toLowerCase()&&x.accountEmail.toLowerCase()===(d.purchasingEmail||(!d.forwarded?d.email:'')).toLowerCase()&&(!d.plan||x.plan===d.plan));if(matches.length&&confirm('A matching subscription exists. Mark this receipt reviewed instead of creating another membership?')){api.gmailDecision(d._id,'reviewed').then(()=>setGmailVersion(v=>v+1)).catch(e=>toast(e.message,'error'));return;}setModal({detection:d,prefill:{name:d.name,plan:d.plan||'',accountEmail:d.purchasingEmail||(!d.forwarded?d.email:''),amount:d.amount??'',currency:d.currency||'INR',cycle:d.cycle||'Custom',billingMonths:d.billingMonths||'',purchaseDate:d.periodStart||d.receivedAt,renewalDate:['pattern','receipt'].includes(d.renewalSource)?'':d.renewalDate,notes:'Detected billing email: '+d.subject+(['pattern','receipt'].includes(d.renewalSource)&&d.renewalDate?' | Estimated renewal: '+dateOnly(d.renewalDate)+' (verify before saving)':'')}});}}/> }
    {tab==='saved'&&<section className={tw.card}><div className={tw.cardHead}><h2>Saved subscriptions</h2><p className="text-muted text-sm">Memberships you have reviewed or added manually.</p></div><SubscriptionStatusTabs saved value={savedStatus} counts={statusCounts} onChange={v=>{setSavedStatus(v);setPage(1)}}/><SubscriptionFilters rows={selectedSaved} filters={filters} onChange={f=>{setFilters(f);setPage(1)}} emailField="accountEmail" dateLabel="Purchase date" saved/>
    {loading?<p className="p-4">Loading…</p>:error?<p className="p-4 text-danger">{error.message}</p>:!rows.length?<p className="p-6 text-muted">No saved subscriptions match. Review a billing email or add a subscription manually.</p>:<div className={tw.tableWrap}><table className={tw.table}><thead><tr>{['Tool / Plan','Account','Phone number','Department','Amount','Cycle','Seats','Payment renewal','Next renewal','Status','Action'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.slice((current-1)*size,current*size).map(x=><tr key={x._id}><td><strong>{x.name}</strong><div className="text-muted text-xs">{x.plan}</div></td><td>{x.accountEmail||'—'}</td><td>{x.phoneNumber||'—'}</td><td>{x.department||'—'}</td><td>{fmt(x.amount,x.currency)}</td><td>{x.cycle==='Custom'&&x.billingMonths?`Every ${x.billingMonths} months`:x.cycle}</td><td>{x.seats}</td><td>{x.cycle==='Lifetime'?'Not applicable':x.autoRenew===true?'Automatic':x.autoRenew===false?'Manual':'Not specified'}</td><td>{x.renewalDate?dateOnly(x.renewalDate).split('-').reverse().join('-'):'—'}{x.status==='Active'&&x.renewalDate&&dateOnly(x.renewalDate)<=end&&<div className="text-warn text-xs">{dateOnly(x.renewalDate)<today?'Overdue':`${Math.round((Date.parse(dateOnly(x.renewalDate))-Date.parse(today))/86400000)} days remaining`}</div>}</td><td><SubscriptionBadge state={x.status==='Cancelled'?'cancelled':renewalState(x,today,true)}/></td><td><div className="flex gap-2"><button className={tw.btnSm} onClick={()=>setModal({initial:x})}>Edit</button>{isAdmin&&<button disabled={busy} className={tw.btnSmDanger} onClick={()=>remove(x)}>Delete</button>}</div></td></tr>)}</tbody></table></div>}<div className="flex flex-wrap items-center justify-end gap-2 p-3"><span className="text-sm text-muted">{rows.length} results · Page {current} of {pages}</span><select aria-label="Rows per page" value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1)}}>{[10,25,50].map(n=><option key={n}>{n}</option>)}</select><button className={tw.btnSm} disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button><button className={tw.btnSm} disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button></div></section>}
    {modal&&<Modal title={modal.initial?'Edit Subscription':modal.detection?'Review Subscription':'Add Subscription'} onClose={()=>setModal(null)} width={760}><Form initial={modal.initial} prefill={modal.prefill} detection={modal.detection} onClose={()=>setModal(null)} onSaved={()=>{setTab('saved');setSavedStatus('all');if(modal.detection&&(!modal.detection.lineItems?.length||modal.detection.lineItems.length===1||confirm('Mark the entire invoice reviewed? Choose Cancel if you still need to save another service.')))api.gmailDecision(modal.detection._id,'reviewed').then(()=>setGmailVersion(v=>v+1)).catch(e=>toast('Subscription saved but detection could not be marked reviewed','error'));setModal(null);toast('Subscription saved');reload();}}/></Modal>}
  </>;
}
