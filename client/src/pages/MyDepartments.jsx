import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../auth.jsx';
import {api,fmtDate} from '../api.js';
import {Field,Empty,useAsync} from '../components/ui.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import {tw} from '../components/tw.js';
export default function MyDepartments(){
  const {user,scoped,can}=useAuth();
  const scopeKey=(user?.departmentIds||[]).join(',');
  const {data:departments,loading,error}=useAsync(api.myDepartments,[scopeKey]);
  const [dept,setDept]=useState(''),[search,setSearch]=useState(''),[kind,setKind]=useState('All');
  useEffect(()=>{if(departments?.length&&!departments.some(d=>d._id===dept))setDept(departments[0]._id)},[departments,dept]);
  const {data,loading:busy,error:assetError}=useAsync(()=>dept?api.departmentAssets(dept):Promise.resolve(null),[dept]);
  const authorized=!scoped||(user.departmentIds||[]).includes(dept);
  const assets=authorized&&data?.department?._id===dept?data.assets:[];
  const rows=assets.filter(a=>(kind==='All'||a.kind===kind)&&[a.itemName,a.category,a.employeeName,a.serialNumber,a.location].join(' ').toLowerCase().includes(search.toLowerCase()));
  return <><div className={tw.pageHead}><h1>My Department</h1>{can('ticketsRaise')&&<Link className={tw.btnPrimary} to={'/tickets?raise=1&department='+dept}>+ Raise Ticket</Link>}</div>
    {(error||assetError)&&<p className="text-danger">{(error||assetError).message}</p>}
    <div className={tw.cardPad}><div className="grid sm:grid-cols-3 gap-3 items-end"><Field label="Department"><SearchSelect value={dept} onChange={setDept} options={(departments||[]).map(d=>({value:d._id,label:d.name}))} loading={loading}/></Field><Field label="Assignment type"><select value={kind} onChange={e=>setKind(e.target.value)}><option>All</option><option value="employee">Employee assignments</option><option value="department">Department assignments</option></select></Field><Field label="Search assigned items"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Item, employee or serial…"/></Field></div></div>
    <div className="grid sm:grid-cols-3 gap-3">{[['Employees',authorized&&data?.department?._id===dept?data.employees.length:0],['Employee items',assets.filter(a=>a.kind==='employee').reduce((n,a)=>n+a.quantity,0)],['Department items',assets.filter(a=>a.kind==='department').reduce((n,a)=>n+a.quantity,0)]].map(([label,n])=><div className={tw.cardPad} key={label}><p className="text-muted text-sm">{label}</p><strong className="text-2xl text-brand">{n}</strong></div>)}</div>
    <section className={tw.card}><div className={tw.cardHead}><h2>Currently assigned inventory</h2></div>{busy||loading?<Empty>Loading…</Empty>:!rows.length?<Empty>No assigned items found.</Empty>:<div className={tw.tableWrap}><table className={tw.table}><thead><tr>{['Item','Assigned to','Quantity','Serial number','Issue date','Location'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(a=><tr key={a.kind+a._id}><td><strong>{a.itemName}</strong><small className="block text-muted">{a.category}</small></td><td>{a.employeeName||'Department'}</td><td>{a.quantity}</td><td>{a.serialNumber||'—'}</td><td>{fmtDate(a.issueDate)}</td><td>{a.location||'—'}</td></tr>)}</tbody></table></div>}</section></>;
}
