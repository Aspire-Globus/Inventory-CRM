import { useState } from 'react';
import { api, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import { Empty, useAsync, useToast } from '../components/ui.jsx';
import { Pagination, usePagination, useSelection, CheckAll, CheckCell, BulkBar } from '../components/table.jsx';
import { TableSkeleton } from '../components/Skeleton.jsx';
import {displayStaffRole,userSummaryLabel} from '../components/roleLabels.mjs';
import { tw } from '../components/tw.js';

const KINDS = ['Item', 'Employee', 'Department', 'User', 'Category', 'Repair', 'Subscription', 'Vendor'];
const ICON = { Item: 'box', Employee: 'users', Department: 'building', User: 'users', Category: 'Other', Repair: 'wrench', Subscription: 'clipboard', Vendor: 'wrench' };
const PLURAL = { Category: 'Categories' };

export default function RecycleBin() {
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const [kind, setKind] = useState('');
  const [busy, setBusy] = useState(null);
  const { data, loading, error, reload } = useAsync(() => api.trash({ kind }), [kind]);

  const run = async (id, fn, okMsg) => {
    if (busy) return;
    setBusy(id);
    try {
      await fn();
      if (okMsg) toast(okMsg);
      sel.clear();
      reload();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const restore = (t) => run(t._id, () => api.restoreTrash(t._id), `${t.kind} "${t.name}" restored`);
  const purge = (t) =>
    confirm(`Permanently delete ${t.kind.toLowerCase()} "${t.name}"? This cannot be undone.`) &&
    run(t._id, () => api.purgeTrash(t._id), 'Permanently deleted');
  const emptyAll = () =>
    confirm('Permanently delete EVERYTHING in the Recycle Bin? This cannot be undone.') &&
    run('all', () => api.emptyTrash(), 'Recycle Bin emptied');

  const items = data?.items || [];
  const pg = usePagination(items);
  // Select only records displayed on this page (max 100), not hidden pages or other tabs.
  const sel = useSelection(pg.pageRows);
  const changeKind = value => { sel.clear(); pg.setPage(1); setKind(value); };
  const purgeSelected = () => {
    const ids = sel.selectedRows.map(t => t._id);
    if (!isAdmin || busy || !ids.length || !confirm(`Permanently delete ${ids.length} selected record(s)? This cannot be undone.`)) return;
    run('bulk', async () => {
      const result = await api.purgeTrashBulk(ids);
      toast(`${result.deletedCount} record(s) permanently deleted`);
    }, null);
  };

  return (
    <>
      <div className={tw.pageHead}>
        <div>
          <h1>Recycle Bin</h1>
          <p className="text-muted text-[12.5px]" style={{ margin: '6px 0 0' }}>
            Deleted records are kept for {data?.retentionDays ?? 30} days, then removed automatically.
          </p>
        </div>
        {isAdmin && items.length > 0 && (
          <button className={tw.btnDanger} onClick={emptyAll} disabled={!!busy}>
            <Icon name="trash" size={16} /> Empty Recycle Bin
          </button>
        )}
      </div>

      <section className={tw.card}>
        <div className={tw.cardHead}>
          <div className={tw.seg}>
            <button className={!kind ? 'active' : ''} disabled={!!busy} onClick={() => changeKind('')}>All</button>
            {KINDS.filter(k => isAdmin || k !== 'Subscription').map((k) => (
              <button key={k} className={kind === k ? 'active' : ''} disabled={!!busy} onClick={() => changeKind(k)}>{PLURAL[k] || `${k}s`}</button>
            ))}
          </div>
        </div>
        {loading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : error ? (
          <div className="text-danger p-6">{error.message}</div>
        ) : !items.length ? (
          <Empty>The Recycle Bin is empty.</Empty>
        ) : (
          <>
          {isAdmin && <div className="px-5"><BulkBar sel={sel}><button className={tw.btnSmDanger} disabled={!!busy} onClick={purgeSelected}><Icon name="trash" size={14}/> {busy === 'bulk' ? 'Deleting…' : 'Delete selected permanently'}</button></BulkBar></div>}
          <div className={tw.tableWrap}>
            <table className={tw.table}>
              <thead>
                <tr>{isAdmin && <CheckAll sel={sel}/>}<th>Type</th><th>Name</th><th>Deleted By</th><th>Deleted On</th><th>Auto-delete</th><th className="text-right">Action</th></tr>
              </thead>
              <tbody>
                {pg.pageRows.map((t) => (
                  <tr key={t._id}>
                    {isAdmin && <CheckCell sel={sel} id={t._id} disabled={!!busy}/>}
                    <td><span className={tw.itemCell}><Icon name={ICON[t.kind]} size={18} className="text-brand" /> {t.kind}</span></td>
                    <td>
                      <strong>{t.name}</strong>
                      {t.summary && <small className="text-muted block">{t.kind==='User'?userSummaryLabel(t.summary):t.summary}</small>}
                    </td>
                    <td>{t.deletedBy?.name}<small className="text-muted block">{displayStaffRole(t.deletedBy?.role)}</small></td>
                    <td>{fmtDate(t.createdAt)}</td>
                    <td>
                      <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap ${t.daysLeft <= 5 ? 'bg-danger-soft text-danger' : 'bg-[#EBEEEA] text-muted'}`}>
                        {t.daysLeft === 0 ? 'Today' : `in ${t.daysLeft} day${t.daysLeft === 1 ? '' : 's'}`}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="flex items-center gap-2.5 flex-wrap" style={{ justifyContent: 'flex-end' }}>
                        {(isAdmin || !['Item','Repair','Subscription','User','Employee','Department'].includes(t.kind)) && <button className={tw.btnSmPrimary} onClick={() => restore(t)} disabled={!!busy}>
                          <Icon name="undo" size={14} /> Restore
                        </button>}
                        {isAdmin && (
                          <button className={tw.btnSmDanger} onClick={() => purge(t)} disabled={!!busy} title="Delete permanently">
                            <Icon name="trash" size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination pg={pg} label="records" />
          </>
        )}
      </section>
    </>
  );
}
