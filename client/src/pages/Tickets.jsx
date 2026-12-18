import {useEffect,useState,useRef} from 'react';
import {useSearchParams,Link} from 'react-router-dom';
import {api,fmtDate} from '../api.js';
import {useAuth} from '../auth.jsx';
import {Field,Modal,Empty,useAsync,useToast} from '../components/ui.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import StaffStockTicket from '../components/StaffStockTicket.jsx';
import {tw} from '../components/tw.js';
import {useTicketList} from '../components/useTicketList.js';
import {ticketSerialLabel} from '../components/ticketSerialLabel.mjs';
import {badgeText} from '../components/notificationBadgeCounts.mjs';
const TYPES=['New inventory','Replacement','Repair','Additional quantity','Other'];
const PRIORITIES=['Low','Normal','High','Urgent'];
const STATUS=['Open','Approved','In Progress','Resolved','Rejected'];
const NEXT={Open:['Approved','In Progress','Rejected'],Approved:['In Progress','Resolved','Rejected'],'In Progress':['Resolved','Rejected'],Resolved:[],Rejected:[]};
const options=values=>values.map(v=>({value:v,label:v}));
const badge=s=> <span className={'inline-flex rounded-md px-2 py-1 text-xs font-semibold '+(s==='Resolved'?'bg-ok-soft text-ok':s==='Rejected'||s==='Urgent'?'bg-danger-soft text-danger':s==='Open'||s==='High'?'bg-warn-soft text-warn':'bg-brand-soft text-brand')}>{s}</span>;
function Raise({initialDept,onClose,onSaved}){
  const toast=useToast();const {data:catalog,error:catalogError}=useAsync(api.ticketOptions);
  const [form,setForm]=useState({department:initialDept||'',employee:'',type:'New inventory',priority:'Normal',quantity:'1',itemName:'',description:'',category:'',serialNumber:'',assignedItems:[]});
  const [photo,setPhoto]=useState(null),[saving,setSaving]=useState(false),[error,setError]=useState('');
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  useEffect(()=>{if(catalog?.departments.length===1)set('department',catalog.departments[0]._id)},[catalog]);
  const {data:dept,loading,error:deptError}=useAsync(()=>form.department?api.departmentAssets(form.department):Promise.resolve(null),[form.department]);
  const current=dept?.department?._id===form.department?dept:null;
  const needsAsset=['Repair','Replacement'].includes(form.type);
  const assets=(current?.assets||[]).filter(a=>String(a.employee||'')===form.employee);
  const keyOf=a=>a.kind+':'+a._id;
  const selected=form.assignedItems.map(r=>({...r,asset:assets.find(a=>keyOf(a)===r.key)}));
  const total=selected.reduce((n,r)=>n+Number(r.quantity||0),0);
  const invalidSelection=needsAsset&&(!selected.length||total>100||selected.some(r=>!r.asset||!Number.isInteger(Number(r.quantity))||Number(r.quantity)<1||Number(r.quantity)>r.asset.quantity));
  const addAsset=key=>{if(!key)return;setForm(f=>f.assignedItems.some(r=>r.key===key)||f.assignedItems.length>=100?f:({...f,assignedItems:[...f.assignedItems,{key,quantity:'1'}]}))};
  const submit=async e=>{
    e.preventDefault();if(saving)return;
    if(invalidSelection){setError('Select assigned units with a valid total quantity (maximum 100).');return}
    setSaving(true);setError('');
    try{
      const body=new FormData();
      const {assignedItems,serialNumber,...fields}=form;
      Object.entries(fields).forEach(([k,v])=>body.append(k,k==='quantity'&&needsAsset?String(total):v));
      if(needsAsset)body.append('assignedItems',JSON.stringify(selected.map(r=>({assignment:r.asset._id,assignmentKind:r.asset.kind,quantity:Number(r.quantity)}))));
      if(!needsAsset&&serialNumber.trim())body.append('serialNumber',serialNumber.trim());
      if(photo)body.append('photo',photo);
      await api.createTicket(body);toast('Ticket sent to IT and administrators');onSaved();
    }catch(e){setError(e.message)}finally{setSaving(false)}
  };
  return <Modal title="Raise Ticket" width={760} onClose={onClose}><form className="space-y-4" onSubmit={submit}>
    <section className="border border-line rounded-xl p-4 space-y-3"><h3 className="text-sm font-semibold">Request details</h3><div className={tw.grid2}>
      <Field label="Department" required><SearchSelect required value={form.department} options={(catalog?.departments||[]).map(d=>({value:d._id,label:d.name}))} onChange={v=>setForm(f=>({...f,department:v,employee:'',serialNumber:'',assignedItems:[]}))}/></Field>
      <Field label="Request for"><SearchSelect value={form.employee} loading={loading} options={[{value:'',label:'Department / shared use'},...(current?.employees||[]).map(e=>({value:e._id,label:e.name,sub:e.employeeId}))]} onChange={v=>setForm(f=>({...f,employee:v,serialNumber:'',assignedItems:[]}))}/></Field>
      <Field label="Request type" required><select value={form.type} onChange={e=>setForm(f=>({...f,type:e.target.value,assignedItems:[],itemName:'',serialNumber:''}))}>{TYPES.map(t=><option key={t}>{t}</option>)}</select></Field>
      <Field label="Priority" required><select value={form.priority} onChange={e=>set('priority',e.target.value)}>{PRIORITIES.map(t=><option key={t}>{t}</option>)}</select></Field>
      {needsAsset?<Field label="Existing assigned items" required hint="Select each unit you want repaired or replaced."><SearchSelect value="" options={assets.filter(a=>!form.assignedItems.some(r=>r.key===keyOf(a))).map(a=>({value:keyOf(a),label:a.itemName,sub:(a.serialNumber||'N/A')+' · '+a.quantity+' held'}))} onChange={addAsset} placeholder="Search and add assigned items…"/></Field>:<><Field label="Inventory category"><SearchSelect value={form.category} options={(catalog?.categories||[]).map(c=>({value:c.name,label:c.name}))} onChange={v=>set('category',v)}/></Field><Field label="Inventory item" required><input list="request-items" required maxLength={200} value={form.itemName} onChange={e=>setForm(f=>({...f,itemName:e.target.value,serialNumber:''}))} placeholder="Search or enter item name"/><datalist id="request-items">{(catalog?.items||[]).filter(i=>!form.category||i.category===form.category).map(i=><option key={i._id} value={i.name}/>)}</datalist></Field></>}
      <Field label="Quantity" required><input type="number" required min="1" max="100" readOnly={needsAsset} value={needsAsset?total:form.quantity} onChange={e=>set('quantity',e.target.value)}/></Field>
      {!needsAsset&&<Field label="Serial number (optional)"><input maxLength={200} value={form.serialNumber} onChange={e=>set('serialNumber',e.target.value)} placeholder="Enter serial number, if known"/></Field>}
      {needsAsset&&selected.length>0&&<div className="sm:col-span-2 rounded-lg border border-line bg-paper p-3 space-y-2">
        <div className="flex justify-between items-center"><strong className="text-sm">Selected items</strong><span className="text-xs text-muted">{total} unit(s)</span></div>
        {selected.map(r=><div key={r.key} className="flex flex-wrap items-center gap-3 border-t border-line pt-2">
          <div className="flex-1 min-w-[130px]"><strong className="text-sm">{r.asset?.itemName||'Item no longer available'}</strong><div className="text-xs text-muted">{r.asset?.serialNumber||'N/A'} · {r.asset?.quantity||0} held</div></div>
          <input aria-label="Quantity for selected item" className="w-20 h-9 rounded-md border border-line bg-white px-2" required type="number" min="1" max={r.asset?.quantity||1} value={r.quantity} onChange={e=>setForm(f=>({...f,assignedItems:f.assignedItems.map(x=>x.key===r.key?{...x,quantity:e.target.value}:x)}))}/>
          <button type="button" className={tw.btnSm} onClick={()=>setForm(f=>({...f,assignedItems:f.assignedItems.filter(x=>x.key!==r.key)}))}>Remove</button>
        </div>)}
      </div>}
    </div></section>
    <Field label="Description" required><textarea required rows={3} maxLength={3000} value={form.description} onChange={e=>set('description',e.target.value)} placeholder="Describe what is needed or what is not working"/></Field>
    <Field label="Photo (optional)" hint="JPG, PNG or WebP · max 5 MB"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f?.size>5*1024*1024){e.target.value='';setPhoto(null);setError('Maximum photo size is 5 MB');return}setPhoto(f||null);setError('')}}/></Field>
    {(error||catalogError||deptError)&&<p className="text-danger" role="alert">{error||catalogError?.message||deptError?.message}</p>}
    <div className={tw.formActions}><button type="button" className={tw.btn} onClick={onClose}>Cancel</button><button className={tw.btnPrimary} disabled={saving||!current||invalidSelection}>{saving?'Sending…':'Raise Ticket'}</button></div>
  </form></Modal>;
}
function Details({id,onClose,onChanged,onSource}){
  const {ticketHandler,scoped,can,isAdmin,user}=useAuth();const {data:t,loading,error,reload}=useAsync(()=>api.ticket(id),[id]);const [note,setNote]=useState(''),[next,setNext]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
  const toast=useToast();
  useEffect(()=>{if((isAdmin||user?.role==='Staff')&&t?.source&&String(t._id)===String(id))onSource?.(t.source)},[isAdmin,user?.role,t?.source,t?._id,id,onSource]);
  const stock=t?.requestKind==='stock';
  const myStaffTicket=user?.role==='Staff'&&String(t?.createdBy)===String(user?._id);
  const manageThis=ticketHandler&&(!stock||isAdmin)&&!myStaffTicket;
  const responsePanel=isAdmin||(user?.role==='Staff'&&manageThis);
  const readVersion=useRef('');
  // A successful detail response is displayed before acknowledging its notifications.
  // A newly received update has a different cutoff and is only read after a reload/view.
  useEffect(()=>{
    if(loading||error||!t||String(t._id)!==String(id)||!t.notificationReadThrough||!can('ticketsNotifications'))return;
    if(readVersion.current===t.notificationReadThrough)return;
    readVersion.current=t.notificationReadThrough;
    api.markTicketRead(id,t.notificationReadThrough).catch(e=>{
      readVersion.current='';setErr('Could not mark ticket notifications as read: '+e.message);
    });
  },[id,t,loading,error,can]);
  const save=async(status)=>{setBusy(true);setErr('');try{status?await api.updateTicketStatus(id,{status,note}):await api.commentTicket(id,{note});setNote('');setNext('');toast(status?'Ticket status updated':'Reply sent');reload();onChanged()}catch(e){setErr(e.message)}finally{setBusy(false)}};
  return <Modal title={t?.code||'Ticket details'} width={760} onClose={onClose}>{loading?<Empty>Loading…</Empty>:error?<p className="text-danger">{error.message}</p>:t&&<div className="space-y-4">
    <div className="flex justify-between items-start gap-2"><div><h2>{t.itemName} × {t.quantity}</h2><p className="text-muted">{t.type} · {t.departmentName}</p></div><div className="flex items-center gap-2 flex-wrap justify-end">{badge(t.status)}<button type="button" className={tw.btnSm} disabled={busy} onClick={reload}>Refresh updates</button></div></div>
    <div className="grid sm:grid-cols-3 gap-3 rounded-xl border border-line p-4">{(stock?[['Requested by',t.requesterName],['Send to','Administrators'],['Priority',t.priority],[t.categoryRequested?'New category requested':'Category',t.category||'—'],['Raised',fmtDate(t.createdAt)],...(t.type==='Low stock'?[['Available at request',t.availableAtRequest??'—'],['Total at request',t.totalAtRequest??'—']]:[])]:[['Requested by',t.requesterName],['Assigned to',t.employeeName],['Priority',t.priority],['Category',t.category||'—'],['Raised',fmtDate(t.createdAt)],['Serial number',ticketSerialLabel(t)]]).map(([k,v])=><div key={k}><small className="text-muted">{k}</small><div className="font-medium break-words">{v}</div></div>)}</div>
    {!!t.assignedItems?.length&&<section className="rounded-xl border border-line p-4"><h3 className="text-sm font-semibold mb-3">Requested assigned items</h3><div className={tw.tableWrap}><table className={tw.table}><thead><tr><th>Item</th><th>Serial number</th><th>Quantity</th></tr></thead><tbody>{t.assignedItems.map(r=><tr key={r.assignmentKind+':'+r.assignment}><td>{r.itemName}</td><td>{r.serialNumber||'Not provided'}</td><td>{r.quantity}</td></tr>)}</tbody></table></div></section>}
    <p className="whitespace-pre-wrap break-words">{t.description}</p>
    {t.attachmentType&&<button className={tw.btn} onClick={()=>api.ticketAttachment(id).catch(e=>setErr(e.message))}>Download photo</button>}
    {manageThis&&stock&&<Link className={tw.btn} to="/inventory">View inventory</Link>}
    {manageThis&&!scoped&&!stock&&<div className="flex gap-2 flex-wrap"><Link className={tw.btn} to={`/assignments?department=${t.department}${t.employee?'':'&tab=department'}`}>Manage assignments</Link><Link className={tw.btn} to="/repairs">Manage repairs</Link></div>}
    <section className="border border-line rounded-xl p-4"><h3 className="mb-3">Updates &amp; replies</h3><div className="space-y-3 max-h-60 overflow-auto">{t.history.map((h,i)=><div key={i} className="border-l-2 border-brand pl-3"><strong>{h.action}</strong> <small className="text-muted">{h.actor} · {fmtDate(h.at)}</small><p className="whitespace-pre-wrap break-words">{h.note}</p></div>)}</div></section>
    {responsePanel?<section className="border border-line rounded-xl p-4 space-y-3">
      <h3 className="text-sm font-semibold">Respond to ticket</h3>
      <Field label="Reply / update note" required><textarea rows={3} maxLength={2000} value={note} disabled={busy} onChange={e=>setNote(e.target.value)} placeholder="Write your response to the requester…"/></Field>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={tw.btn} disabled={busy||!note.trim()} onClick={()=>save('')}>Send reply</button>
        {(NEXT[t.status]||[]).map(s=><button type="button" key={s} className={s==='Rejected'?tw.btnDanger:tw.btnPrimary} disabled={busy||!note.trim()} onClick={()=>save(s)}>{{Approved:'Approve',Rejected:'Reject','In Progress':'Mark in progress',Resolved:'Resolve'}[s]}</button>)}
      </div>
      <p className="text-xs text-muted">Your reply and any status change will notify the requester.</p>
    </section>:(can('ticketsComment')||ticketHandler)&&<Field label="Comment / update note" required><textarea rows={2} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></Field>}
    {!responsePanel&&manageThis&&NEXT[t.status]?.length>0&&<Field label="Change status"><select value={next} onChange={e=>setNext(e.target.value)}><option value="">Select status</option>{NEXT[t.status].map(s=><option key={s}>{s}</option>)}</select></Field>}
    {err&&<p className="text-danger">{err}</p>}
    {!responsePanel&&<div className={tw.formActions}>{can('ticketsComment')&&<button className={tw.btn} disabled={busy||!note.trim()} onClick={()=>save('')}>{myStaffTicket?'Send reply':'Add Comment'}</button>}{manageThis&&next&&<button className={tw.btnPrimary} disabled={busy||!note.trim()} onClick={()=>save(next)}>Update Status</button>}</div>}
  </div>}</Modal>;
}
export default function Tickets(){
  const {can,user,isAdmin}=useAuth();
  const staff=user?.role==='Staff';
  const raiseSaved=()=>{if(staff){chooseSource('mine');reload()}else{close();setPage(1);reload()}};
  const [params,setParams]=useSearchParams();
  const hasInbox=isAdmin||staff;
  const staffHandler=staff&&can('ticketsManage');
  const inboxKeys=isAdmin?['staff','manager','other']:staffHandler?['mine','manager']:staff?['mine']:[];
  const requestedSource=staff&&params.get('source')==='other'?'manager':params.get('source');
  const source=inboxKeys.includes(requestedSource)?requestedSource:inboxKeys[0];
  const myTickets=staff&&source==='mine';
  const [status,setStatus]=useState(()=>isAdmin&&!params.get('open')?'Open':''),[search,setSearch]=useState(''),[priority,setPriority]=useState(''),[type,setType]=useState(''),[page,setPage]=useState(1);
  const [department,setDepartment]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
  const {data:catalog}=useAsync(api.ticketOptions);
  const {data,loading,error,reload}=useTicketList({source,status:myTickets?'':status,search:myTickets?'':search,priority:myTickets?'':priority,type:myTickets?'':type,department:myTickets?'':department,from:myTickets?'':from,to:myTickets?'':to,page,limit:25},[user?._id,user?.role,user?.departmentIds,user?.effectivePermissions]);
  useEffect(()=>{if(data?.totalPages&&page>data.totalPages)setPage(data.totalPages);},[data?.totalPages,page]);
  const setFilter=(fn,v)=>{fn(v);setPage(1)};
  const close=()=>setParams(hasInbox?{source}:{}, {replace:true});
  const chooseSource=s=>{setStatus(staff?'':'Open');setSearch('');setPriority('');setType('');setDepartment('');setFrom('');setTo('');setPage(1);setParams({source:s})};
  const syncSource=s=>{
    if(!hasInbox||!inboxKeys.includes(s)||params.get('source')===s)return;
    setStatus('');setSearch('');setPriority('');setType('');setDepartment('');setFrom('');setTo('');setPage(1);
    setParams({source:s,open:params.get('open')},{replace:true});
  };
  useEffect(()=>{if(isAdmin&&params.get('raise')==='1')setParams({source},{replace:true})},[isAdmin,params,source,setParams]);
  useEffect(()=>{if(staff&&params.get('source')==='other'){const next=new URLSearchParams(params);next.set('source',source);setParams(next,{replace:true})}},[staff,params,source,setParams]);
  return <><div className={tw.pageHead}><div><h1>Tickets</h1><p className="text-muted">{isAdmin?'Review and respond to incoming requests':staff?source==='mine'?'Track your requests and replies from administrators':'Review and respond to incoming department requests':'Inventory requests, replacements and repairs'}</p></div>{!isAdmin&&can('ticketsRaise')&&<button className={tw.btnPrimary} onClick={()=>setParams(staff?{source,raise:'1'}:{raise:'1'})}>+ Raise Ticket</button>}</div>
    {hasInbox&&<div className="flex flex-wrap gap-2" role="group" aria-label="Ticket inbox">
      {[[isAdmin?'staff':'mine',isAdmin?'IT Admin Tickets':'My Tickets'],...(isAdmin||staffHandler?[['manager','Manager Tickets']]:[]),...(isAdmin&&(source==='other'||data?.sourceCounts?.other)?[['other','Other / legacy tickets']]:[])].map(([key,label])=><button key={key} type="button" aria-pressed={source===key} onClick={()=>chooseSource(key)} className={(source===key?tw.btnPrimary:tw.btn)+' !h-12 !px-5'}>
        <span>{label}</span><span className={'rounded-md px-1.5 py-0.5 text-xs '+(source===key?'bg-white/20':'bg-paper text-muted')}>{data?.sourceCounts?.[key]??'—'}</span>
        {!!data?.sourceUnread?.[key]&&<span className="rounded-full bg-danger !text-white px-1.5 min-w-[20px] text-center leading-5 text-xs font-bold" aria-label={data.sourceUnread[key]+' unread notifications'}>{badgeText(data.sourceUnread[key])}</span>}
      </button>)}
    </div>}
    <section className={tw.card}>{!myTickets&&<><div className="flex flex-wrap gap-2 p-4 border-b border-line">{['',...STATUS].map(s=>{
        const key=s||'all',count=data?.statusCounts?.[key],unread=data?.statusUnread?.[key]||0;
        return <button key={s} aria-pressed={s===status} onClick={()=>setFilter(setStatus,s)} className={s===status?tw.btnPrimary:tw.btn}>
          {s||'All Tickets'} <span className={'rounded-md px-1.5 py-0.5 text-xs '+(s===status?'bg-white/20 text-white':'bg-paper text-muted')} aria-label={count===undefined?'Ticket count loading':count+' tickets'}>{count??'—'}</span>
          {unread>0&&<span className="rounded-full bg-danger !text-white px-1.5 min-w-[20px] text-center leading-5 text-xs font-bold" title={unread+' unread ticket notifications'} aria-label={unread+' unread ticket notifications'}>{badgeText(unread)}</span>}
        </button>;
      })}</div>
      <div className="grid md:grid-cols-3 gap-3 p-4"><Field label="Search tickets"><input value={search} onChange={e=>setFilter(setSearch,e.target.value)} placeholder="Ticket, item, serial number, department…"/></Field><Field label="Priority"><SearchSelect value={priority} onChange={v=>setFilter(setPriority,v)} options={[{value:'',label:'All priorities'},...options(PRIORITIES)]}/></Field><Field label="Request type"><SearchSelect value={type} onChange={v=>setFilter(setType,v)} options={[{value:'',label:'All types'},...options(hasInbox&&source==='manager'?TYPES:isAdmin||staff?[...TYPES,'Low stock']:TYPES)]}/></Field><Field label="Department"><SearchSelect value={department} onChange={v=>setFilter(setDepartment,v)} options={[{value:'',label:'All departments'},...((staff||user?.role==='Admin')?[{value:'stock',label:'Inventory stock'}]:[]),...(catalog?.departments||[]).map(d=>({value:d._id,label:d.name}))]}/></Field><Field label="From date"><input type="date" value={from} onChange={e=>setFilter(setFrom,e.target.value)}/></Field><Field label="To date"><input type="date" min={from||undefined} value={to} onChange={e=>setFilter(setTo,e.target.value)}/></Field></div></>}
      {loading?<Empty>Loading tickets…</Empty>:error?<p className="p-4 text-danger">{error.message}</p>:!data?.data?.length?<Empty>{myTickets?"You haven't raised any tickets yet.":'No tickets found.'}</Empty>:<div className={tw.tableWrap}><table className={tw.table}><thead><tr>{(myTickets?['Ticket','Request','Quantity','Priority','Status','Raised','Action']:['Ticket','Department','Request','Quantity','Priority','Status','Raised','Action']).map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.data.map(t=><tr key={t._id}><td><strong>{t.code}</strong>{t.unreadCount>0&&<span className="ml-2 inline-block rounded-full bg-danger !text-white px-1.5 text-xs font-semibold" title={t.unreadCount+' unread notifications'}>{badgeText(t.unreadCount)}</span>}{!myTickets&&<small className="block text-muted">{t.requesterName}</small>}</td>{!myTickets&&<td>{t.departmentName}</td>}<td><strong>{t.itemName}</strong><small className="block text-muted">{t.type}</small></td><td>{t.quantity}</td><td>{badge(t.priority)}</td><td>{badge(t.status)}</td><td>{fmtDate(t.createdAt)}</td><td><button className={tw.btnSm} onClick={()=>setParams(hasInbox?{source,open:t._id}:{open:t._id})}>{isAdmin||(staffHandler&&source!=='mine')?'Review':'View'}</button></td></tr>)}</tbody></table></div>}
      <div className="p-4 flex justify-end gap-2 items-center"><span className="text-muted text-sm">{data?.total||0} tickets · Page {page} of {data?.totalPages||1}</span><button className={tw.btnSm} disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><button className={tw.btnSm} disabled={page>=(data?.totalPages||1)} onClick={()=>setPage(p=>p+1)}>Next</button></div></section>
      {!isAdmin&&can('ticketsRaise')&&params.get('raise')==='1'&&(staff?<StaffStockTicket onClose={close} onSaved={raiseSaved}/>:<Raise initialDept={params.get('department')} onClose={close} onSaved={raiseSaved}/>)}
      {params.get('open')&&<Details key={params.get('open')} id={params.get('open')} onClose={close} onChanged={reload} onSource={syncSource}/>}
  </>;
}
