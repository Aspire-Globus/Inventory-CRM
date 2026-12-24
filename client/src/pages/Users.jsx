import { useState } from 'react';
import { api, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import Icon from '../components/Icons.jsx';

import {
  ActionMenu,
  Empty,
  Field,
  Modal,
  StatusBadge,
  useAsync,
  useToast
} from '../components/ui.jsx';

import { initials } from './Employees.jsx';
import { Pagination, usePagination } from '../components/table.jsx';
import { TableSkeleton } from '../components/Skeleton.jsx';
import { accountRoleLabel } from '../components/roleLabels.mjs';
import { userDepartmentOptions } from '../components/userDepartmentOptions.mjs';
import { tw } from '../components/tw.js';

// ========================================
// PERMISSIONS
// ========================================

export const PERMISSION_LABELS = {
  inventoryAdd: 'Add inventory items and categories',
  inventoryEdit: 'Edit inventory items and categories',
  assignments: 'Assign and return items',
  delete: 'Delete records (moves them to the Recycle Bin)',
  notifications: 'Receive change notifications',
  recycleBin: 'View and restore from the Recycle Bin (only Administrators can permanently delete)',
  subscriptionsView: 'View subscriptions (all departments)',
  subscriptionsAdd: 'Add subscriptions',
};

const ALL = Object.keys(PERMISSION_LABELS);

const DEFAULT_STAFF = [
  'inventoryAdd',
  'inventoryEdit',
  'assignments',
  'delete'
];

// ========================================
// USER FORM
// ========================================

function UserForm({
  initial,
  onSaved,
  onCancel,
  departmentCatalog
}) {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const editing = Boolean(initial);

  const [form, setForm] = useState({
    name: initial?.name || '',
    email: initial?.email || '',
    role: initial?.role || 'Staff',

    departmentIds: (
      initial?.departmentIds || []
    ).map(String),

    raiseTickets: Boolean(
      initial?.effectiveTicketPermissions?.includes('ticketsRaise')
    ),

    status: initial?.status || 'Active',
    designation: initial?.designation || '',
    phone: initial?.phone || '',
    password: '',

    permissions: initial
      ? [...new Set((initial.permissions || []).flatMap(p => p === 'inventory' ? ['inventoryAdd', 'inventoryEdit'] : [p]).filter(p => ALL.includes(p)))]
      : [...DEFAULT_STAFF],
  });

  const scoped = [
    'Manager',
    'Department User'
  ].includes(form.role);

  const departmentAccess = userDepartmentOptions(
    departmentCatalog.data,
    form.departmentIds,
    departmentCatalog.loading,
    departmentCatalog.error
  );

  const departmentBlocked =
    scoped &&
    (
      departmentAccess.state !== 'ready' ||
      departmentAccess.missing
    );

  // Individual permission selection

  const togglePerm = (p) => {
    setForm(f => {
      const permissions = new Set(f.permissions);

      if (permissions.has(p)) {
        permissions.delete(p);

        // Removing View also removes Add.
        if (p === 'subscriptionsView') {
          permissions.delete('subscriptionsAdd');
        }

      } else {
        permissions.add(p);

        // Add subscription permission also requires View.
        if (p === 'subscriptionsAdd') {
          permissions.add('subscriptionsView');
        }
      }

      return {
        ...f,
        permissions: [...permissions]
      };
    });
  };

  // Permission presets

  const preset = (kind) => setForm(f => ({
    ...f,

    permissions: scoped
      ? f.permissions.filter(p =>
          !['subscriptionsView', 'subscriptionsAdd'].includes(p)
        )
      : kind === 'full'
        ? [...ALL]
        : kind === 'standard'
          ? [...DEFAULT_STAFF]
          : [],

    raiseTickets: kind === 'full',
  }));

  const [saving, setSaving] = useState(false);

  const set = (k) => (e) =>
    setForm(f => ({
      ...f,
      [k]: e.target.value
    }));

  // Save user

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);

    try {
      const body = { ...form };

      if (!isAdmin) {
        delete body.departmentIds;
        delete body.raiseTickets;
      }

      if (departmentBlocked) {
        throw new Error(
          'Resolve department access before saving'
        );
      }

      if (scoped && !form.departmentIds.length) {
        throw new Error(
          'Select at least one department'
        );
      }

      if (editing && !body.password) {
        delete body.password;
      }

      // Retired Department User accounts cannot add subscriptions.
      if (form.role === 'Department User') {
        body.permissions = body.permissions.filter(
          p => p !== 'subscriptionsAdd'
        );
      }

      if (editing) {
        await api.updateUser(initial._id, body);
      } else {
        await api.createUser(body);
      }

      toast(editing ? 'User updated' : 'User created');

      onSaved();

    } catch (err) {
      toast(
        err.message === 'Select Administrator, Staff or Manager'
          ? 'Select Administrator, IT Admin or Manager'
          : err.message,
        'error'
      );

    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={tw.form} onSubmit={submit}>

      <div className={tw.grid2}>

        <Field label="Full Name" required>
          <input
            value={form.name}
            onChange={set('name')}
            required
            autoFocus
          />
        </Field>

        <Field label="Email (login)" required>
          <input
            type="email"
            value={form.email}
            onChange={set('email')}
            required
          />
        </Field>

        <Field label="Role" required>

          <select
            value={form.role}
            onChange={e =>
              setForm(f => ({
                ...f,
                role: e.target.value,
                raiseTickets: false
              }))
            }
            disabled={
              !isAdmin &&
              (
                initial?.role === 'Admin' ||
                scoped ||
                initial?.ticketHandler
              )
            }
          >

            {(isAdmin || initial?.role === 'Admin') && (
              <option value="Admin">
                Administrator
              </option>
            )}

            <option value="Staff">
              {accountRoleLabel('Staff')}
            </option>

            {(isAdmin || scoped) && (
              <option value="Manager">
                Manager
              </option>
            )}

            {form.role === 'Department User' &&
              initial?.role === 'Department User' && (

                <option value="Department User" disabled>
                  Existing role (retired)
                </option>

              )}

          </select>

          {form.role === 'Department User' && (
            <small className="text-muted">
              This existing account keeps its restricted access
              until you choose a different role.
            </small>
          )}

        </Field>

        <Field label="Status">
          <select
            value={form.status}
            onChange={set('status')}
          >
            <option>Active</option>
            <option>Inactive</option>
          </select>
        </Field>

        <Field
          label="Designation"
          hint="Use IT for the person who manages incoming tickets."
        >
          <input
            value={form.designation}
            onChange={set('designation')}
          />
        </Field>

        <Field label="Phone">
          <input
            value={form.phone}
            onChange={set('phone')}
          />
        </Field>

      </div>

      <Field
        label={editing ? 'Reset Password' : 'Password'}
        required={!editing}
        hint={
          editing
            ? 'Leave blank to keep the current password.'
            : 'At least 6 characters — share it with the user securely.'
        }
      >

        <input
          type="text"
          minLength={6}
          value={form.password}
          onChange={set('password')}
          required={!editing}
          autoComplete="new-password"
        />

      </Field>

      {/* DEPARTMENT ACCESS */}

      {scoped && (

        <div className="rounded-lg border border-line p-3 space-y-2">

          <Field label="Department access" required>

            <SearchSelect
              value=""
              placeholder={
                departmentAccess.state === 'loading'
                  ? 'Loading departments…'
                  : 'Search and add department…'
              }
              disabled={departmentAccess.state !== 'ready'}
              options={departmentAccess.options}
              onChange={id =>
                id &&
                setForm(f => ({
                  ...f,
                  departmentIds: [
                    ...new Set([...f.departmentIds, id])
                  ]
                }))
              }
            />

          </Field>

          {departmentAccess.state === 'loading' ? (

            <div
              role="status"
              className="text-xs text-muted"
            >
              Loading selected departments…
            </div>

          ) : departmentAccess.state === 'error' ? (

            <div
              role="alert"
              className="flex items-center gap-2 text-xs text-danger"
            >

              Could not load departments.

              <button
                type="button"
                className={tw.linkBtn}
                onClick={departmentCatalog.reload}
              >
                Retry
              </button>

            </div>

          ) : (

            <>

              <div className="flex flex-wrap gap-2">

                {departmentAccess.selected.map(d => (

                  <button
                    key={d.id}
                    type="button"
                    className={tw.btnSm}
                    aria-label={'Remove ' + d.label}
                    onClick={() =>
                      setForm(f => ({
                        ...f,
                        departmentIds:
                          f.departmentIds.filter(x => x !== d.id)
                      }))
                    }
                  >
                    {d.label} ×
                  </button>

                ))}

              </div>

              {departmentAccess.missing && (
                <p
                  role="alert"
                  className="text-xs text-danger"
                >
                  Remove unavailable departments before saving.
                </p>
              )}

            </>

          )}

          <p className="text-xs text-muted">
            Read-only assigned inventory and ticket requests,
            limited to selected departments.
          </p>

        </div>

      )}

      {/* PERMISSION SETTINGS */}

      {form.role === 'Admin' ? (

        <div className="bg-paper border border-line rounded-lg px-3 py-2.5 text-[13px] text-muted [&_strong]:text-ink">

          <strong>Administrator</strong> has every permission,
          including managing other Administrators.

        </div>

      ) : (

        <div className="flex flex-col gap-4 p-4 border border-line rounded-xl">

          <div className="flex flex-wrap items-center justify-between gap-2.5">

            <strong>Permissions</strong>

            <div className="flex items-center gap-3 flex-wrap">

              {!scoped && (

                <button
                  type="button"
                  className={tw.linkBtn}
                  onClick={() => preset('full')}
                >
                  Full IT Admin access
                </button>

              )}

              <button
                type="button"
                className={tw.linkBtn}
                onClick={() => preset('standard')}
              >
                Standard
              </button>

              <button
                type="button"
                className={tw.linkBtn}
                onClick={() => preset('view')}
              >
                View only
              </button>

            </div>

          </div>

          {/* INDIVIDUAL PERMISSIONS */}

          <div className="grid grid-cols-2 gap-x-4 gap-y-2 max-sm:grid-cols-1">

            {ALL.filter(p =>
              !scoped ||
              p === 'subscriptionsView' ||
              (
                form.role === 'Manager' &&
                p === 'subscriptionsAdd'
              )
            ).map(p => (

              <label
                key={p}
                className="flex items-start gap-2 text-[13px] cursor-pointer [&_input]:w-4 [&_input]:h-4 [&_input]:mt-px"
              >

                <input
                  type="checkbox"
                  checked={form.permissions.includes(p)}
                  onChange={() => togglePerm(p)}
                />

             <span>
              {p === 'subscriptionsView' &&
              ['Manager', 'Department User'].includes(form.role)
            
                ? 'View subscriptions (assigned departments)'
            
                : p === 'subscriptionsAdd' &&
                  form.role === 'Manager'
            
                  ? 'Add subscriptions (assigned departments)'
            
                  : PERMISSION_LABELS[p]
              }
            </span>

              </label>

            ))}

            {/* RAISE TICKET PERMISSION */}

            <label className="flex items-start gap-2 text-[13px] cursor-pointer [&_input]:w-4 [&_input]:h-4 [&_input]:mt-px">

              <input
                type="checkbox"
                checked={form.raiseTickets}
                onChange={e =>
                  setForm(f => ({
                    ...f,
                    raiseTickets: e.target.checked
                  }))
                }
              />

              <span>Raise tickets</span>

            </label>

          </div>

          <small className="text-muted">

            {scoped
              ? 'This role can view assigned inventory only in its selected departments.'
              : 'IT Admins can view the dashboard, inventory, employees, assignments and reports; the permissions above control changes.'
            }

          </small>

        </div>

      )}

      {/* FORM ACTIONS */}

      <div className={tw.formActions}>

        <button
          type="button"
          className={tw.btn}
          onClick={onCancel}
        >
          Cancel
        </button>

        <button
          type="submit"
          className={tw.btnPrimary}
          disabled={saving || departmentBlocked}
        >
          {saving ? 'Saving…' : 'Save User'}
        </button>

      </div>

    </form>
  );
}

// ========================================
// USERS PAGE
// ========================================

export default function Users() {

  const toast = useToast();
  const { user: me } = useAuth();

  const [modal, setModal] = useState(null);

  const {
    data,
    loading,
    error,
    reload
  } = useAsync(api.users);

  const departmentCatalog = useAsync(
    api.myDepartments,
    [me?._id]
  );

  const pg = usePagination(data || []);

  // Delete user

  const remove = async (u) => {

    if (
      !confirm(
        `Delete user ${u.name}? They will no longer be able to log in.\n\nYou can restore the account from the Recycle Bin within 30 days.`
      )
    ) {
      return;
    }

    try {
      await api.deleteUser(u._id);

      toast('User moved to Recycle Bin');

      reload();

    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <>

      {/* PAGE HEADER */}

      <div className={tw.pageHead}>

        <h1>Users</h1>

        <button
          className={tw.btnPrimary}
          onClick={() => setModal({})}
        >

          <Icon name="plus" size={18} />

          Add User

        </button>

      </div>

      {/* USERS LIST */}

      <section className={tw.card}>

        <div className={tw.cardHead}>

          <h2>

            Login Accounts

            {data && (

              <span className="ml-1.5 align-middle bg-brand-soft text-brand text-xs font-semibold px-2 py-0.5 rounded-md">
                {data.length}
              </span>

            )}

          </h2>

        </div>

        {loading ? (

          <TableSkeleton rows={6} cols={8} />

        ) : error ? (

          <div className="text-danger p-6">
            {error.message}
          </div>

        ) : !data?.length ? (

          <Empty>No users.</Empty>

        ) : (

          <>

            <div className={tw.tableWrap}>

              <table className={tw.table}>

                <thead>

                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Access</th>
                    <th>Designation</th>
                    <th>Last Login</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>

                </thead>

                <tbody>

                  {pg.pageRows.map(u => (

                    <tr key={u._id}>

                      {/* USER NAME */}

                      <td>

                        <div className={tw.itemCell}>

                          <div className="grid place-items-center rounded-full font-semibold shrink-0 w-[30px] h-[30px] bg-brand-soft text-brand text-xs">

                            {initials(u.name)}

                          </div>

                          {u.name}

                          {String(u._id) === String(me?._id) && (

                            <small className="text-muted">
                              (you)
                            </small>

                          )}

                        </div>

                      </td>

                      {/* EMAIL */}

                      <td>{u.email}</td>

                      {/* ROLE */}

                      <td>

                        <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap ${
                          u.role === 'Admin'
                            ? 'bg-brand-soft text-brand'
                            : 'bg-[#EBEEEA] text-muted'
                        }`}>

                          {accountRoleLabel(u.role)}

                        </span>

                      </td>

                      {/* ACCESS */}

                      <td className="text-[12.5px]">

                        {['Manager', 'Department User'].includes(u.role) ? (

                          <span>

                            {u.departmentIds?.length || 0} department(s)

                            {u.effectiveTicketPermissions?.includes('ticketsManage')
                              ? ' · IT handler'
                              : ''
                            }

                          </span>

                        ) : u.role === 'Admin' ||

                          (
                            ALL.every(p =>
                              (u.permissions || []).includes(p)
                            ) &&
                            u.effectiveTicketPermissions?.includes('ticketsRaise')
                          ) ? (

                            <span className="inline-block px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap bg-ok-soft text-ok">
                              Full access
                            </span>

                        ) : !ALL.some(p =>
                          (u.permissions || []).includes(p)
                        ) &&

                          !u.effectiveTicketPermissions?.includes('ticketsRaise') ? (

                            <span className="inline-block px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap bg-[#EBEEEA] text-muted">
                              View only
                            </span>

                        ) : (

                          <span
                            title={
                              (u.permissions || [])
                                .map(p => PERMISSION_LABELS[p])
                                .filter(Boolean)
                                .join('\n')
                            }
                          >

                            {
                              (u.permissions || [])
                                .filter(p => ALL.includes(p)).length +

                              (
                                u.effectiveTicketPermissions?.includes('ticketsRaise')
                                  ? 1
                                  : 0
                              )
                            }

                            {' of '}

                            {ALL.length + 1} permissions

                          </span>

                        )}

                      </td>

                      {/* DESIGNATION */}

                      <td>

                        {u.designation || '—'}

                        {u.role !== 'Admin' &&
                          u.effectiveTicketPermissions?.includes('ticketsManage') && (

                            <small className="block text-brand">
                              IT ticket handler
                            </small>

                          )}

                      </td>

                      {/* LAST LOGIN */}

                      <td>{fmtDate(u.lastLogin)}</td>

                      {/* STATUS */}

                      <td>
                        <StatusBadge status={u.status} />
                      </td>

                      {/* ACTIONS */}

                      <td className="text-right">

                        <ActionMenu
                          actions={[

                            {
                              label: 'Edit / reset password',
                              icon: 'edit',
                              onClick: () => setModal({ user: u })
                            },

                            String(u._id) !== String(me?._id) && {
                              label: 'Delete',
                              icon: 'trash',
                              danger: true,
                              onClick: () => remove(u)
                            }

                          ]}
                        />

                      </td>

                    </tr>

                  ))}

                </tbody>

              </table>

            </div>

            <Pagination pg={pg} label="users" />

          </>

        )}

      </section>

      {/* ADD / EDIT USER MODAL */}

      {modal && (

        <Modal
          title={modal.user ? 'Edit User' : 'Add User'}
          onClose={() => setModal(null)}
          width={620}
        >

          <UserForm
            initial={modal.user}
            departmentCatalog={departmentCatalog}
            onCancel={() => setModal(null)}
            onSaved={() => {
              setModal(null);
              reload();
            }}
          />

        </Modal>

      )}

    </>
  );
}
