import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import Assignments from './Assignments.jsx';
import DepartmentAssignments from './DepartmentAssignments.jsx';
import { tw } from '../components/tw.js';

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
    else { next.delete('tab'); next.delete('department'); }
    next.delete('search');
    setParams(next);
  };
  const tabs = <div className="px-5 pt-4 pb-2" role="group" aria-label="Assignment type">
    <div className={tw.seg}>
      <button type="button" aria-pressed={!department} className={!department ? 'active' : ''} onClick={() => select('employee')}>Employee Assignments</button>
      <button type="button" aria-pressed={department} className={department ? 'active' : ''} onClick={() => select('department')}>Department Assignments</button>
    </div>
  </div>;
  return department ? <DepartmentAssignments key={params.get('department') || ''} assignmentTabs={tabs} /> : <Assignments assignmentTabs={tabs} />;
}
