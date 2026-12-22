import SubscriptionImportDialog from '../components/SubscriptionImportDialog.jsx';
import RenewalAlerts from '../components/RenewalAlerts.jsx';
import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Modal, useAsync, useToast } from '../components/ui.jsx';
import { tw } from '../components/tw.js';
import SubscriptionBadge from '../components/SubscriptionBadge.jsx';
import SubscriptionStatusTabs from '../components/SubscriptionStatusTabs.jsx';

import {
  renewalState,
  statusTabs,
  defaultSubscriptionTab,
  matchesSubscriptionTab
} from '../components/activeBilling.mjs';

import Icon from '../components/Icons.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import SubscriptionEmployeeSelect from '../components/SubscriptionEmployeeSelect.jsx';

import SubscriptionFilters, {
  emptyFilters,
  matchesSubscription
} from '../components/SubscriptionFilters.jsx';


const blank = {
  name: '',
  plan: '',
  accountEmail: '',
  phoneNumber: '',
  department: '',
  amount: '',
  currency: 'INR',
  cycle: 'Monthly',
  billingMonths: '',
  seats: 1,
  purchaseDate: '',
  renewalDate: '',
  status: 'Active',
  autoRenew: '',
  notes: ''
};

const fmt = (n, c) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: c
  }).format(n);

const formControl = {
  border: '1px solid #d5ddda',
  borderRadius: 8,
  padding: '9px 12px',
  minHeight: 42,
  background: '#fff',
  width: '100%'
};

const dateOnly = d => d ? String(d).slice(0, 10) : '';


// ========================================
// ADD / EDIT SUBSCRIPTION FORM
// ========================================

function Form({ initial, onClose, onSaved }) {

  const [form, setForm] = useState(() => ({
    ...blank,
    ...initial,

    employeeIds: (initial?.assignedEmployees || [])
      .map(e => String(e.employee)),

    purchaseDate: dateOnly(initial?.purchaseDate),
    renewalDate: dateOnly(initial?.renewalDate),

    autoRenew:
      initial?.cycle === 'Lifetime'
        ? 'false'
        : typeof initial?.autoRenew === 'boolean'
          ? String(initial.autoRenew)
          : ''
  }));

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');


  // Loads permitted departments for Administrators,
  // Managers and IT Admins.

  const {
    data: departments,
    loading: departmentsLoading,
    error: departmentError,
    reload: reloadDepartments
  } = useAsync(api.subscriptionDepartments);

  const departmentOptions = (departments || []).map(d => ({
    value: d.name,
    label: d.name
  }));

  const departmentId = String(
    (departments || [])
      .find(d => d.name === form.department)?._id || ''
  );

  const set = (k, v) =>
    setForm(s => ({ ...s, [k]: v }));


  const field = (
    k,
    label,
    type = 'text',
    required = true,
    extra = {}
  ) => (

    <label className="flex flex-col gap-1.5 text-sm font-medium">

      {label}
      {required ? ' *' : ''}

      <input
        style={formControl}
        type={type}
        required={required}
        value={form[k] ?? ''}
        onChange={e => set(k, e.target.value)}
        {...extra}
      />

    </label>

  );


  const select = (k, label, opts) => (

    <label className="flex flex-col gap-1.5 text-sm font-medium">

      {label} *

      <select
        required
        style={formControl}
        value={form[k]}
        onChange={e => {
          set(k, e.target.value);

          if (
            k === 'cycle' &&
            e.target.value === 'Lifetime'
          ) {
            setForm(s => ({
              ...s,
              renewalDate: '',
              autoRenew: 'false'
            }));
          }
        }}
      >

        {opts.map(o => (
          <option key={o}>{o}</option>
        ))}

      </select>

    </label>

  );


  // Save subscription

  async function save(e) {

    e.preventDefault();

    if (busy) return;

    setError('');

    if (
      !departmentOptions.some(
        d => d.value === form.department
      )
    ) {
      setError('Please select an available department.');
      return;
    }

    if (!['true', 'false'].includes(form.autoRenew)) {
      setError('Select whether payment renews automatically.');
      return;
    }

    if (
      !['name', 'plan', 'accountEmail', 'phoneNumber']
        .every(k => String(form[k] ?? '').trim())
    ) {
      setError('Complete all required fields.');
      return;
    }

    if (
      form.cycle !== 'Lifetime' &&
      (
        !form.renewalDate ||
        form.renewalDate < form.purchaseDate
      )
    ) {
      setError(
        'Enter a renewal date on or after the purchase date.'
      );
      return;
    }

    const digits = String(form.phoneNumber).replace(/\D/g, '');

    if (
      !/^\+?[0-9 ()-]+$/.test(form.phoneNumber.trim()) ||
      digits.length < 7 ||
      digits.length > 15
    ) {
      setError(
        'Enter a valid phone number (7–15 digits, including country code if applicable).'
      );
      return;
    }

    setBusy(true);

    try {

      const {
        url,
        _id,
        createdAt,
        updatedAt,
        __v,
        assignedEmployees,
        ...values
      } = form;

      const data = {
        ...values,

        autoRenew: form.autoRenew === 'true',

        amount: Number(form.amount),

        billingMonths:
          form.cycle === 'Custom'
            ? Number(form.billingMonths)
            : null,

        seats: Number(form.seats),

        renewalDate:
          form.cycle === 'Lifetime'
            ? null
            : form.renewalDate
      };

      if (initial) {

        await api.updateSubscription(
          initial._id,
          data
        );

      } else {

        await api.createSubscription(data);

      }

      onSaved();

    } catch (e) {

      setError(e.message);

    } finally {

      setBusy(false);

    }
  }


  return (

    <form
      onSubmit={save}
      className="flex flex-col gap-4"
    >

      {/* Subscription details */}

      <section className="rounded-xl border border-line p-4">

        <h3 className="font-semibold mb-3">
          Subscription details
        </h3>

        <div className="grid grid-cols-2 max-sm:grid-cols-1 gap-4">

          {field('name', 'Software / Tool', 'text')}

          {field('plan', 'Membership plan')}

          {field('accountEmail', 'Registered email', 'email')}

          {field(
            'phoneNumber',
            'Phone number',
            'tel',
            true,
            {
              maxLength: 32,
              placeholder: '+91 98765 43210'
            }
          )}


          <div className="flex flex-col gap-1.5 text-sm font-medium">

            <span>Department *</span>

            <SearchSelect
              required
              value={form.department}
              onChange={v =>
                setForm(s =>
                  s.department === v
                    ? s
                    : {
                        ...s,
                        department: v,
                        employeeIds: []
                      }
                )
              }
              options={departmentOptions}
              loading={departmentsLoading}
              placeholder="Search departments…"
              emptyText="No departments found"
            />

            {departmentError && (

              <div className="text-danger text-xs">

                Could not load departments.

                <button
                  type="button"
                  onClick={reloadDepartments}
                  className={tw.btnSm}
                >
                  Retry
                </button>

              </div>

            )}

          </div>


          <SubscriptionEmployeeSelect
            key={departmentId}
            departmentId={departmentId}
            value={form.employeeIds}
            onChange={ids => set('employeeIds', ids)}
            initialEmployees={
              initial?.department === form.department
                ? initial?.assignedEmployees || []
                : []
            }
          />

        </div>

      </section>


      {/* Billing and renewal */}

      <section className="rounded-xl border border-line p-4">

        <h3 className="font-semibold mb-3">
          Billing &amp; renewal
        </h3>

        <div className="grid grid-cols-2 max-sm:grid-cols-1 gap-4">

          {field(
            'amount',
            'Amount per billing cycle',
            'number',
            true,
            {
              min: 0,
              step: '0.01'
            }
          )}

          {select(
            'currency',
            'Currency',
            ['INR', 'USD', 'EUR', 'GBP']
          )}

          {select(
            'cycle',
            'Billing cycle',
            [
              'Monthly',
              'Quarterly',
              'Yearly',
              'Lifetime',
              'Custom'
            ]
          )}

          {form.cycle === 'Custom' && field(
            'billingMonths',
            'Billing period (months)',
            'number',
            true,
            {
              min: 1,
              max: 600,
              step: 1
            }
          )}

          {field(
            'seats',
            'Number of licenses',
            'number',
            true,
            {
              min: 1,
              step: 1
            }
          )}

          {field('purchaseDate', 'Purchase date', 'date')}

          {form.cycle !== 'Lifetime' && field(
            'renewalDate',
            'Next renewal date',
            'date',
            true,
            {
              min: form.purchaseDate || undefined
            }
          )}

          {select(
            'status',
            'Status',
            ['Active', 'Cancelled', 'Expired']
          )}


          <label className="flex flex-col gap-1.5 text-sm font-medium">

            Payment renewal *

            <select
              style={formControl}
              required
              value={form.autoRenew}
              onChange={e =>
                set('autoRenew', e.target.value)
              }
              disabled={form.cycle === 'Lifetime'}
            >

              <option value="">
                Select renewal method
              </option>

              <option value="true">
                Automatic renewal
              </option>

              <option value="false">
                Manual renewal / No auto-renewal
              </option>

            </select>

          </label>

        </div>

      </section>


      <label className="flex flex-col gap-1.5 text-sm">

        Notes (optional)

        <textarea
          maxLength={4000}
          placeholder="Enter notes (optional)"
          style={formControl}
          rows={3}
          value={form.notes}
          onChange={e => set('notes', e.target.value)}
        />

      </label>


      {error && (

        <p className="text-danger" role="alert">
          {error}
        </p>

      )}


      <div className="flex justify-end gap-2">

        <button
          type="button"
          className={tw.btn}
          onClick={onClose}
        >
          Cancel
        </button>

        <button
          disabled={
            busy ||
            departmentsLoading ||
            !!departmentError
          }
          className={tw.btnPrimary}
        >

          {busy ? 'Saving…' : 'Save Subscription'}

        </button>

      </div>

    </form>

  );

}


// ========================================
// SUBSCRIPTIONS PAGE
// ========================================

export default function Subscriptions() {

  const { isAdmin, can } = useAuth();

  // New permission for Manager and IT Admin.

  const canAdd = can('subscriptionsAdd');

  const toast = useToast();

  const {
    data,
    loading,
    error,
    reload
  } = useAsync(api.subscriptions);

  const [importOpen, setImportOpen] = useState(false);

  const [savedStatus, setSavedStatus] =
    useState(defaultSubscriptionTab);

  const [filters, setFilters] = useState(emptyFilters);

  const [modal, setModal] = useState(null);

  const [busy, setBusy] = useState(false);

  const [page, setPage] = useState(1);

  const [size, setSize] = useState(10);

  const all = data || [];

  const today = new Date(
    Date.now() + 330 * 60000
  ).toISOString().slice(0, 10);

  const end = new Date(
    Date.parse(today + 'T00:00:00Z') + 5 * 86400000
  ).toISOString().slice(0, 10);


  const statusCounts = Object.fromEntries(
    statusTabs.map(([key]) => [
      key,
      all.filter(x =>
        matchesSubscriptionTab(x, key, today)
      ).length
    ])
  );

  const selectedSaved = all.filter(x =>
    matchesSubscriptionTab(x, savedStatus, today)
  );

  const rows = selectedSaved.filter(x =>
    matchesSubscription(
      x,
      filters,
      'purchaseDate',
      'accountEmail'
    )
  );

  const pages = Math.max(
    1,
    Math.ceil(rows.length / size)
  );

  const current = Math.min(page, pages);


  // Delete remains Administrator only.

  async function remove(x) {

    if (!isAdmin || busy) return;

    if (
      !confirm(
        `Move ${x.name} to Recycle Bin? This does not cancel the actual membership.`
      )
    ) {
      return;
    }

    setBusy(true);

    try {

      await api.deleteSubscription(x._id);

      toast('Subscription moved to Recycle Bin');

      reload();

    } catch (e) {

      toast(e.message, 'error');

    } finally {

      setBusy(false);

    }
  }


  return (

    <>

      {/* Page heading and permission-based buttons */}

      <div className={tw.pageHead}>

        <h1>Subscriptions &amp; Memberships</h1>

        {(isAdmin || canAdd) && (

          <div className="flex flex-wrap gap-2">

            {/* CSV Import - Administrator only */}

            {isAdmin && (

              <button
                className={tw.btn}
                onClick={() => setImportOpen(true)}
              >

                <Icon name="upload" size={17} />

                Import CSV

              </button>

            )}

            {/* Add Subscription - permitted users */}

            {canAdd && (

              <button
                className={tw.btnPrimary}
                onClick={() => setModal({})}
              >

                <Icon name="plus" size={18} />

                Add Subscription

              </button>

            )}

          </div>

        )}

      </div>


      <RenewalAlerts saved={all} />


      <section className={tw.card}>

        <div className={tw.cardHead}>

          <h2>Saved subscriptions</h2>

          <p className="text-muted text-sm">

            {isAdmin
              ? 'Manage your saved subscriptions and memberships.'
              : canAdd
                ? 'View and add subscriptions and memberships.'
                : 'View saved subscriptions and memberships.'
            }

          </p>

        </div>


        <SubscriptionStatusTabs
          saved
          value={savedStatus}
          counts={statusCounts}
          onChange={v => {
            setSavedStatus(v);
            setPage(1);
          }}
        />


        <SubscriptionFilters
          rows={selectedSaved}
          allRows={all}
          filters={filters}
          onChange={f => {
            setFilters(f);
            setPage(1);
          }}
          emailField="accountEmail"
          dateLabel="Purchase date"
          saved
        />


        {loading ? (

          <p className="p-4">Loading…</p>

        ) : error ? (

          <p className="p-4 text-danger">
            {error.message}
          </p>

        ) : !rows.length ? (

          <p className="p-6 text-muted">
            No saved subscriptions match.
          </p>

        ) : (

          <div className={tw.tableWrap}>

            <table className={tw.table}>

              <thead>

                <tr>

                  {[
                    'Tool / Plan',
                    'Account',
                    'Phone number',
                    'Department',
                    'Used by',
                    'Amount',
                    'Cycle',
                    'Seats',
                    'Payment renewal',
                    'Next renewal',
                    'Status',
                    ...(isAdmin ? ['Action'] : [])
                  ].map(x => (

                    <th key={x}>{x}</th>

                  ))}

                </tr>

              </thead>


              <tbody>

                {rows
                  .slice(
                    (current - 1) * size,
                    current * size
                  )
                  .map(x => (

                    <tr key={x._id}>

                      <td>

                        <strong>{x.name}</strong>

                        <div className="text-muted text-xs">
                          {x.plan}
                        </div>

                      </td>

                      <td>{x.accountEmail || '—'}</td>

                      <td>{x.phoneNumber || '—'}</td>

                      <td>{x.department || '—'}</td>


                      <td>

                        <div className="min-w-[120px] max-w-[240px]">

                          {x.assignedEmployees?.length ? (

                            x.assignedEmployees.map(e => (

                              <div
                                key={String(e.employee)}
                                className="text-sm break-words"
                              >

                                {e.name}

                                {e.employeeCode && (

                                  <span className="block text-xs text-muted">
                                    {e.employeeCode}
                                  </span>

                                )}

                              </div>

                            ))

                          ) : (

                            <span className="text-muted">—</span>

                          )}

                        </div>

                      </td>


                      <td>
                        {fmt(x.amount, x.currency)}
                      </td>


                      <td>

                        {x.cycle === 'Custom' && x.billingMonths
                          ? `Every ${x.billingMonths} months`
                          : x.cycle
                        }

                      </td>


                      <td>{x.seats}</td>


                      <td>

                        {x.cycle === 'Lifetime'
                          ? 'Not applicable'
                          : x.autoRenew === true
                            ? 'Automatic'
                            : x.autoRenew === false
                              ? 'Manual'
                              : 'Not specified'
                        }

                      </td>


                      <td>

                        {x.renewalDate
                          ? dateOnly(x.renewalDate)
                              .split('-')
                              .reverse()
                              .join('-')
                          : '—'
                        }

                        {x.status === 'Active' &&
                          x.renewalDate &&
                          dateOnly(x.renewalDate) <= end && (

                            <div className="text-warn text-xs">

                              {dateOnly(x.renewalDate) < today
                                ? 'Overdue'
                                : `${Math.round(
                                    (
                                      Date.parse(dateOnly(x.renewalDate)) -
                                      Date.parse(today)
                                    ) / 86400000
                                  )} days remaining`
                              }

                            </div>

                          )}

                      </td>


                      <td>

                        <SubscriptionBadge
                          state={
                            x.status === 'Cancelled'
                              ? 'cancelled'
                              : renewalState(x, today)
                          }
                        />

                      </td>


                      {/* Edit and Delete - Administrator only */}

                      {isAdmin && (

                        <td>

                          <div className="flex gap-2">

                            <button
                              className={tw.btnSm}
                              onClick={() =>
                                setModal({ initial: x })
                              }
                            >
                              Edit
                            </button>

                            <button
                              disabled={busy}
                              className={tw.btnSmDanger}
                              onClick={() => remove(x)}
                            >
                              Delete
                            </button>

                          </div>

                        </td>

                      )}

                    </tr>

                  ))}

              </tbody>

            </table>

          </div>

        )}


        {/* Pagination */}

        <div className="flex flex-wrap items-center justify-end gap-2 p-3">

          <span className="text-sm text-muted">

            {rows.length} results · Page {current} of {pages}

          </span>

          <select
            aria-label="Rows per page"
            value={size}
            onChange={e => {
              setSize(Number(e.target.value));
              setPage(1);
            }}
          >

            {[10, 25, 50].map(n => (

              <option key={n}>{n}</option>

            ))}

          </select>

          <button
            className={tw.btnSm}
            disabled={current === 1}
            onClick={() => setPage(current - 1)}
          >
            Previous
          </button>

          <button
            className={tw.btnSm}
            disabled={current === pages}
            onClick={() => setPage(current + 1)}
          >
            Next
          </button>

        </div>

      </section>


      {/* CSV import dialog - Administrator only */}

      {isAdmin && importOpen && (

        <SubscriptionImportDialog
          onClose={() => setImportOpen(false)}
          onDone={() => {
            setPage(1);
            reload();
          }}
        />

      )}


      {/* Add or Edit Subscription Modal */}

      {modal && (modal.initial ? isAdmin : canAdd) && (

        <Modal
          title={
            modal.initial
              ? 'Edit Subscription'
              : 'Add Subscription'
          }
          onClose={() => setModal(null)}
          width={760}
        >

          <Form
            initial={modal.initial}
            onClose={() => setModal(null)}
            onSaved={() => {

              setPage(1);

              setModal(null);

              toast('Subscription saved');

              reload();

            }}
          />

        </Modal>

      )}

    </>

  );

}
