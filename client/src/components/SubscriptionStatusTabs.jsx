import {statusTabs} from './activeBilling.mjs';
export default function SubscriptionStatusTabs({value,onChange,counts,saved=false}){
 return <div className="flex flex-wrap gap-2 border-b border-line py-3" role="group" aria-label="Membership status filter">{statusTabs.filter(([key])=>saved||key!=='history').map(([key,label])=><button key={key} type="button" aria-pressed={value===key} onClick={()=>onChange(key)} className={'rounded-lg border px-3 py-2 text-sm font-medium flex items-center gap-2 '+(value===key?'border-[#0f766e] bg-[#e8f3f0] text-[#0f766e]':'border-line bg-white text-muted')}>
 {saved&&key==='history'?'Inactive':label}<span className="rounded bg-white px-1.5 text-xs tabular-nums">{counts[key]||0}</span></button>)}</div>;
}
