import { HttpError } from '../utils/http.js';

export const SUPER_ADMIN_NAMES = [
  'Baltej Barar',
  'Rajwinder Kaur',
  'Angad Singh'
];

const bad = message => {
  throw new HttpError(400, message);
};

const dateValue = (value, label) => {

  if (value == null || value === '') {
    bad(label + ' is required');
  }

  const day = value instanceof Date
    ? (
        Number.isFinite(value.getTime())
          ? value.toISOString().slice(0, 10)
          : ''
      )
    : String(value);

  const parsed = new Date(day + 'T00:00:00Z');

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== day
  ) {
    bad('Invalid ' + label.toLowerCase());
  }

  return parsed;
};

export async function validateSubscription(
  data,
  departmentExists
) {

  // Required basic fields
  const requiredFields = {
    name: 'Software / Tool',
    accountEmail: 'Registered email',
    phoneNumber: 'Phone number'
  };

  for (const [key, label] of Object.entries(requiredFields)) {

    if (
      typeof data[key] !== 'string' ||
      !data[key].trim()
    ) {
      bad(label + ' is required');
    }

    data[key] = data[key].trim();
  }

  // Membership plan is optional
  if (data.plan == null) {
    data.plan = '';
  }

  if (
    typeof data.plan !== 'string' ||
    data.plan.trim().length > 200
  ) {
    bad('Invalid membership plan');
  }

  data.plan = data.plan.trim();

  // Assignment validation
  data.assignmentType =
    data.assignmentType ?? 'Department';

  if (
    !['Department', 'Super Admin'].includes(
      data.assignmentType
    )
  ) {
    bad('Select a valid assignment type');
  }

  if (data.assignmentType === 'Department') {

    if (
      typeof data.department !== 'string' ||
      !data.department.trim()
    ) {
      bad('Department is required');
    }

    data.department = data.department.trim();

    if (!await departmentExists(data.department)) {
      bad('Select an existing department');
    }

    data.superAdminNames = [];
    data.superAdminName = '';

  } else {

    const names = data.superAdminNames === undefined
      ? [data.superAdminName]
      : data.superAdminNames;

    if (
      !Array.isArray(names) ||
      !names.length ||
      names.some(name =>
        typeof name !== 'string' ||
        !SUPER_ADMIN_NAMES.includes(name.trim())
      )
    ) {
      bad('Select at least one valid Super Admin');
    }

    // Remove duplicate names
    data.superAdminNames = [
      ...new Set(
        names.map(name => name.trim())
      )
    ];

    // Legacy API compatibility
    data.superAdminName = data.superAdminNames[0];

    // Department is not required for Super Admin
    data.department = '';
  }

  // Notes
  if (data.notes == null) {
    data.notes = '';
  }

  if (
    typeof data.notes !== 'string' ||
    data.notes.length > 4000
  ) {
    bad('Notes must be text of up to 4000 characters');
  }

  data.notes = data.notes.trim();

  // Email
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.accountEmail)) {
    bad('Enter a valid registered email');
  }

  // Phone number
  const digits = data.phoneNumber.replace(/\D/g, '');

  if (
    !/^\+?[0-9 ()-]+$/.test(data.phoneNumber) ||
    digits.length < 7 ||
    digits.length > 15 ||
    data.phoneNumber.length > 32
  ) {
    bad('Enter a valid phone number (7–15 digits)');
  }

  if (!['INR', 'USD', 'EUR', 'GBP'].includes(data.currency)) {
    bad('Currency is required');
  }

  if (
    !['Monthly', 'Quarterly', 'Yearly', 'Lifetime', 'Custom']
      .includes(data.cycle)
  ) {
    bad('Billing cycle is required');
  }

  if (!['Active', 'Cancelled', 'Expired'].includes(data.status)) {
    bad('Status is required');
  }

  if (typeof data.autoRenew !== 'boolean') {
    bad('Select automatic or manual payment renewal');
  }

  if (
    !['number', 'string'].includes(typeof data.amount) ||
    String(data.amount).trim() === '' ||
    !Number.isFinite(Number(data.amount)) ||
    Number(data.amount) < 0
  ) {
    bad('Enter a valid amount');
  }

  data.amount = Number(data.amount);

  if (
    !['number', 'string'].includes(typeof data.seats) ||
    !Number.isSafeInteger(Number(data.seats)) ||
    Number(data.seats) < 1
  ) {
    bad('Number of licenses must be a positive whole number');
  }

  data.seats = Number(data.seats);

  if (data.cycle === 'Custom') {

    if (
      !['number', 'string'].includes(typeof data.billingMonths) ||
      !Number.isInteger(Number(data.billingMonths)) ||
      Number(data.billingMonths) < 1 ||
      Number(data.billingMonths) > 600
    ) {
      bad('Billing period must be 1–600 months');
    }

    data.billingMonths = Number(data.billingMonths);

  } else {

    data.billingMonths = null;
  }

  data.purchaseDate = dateValue(
    data.purchaseDate,
    'Purchase date'
  );

  if (data.cycle === 'Lifetime') {

    if (data.autoRenew) {
      bad('Lifetime subscriptions do not auto-renew');
    }

    data.renewalDate = null;

  } else {

    data.renewalDate = dateValue(
      data.renewalDate,
      'Next renewal date'
    );

    if (data.renewalDate < data.purchaseDate) {
      bad('Renewal date cannot precede purchase date');
    }
  }

  return data;
}
