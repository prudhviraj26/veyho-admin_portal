import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { School, Users, Ticket, KeyRound, Plus, ArrowUpRight, ChevronRight } from 'lucide-react';
import { apiClient } from '../../lib/axios';
import type { SchoolData } from '../schools/SchoolRegistry';

const states = ['ACTIVE', 'PAUSED', 'ARCHIVED', 'DELETED', 'PURGED'] as const;
const colors = ['#2267db', '#f2aa31', '#8498b8', '#e56073', '#52617a'];
type Data = {
  message: string;
  schools?: SchoolData[];
  tickets?: { openCount: number; urgentCount: number };
  grants?: number;
};

export function Overview() {
  const [data, setData] = useState<Data>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let alive = true;
    setData(undefined);
    Promise.allSettled([
      apiClient.get('/platform/schools'),
      apiClient.get('/platform/support-tickets/stats'),
      apiClient.get('/platform/support-access/active'),
    ]).then(([schools, tickets, grants]) => {
      if (alive)
        setData({
          message:
            [schools, tickets, grants].find((r): r is PromiseRejectedResult => r.status === 'rejected')
              ?.reason?.response?.data?.error || 'Some dashboard data could not be loaded.',
          schools: schools.status === 'fulfilled' ? schools.value.data : undefined,
          tickets: tickets.status === 'fulfilled' ? tickets.value.data : undefined,
          grants: grants.status === 'fulfilled' ? grants.value.data.length : undefined,
        });
    });
    return () => {
      alive = false;
    };
  }, [attempt]);
  const schools = data?.schools;
  const unavailable = data ? 'Unavailable' : 'Loading...';
  const metrics = [
    ['Total schools', schools?.length, School, '/schools', 'bg-blue-50 text-blue-700'],
    [
      'Students at active schools',
      schools?.reduce((n, s) => (s.status === 'ACTIVE' ? n + s.studentCount : n), 0),
      Users,
      '/schools?status=ACTIVE',
      'bg-teal-50 text-teal-700',
    ],
    [
      'Open tickets',
      data?.tickets?.openCount,
      Ticket,
      '/support/tickets?status=OPEN',
      'bg-orange-50 text-orange-700',
    ],
    ['Active support grants', data?.grants, KeyRound, '/support', 'bg-violet-50 text-violet-700'],
  ] as const;
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return {
      label: d.toLocaleString('en', { month: 'short' }),
      count:
        schools?.filter((s) => {
          const created = new Date(s.createdAt);
          return created.getFullYear() === d.getFullYear() && created.getMonth() === d.getMonth();
        }).length ?? 0,
    };
  });
  const max = Math.max(1, ...months.map((m) => m.count));
  let offset = 0;
  const breakdown = states.map((status, i) => {
    const count = schools?.filter((s) => s.status === status).length ?? 0;
    const start = offset;
    offset += (100 * count) / (schools?.length || 1);
    return { status, count, color: colors[i], segment: colors[i] + ' ' + start + '% ' + offset + '%' };
  });
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Platform overview</h1>
          <p className="muted mt-1">{now.toLocaleDateString('en-IN', { dateStyle: 'full' })}</p>
        </div>
        <Link className="cta" to="/schools?new=1">
          <Plus size={17} />
          Register school
        </Link>
      </div>
      {data && Object.values(data).some((value) => value === undefined) && (
        <div role="alert" className="bg-amber-50 text-amber-900 rounded-lg p-3">
          {data.message}{' '}
          <button className="underline" onClick={() => retry(attempt + 1)}>
            Retry
          </button>
        </div>
      )}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {metrics.map(([label, n, Icon, to, color]) => (
          <Link key={label} to={to} className="panel p-5 hover:border-blue-400">
            <div className="flex justify-between items-center">
              <div className={'p-2.5 rounded-xl ' + color}>
                <Icon size={21} />
              </div>
              <ArrowUpRight size={17} className="text-slate-400" />
            </div>
            <p className="mt-4 muted">{label}</p>
            <p className="text-2xl font-bold mt-1">{n?.toLocaleString('en-IN') ?? unavailable}</p>
          </Link>
        ))}
      </div>
      <div className="grid xl:grid-cols-[1.6fr_1fr] gap-5">
        <section className="panel p-6">
          <h2 className="section-title">School registrations</h2>
          <p className="muted">Last six months including this month</p>
          {!schools ? (
            unavailable
          ) : (
            <div className="flex mt-5 h-48 items-end gap-2 border-b bg-[linear-gradient(to_top,#edf1f7_1px,transparent_1px)] bg-[size:100%_25%] mb-7">
              {months.map((m) => (
                <div
                  key={m.label}
                  className="relative flex-1 h-full flex flex-col justify-end items-center"
                >
                  <span className="font-semibold mb-1">{m.count}</span>
                  <div
                    className="bg-blue-500 w-2/3 max-w-12 rounded-t-md"
                    style={{ height: (m.count / max) * 80 + '%' }}
                  />
                  <span className="absolute top-full mt-2 text-xs text-slate-500">{m.label}</span>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="panel p-6">
          <h2 className="section-title">School status</h2>
          {!schools ? (
            unavailable
          ) : (
            <div className="flex flex-wrap items-center gap-6 mt-6">
              <div
                aria-hidden
                className="mx-auto p-4 rounded-full"
                style={{
                  background: schools.length
                    ? 'conic-gradient(' + breakdown.map((b) => b.segment).join(',') + ')'
                    : '#eef2f7',
                }}
              >
                <div className="rounded-full bg-white h-28 w-28 grid place-content-center text-center">
                  <strong className="text-2xl">{schools.length}</strong>
                  <span className="muted">Schools</span>
                </div>
              </div>
              <div className="flex-1 min-w-32">
                {breakdown.map((b) => (
                  <Link
                    className="flex items-center gap-2 py-2 hover:text-primary"
                    key={b.status}
                    to={'/schools?status=' + b.status}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ background: b.color }} />
                    {b.status[0] + b.status.slice(1).toLowerCase()}
                    <strong className="ml-auto">{b.count}</strong>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
        <section className="panel p-6">
          <div className="flex justify-between mb-4">
            <h2 className="section-title">Recently registered</h2>
            <Link className="text-primary" to="/schools">
              All schools
            </Link>
          </div>
          {!schools
            ? unavailable
            : !schools.length
              ? 'No schools registered yet.'
              : [...schools]
                  .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
                  .slice(0, 5)
                  .map((s) => (
                    <Link
                      className="flex items-center gap-3 border-t py-3 hover:text-primary"
                      key={s.id}
                      to={'/schools/' + s.id}
                    >
                      <School size={17} className="text-primary" />
                      <span className="truncate font-medium">{s.name}</span>
                      <span className="ml-auto muted whitespace-nowrap">
                        {new Date(s.createdAt).toLocaleDateString('en-IN')}
                      </span>
                      <ChevronRight size={15} />
                    </Link>
                  ))}
        </section>
        <section className="panel p-6">
          <h2 className="section-title mb-4">Items to review</h2>
          {(
            [
              [
                'Urgent tickets',
                data?.tickets?.urgentCount,
                '/support/tickets?priority=URGENT&status=UNRESOLVED',
              ],
              ['Paused schools', schools && breakdown[1].count, '/schools?status=PAUSED'],
              ['Active support grants', data?.grants, '/support'],
            ] as const
          ).map(([label, n, to]) => (
            <Link
              className="flex items-center gap-2 py-3 border-t hover:text-primary"
              key={label}
              to={to}
            >
              {label}
              <strong className="ml-auto">{n ?? unavailable}</strong>
              <ChevronRight size={15} />
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
