import { useState } from 'react';
import Papa from 'papaparse';
import { api } from '../api.js';
import { Modal, useToast } from './ui.jsx';
import { tw } from './tw.js';
import Icon from './Icons.jsx';
import {subscriptionCsvHeaders,subscriptionCsvRecords} from './subscriptionCsv.mjs';

function downloadCsv(filename,table) {
  const url=URL.createObjectURL(new Blob(['\uFEFF'+Papa.unparse(table)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

export default function SubscriptionImportDialog({onClose,onDone}) {
  const toast=useToast();
  const [rows,setRows]=useState(null),[fileName,setFileName]=useState(''),[report,setReport]=useState(null);
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[finished,setFinished]=useState(false);
  async function pick(file) {
    if(!file||busy)return;
    setFileName(file.name);setRows(null);setReport(null);setFinished(false);setError('');setBusy('Checking…');
    try{
      if(!/\.csv$/i.test(file.name)||file.size>1024*1024)throw new Error('Choose a CSV file up to 1 MB.');
      const parsed=Papa.parse(await file.text(),{skipEmptyLines:'greedy',delimiter:',',dynamicTyping:false});
      if(parsed.errors.length)throw new Error(parsed.errors[0].message);
      const records=subscriptionCsvRecords(parsed.data);
      setRows(records);
      setReport(await api.importSubscriptions({rows:records,dryRun:true}));
    }catch(err){setError(err.message);}
    finally{setBusy('');}
  }
  async function save() {
    if(busy||finished||!rows||!report?.ready||report.failed)return;
    setBusy('Importing…');setError('');
    try{
      const result=await api.importSubscriptions({rows,dryRun:false});
      setReport(result);setFinished(true);
      if(result.created){onDone();toast(`Imported ${result.created} subscription(s)`);}
    }catch(err){setError(err.message+' Check the subscription list before retrying.');setFinished(true);onDone();}
    finally{setBusy('');}
  }
  return <Modal title="Import subscriptions" width={860} onClose={()=>{if(!busy)onClose();}}>
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-paper p-4 space-y-2">
        <p className="text-sm font-medium">Download the CSV template and fill one membership per row.</p>
        <p className="text-xs text-muted">For department subscriptions, use CRM department names and employee IDs separated by semicolons (e.g. EMP001;EMP002). For Super Admin, set Assignment type to Super Admin, enter names separated by semicolons (e.g. Baltej Barar;Rajwinder Kaur), and leave Department and Employee IDs blank. Membership plan is optional. Dates: YYYY-MM-DD or DD-MM-YYYY. Currency: INR, USD, EUR, GBP. Billing cycle: Monthly, Quarterly, Yearly, Lifetime or Custom. Payment renewal: Automatic or Manual. Status: Active, Cancelled or Expired. For Custom cycle, fill Billing period (months); for Lifetime, leave renewal date blank and use Manual.</p>
        <p className="text-xs text-muted">Keep phone numbers and employee IDs as text in your sheet. Export as CSV. Existing matching memberships are skipped, never overwritten.</p>
        <button type="button" className={tw.btn} onClick={()=>downloadCsv('subscription-import-template.csv',[subscriptionCsvHeaders])}><Icon name="download" size={16}/> CSV template</button>
      </div>
      <label className="flex flex-col gap-2 text-sm font-medium">Upload CSV (up to 250 records)
        <input type="file" accept=".csv,text/csv" disabled={!!busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';pick(file);}}/>
      </label>
      {fileName&&<p className="text-sm text-muted">{fileName}</p>}
      {busy&&<p role="status" className="text-sm text-brand">{busy}</p>}
      {error&&<p role="alert" className="text-sm text-danger">{error}</p>}
      {report&&<div className="space-y-3">
        <div className="flex flex-wrap gap-3 text-sm"><strong>{finished?'Import result':'Preview — nothing saved yet'}</strong>
          <span className="text-ok">{finished?report.created+' imported':report.ready+' ready'}</span><span className="text-muted">{report.skipped} skipped</span><span className="text-danger">{report.failed} errors</span>
        </div>
        {report.failed>0&&<p role="alert" className="text-sm text-danger">{finished?'Review errors and upload a corrected file.':'Correct all errors and upload again before importing.'}</p>}
        <div className="max-h-72 overflow-auto"><table className={tw.table}><thead><tr><th>Record</th><th>Tool</th><th>Status</th><th>Details</th></tr></thead><tbody>
          {report.results.map((r,i)=><tr key={i}><td>{r.row}</td><td>{r.name||'—'}</td><td className={r.status==='error'?'text-danger':'text-muted'}>{r.status}</td><td>{r.message}</td></tr>)}
        </tbody></table></div>
      </div>}
      <div className="flex justify-end gap-2"><button type="button" className={tw.btn} onClick={onClose} disabled={!!busy}>{finished?'Close':'Cancel'}</button>
        {!finished&&<button type="button" className={tw.btnPrimary} disabled={!!busy||!report?.ready||!!report.failed} onClick={save}>Import {report?.ready||''} subscriptions</button>}
      </div>
    </div>
  </Modal>;
}
