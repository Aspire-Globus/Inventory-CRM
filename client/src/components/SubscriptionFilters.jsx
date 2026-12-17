import SearchSelect from './SearchSelect.jsx';
import Icon from './Icons.jsx';
import {tw} from './tw.js';
export const emptyFilters={search:'',provider:'',email:'',cycle:'',status:'',range:'',from:'',to:''};
export function matchesSubscription(row,f,dateField,emailField){
 const account=row[emailField]||(emailField==='purchasingEmail'&&!row.forwarded?row.email:'');
 const text=[row.email,account,row.name,row.plan,row.subject,row[emailField],row.department,row.phoneNumber,row.invoiceNumber].filter(Boolean).join(' ').toLowerCase();
 if(f.search&&!text.includes(f.search.trim().toLowerCase())||f.provider&&row.name!==f.provider||f.email&&account!==f.email||f.status&&row.status!==f.status||f.cycle&&String(row.billingMonths||({Monthly:1,Quarterly:3,Yearly:12})[row.cycle]||row.cycle||'missing')!==f.cycle)return false;
 if(!f.range)return true;
 const date=String(row[dateField]||'').slice(0,10); if(!date)return false;
 if(f.range==='custom')return (!f.from||date>=f.from)&&(!f.to||date<=f.to)&&(!f.from||!f.to||f.from<=f.to);
 const today=new Date(Date.now()+330*60000).toISOString().slice(0,10);const start=new Date(today+'T00:00:00Z');const day=start.getUTCDate();start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-Number(f.range));const last=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();start.setUTCDate(Math.min(day,last));return date>=start.toISOString().slice(0,10)&&date<=today;
}
const dateRanges=[['','All dates'],['1','1 month'],['2','2 months'],['3','3 months'],['6','6 months'],['12','12 months'],['custom','Custom range']];
const control={border:'1px solid #d5ddda',background:'#fff',borderRadius:8,minHeight:40,padding:'8px 12px',width:'100%',minWidth:0};
const cycleValue=r=>String(r.billingMonths||({Monthly:1,Quarterly:3,Yearly:12})[r.cycle]||r.cycle||'missing'); 
const cycleLabel=v=>v==='missing'||v==='Unknown'?'Not detected':/^\d+$/.test(v)?`${v} ${v==='1'?'month':'months'}`:v;
export default function SubscriptionFilters({rows,filters:f,onChange,emailField='email',dateLabel='Received date',saved=false}){
 const set=(k,v)=>onChange({...f,[k]:v});
 const opts=k=>[...new Set(rows.map(r=>r[k]).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b)));
 const cycles=[...new Set(rows.map(cycleValue))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const dropdown=(label,k,options,first)=>(
  <div className="min-w-0 space-y-1" role="group" aria-label={label}>
   <div className="text-xs font-medium text-muted">{label}</div>
   <SearchSelect options={[{value:'',label:first},...options.map(([value,label])=>({value,label}))]} value={f[k]} onChange={v=>set(k,v)} placeholder={first} emptyText="No matching options"/>
  </div>
 );
 return <div className="px-5 py-4 border-b border-line space-y-4 max-md:px-3">
  <div className="flex items-center gap-3">
   <div className="flex flex-1 min-w-0 items-center gap-2 h-10 px-3 rounded-lg border border-[#D3D9D5] bg-white focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
    <Icon name="search" size={16} className="text-muted shrink-0"/>
    <input aria-label="Search subscriptions" className="flex-1 min-w-0 !border-0 !outline-none !shadow-none !ring-0 !bg-transparent !p-0 !h-auto !rounded-none text-sm" value={f.search} onChange={e=>set('search',e.target.value)} placeholder="Search subscriptions…"/>
    {f.search&&<button type="button" aria-label="Clear search" className="bg-transparent border-0 text-muted cursor-pointer p-1" onClick={()=>set('search','')}><Icon name="x" size={14}/></button>}
   </div>
   <button type="button" className={tw.btn} onClick={()=>onChange({...emptyFilters})}><Icon name="refresh" size={15}/> Reset</button>
  </div>
  <div className="space-y-2">
   <div className="text-xs font-medium text-muted">{dateLabel}</div>
   <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={dateLabel}>
    {dateRanges.map(([value,label])=><button key={value} type="button" aria-pressed={f.range===value} title={value&&value!=='custom'?`Last ${label}`:label} onClick={()=>onChange({...f,range:value,from:value==='custom'?f.from:'',to:value==='custom'?f.to:''})} className={`inline-flex items-center h-9 px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${f.range===value?'!bg-[#E6F2EF] !border-brand !text-brand':'bg-white border-[#D3D9D5] text-muted hover:bg-paper'}`}>{label}</button>)}
   </div>
   {f.range==='custom'&&<div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-[560px]">
    <label className="text-xs text-muted">From date<input style={control} type="date" max={f.to||undefined} value={f.from} onChange={e=>set('from',e.target.value)}/></label>
    <label className="text-xs text-muted">To date<input style={control} type="date" min={f.from||undefined} value={f.to} onChange={e=>set('to',e.target.value)}/></label>
    {f.from&&f.to&&f.from>f.to&&<p role="alert" className="text-danger text-xs sm:col-span-2">End date must be on or after start date.</p>}
   </div>}
  </div>
  <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${saved?'lg:grid-cols-4':'lg:grid-cols-3'}`}>
   {dropdown('Provider','provider',opts('name').map(v=>[v,v]),'All providers')}
   {dropdown('Email account','email',opts(emailField).map(v=>[v,v]),'All accounts')}
   {dropdown('Billing period','cycle',cycles.map(v=>[v,cycleLabel(v)]),'All periods')}
   {saved&&dropdown('Status','status',['Active','Cancelled','Expired'].map(v=>[v,v]),'All statuses')}
  </div>
 </div>;
}
