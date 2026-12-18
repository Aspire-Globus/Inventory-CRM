import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { CategoriesProvider } from '../categories.jsx';
import Icon from './Icons.jsx';
import GlobalSearch from './GlobalSearch.jsx';
import { useAuth } from '../auth.jsx';
import { initials } from '../pages/Employees.jsx';
import { api } from '../api.js';
import { notificationLink, timeAgo } from '../pages/Notifications.jsx';
import {accountRoleLabel,notificationMessageLabel} from './roleLabels.mjs';
import { tw } from './tw.js';
import { loadNotificationBadgeCounts, badgeText } from './notificationBadgeCounts.mjs';

// The Aspire mark: an asset tag with its punched hole
export function BrandMark({ className = '', dark = true }) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <span className="relative grid place-items-center w-10 h-10 rounded-lg bg-[#5EC2B1] text-pine">
        <Icon name="box" size={21} />
        <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-pine" />
      </span>
      <span className="leading-tight">
        <strong className={`block text-[17px] ${dark ? 'text-white' : 'text-ink'}`}>Aspire</strong>
        <span className={`text-xs ${dark ? 'text-pine-dim' : 'text-muted'}`}>System Management</span>
      </span>
    </div>
  );
}

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/departments', label: 'Departments', icon: 'building' },
  { to: '/inventory', label: 'Inventory', icon: 'box' },
  { to: '/assignments', label: 'Assignments', icon: 'clipboard' },
  { to: '/repairs', label: 'Repairs', icon: 'wrench', badge: 'repairs' },
  { to: '/subscriptions', label: 'Subscriptions', icon: 'clipboard', perm:'subscriptionsView' },
  { to: '/tickets', label: 'Tickets', icon: 'clipboard', perm:'ticketsView' },
  { to: '/reports', label: 'Reports', icon: 'report' },
  { to: '/users', label: 'Users', icon: 'users', perm: 'users' },
  { to: '/notifications', label: 'Notifications', icon: 'bell', perm: 'notifications' },
  { to: '/recycle-bin', label: 'Recycle Bin', icon: 'trash', perm: 'recycleBin' },
];

// Shared unread counts: one poll for the bell and the Tickets sidebar badge.
function useNotificationCounts(user, enabled) {
  const scope = JSON.stringify([
    user?._id, user?.role, user?.ticketHandler,
    user?.departmentIds || [], user?.effectivePermissions || user?.permissions || [],
  ]);
  const [result, setResult] = useState(null);
  useEffect(() => {
    setResult(null);
    if (!enabled) return;
    let active = true;
    let sequence = 0;
    const refresh = async () => {
      const request = ++sequence;
      try {
        const data = await loadNotificationBadgeCounts(api);
        if (active && request === sequence) {
          setResult({ scope, ...data });
        }
      } catch { /* keep the last successful count */ }
    };
    refresh();
    const timer = setInterval(refresh, 10000);
    const onVisible=()=>{if(document.visibilityState==='visible')refresh();};
    document.addEventListener('visibilitychange',onVisible);
    window.addEventListener('notifications:changed', refresh);
    window.addEventListener('data:changed', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange',onVisible);
      window.removeEventListener('notifications:changed', refresh);
      window.removeEventListener('data:changed', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [scope, enabled]);
  return enabled && result?.scope === scope ? result : { count: 0, ticketCount: 0 };
}

// Bell displays the shared unread count; successful mutations refresh both badges.
function NotificationBell({ count }) {
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [latest, setLatest] = useState([]);
  const ref = useRef();

  useEffect(() => {
    if (!open) return;
    const refreshLatest = () => api.notifications({ limit: 8, hideCleared: 1 }).then(setLatest).catch(() => {});
    refreshLatest();
    const timer = setInterval(refreshLatest, 15000);
    window.addEventListener('data:changed', refreshLatest);
    window.addEventListener('notifications:changed', refreshLatest);
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => {
      clearInterval(timer);
      window.removeEventListener('data:changed', refreshLatest);
      window.removeEventListener('notifications:changed', refreshLatest);
      document.removeEventListener('mousedown', close);
    };
  }, [open]);

  const readAll = async () => {
    await api.markAllRead();
    setLatest((l) => l.map((n) => ({ ...n, read: true })));
  };
  // Clear all: empties MY bell (others still see them; full history stays on the Notifications page)
  const clearAll = async () => {
    await api.clearNotifications();
    setLatest([]);
  };

  return (
    <div className="relative" ref={ref}>
      {/* <button className={`${tw.iconBtn} relative !w-10 !h-10`} onClick={() => setOpen((o) => !o)} aria-label={`Notifications (${count} unread)`}> */}
      <button
        className={`${tw.iconBtn} relative !w-10 !h-10`}
        onClick={() => {
          if (window.matchMedia('(max-width: 767px)').matches) {
            setOpen(false);
            navigate('/notifications');
          } else {
            setOpen((o) => !o);
          }
        }}
        aria-label={`Notifications (${count} unread)`}
      >
        <Icon name="bell" size={20} />
        {count > 0 && (
          <span className="absolute top-0.5 right-0.5 grid place-items-center min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[11px] font-bold">
            {badgeText(count)}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-20 w-[360px] max-w-[calc(100vw-32px)] overflow-hidden bg-white border border-line rounded-xl shadow-pop animate-pop">
          <div className="flex items-center justify-between px-4 py-3 border-b border-line">
            <strong>Notifications</strong>
            <span className="flex items-center gap-3">
              {count > 0 && <button className="text-[13px] font-semibold text-brand hover:underline" onClick={readAll}>Mark all read</button>}
              {latest.length > 0 && <button className="text-[13px] font-semibold text-danger hover:underline" onClick={clearAll} title="Remove these from your bell (the full history stays on the Notifications page)">Clear all</button>}
            </span>
          </div>
          <div className="max-h-[calc(100dvh-180px)] min-h-0 overflow-y-auto overscroll-contain">
            {latest.length ? (
              latest.map((n) => (
                <Link
                  key={n._id}
                  to={notificationLink(n) || '/notifications'}
                  onClick={() => { setOpen(false); if (!n.read) { api.markRead(n._id).then(() => setLatest((l) => l.map((x) => (x._id === n._id ? { ...x, read: true } : x)))).catch(() => {}); } }}
                  className={`flex flex-col gap-0.5 px-4 py-2.5 border-b border-line text-[13px] leading-snug !text-ink hover:no-underline hover:bg-paper ${n.read ? '' : 'bg-brand-soft'}`}
                >
                  <span className="[overflow-wrap:anywhere]">{notificationMessageLabel(n)}</span>
                  <small className="text-[11.5px] text-muted">{timeAgo(n.createdAt)}</small>
                </Link>
              ))
            ) : (
              <div className="flex flex-col items-center gap-1 p-6 text-center text-muted">
                <Icon name="bell" size={22} />
                <span>You're all caught up.</span>
              </div>
            )}
          </div>
          <Link to="/notifications" className="block p-2.5 text-center text-[13px] font-semibold" onClick={() => setOpen(false)}>View all notifications</Link>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout, isAdmin, can } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => {
      document.removeEventListener('mousedown', close);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button className="flex items-center gap-2.5 px-1.5 py-1 rounded-xl text-left hover:bg-paper" onClick={() => setOpen((o) => !o)}>
        <span className="grid place-items-center w-9 h-9 rounded-full bg-pine text-white text-sm font-semibold">{initials(user.name)}</span>
        <span className="flex flex-col leading-tight max-md:hidden">
          <span className="font-semibold">{user.name}</span>
          <small className="text-xs text-muted">{accountRoleLabel(user.role)}</small>
        </span>
      </button>
      {open && (
        <div className="absolute right-0 top-[52px] z-20 min-w-[200px] p-1.5 bg-white border border-line rounded-xl shadow-pop animate-pop [&>*]:flex [&>*]:w-full [&>*]:items-center [&>*]:gap-2.5 [&>*]:px-2.5 [&>*]:py-2 [&>*]:rounded-md [&>*]:text-ink [&>*:hover]:bg-paper [&>*:hover]:no-underline">
          <Link to="/profile" onClick={() => setOpen(false)}><Icon name="users" size={15} /> My profile</Link>
          {can('users') && <Link to="/users" onClick={() => setOpen(false)}><Icon name="edit" size={15} /> Manage users</Link>}
          <button className="!text-danger" onClick={() => { logout(); navigate('/login'); }}><Icon name="logout" size={15} /> Log out</button>
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { user, can, logout, isAdmin, scoped } = useAuth();
  const notificationsEnabled = can('notifications');
  const { count, ticketCount } = useNotificationCounts(user, notificationsEnabled);
  const { pathname } = useLocation();
  // Badge on "Repairs": items still Damaged or In repair.
  // Refreshed on page change, right after anything is saved, and every minute (other users' changes).
  const [badges, setBadges] = useState({});
  useEffect(() => {
    if(scoped) return;
    const load = () => api.repairSummary().then((r) => setBadges({ repairs: r.needsAction })).catch(() => {});
    load();
    const onChange = (e) => /repairs|assignments|items/.test(e.detail?.path || '') && load();
    window.addEventListener('data:changed', onChange);
    const timer = setInterval(load, 60000);
    return () => {
      window.removeEventListener('data:changed', onChange);
      clearInterval(timer);
    };
  }, [pathname,scoped]);



  if(scoped && !['/','/my-departments','/tickets','/notifications','/profile','/subscriptions'].includes(pathname)) return <Navigate to="/" replace/>;
  const nav=scoped?[{to:'/',label:'My Department',icon:'building',end:true},{to:'/subscriptions',label:'Subscriptions',icon:'clipboard',perm:'subscriptionsView'},{to:'/tickets',label:'Tickets',icon:'clipboard',perm:'ticketsView'},{to:'/notifications',label:'Notifications',icon:'bell',perm:'notifications'}]:NAV;
  return (
    <div className="flex min-h-full">
      <aside
        className={`w-60 shrink-0 h-screen sticky top-0 z-30 overflow-y-auto bg-pine text-pine-text flex flex-col
          max-md:fixed max-md:left-0 max-md:transition-transform ${open ? '' : 'max-md:-translate-x-full'}`}
      >
        <BrandMark className="px-5 pt-6 pb-7" />
        <nav className="flex flex-col gap-0.5 px-3">
          {nav.filter((n) => (!n.adminOnly || isAdmin) && (!n.perm || can(n.perm))).map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg font-medium hover:no-underline transition-colors ${
                  isActive ? 'bg-pine-3 text-white shadow-[inset_3px_0_0_#5EC2B1]' : 'text-pine-text hover:bg-pine-2 hover:text-white'
                }`
              }
            >
              <Icon name={n.icon} size={19} />
              {n.label}
              {n.to === '/tickets' && ticketCount > 0 && (
                <span
                  className="ml-auto shrink-0 inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full !bg-danger !text-white text-[11.5px] font-bold leading-none"
                  title={`${ticketCount} unread ticket notifications`}
                  aria-label={`${ticketCount} unread ticket notifications`}
                >{badgeText(ticketCount)}</span>
              )}
              {n.badge && badges[n.badge] > 0 && (
                <span className="ml-auto min-w-[22px] px-1.5 rounded-full bg-warn text-white text-[11.5px] font-semibold text-center leading-5">{badges[n.badge]}</span>
              )}
            </NavLink>
          ))}
        </nav>
        {/* Log out — always at the bottom of the side menu */}
        <div className="mt-auto px-3 pt-4 pb-5 border-t border-white/10">
          <button
            type="button"
            onClick={() => { setOpen(false); logout(); navigate('/login'); }}
            className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg font-medium text-left text-pine-text bg-transparent border-0 cursor-pointer transition-colors hover:bg-pine-2 hover:text-white"
          >
            <Icon name="logout" size={19} />
            Log out
          </button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-[25] bg-black/35 md:hidden" onClick={() => setOpen(false)} />}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 flex items-center justify-end gap-4 px-7 bg-white/90 backdrop-blur border-b border-line max-md:px-4 max-md:gap-2.5">
          <button className={`${tw.iconBtn} md:hidden mr-auto`} onClick={() => setOpen(true)} aria-label="Menu">
            <Icon name="menu" />
          </button>
          {!scoped && <GlobalSearch />}
          {notificationsEnabled && <NotificationBell count={count} />}
          <UserMenu />
        </header>
        <main className="w-full px-7 pt-7 pb-12 space-y-5 max-md:px-4 max-md:pt-5">
          {scoped ? <Outlet/> : <CategoriesProvider><Outlet/></CategoriesProvider>}
        </main>
      </div>
    </div>
  );
}
