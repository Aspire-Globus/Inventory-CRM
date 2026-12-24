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

import { subscriptionAdminNames } from '../components/subscriptionListFilters.mjs';

const SUPER_ADMIN_NAMES = [
  'Baltej Barar',
  'Rajwinder Kaur',
  'Angad Singh'
];

const blank = {
  name: '',
  plan: '',
  accountEmail: '',
  phoneNumber: '',
  department: '',
  amount: '',
  billingType: 'Fixed',
  lastBilledDate: '',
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
  n == null || n === '' ? 'Not billed yet' : new Intl.NumberFormat('en-IN', {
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
  const { user } = useAuth();

  const canChooseAssignment = ['Admin', 'Staff'].includes(user?.role);

  const [form, setForm] = useState(() => ({
    ...blank,
    ...initial,

    assignmentType:
      initial?.assignmentType === 'Super Admin'
        ? 'Super Admin'
        : 'Department',

    superAdminNames: subscriptionAdminNames(initial || {})
      .filter(name => SUPER_ADMIN_NAMES.includes(name)),

    employeeIds: (initial?.assignedEmployees || [])
      .map(e => String(e.employee)),

    purchaseDate: dateOnly(initial?.purchaseDate),

    renewalDate: dateOnly(initial?.renewalDate),
    lastBilledDate: dateOnly(initial?.lastBilledDate),
    cardDetails: {cardholderName:'', billingAddress:'', last4:'', ...(initial?.cardDetails || {})},

    autoRenew:
      initial?.cycle === 'Lifetime'
        ? 'false'
        : typeof initial?.autoRenew === 'boolean'
          ? String(initial.autoRenew)
          : ''
  }));

  const usageBased = form.billingType === 'Usage-based';
  const admin = user?.role === 'Admin';

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
    (departments || []).find(d => d.name === form.department)?._id || ''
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
      {label}{required ? ' *' : ''}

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
          const value = e.target.value;

          setForm(s => ({
            ...s,
            [k]: value,
            ...(k === 'billingType' ? {amount:'',lastBilledDate:'',renewalDate:'',cycle:'Monthly'} : {}),
            ...(k === 'cycle' && value === 'Lifetime'
              ? { renewalDate: '', autoRenew: 'false' }
              : {})
          }));
        }}
      >
        {opts.map(o => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    </label>
  );

  function toggleSuperAdmin(name) {
    setForm(s => ({
      ...s,
      superAdminNames: s.superAdminNames.includes(name)
        ? s.superAdminNames.filter(n => n !== name)
        : [...s.superAdminNames, name]
    }));
  }

  async function save(e) {
    e.preventDefault();

    if (busy) return;

    setError('');

    if (
      form.assignmentType === 'Department' &&
      !departmentOptions.some(d => d.value === form.department)
    ) {
      setError('Please select a department from the CRM list.');
      return;
    }

    if (
      form.assignmentType === 'Super Admin' &&
      !form.superAdminNames.length
    ) {
      setError('Select at least one Super Admin.');
      return;
    }

    if (!['true', 'false'].includes(form.autoRenew)) {
      setError('Select whether payment renews automatically.');
      return;
    }

    if (
      !['name', 'accountEmail', 'phoneNumber'].every(
        k => String(form[k] ?? '').trim()
      )
    ) {
      setError('Complete all required fields.');
      return;
    }

    if (
      form.cycle !== 'Lifetime' &&
      ((!usageBased && !form.renewalDate) || (form.renewalDate && form.renewalDate < form.purchaseDate))
    ) {
      setError(
        'Enter a renewal date on or after the purchase date.'
      );
      return;
    }

    const digits = String(form.phoneNumber).replace(/\D/g, '');

    if (
      !/^\+?[0-9 ()-]+$/.test(String(form.phoneNumber).trim()) ||
      digits.length < 7 ||
      digits.length > 15
    ) {
      setError('Enter a valid phone number (7–15 digits).');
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
        cardDetails,
        ...values
      } = form;

      const isSuperAdmin = form.assignmentType === 'Super Admin';

      const data = {
        ...values,

        name: form.name.trim(),
        plan: String(form.plan || '').trim(),

        department: isSuperAdmin
          ? ''
          : form.department,

        employeeIds: isSuperAdmin
          ? []
          : form.employeeIds,

        superAdminNames: isSuperAdmin
          ? form.superAdminNames
          : [],

        superAdminName: isSuperAdmin
          ? form.superAdminNames[0]
          : '',

        autoRenew: form.autoRenew === 'true',

        amount: usageBased && (form.amount == null || form.amount === '') ? null : Number(form.amount),
        lastBilledDate: usageBased ? form.lastBilledDate || null : null,
        ...(admin ? {cardDetails} : {}),

        billingMonths: form.cycle === 'Custom'
          ? Number(form.billingMonths)
          : null,

        seats: Number(form.seats),

        renewalDate: form.cycle === 'Lifetime'
          ? null
          : form.renewalDate
      };

      if (initial) {
        await api.updateSubscription(initial._id, data);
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
    <form onSubmit={save} className="flex flex-col gap-4">

      {/* SUBSCRIPTION DETAILS */}

      <section className="rounded-xl border border-line p-4">

        <h3 className="font-semibold mb-3">
          Subscription details
        </h3>

        <div className="grid grid-cols-2 max-sm:grid-cols-1 gap-4">

          {field('name', 'Software / Tool')}

          {field(
            'plan',
            'Membership plan (optional)',
            'text',
            false,
            { maxLength: 200 }
          )}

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

          {/* ASSIGNMENT TYPE */}

          {canChooseAssignment && (
            <label className="flex flex-col gap-1.5 text-sm font-medium col-span-full">

              Assigned to *

              <select
                required
                style={formControl}
                value={form.assignmentType}
                onChange={e => {
                  const assignmentType = e.target.value;

                  setForm(s => ({
                    ...s,
                    assignmentType,
                    department: '',
                    employeeIds: [],
                    superAdminNames: []
                  }));
                }}
              >
                <option value="Department">
                  Department / Employees
                </option>

                <option value="Super Admin">
                  Super Admin
                </option>

              </select>

            </label>
          )}

          {/* MULTIPLE SUPER ADMIN SELECTION */}

          {form.assignmentType === 'Super Admin' && (

            <fieldset className="flex flex-col gap-1.5 text-sm font-medium col-span-full">

              <legend className="mb-1.5">
                Super Admin names *
              </legend>

              <details className="rounded-lg border border-line bg-white">

                <summary className="cursor-pointer px-3 py-2.5">

                  {form.superAdminNames.length
                    ? form.superAdminNames.join(', ')
                    : 'Select Super Admins'}

                </summary>

                <div className="border-t border-line p-2 space-y-1">

                  {SUPER_ADMIN_NAMES.map(name => (

                    <label
                      key={name}
                      className="flex items-center gap-2 cursor-pointer px-2 py-2 rounded hover:bg-paper"
                    >

                      <input
                        type="checkbox"
                        className="!w-4 !h-4 shrink-0 accent-brand"
                        checked={form.superAdminNames.includes(name)}
                        onChange={() => toggleSuperAdmin(name)}
                      />

                      <span>{name}</span>

                    </label>

                  ))}

                </div>

              </details>

              <span className="text-xs font-normal text-muted">
                Select one or more Super Admins.
              </span>

            </fieldset>
          )}

          {/* DEPARTMENT AND EMPLOYEE SELECTION */}

          {form.assignmentType === 'Department' && (
            <>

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

            </>
          )}

        </div>

      </section>

      {/* BILLING AND RENEWAL */}

      <section className="rounded-xl border border-line p-4">

        <h3 className="font-semibold mb-3">
          Billing &amp; renewal
        </h3>

        <div className="grid grid-cols-2 max-sm:grid-cols-1 gap-4">

          {select('billingType', 'Billing type', ['Fixed', 'Usage-based'])}
          {field('amount', usageBased ? 'Last billed amount (optional)' : 'Amount per billing cycle',
            'number', !usageBased, {min: 0, step: '0.01'})}
          {usageBased && <p className="col-span-full text-xs text-muted">Billed after usage. Enter the actual amount and date after the provider issues a bill.</p>}
          {usageBased && field('lastBilledDate', 'Last billed date (optional)', 'date', false, {min:form.purchaseDate||undefined})}

          {select('currency', 'Currency', [
            'INR', 'USD', 'EUR', 'GBP'
          ])}

          {select('cycle', 'Billing cycle', [
            'Monthly',
            'Quarterly',
            'Yearly',
            ...(usageBased ? ['On demand'] : ['Lifetime']),
            'Custom'
          ])}

          {form.cycle === 'Custom' &&
            field(
              'billingMonths',
              'Billing period (months)',
              'number',
              true,
              { min: 1, max: 600, step: 1 }
            )
          }

          {field(
            'seats',
            'Number of licenses',
            'number',
            true,
            { min: 1, step: 1 }
          )}

          {field('purchaseDate', 'Purchase date', 'date')}

          {form.cycle !== 'Lifetime' &&
            field(
              'renewalDate',
              usageBased ? 'Next billing date (optional)' : 'Next renewal date',
              'date',
              !usageBased,
              { min: form.purchaseDate || undefined }
            )
          }

          {select('status', 'Status', [
            'Active',
            'Cancelled',
            'Expired'
          ])}

          <label className="flex flex-col gap-1.5 text-sm font-medium">

            {usageBased ? 'Payment method' : 'Payment renewal'} *

            <select
              style={formControl}
              required
              value={form.autoRenew}
              onChange={e => set('autoRenew', e.target.value)}
              disabled={form.cycle === 'Lifetime'}
            >

              <option value="">
                {usageBased ? 'Select payment method' : 'Select renewal method'}
              </option>

              <option value="true">
                {usageBased ? 'Automatic charge' : 'Automatic renewal'}
              </option>

              <option value="false">
                {usageBased ? 'Manual payment' : 'Manual renewal / No auto-renewal'}
              </option>

            </select>

          </label>

        </div>

      </section>

      {admin && <section className="rounded-xl border border-line p-4">
        <h3 className="font-semibold mb-3">Card details (optional)</h3>
        <div className="grid grid-cols-2 max-sm:grid-cols-1 gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium">Cardholder name
            <input style={formControl} maxLength={200} value={form.cardDetails.cardholderName}
              onChange={e=>set('cardDetails',{...form.cardDetails,cardholderName:e.target.value})}/>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Last 4 digits of card number
            <input style={formControl} inputMode="numeric" pattern="[0-9]{4}"
              placeholder="e.g. 1234" value={form.cardDetails.last4}
              onChange={e=>set('cardDetails',{...form.cardDetails,last4:e.target.value})}/>
          </label>
          <label className="col-span-full flex flex-col gap-1.5 text-sm font-medium">Billing address
            <textarea style={formControl} rows={2} maxLength={500} value={form.cardDetails.billingAddress}
              onChange={e=>set('cardDetails',{...form.cardDetails,billingAddress:e.target.value})}/>
          </label>
        </div>
        <p className="text-xs text-muted mt-3">Administrator access only. Never enter full card numbers, CVV or PIN.</p>
      </section>}

      {/* NOTES */}

      <label className="flex flex-col gap-1.5 text-sm">

        Notes (optional)

        <textarea
          maxLength={4000}
          placeholder="Enter notes (optional)"
          style={formControl}
          rows={3}
          value={form.notes || ''}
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
          type="submit"
          disabled={
            busy ||
            (
              form.assignmentType === 'Department' &&
              (departmentsLoading || !!departmentError)
            )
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
function SubscriptionDetails({row:x,isAdmin}){
  const date=v=>dateOnly(v).split('-').reverse().join('-')||'—';
  const usage=x.billingType==='Usage-based';
  const usedBy=x.assignmentType==='Super Admin'?subscriptionAdminNames(x).join(', '):(x.assignedEmployees||[]).map(e=>e.employeeCode?e.name+' ('+e.employeeCode+')':e.name).join(', ');
  const group=(title,entries)=><section className="rounded-xl border border-line p-4">
    <h3 className="font-semibold mb-3">{title}</h3>
    <dl className="grid grid-cols-2 max-sm:grid-cols-1 gap-4">{entries.map(([label,value])=>
      <div key={label} className="min-w-0"><dt className="text-muted text-xs">{label}</dt><dd className="font-medium whitespace-pre-wrap break-words">{value==null||value===''?'—':value}</dd></div>
    )}</dl>
  </section>;
  return <div className="flex flex-col gap-4">
    {group('Subscription details',[['Software / Tool',x.name],['Membership plan',x.plan],['Registered email',x.accountEmail],['Phone number',x.phoneNumber],['Assigned to',x.assignmentType||'Department'],['Department',x.department],['Used by',usedBy]])}
    {group('Billing & renewal',[['Billing type',usage?'Usage-based':'Fixed'],[usage?'Last billed amount':'Amount per billing cycle',fmt(x.amount,x.currency)],['Currency',x.currency],['Billing cycle',x.cycle==='Custom'?'Every '+x.billingMonths+' months':x.cycle],['Licenses',x.seats],['Purchase date',date(x.purchaseDate)],...(usage?[['Last billed date',date(x.lastBilledDate)]]:[]),[usage?'Next billing date':'Next renewal date',date(x.renewalDate)],[usage?'Payment method':'Payment renewal',x.cycle==='Lifetime'?'Not applicable':x.autoRenew===true?'Automatic':x.autoRenew===false?'Manual':'Not specified'],['Status',x.status]])}
    {isAdmin && group('Card details',[['Cardholder name',x.cardDetails?.cardholderName],['Last 4 digits of card number',x.cardDetails?.last4?'•••• '+x.cardDetails.last4:'—'],['Billing address',x.cardDetails?.billingAddress]])}
    {group('Notes',[['Notes',x.notes]])}
  </div>;
}

export default function Subscriptions(){
  const {user}=useAuth();
  const scopeKey=JSON.stringify([user?._id,user?.role,(user?.departmentIds||[]).map(String).sort(),(user?.effectivePermissions||user?.permissions||[]).slice().sort()]);
  return <SubscriptionPage key={scopeKey}/>;
}
function SubscriptionPage() {

  const { isAdmin, can } = useAuth();

  const canAdd = can('subscriptionsAdd');

  const toast = useToast();

  const {
    data,
    loading,
    error,
    reload
  } = useAsync(api.subscriptions);

  const [importOpen, setImportOpen] = useState(false);

  const [savedStatus, setSavedStatus] = useState(
    defaultSubscriptionTab
  );

  const [filters, setFilters] = useState(emptyFilters);

  const [modal, setModal] = useState(null);
  const [view, setView] = useState(null);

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

  const pages = Math.max(1, Math.ceil(rows.length / size));

  const current = Math.min(page, pages);

  async function remove(x) {

    if (
      busy ||
      !confirm(
        `Move ${x.name} to Recycle Bin? This does not cancel the actual membership.`
      )
    ) return;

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

      {/* PAGE HEADER */}

      <div className={tw.pageHead}>

        <h1>Subscriptions &amp; Memberships</h1>

        {(isAdmin || canAdd) && (

          <div className="flex flex-wrap gap-2">

            {isAdmin && (

              <button
                className={tw.btn}
                onClick={() => setImportOpen(true)}
              >

                <Icon name="upload" size={17} />

                Import CSV

              </button>

            )}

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
                : 'View saved subscriptions and memberships.'}

          </p>

        </div>

        {/* STATUS TABS */}

        <SubscriptionStatusTabs
          saved
          value={savedStatus}
          counts={statusCounts}
          onChange={v => {
            setSavedStatus(v);
            setPage(1);
          }}
        />

        {/* FILTERS */}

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

        {/* SUBSCRIPTION TABLE */}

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
                    'Payment method',
                    'Next renewal / billing',
                    'Status',
                    'Action'
                  ].map(x => (

                    <th key={x}>{x}</th>

                  ))}

                </tr>

              </thead>

              <tbody>

                {rows
                  .slice((current - 1) * size, current * size)
                  .map(x => (

                    <tr key={x._id}>

                      <td>

                        <strong>{x.name}</strong>

                        {x.plan && (
                          <div className="text-muted text-xs">
                            {x.plan}
                          </div>
                        )}

                      </td>

                      <td>{x.accountEmail || '—'}</td>

                      <td>{x.phoneNumber || '—'}</td>

                      <td>{x.department || '—'}</td>

                      {/* DISPLAY MULTIPLE SUPER ADMINS */}

                      <td>

                        <div className="min-w-[120px] max-w-[240px]">

                          {x.assignmentType === 'Super Admin' ? (

                            <div>

                              {subscriptionAdminNames(x).length

                                ? subscriptionAdminNames(x).map(name => (

                                  <div key={name} className="text-sm break-words">
                                    {name}
                                  </div>

                                ))

                                : '—'

                              }

                              <span className="block text-xs text-muted">
                                Super Admin
                              </span>

                            </div>

                          ) : x.assignedEmployees?.length ? (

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

                            <span className="text-muted">
                              —
                            </span>

                          )}

                        </div>

                      </td>

                      <td>{fmt(x.amount, x.currency)}
                        {x.billingType==='Usage-based' && <small className="block text-muted">Usage-based · last bill</small>}
                      </td>

                      <td>

                        {x.cycle === 'Custom' && x.billingMonths
                          ? `Every ${x.billingMonths} months`
                          : x.cycle}

                      </td>

                      <td>{x.seats}</td>

                      <td>

                        {x.cycle === 'Lifetime'
                          ? 'Not applicable'
                          : x.autoRenew === true
                            ? 'Automatic'
                            : x.autoRenew === false
                              ? 'Manual'
                              : 'Not specified'}

                      </td>

                      <td>

                        {x.renewalDate
                          ? dateOnly(x.renewalDate)
                            .split('-')
                            .reverse()
                            .join('-')
                          : '—'}

                        {x.billingType==='Usage-based' && <small className="block text-muted">Next billing</small>}
                        {x.billingType!=='Usage-based' && x.status === 'Active' &&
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

                      {/* ADMIN ACTIONS */}

                      <td>
                          <div className="flex gap-2">
                            <button className={tw.btnSm} onClick={()=>setView(x._id)}>View</button>
                            {isAdmin && <>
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
                            </>}
                          </div>
                        </td>

                    </tr>

                  ))}

              </tbody>

            </table>

          </div>

        )}

        {/* PAGINATION */}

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
              <option key={n} value={n}>
                {n}
              </option>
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

      {/* CSV IMPORT MODAL */}

      {isAdmin && importOpen && (

        <SubscriptionImportDialog
          onClose={() => setImportOpen(false)}
          onDone={() => {
            setPage(1);
            reload();
          }}
        />

      )}

      {view && all.some(x=>x._id===view) && (
        <Modal title="Subscription details" onClose={()=>setView(null)} width={760}>
          <SubscriptionDetails row={all.find(x=>x._id===view)} isAdmin={isAdmin}/>
          <div className="flex justify-end mt-4"><button className={tw.btn} onClick={()=>setView(null)}>Close</button></div>
        </Modal>
      )}

      {/* ADD / EDIT MODAL */}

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
