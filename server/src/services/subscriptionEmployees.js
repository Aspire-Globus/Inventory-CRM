import { HttpError } from '../utils/http.js';

// Accept only employee IDs. Names and employee codes always come from the CRM-synced roster.
export async function resolveSubscriptionEmployees({ ids, departmentId, findEmployees, previous = [] }) {
  if (!Array.isArray(ids) || ids.length > 1000 ||
      ids.some(id => typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id))) {
    throw new HttpError(400, 'Select valid employees from the department list (maximum 1000).');
  }
  const unique = [...new Set(ids.map(id => id.toLowerCase()))];
  if (!unique.length) return [];
  const employees = await findEmployees(unique, departmentId);
  const current = new Map(employees.map(e => [String(e._id), {
    employee: e._id, name: e.name, employeeCode: e.employeeId || '',
  }]));
  // A previously recorded user who left the department can be retained or removed,
  // but cannot be newly added. Never carry these over to a different department.
  const saved = new Map((previous || []).map(e => [String(e.employee), e]));
  return unique.map(id => {
    const employee = current.get(id) || saved.get(id);
    if (!employee) throw new HttpError(400, 'One or more employees are not active in the selected department. Refresh the list and select again.');
    return employee;
  });
}
