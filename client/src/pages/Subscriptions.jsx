import { useState, useEffect } from 'react';
import { api, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Modal, useAsync, useToast } from '../components/ui.jsx';
import { tw } from '../components/tw.js';
import GmailSubscriptions from '../components/GmailSubscriptions.jsx';
import Icon from '../components/Icons.jsx';
const blank = {name:'',plan:'',accountEmail:'',department:'',amount:'',currency:'INR',cycle:'Monthly',seats:1,purchaseDate:'',renewalDate:'',status:'Active',url:'',notes:''};
const fmt = (n,c) => new Intl.NumberFormat('en-IN',{style:'currency',currency:c}).format(n);
const monthly = {Monthly:1,Quarterly:3,Yearly:12};
const dateOnly = d => d ? String(d).slice(0,10) : '';
function Form({initial,prefill,onClose,onSaved}) {
  const [form,setForm] = useState(()=>({...blank,...prefill,...initial,purchaseDate:dateOnly(initial?.purchaseDate||prefill?.purchaseDate),renewalDate:dateOnly(initial?.renewalDate||prefill?.renewalDate)}));
  const [busy,setBusy] = useState(false); const [error,setError] = useState('');
  const set = (k,v)=>setForm(s=>({...s,[k]:v}));
  const field = (k,label,type='text',required=false,extra={}) => <label className="flex flex-col gap-1.5 text-sm font-medium">{label}<input type={type} required={required} value={form[k]??''} onChange={e=>set(k,e.target.value)} {...extra}/></label>;
  const select = (k,label,opts) => <label className="flex flex-col gap-1.5 text-sm font-medium">{label}<select value={form[k]} onChange={e=>set(k,e.target.value)}>{opts.map(o=><option key={o}>{o}</option>)}</select></label>;
  async function save(e) { e.preventDefault(); if(busy)return; setBusy(true); setError(''); try { const data={...form,amount:Number(form.amount),seats:Number(form.seats)}; await (initial?api.updateSubscription(initial._id,data):api.createSubscription(data)); onSaved(); } catch(e){setError(e.message);} finally {setBusy(false);} }
  return <form onSubmit={save} className="flex flex-col gap-4">
    <div className="grid grid-cols-2 max-sm:grid-cols-1 gap-4">
      {field('name','Software / Tool *','text',true)}{field('plan','Membership plan')}
      {field('accountEmail','Registered email','email')}{field('department','Department')}
      {field('amount','Amount per billing cycle *','number',true,{min:0,step:'0.01'})}{select('currency','Currency',['INR','USD','EUR','GBP'])}
      {select('cycle','Billing cycle',['Monthly','Quarterly','Yearly','Lifetime','Custom'])}{field('seats','Number of licenses *','number',true,{min:1,step:1})}
      {field('purchaseDate','Purchase date','date')}{field('renewalDate','Next renewal date','date')}
      {select('status','Status',['Active','Cancelled','Expired'])}{field('url','Management URL','url')}
    </div>

    <label className="flex flex-col gap-1.5 text-sm">Notes<textarea rows={3} value={form.notes} onChange={e=>set('notes',e.target.value)}/></label>
    {error && <p className="text-danger" role="alert">{error}</p>}
    <div className="flex justify-end gap-2"><button type="button" className={tw.btn} onClick={onClose}>Cancel</button><button disabled={busy} className={tw.btnPrimary}>{busy?'Saving…':'Save Subscription'}</button></div>
  </form>;
}
export default function Subscriptions() {
  const {isAdmin}=useAuth(); const toast=useToast(); const {data,loading,error,reload}=useAsync(api.subscriptions);
  const [gmailVersion,setGmailVersion]=useState(0);
  const [search,setSearch]=useState(''); const [filter,setFilter]=useState(''); const [modal,setModal]=useState(null); const [busy,setBusy]=useState(false);
  const [provider,setProvider]=useState(''),[email,setEmail]=useState(''),[page,setPage]=useState(1),[size,setSize]=useState(10);
  useEffect(()=>{const t=setInterval(reload,60000);return()=>clearInterval(t);},[reload]);
  const all=data||[]; const active=all.filter(x=>x.status==='Active'); const today=new Date(Date.now()+330*60000).toISOString().slice(0,10); const end=new Date(Date.parse(today+'T00:00:00Z')+5*86400000).toISOString().slice(0,10);
  const due=active.filter(x=>x.renewalDate && dateOnly(x.renewalDate)>=today && dateOnly(x.renewalDate)<=end);
  const totals={}; active.forEach(x=>{if(monthly[x.cycle])totals[x.currency]=(totals[x.currency]||0)+x.amount/monthly[x.cycle];});
  const rows=all.filter(x=>(!filter||x.status===filter)&&(!provider||x.name===provider)&&(!email||x.accountEmail===email)&&[x.name,x.plan,x.accountEmail,x.department].join(' ').toLowerCase().includes(search.toLowerCase()));
  const opts=k=>[...new Set(all.map(x=>x[k]).filter(Boolean))].sort();
  const pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.min(page,pages);
  async function remove(x){if(busy||!confirm(`Move ${x.name} to Recycle Bin? This does not cancel the actual membership.`))return;setBusy(true);try{await api.deleteSubscription(x._id);toast('Subscription moved to Recycle Bin');reload();}catch(e){toast(e.message,'error');}finally{setBusy(false);}}
  return <><div className={tw.pageHead}><h1>Subscriptions &amp; Memberships</h1><button className={tw.btnPrimary} onClick={()=>setModal({})}><Icon name="plus" size={18}/> Add Subscription</button></div>
    {isAdmin&&<GmailSubscriptions version={gmailVersion} onReview={d=>{const matches=all.filter(x=>x.name.toLowerCase()===d.name.toLowerCase()&&x.accountEmail.toLowerCase()===d.email.toLowerCase());if(matches.length&&confirm('A matching subscription exists. Mark this receipt reviewed instead of creating another membership?')){api.gmailDecision(d._id,'reviewed').then(()=>setGmailVersion(v=>v+1)).catch(e=>toast(e.message,'error'));return;}setModal({detection:d,prefill:{name:d.name,accountEmail:d.email,amount:d.amount??'',currency:d.currency||'INR',cycle:d.cycle||'Custom',purchaseDate:d.receivedAt,renewalDate:d.renewalDate,notes:'Detected billing email: '+d.subject}});}}/>}
    <div className="grid grid-cols-4 max-lg:grid-cols-2 gap-3 mb-4">
      {[["Active subscriptions",active.length],["Monthly recurring",Object.entries(totals).map(([c,n])=>fmt(n,c)).join(' / ')||'—'],["Renewals in 5 days",due.length],["Annual recurring",Object.entries(totals).map(([c,n])=>fmt(n*12,c)).join(' / ')||'—']].map(([label,value])=><div key={label} className="bg-white rounded-xl border border-line p-4"><p className="text-muted text-sm">{label}</p><strong className="text-xl break-words">{value}</strong></div>)}
    </div><p className="text-muted text-sm mb-4">Manually verified billing records. Recurring estimates exclude lifetime and custom plans; currencies are kept separate. Renewal dates are not verified with providers.</p>
    <section className={tw.card}><div className={tw.cardHead}><h2>All Subscriptions</h2><div className={tw.filters}><input aria-label="Search subscriptions" placeholder="Search subscriptions…" value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}}/><select aria-label="Status" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1)}}><option value="">All statuses</option>{['Active','Cancelled','Expired'].map(s=><option key={s}>{s}</option>)}</select><select aria-label="Provider" value={provider} onChange={e=>{setProvider(e.target.value);setPage(1)}}><option value="">All providers</option>{opts('name').map(v=><option key={v}>{v}</option>)}</select><select aria-label="Account email" value={email} onChange={e=>{setEmail(e.target.value);setPage(1)}}><option value="">All email accounts</option>{opts('accountEmail').map(v=><option key={v}>{v}</option>)}</select></div></div>
    {loading?<p className="p-4">Loading…</p>:error?<p className="p-4 text-danger">{error.message}</p>:!rows.length?<p className="p-6 text-muted">No subscriptions found. Add your first membership.</p>:<div className={tw.tableWrap}><table className={tw.table}><thead><tr>{['Tool / Plan','Account','Department','Amount','Cycle','Seats','Next renewal','Status','Action'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.slice((current-1)*size,current*size).map(x=><tr key={x._id}><td><strong>{x.name}</strong><div className="text-muted text-xs">{x.plan}</div></td><td>{x.accountEmail||'—'}</td><td>{x.department||'—'}</td><td>{fmt(x.amount,x.currency)}</td><td>{x.cycle}</td><td>{x.seats}</td><td>{fmtDate(x.renewalDate)}{x.status==='Active'&&x.renewalDate&&dateOnly(x.renewalDate)<=end&&<div className="text-warn text-xs">{dateOnly(x.renewalDate)<today?'Overdue':`${Math.round((Date.parse(dateOnly(x.renewalDate))-Date.parse(today))/86400000)} days remaining`}</div>}</td><td>{x.status}</td><td><div className="flex gap-2"><button className={tw.btnSm} onClick={()=>setModal({initial:x})}>Edit</button>{isAdmin&&<button disabled={busy} className={tw.btnSmDanger} onClick={()=>remove(x)}>Delete</button>}</div></td></tr>)}</tbody></table></div>}<div className="flex flex-wrap items-center justify-end gap-2 p-3"><span className="text-sm text-muted">{rows.length} results · Page {current} of {pages}</span><select aria-label="Rows per page" value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1)}}>{[10,25,50].map(n=><option key={n}>{n}</option>)}</select><button className={tw.btnSm} disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button><button className={tw.btnSm} disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button></div></section>
    {modal&&<Modal title={modal.initial?'Edit Subscription':'Add Subscription'} onClose={()=>setModal(null)} width={760}><Form initial={modal.initial} prefill={modal.prefill} onClose={()=>setModal(null)} onSaved={()=>{if(modal.detection)api.gmailDecision(modal.detection._id,'reviewed').then(()=>setGmailVersion(v=>v+1)).catch(e=>toast('Subscription saved but detection could not be marked reviewed','error'));setModal(null);toast('Subscription saved');reload();}}/></Modal>}
  </>;
}
