import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../auth.jsx';
import {api,fmtDate} from '../api.js';
import {Field,Empty} from '../components/ui.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import {Pagination,usePagination} from '../components/table.jsx';
import {tw} from '../components/tw.js';
import {departmentRows,combineDepartmentAssets,overviewCounts,filterOverviewRows} from '../components/myDepartmentView.mjs';

export default function MyDepartments(){
  const {user,scoped}=useAuth();
  const scopeKey=JSON.stringify([user?._id,scoped,(user?.departmentIds||[]).map(String).sort()]);
  return <DepartmentOverview key={scopeKey}/>;
}

function DepartmentOverview(){
  const {user,scoped,can}=useAuth();
  const [catalog,setCatalog]=useState(null);
  const [result,setResult]=useState(null);
  const [dept,setDept]=useState(''),[search,setSearch]=useState(''),[kind,setKind]=useState('All');
  const [status,setStatus]=useState('Assigned'),[category,setCategory]=useState('');
  const [refresh,setRefresh]=useState(0);

  useEffect(()=>{
    let active=true;
    api.myDepartments().then(data=>{if(active)setCatalog({refresh,data})}).catch(error=>{if(active)setCatalog({refresh,error})});
    return ()=>{active=false};
  },[refresh]);

  const currentCatalog=catalog?.refresh===refresh?catalog:null;
  const departments=departmentRows(currentCatalog?.data,scoped,user?.departmentIds);
  const selection = departments.length === 1
  ? String(departments[0]._id)
  : departments.some(d => String(d._id) === dept)
    ? dept
    : '';
  const chosen=selection?departments.filter(d=>String(d._id)===selection):departments;
  const ids=chosen.map(d=>String(d._id)).join(',');
  const resultKey=JSON.stringify([refresh,ids]);

  useEffect(()=>{
    if(!ids)return;
    let active=true;
    Promise.all(ids.split(',').map(id=>api.departmentAssets(id))).then(data=>{
      if(active)setResult({key:resultKey,data});
    }).catch(error=>{if(active)setResult({key:resultKey,error})});
    return ()=>{active=false};
  },[ids,resultKey]);

  const current=ids&&result?.key===resultKey?result:null;
  const busy=!currentCatalog||Boolean(ids&&!current);
  const error=currentCatalog?.error||current?.error;
  const {employeeCount,rows,summary}=combineDepartmentAssets(current?.data,chosen);
  const counts=overviewCounts(rows,summary);
  const categories=[...new Set(rows.map(r=>r.category).filter(Boolean))].sort();
  const filtered=filterOverviewRows(rows,{status,kind,category,search});
  const pg=usePagination(filtered,25);
  const change=(setter,value)=>{setter(value);pg.setPage(1)};
  const ticketDepartment=selection||(departments.length===1?String(departments[0]._id):'');
  const ticketLink='/tickets?raise=1'+(ticketDepartment?'&department='+encodeURIComponent(ticketDepartment):'');
  const cards=[
    ['Employees',employeeCount,null],
    ['Total currently assigned',counts.total,'Assigned'],
    ['Employee items',counts.employee,'employee'],
    ['Department items',counts.department,'department'],
    ['Returned items',counts.returned,'Returned'],
    ['Damage reports',counts.damaged,'Damaged'],
    ['Lost items',counts.lost,'Lost']
  ];
  function selectCard(value){
    if(!value)return;
    setSearch('');setCategory('');
    if(value==='employee'||value==='department'){setKind(value);setStatus('Assigned')}
    else{setKind('All');setStatus(value)}
    pg.setPage(1);
  }
  return <>
    <div className={tw.pageHead}><h1>My Department</h1><div className="flex gap-2">
      <button className={tw.btn} onClick={()=>{setRefresh(n=>n+1);pg.setPage(1)}} disabled={busy}>Refresh</button>
      {can('ticketsRaise')&&departments.length>0&&<Link className={tw.btnPrimary} to={ticketLink}>+ Raise Ticket</Link>}
    </div></div>
    {error&&<p className="text-danger" role="alert">{error.message}</p>}
    <div className={tw.cardPad}><div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3 items-end">
      <Field label="Department">
  <SearchSelect
    value={selection}
    onChange={v => {
      change(setDept, v);
      setCategory('');
    }}
    options={[
      ...(departments.length > 1
        ? [{ value: '', label: 'All Departments' }]
        : []),

      ...departments.map(d => ({
        value: String(d._id),
        label: d.name
      }))
    ]}
    loading={!currentCatalog}
    disabled={departments.length === 1}
    placeholder="Select department..."
  />
</Field>
      <Field label="Assignment type"><select value={kind} onChange={e=>change(setKind,e.target.value)}><option>All</option><option value="employee">Employee items</option><option value="department">Department items</option></select></Field>
      <Field label="Status"><select value={status} onChange={e=>change(setStatus,e.target.value)}>{['All','Assigned','Returned','Damaged','Lost','Transferred'].map(s=><option key={s}>{s}</option>)}</select></Field>
      <Field label="Category"><SearchSelect value={category} onChange={v=>change(setCategory,v)} options={[{value:'',label:'All categories'},...categories.map(c=>({value:c,label:c}))]}/></Field>
      <Field label="Search items"><input value={search} onChange={e=>change(setSearch,e.target.value)} placeholder="Item, employee or serial…"/></Field>
    </div></div>
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
      {cards.map(([label,n,value])=>{
        const content=<><p className="text-muted text-sm">{label}</p><strong className={'text-2xl '+(value==='Damaged'||value==='Lost'?'text-danger':'text-brand')}>{busy||error?'—':n}</strong></>;
        return value?<button type="button" key={label} className={tw.cardPad+' text-left hover:!border-brand cursor-pointer'} onClick={()=>selectCard(value)} disabled={busy||!!error}>{content}</button>
          :<div className={tw.cardPad} key={label}>{content}</div>;
      })}
    </div>
    <section className={tw.card}>
      <div className={tw.cardHead}><div><h2>{status==='Assigned'?'Currently assigned inventory':'Department inventory history'}</h2><p className="text-muted text-sm">{filtered.length} records · {filtered.reduce((n,a)=>n+Number(a.quantity||0),0)} units{status==='All'?' across current and historical records':''}</p></div></div>
      {busy?<Empty>Loading…</Empty>:error?<Empty>Could not load inventory.</Empty>:!filtered.length?<Empty>No matching inventory records.</Empty>:
      <><div className={tw.tableWrap}><table className={tw.table}><thead><tr>
        {['Item','Department','Assigned to','Quantity','Serial number','Status','Issue date','Event date','Location'].map(h=><th key={h}>{h}</th>)}
      </tr></thead><tbody>{pg.pageRows.map(a=><tr key={a.departmentId+':'+a.kind+':'+a._id}>
        <td><strong>{a.itemName}</strong><small className="block text-muted">{a.category}</small></td>
        <td>{a.departmentName}</td><td>{a.employeeName||'Department'}</td><td>{a.quantity}</td><td>{a.serialNumber||'—'}</td>
        <td><span className={'inline-block rounded-md px-2 py-1 text-xs font-semibold '+(['Damaged','Lost'].includes(a.status)?'bg-danger-soft text-danger':a.status==='Assigned'?'bg-brand-soft text-brand':'bg-paper text-muted')}>{a.status}</span>
          {a.repairStatus&&a.repairStatus!==a.status&&<small className="block text-muted">{a.repairStatus}</small>}
          {a.responsible&&<small className="block text-muted">{a.responsible==='Employee'?'Employee responsible':a.responsible}</small>}
          {a.damageType&&<small className="block text-muted">{a.damageType}</small>}
        </td><td>{fmtDate(a.issueDate)}</td><td>{a.status==='Assigned'?'—':fmtDate(a.eventDate)}</td><td>{a.location||'—'}</td>
      </tr>)}</tbody></table></div><Pagination pg={pg} label="records"/></>}
    </section>
  </>;
}
