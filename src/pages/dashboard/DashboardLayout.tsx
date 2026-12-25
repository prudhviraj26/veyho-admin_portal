import { permitted } from '../../access';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Receipt,
  ChartColumn,
  Users,
  Settings,
  ShieldCheck,
  CreditCard,
  Activity,
  LayoutDashboard,
  School,
  Ticket,
  Bell,
  KeyRound,
  Megaphone,
  Search,
  PanelLeft,
  LogOut,
  X,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../lib/axios';

const links = [
  ['Dashboard', '/', LayoutDashboard],
  ['Schools', '/schools', School],
  ['Subscriptions', '/subscriptions', CreditCard],
  ['Billing', '/billing', Receipt],
  ['Insights', '/insights', ChartColumn],
  ['Support tickets', '/support/tickets', Ticket],
  ['Support access', '/support', KeyRound],
  ['Notifications', '/notifications', Megaphone],
  ['Operations', '/operations', Activity],
  ['Team', '/team', Users],
  ['Settings', '/settings', Settings],
  ['Security', '/security', ShieldCheck],
] as const;

type Result = { id: string; name: string };
type Stats = { openCount: number; urgentCount: number };

export function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState(false);
  async function signOutEverywhere() {
    setRevoking(true);
    setRevokeError(false);
    try {
      await apiClient.post('/auth/logout-all');
      await logout();
    } catch {
      setRevokeError(true);
    } finally {
      setRevoking(false);
    }
  }
  const location = useLocation();
  const [due, setDue] = useState<{ count: number; reminderDays: number }>();
  useEffect(() => {
    if (!['sales', 'platform_owner'].includes(user?.role || '')) return;
    let live = true;
    const load = () =>
      apiClient
        .get('/subscriptions/reminders')
        .then((r) => {
          if (live) setDue(r.data);
        })
        .catch(() => {
          if (live) setDue(undefined);
        });
    load();
    const timer = setInterval(load, 300000);
    window.addEventListener('subscriptions-changed', load);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('subscriptions-changed', load);
    };
  }, [user?.role, location.pathname]);
  const owner = user?.role === 'platform_owner';
  const support = owner || user?.role === 'support';
  const [compact, collapse] = useState(false);
  const [stats, setStats] = useState<Stats>();
  const [query, search] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [message, setMessage] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const [popup, setPopup] = useState('');
  const tools = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!support) return;
    let alive = true;
    const refresh = () =>
      apiClient
        .get('/platform/support-tickets/stats')
        .then((r) => {
          if (alive) setStats(r.data);
        })
        .catch(() => {
          if (alive) setStats(undefined);
        });
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [support]);
  useEffect(() => {
    setPopup('');
    drawer.current?.close();
    dialog.current?.close();
    search('');
  }, [location]);
  useEffect(() => {
    const close = (e: Event) => {
      if (!tools.current?.contains(e.target as Node)) setPopup('');
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopup('');
      if (
        (e.ctrlKey || e.metaKey) &&
        owner &&
        e.key === 'k' &&
        !document.querySelector('dialog[open], .fixed.inset-0')
      ) {
        e.preventDefault();
        dialog.current?.showModal();
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', key);
    };
  }, []);
  useEffect(() => {
    const q = query.trim().toLowerCase();
    setResults([]);
    setMessage(q ? 'Searching...' : '');
    if (!q) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const { signal } = controller;
      const [schools, tickets] = await Promise.allSettled([
        apiClient.get('/platform/schools', { signal }),
        apiClient.get('/platform/support-tickets', { params: { search: q }, signal }),
      ]);
      if (signal.aborted) return;
      const matches: Result[] =
        schools.status === 'fulfilled'
          ? schools.value.data
              .filter((s: Result) => s.name.toLowerCase().includes(q))
              .slice(0, 5)
              .map((s: Result) => ({ name: s.name, id: '/schools/' + s.id }))
          : [];
      if (tickets.status === 'fulfilled')
        for (const t of tickets.value.data.tickets.slice(0, 5)) {
          matches.push({
            name: t.ticketNumber + ' / ' + t.subject,
            id: '/support/tickets?q=' + encodeURIComponent(t.ticketNumber),
          });
        }
      setResults(matches);
      setMessage(
        schools.status === 'rejected' || tickets.status === 'rejected'
          ? 'Some results are unavailable.'
          : matches.length
            ? ''
            : 'No matches found.',
      );
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function navigation(small: boolean) {
    return (
      <nav className="flex h-full overflow-y-auto flex-col p-3 text-slate-300 bg-[#0d2041]">
        <Link
          to="/"
          aria-label="Veyho Admin"
          className="flex gap-3 items-center px-1 py-3 mb-7 text-white"
        >
          <img width="38" src="/favicon.svg" alt="" />
          {!small && (
            <span className="text-xl font-bold tracking-tight">
              Veyho <span className="text-blue-200 font-normal">Admin</span>
            </span>
          )}
        </Link>
        {links
          .filter(([, path]) => permitted(user?.role, path))
          .map(([name, path, Icon], i) => (
            <div key={path}>
              {(i === 0 || path === '/support/tickets') && !small && (
                <p className="text-xs font-semibold uppercase tracking-widest px-3 mb-3 text-slate-400">
                  {i ? 'Operations' : 'Workspace'}
                </p>
              )}
              <NavLink
                to={path}
                end={path !== '/schools'}
                title={name}
                className={({ isActive }) =>
                  'flex items-center gap-3 px-3 py-3 rounded-lg font-medium ' +
                  (isActive ? 'bg-primary text-white' : 'hover:bg-white/10') +
                  (path === '/insights' ? ' mb-8' : ' mb-1')
                }
              >
                <Icon size={19} />
                {!small && name}
                {!small && path === '/support/tickets' && !!stats?.openCount && (
                  <span className="ml-auto rounded-md bg-white/15 px-2">{stats.openCount}</span>
                )}
              </NavLink>
            </div>
          ))}
        <button
          className="mt-auto flex items-center gap-3 p-3 hover:text-white"
          title="Sign out"
          onClick={() => logout()}
        >
          <LogOut size={19} />
          {!small && 'Sign out'}
        </button>
      </nav>
    );
  }
  return (
    <div className="flex min-h-screen">
      <aside
        className={'hidden lg:block sticky top-0 h-screen shrink-0 ' + (compact ? 'w-[70px]' : 'w-60')}
      >
        {navigation(compact)}
      </aside>
      <dialog
        ref={drawer}
        className="m-0 w-64 h-dvh max-h-none bg-transparent"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close();
        }}
      >
        <button
          className="absolute right-2 top-6 text-white"
          aria-label="Close menu"
          onClick={() => drawer.current?.close()}
        >
          <X />
        </button>
        {navigation(false)}
      </dialog>
      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b px-4 lg:px-8 h-[72px] flex items-center gap-4">
          <button
            aria-label="Toggle navigation"
            onClick={() => (innerWidth < 1024 ? drawer.current?.showModal() : collapse(!compact))}
          >
            <PanelLeft size={20} />
          </button>
          {owner && (
            <button
              aria-label="Search schools and tickets"
              className="flex gap-3 items-center sm:w-80 sm:rounded-lg sm:px-3 sm:py-2 sm:bg-slate-50 sm:border text-slate-500"
              onClick={() => dialog.current?.showModal()}
            >
              <Search size={17} />
              <span className="hidden sm:block">Search schools or tickets</span>
              <kbd className="hidden sm:block ml-auto text-xs">Ctrl K</kbd>
            </button>
          )}
          <div ref={tools} className="relative ml-auto flex items-center gap-4">
            <span className="hidden xl:block text-xs rounded-md border px-2 py-1 text-slate-600">
              {import.meta.env.MODE}
            </span>
            {support && (
              <button
                className="relative"
                aria-label="Support alerts"
                aria-expanded={popup === 'alerts'}
                onClick={() => setPopup(popup === 'alerts' ? '' : 'alerts')}
              >
                <Bell size={20} />
                {!!stats?.urgentCount && (
                  <span className="absolute right-0 top-0 h-2 w-2 rounded-full bg-red-500" />
                )}
              </button>
            )}
            <button
              className="flex items-center gap-2 border-l pl-4"
              aria-label="Account"
              aria-expanded={popup === 'account'}
              onClick={() => setPopup(popup === 'account' ? '' : 'account')}
            >
              <span className="bg-blue-50 text-primary font-semibold rounded-full p-2">
                {user?.firstName?.[0]}
                {user?.lastName?.[0]}
              </span>
              <span className="hidden md:block font-semibold">
                {user?.firstName} {user?.lastName}
              </span>
              <ChevronDown size={15} />
            </button>
            {popup && (
              <div className="panel absolute right-0 top-12 w-64 p-4 space-y-3 shadow-lg">
                {popup === 'account' ? (
                  <>
                    <p className="break-all">{user?.email}</p>
                    <button className="text-primary" onClick={() => logout()}>
                      Sign out
                    </button>
                    <button
                      className="block text-red-700"
                      disabled={revoking}
                      onClick={signOutEverywhere}
                    >
                      Sign out everywhere
                    </button>
                    {revokeError && <p role="alert">Could not confirm sign-out. Please retry.</p>}
                  </>
                ) : (
                  <>
                    <strong>Support alerts</strong>
                    <p>
                      {stats
                        ? stats.openCount + ' open tickets / ' + stats.urgentCount + ' urgent'
                        : 'Ticket counts unavailable'}
                    </p>
                    <Link className="block text-primary" to="/support/tickets">
                      View tickets
                    </Link>
                  </>
                )}
              </div>
            )}
          </div>
        </header>
        {localStorage.getItem('shq_support_school_id') && (
          <button
            className="w-full p-2 bg-amber-100"
            onClick={() => {
              localStorage.removeItem('shq_support_school_id');
              window.location.reload();
            }}
          >
            Support session active &middot; Exit session
          </button>
        )}
        {!!due?.count && location.pathname !== '/subscriptions' && (
          <Link
            className="print:hidden block bg-amber-50 text-amber-900 px-6 py-3 hover:underline"
            to="/subscriptions?status=Due%20soon"
          >
            {due.count} {due.count === 1 ? 'license expires' : 'licenses expire'} within{' '}
            {due.reminderDays} days. Review renewals &rarr;
          </Link>
        )}
        <main className="max-w-[1600px] mx-auto p-4 lg:p-8">{children}</main>
      </div>
      <dialog
        ref={dialog}
        aria-label="Search"
        className="w-[min(94vw,540px)] rounded-2xl p-5 text-foreground"
      >
        <div className="flex gap-3 items-center">
          <Search size={18} />
          <input
            aria-label="School or ticket"
            className="flex-1 min-w-0 py-2"
            placeholder="Search schools or tickets"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <button aria-label="Close search" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <p role="status">{message}</p>
        {results.map((r) => (
          <Link key={r.id} className="block border-t p-3 hover:bg-blue-50" to={r.id}>
            {r.name}
          </Link>
        ))}
      </dialog>
    </div>
  );
}
