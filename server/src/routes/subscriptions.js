import { Router } from 'express';

import Subscription from '../models/Subscription.js';
import Department from '../models/Department.js';
import Employee from '../models/Employee.js';

import {
  resolveSubscriptionEmployees
} from '../services/subscriptionEmployees.js';

import {
  prepareSubscriptionImport,
  MAX_SUBSCRIPTION_IMPORT_ROWS
} from '../services/subscriptionImport.js';

import {
  validateSubscription
} from '../services/subscriptionForm.js';

import { asyncHandler, HttpError } from '../utils/http.js';

import {
  departmentScope
} from '../services/ticketAccess.js';

import {
  subscriptionScope,
  subscriptionCreateDepartmentFilter,
  canAddSubscriptionToDepartment
} from '../services/subscriptionAccess.js';

import {
  requireAdmin,
  requirePerm
} from '../middleware/auth.js';

import { safeTrash } from '../services/safeTrash.js';
import { notify } from '../services/audit.js';

const router = Router();

const requireAdd = requirePerm('subscriptionsAdd');

const fields = [
  'name',
  'plan',
  'accountEmail',
  'phoneNumber',
  'assignmentType',
  'superAdminNames',
  'superAdminName',
  'department',
  'billingType',
  'amount',
  'lastBilledDate',
  'cardDetails',
  'currency',
  'cycle',
  'billingMonths',
  'seats',
  'purchaseDate',
  'renewalDate',
  'status',
  'autoRenew',
  'notes'
];

function body(req) {
  if (req.user.role !== 'Admin' && Object.hasOwn(req.body || {}, 'cardDetails')) {
    throw new HttpError(403, 'Only administrators can manage card details');
  }

  const data = Object.fromEntries(
    fields
      .filter(k => Object.hasOwn(req.body || {}, k))
      .map(k => [k, req.body[k]])
  );

  for (const k of ['purchaseDate', 'renewalDate', 'lastBilledDate']) {
    if (data[k] === '') data[k] = null;
  }

  return data;
}

async function validateAndResolveDepartment(data) {

  let department;

  await validateSubscription(data, async name => {

    department = await Department
      .findOne({ name })
      .select('_id')
      .lean();

    return Boolean(department);
  });

  return department?._id ?? null;
}

const findEmployees = (ids, departmentId) =>
  Employee.find({
    _id: { $in: ids },
    department: departmentId,
    status: 'Active'
  })
    .select('_id name employeeId')
    .lean();


// List subscriptions

router.get('/', asyncHandler(async (req, res) => {

  res.set('Cache-Control', 'private, no-store');

  const scoped = ['Manager', 'Department User']
    .includes(req.user.role);

  const departments = scoped
    ? await Department.find({
        _id: { $in: departmentScope(req.user) }
      })
        .select('name')
        .lean()
    : [];

  const filter = subscriptionScope(
    req.user,
    departments.map(d => d.name)
  );

  const query = Subscription.find(filter);
  // Card metadata is private to administrators, never sent to manager/staff clients.
  if (req.user.role !== 'Admin') query.select('-cardDetails');
  const subscriptions = await query.sort({ name: 1, createdAt: -1 }).lean();

  res.json(subscriptions);

}));

// Subscription department options

router.get('/form/departments', requireAdd,
  asyncHandler(async (req, res) => {

    res.set('Cache-Control', 'private, no-store');

    res.json(
      await Department.find(
        subscriptionCreateDepartmentFilter(req.user)
      )
        .select('_id name')
        .sort({ name: 1 })
        .lean()
    );
  })
);


// Subscription employee options

router.get('/form/employees', requireAdd,
  asyncHandler(async (req, res) => {

    const id = req.query.department;

    if (
      typeof id !== 'string' ||
      !/^[a-f0-9]{24}$/i.test(id)
    ) {
      throw new HttpError(400, 'Select a valid department');
    }

    if (
      !canAddSubscriptionToDepartment(
        req.user,
        id.toLowerCase()
      )
    ) {
      throw new HttpError(
        403,
        'You cannot add subscriptions for this department'
      );
    }

    res.set('Cache-Control', 'private, no-store');

    res.json(
      await Employee.find({
        department: id,
        status: 'Active'
      })
        .select('_id name employeeId')
        .sort({ name: 1 })
        .lean()
    );
  })
);


// CSV Import

router.post('/import', requireAdmin,
  asyncHandler(async (req, res) => {

    const { rows, dryRun } = req.body || {};

    if (
      typeof dryRun !== 'boolean' ||
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > MAX_SUBSCRIPTION_IMPORT_ROWS
    ) {
      throw new HttpError(
        400,
        'Send 1–250 rows with a preview or import flag.'
      );
    }

    const [departments, employees, existing] =
      await Promise.all([

        Department.find()
          .select('_id name')
          .lean(),

        Employee.find({ status: 'Active' })
          .select('_id name employeeId department status')
          .lean(),

        Subscription.find()
          .select('name plan accountEmail department assignmentType purchaseDate')
          .lean()

      ]);

    const { prepared, results } =
      await prepareSubscriptionImport(
        { rows, dryRun },
        {
          departments,
          employees,
          existing,

          validateDocument: data => {

            const error =
              new Subscription(data).validateSync();

            if (error) throw error;
          }
        }
      );

    const blocked =
      results.some(r => r.status === 'error');

    let created = 0;

    if (!dryRun && !blocked) {

      for (const { data, result } of prepared) {

        try {

          await Subscription.create(data);

          result.status = 'created';
          result.message = 'Imported';

          created++;

        } catch (error) {

          result.status = 'error';

          result.message =
            error.name === 'ValidationError'
              ? error.message
              : 'Could not save this row.';
        }
      }

      if (created) {

        await notify(req, {
          action: 'created',
          entity: 'Subscription',
          entityName: 'CSV import',
          message: `${req.user.name} imported ${created} subscription(s)`
        });
      }
    }

    res.json({
      created,
      blocked,
      ready: results.filter(r => r.status === 'ready').length,
      failed: results.filter(r => r.status === 'error').length,
      skipped: results.filter(r => r.status === 'skipped').length,
      results
    });
  })
);


// Add subscription

router.post('/', requireAdd,
  asyncHandler(async (req, res) => {

    const data = body(req);

    const departmentId =
      await validateAndResolveDepartment(data);

    const allowed =
      data.assignmentType === 'Department'
        ? canAddSubscriptionToDepartment(
            req.user,
            departmentId
          )
        : ['Admin', 'Staff'].includes(req.user.role);

    if (!allowed) {
      throw new HttpError(
        403,
        'You cannot add subscriptions for this assignment'
      );
    }

    const ids =
      Object.hasOwn(req.body || {}, 'employeeIds')
        ? req.body.employeeIds
        : [];

    if (data.assignmentType === 'Super Admin') {

      if (!Array.isArray(ids) || ids.length) {
        throw new HttpError(
          400,
          'Employees can only be selected for a department'
        );
      }

      data.assignedEmployees = [];

    } else {

      data.assignedEmployees =
        await resolveSubscriptionEmployees({
          ids,
          departmentId,
          findEmployees
        });
    }

    const doc = await Subscription.create(data);

    await notify(req, {
      action: 'created',
      entity: 'Subscription',
      entityId: doc._id,
      entityName: doc.name,
      message: `${req.user.name} added subscription ${doc.name}`
    });

    res.status(201).json(doc);
  })
);


// Update subscription

router.put('/:id', requireAdmin,
  asyncHandler(async (req, res) => {

    const doc = await Subscription.findById(req.params.id);

    if (!doc) {
      throw new HttpError(404, 'Subscription not found');
    }

    const data = {
      ...doc.toObject(),
      ...body(req)
    };

    const departmentId =
      await validateAndResolveDepartment(data);

    const sameDepartment =
      data.department === doc.department;

    if (data.assignmentType === 'Super Admin') {

      if (
        Object.hasOwn(req.body || {}, 'employeeIds') &&
        (
          !Array.isArray(req.body.employeeIds) ||
          req.body.employeeIds.length
        )
      ) {
        throw new HttpError(
          400,
          'Employees can only be selected for a department'
        );
      }

      data.assignedEmployees = [];

    } else if (
      Object.hasOwn(req.body || {}, 'employeeIds')
    ) {

      data.assignedEmployees =
        await resolveSubscriptionEmployees({
          ids: req.body.employeeIds,
          departmentId,
          findEmployees,
          previous: sameDepartment
            ? doc.toObject().assignedEmployees
            : []
        });

    } else if (!sameDepartment) {

      data.assignedEmployees = [];
    }

    doc.set(
      Object.fromEntries(
        [...fields, 'assignedEmployees'].map(
          k => [k, data[k]]
        )
      )
    );

    await doc.save();

    await notify(req, {
      action: 'updated',
      entity: 'Subscription',
      entityId: doc._id,
      entityName: doc.name,
      message: `${req.user.name} updated subscription ${doc.name}`
    });

    res.json(doc);
  })
);


// Delete subscription

router.delete('/:id', requireAdmin,
  asyncHandler(async (req, res) => {

    await safeTrash(
      req,
      Subscription,
      'Subscription'
    );

    res.json({ ok: true });
  })
);

export default router;
