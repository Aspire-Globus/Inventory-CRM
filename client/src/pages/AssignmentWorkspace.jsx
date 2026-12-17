import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import Assignments from './Assignments.jsx';
import DepartmentAssignments from './DepartmentAssignments.jsx';
import Icon from '../components/Icons.jsx';

export function LegacyDepartmentAssignments() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set('tab', 'department');
  return <Navigate replace to={`/assignments?${params.toString()}`} />;
}

export default function AssignmentWorkspace() {
  const [params, setParams] = useSearchParams();
  const department = params.get('tab') === 'department';
  const select = value => {
    const next = new URLSearchParams(params);
    if (value === 'department') next.set('tab', 'department');
    else next.delete('tab');
    next.delete('search');
    setParams(next);
  };
  const choices = [
    { value: 'employee', label: 'Employee Assignments', icon: 'users', active: !department },
    { value: 'department', label: 'Department Assignments', icon: 'building', active: department },
  ];
  const tabs = <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-line bg-white p-1" role="group" aria-label="Assignment type">
    {choices.map(({ value, label, icon, active }) => (
      <button key={value} type="button" aria-pressed={active}
        className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand ${active ? 'bg-brand text-white' : 'bg-transparent text-muted hover:bg-brand-soft hover:text-brand'}`}
        onClick={() => select(value)}>
        <Icon name={icon} size={17} /> {label}
      </button>
    ))}
  </div>;
  return department ? <DepartmentAssignments assignmentTabs={tabs} /> : <Assignments assignmentTabs={tabs} />;
}
