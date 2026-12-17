import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api.js';
import Icon from './Icons.jsx';

export default function SubscriptionEmployeeSelect({ departmentId, value, onChange, initialEmployees = [] }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [roster, setRoster] = useState({ loading: true, rows: [], error: '' });
  const [retry, setRetry] = useState(0);
  const box = useRef(null);
  const trigger = useRef(null);
  const panelId = useId();

  // The caller keys this component by department, so a new department starts fresh.
  useEffect(() => {
    if (!departmentId) return;
    let alive = true;
    setRoster({ loading: true, rows: [], error: '' });
    api.employees({ department: departmentId, status: 'Active' })
      .then(rows => {
        if (alive) setRoster({ loading: false, rows: [...rows].sort((a,b)=>a.name.localeCompare(b.name)), error: '' });
      })
      .catch(() => {
        if (alive) setRoster({ loading: false, rows: [], error: 'Could not load department employees.' });
      });
    return () => { alive = false; };
  }, [departmentId, retry]);
  useEffect(() => {
    const close = e => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const selected = new Set(value);
  const options = roster.rows.map(e => ({ id: String(e._id), name: e.name, code: e.employeeId }));
  const lookup = new Map(initialEmployees.map(e=>[String(e.employee),{name:e.name,code:e.employeeCode}]));
  options.forEach(e=>lookup.set(e.id,e));
  const available = new Set(options.map(e=>e.id));
  const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const shown = options.filter(e=>words.every(w=>`${e.name} ${e.code||''}`.toLowerCase().includes(w)));
  const remove = id => onChange(value.filter(v=>v!==id));

  return <div ref={box} className="relative min-w-0 flex flex-col gap-1.5 text-sm" onKeyDown={e=>{
    if(e.key==='Escape'&&open){e.stopPropagation();setOpen(false);trigger.current?.focus();}
  }}>
    <span className="font-medium" id={panelId+'-label'}>Employees using this tool (optional)</span>
    <button ref={trigger} type="button" disabled={!departmentId} aria-labelledby={panelId+'-label '+panelId+'-summary'}
      aria-expanded={open} aria-controls={panelId} onClick={()=>{setOpen(v=>!v);setSearch('');}}
      className="flex items-center gap-2 h-10 px-3 rounded-lg border border-[#D3D9D5] bg-white text-left w-full disabled:opacity-60 disabled:cursor-not-allowed">
      <Icon name="search" size={16} className="text-muted shrink-0"/>
      <span id={panelId+'-summary'} className={'flex-1 truncate '+(!value.length?'text-muted':'')}>{!departmentId?'Select a department first':value.length?`${value.length} employee${value.length===1?'':'s'} selected`:'Select employees…'}</span>
      <Icon name="chevron" size={14} className="text-muted rotate-90 shrink-0"/>
    </button>
    {open&&departmentId&&<div id={panelId} role="group" aria-label="Department employees" className="rounded-lg border border-line bg-white shadow-panel p-2 space-y-2">
      <input aria-label="Search employees" autoFocus value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}} placeholder="Search name or employee ID…" className="w-full text-sm"/>
      {roster.loading?<p className="text-muted px-2 py-2">Loading employees…</p>:roster.error?<div role="alert" className="text-danger text-xs px-2 py-2">{roster.error} <button type="button" className="text-brand underline" onClick={()=>setRetry(n=>n+1)}>Retry</button></div>:!shown.length?<p className="text-muted px-2 py-2">{options.length?'No matching employees':'No active employees in this department'}</p>:
      <div className="max-h-48 overflow-y-auto">
        {shown.map(e=><label key={e.id} className="flex items-center gap-2 px-2 py-2 hover:bg-paper rounded cursor-pointer">
          <input type="checkbox" className="!w-4 !h-4 shrink-0 accent-brand" checked={selected.has(e.id)} onChange={()=>selected.has(e.id)?remove(e.id):onChange([...value,e.id])}/>
          <span className="min-w-0"><span className="block break-words">{e.name}</span>{e.code&&<span className="block text-xs text-muted">{e.code}</span>}</span>
        </label>)}
      </div>}
    </div>}
    {value.length>0&&<div className="flex flex-wrap gap-1.5">
      {value.map(id=>{
        const e=lookup.get(id);
        const unavailable=departmentId&&!roster.loading&&!roster.error&&!available.has(id);
        return <span key={id} className="inline-flex items-center gap-1 max-w-full rounded-md bg-[#E6F2EF] text-brand px-2 py-1 text-xs">
          <span className="break-words min-w-0">{e?.name||'Saved employee'}{unavailable?' (no longer available)':''}</span>
          <button type="button" title="Remove employee" aria-label={`Remove ${e?.name||'employee'}`} onClick={()=>remove(id)} className="p-0.5 border-0 bg-transparent text-brand shrink-0"><Icon name="x" size={13}/></button>
        </span>;
      })}
    </div>}
  </div>;
}
