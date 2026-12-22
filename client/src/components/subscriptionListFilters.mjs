import { matchesPurchaseDate } from './activeBilling.mjs';

export const emptyFilters = {
  search: '',
  provider: '',
  email: '',
  cycle: '',
  status: '',
  department: '',
  employee: '',
  range: '',
  from: '',
  to: ''
};

export const cycleValue = r =>
  String(
    r.billingMonths ||
    ({
      Monthly: 1,
      Quarterly: 3,
      Yearly: 12
    })[r.cycle] ||
    r.cycle ||
    'missing'
  );

const employees = row =>
  (row.assignedEmployees || [])
    .filter(e => e?.employee);

const employeeId = e => String(e.employee);


// Return all assigned Super Admin names

export const subscriptionAdminNames = row => {

  if (row.assignmentType !== 'Super Admin') {
    return [];
  }

  if (
    Array.isArray(row.superAdminNames) &&
    row.superAdminNames.length
  ) {
    return row.superAdminNames;
  }

  return row.superAdminName
    ? [row.superAdminName]
    : [];
};


export function departmentFilterOptions(rows) {

  return [...new Set(
    rows.map(r => r.department).filter(Boolean)
  )]
    .sort((a, b) => a.localeCompare(b))
    .map(name => [name, name]);
}


export function employeeFilterOptions(rows, department) {

  const options = new Map();

  for (const row of rows) {

    if (department && row.department !== department) {
      continue;
    }

    for (const name of subscriptionAdminNames(row)) {

      options.set(
        'super-admin:' + name,
        name + ' (Super Admin)'
      );
    }

    for (const e of employees(row)) {

      options.set(
        employeeId(e),
        e.employeeCode
          ? `${e.name} (${e.employeeCode})`
          : e.name
      );
    }
  }

  return [...options].sort(
    (a, b) => a[1].localeCompare(b[1])
  );
}


export function changeSubscriptionFilter(
  filters,
  key,
  value
) {

  return {
    ...filters,
    [key]: value,
    ...(
      key === 'department' &&
      filters.department !== value
        ? { employee: '' }
        : {}
    )
  };
}


export function matchesSubscription(
  row,
  f,
  dateField,
  emailField
) {

  const account = row[emailField];

  const text = [
    account,
    row.name,
    row.plan,
    row.department,
    row.assignmentType,
    ...subscriptionAdminNames(row),
    row.phoneNumber,
    ...employees(row).flatMap(
      e => [e.name, e.employeeCode]
    )
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (
    f.search &&
    !text.includes(f.search.trim().toLowerCase())
  ) return false;

  if (f.provider && row.name !== f.provider) return false;
  if (f.email && account !== f.email) return false;
  if (f.status && row.status !== f.status) return false;
  if (f.cycle && cycleValue(row) !== f.cycle) return false;
  if (f.department && row.department !== f.department) return false;

  if (
    f.employee &&
    !employees(row).some(
      e => employeeId(e) === f.employee
    ) &&
    !subscriptionAdminNames(row).some(
      name => 'super-admin:' + name === f.employee
    )
  ) return false;

  return matchesPurchaseDate(row[dateField], f);
}
