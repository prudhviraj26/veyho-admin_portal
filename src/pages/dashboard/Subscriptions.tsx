import { useAuth } from '../../context/AuthContext';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw, X } from 'lucide-react';
import { apiClient } from '../../lib/axios';
import { getApiErrorMessage } from '../../lib/errors';

type Plan = {
  id: string;
  name: string;
  months: number;
  price: string;
  seats: number | null;
  retiredAt: string | null;
};
type License = {
  id: string;
  revision: number;
  start: string;
  end: string;
  plan: Plan;
  action: string;
  note: string;
  owner: string;
  createdAt: string;
};
type School = {
  id: string;
  name: string;
  status: string;
  maxStudents: number | null;
  state: string;
  license: License | null;
};
type Data = { reminderDays: number; plans: Plan[]; schools: School[]; today: string };
type Action = 'Create plan' | 'Retire plan' | 'Assign' | 'Renew' | 'Cancel' | 'History';
const states = ['Active', 'Due soon', 'Scheduled', 'Expired', 'Cancelled', 'Unassigned'];
const date = (s: string) =>
  new Date(s).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const money = (s: string) => Number(s).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
const terms = (p: Plan) => money(p.price) + ' / ' + p.months + ' mo';
function expiry(start: string, plan: Plan, previous?: License | null) {
  const from = new Date(previous ? previous.start : start);
  if (!Number.isFinite(from.getTime())) return '';
  const anchor = from.getUTCDate();
  let months = plan.months;
  if (previous) {
    const lastEnd = new Date(previous.end);
    months +=
      (lastEnd.getUTCFullYear() - from.getUTCFullYear()) * 12 +
      lastEnd.getUTCMonth() -
      from.getUTCMonth() +
      (anchor === 1 ? 1 : 0);
  }
  const target = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(anchor - 1, last));
  return date(target.toISOString());
}
export function Subscriptions() {
  const owner = useAuth().user?.role === 'platform_owner';
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<Data>();
  const [tab, setTab] = useState('Licenses');
  const [query, search] = useState('');
  const [filter, setFilter] = useState(params.get('status') || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<Action>('History');
  const [school, selectSchool] = useState<School>();
  const [planId, selectPlan] = useState('');
  const [start, setStart] = useState('');
  const [history, setHistory] = useState<License[]>();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [version, reload] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef(0);
  const [formKey, setFormKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiClient
      .get<Data>('/subscriptions', { signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted) setData(r.data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setData(undefined);
          setError(getApiErrorMessage(e, 'Subscriptions unavailable.'));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [version]);
  const plans = data?.plans || [];
  const available = plans.filter((p) => !p.retiredAt);
  const selected = plans.find((p) => p.id === planId);
  const schools = data?.schools || [];
  const target = params.get('school');
  const rows = schools.filter(
    (s) =>
      (!target || s.id === target) &&
      (!filter || s.state === filter || (filter === 'Active' && s.state === 'Due soon')) &&
      s.name.toLowerCase().includes(query.toLowerCase().trim()),
  );
  if (filter === 'Due soon') rows.sort((a, b) => a.license!.end.localeCompare(b.license!.end));
  const today = data?.today.slice(0, 10) || '';
  function open(next: Action, s?: School, p?: Plan) {
    const key = ++request.current;
    setFormKey(key);
    setAction(next);
    selectSchool(s);
    selectPlan(p?.id || s?.license?.plan.id || '');
    if (next === 'Assign') selectPlan('');
    setStart(today);
    setProblem('');
    setHistory(undefined);
    setNotice('');
    dialog.current?.showModal();
    if (next === 'History' && s)
      apiClient
        .get<License[]>('/subscriptions/history/' + s.id)
        .then((r) => {
          if (request.current === key) setHistory(r.data);
        })
        .catch((e) => {
          if (request.current === key) setProblem(getApiErrorMessage(e, 'History unavailable.'));
        });
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving || action === 'History') return;
    const form = new FormData(e.currentTarget);
    setSaving(true);
    setProblem('');
    try {
      if (action === 'Create plan')
        await apiClient.post('/subscriptions/plans', {
          name: form.get('name'),
          price: form.get('price'),
          months: Number(form.get('months')),
          seats: form.get('seats') ? Number(form.get('seats')) : null,
        });
      else if (action === 'Retire plan')
        await apiClient.post('/subscriptions/plans/' + planId + '/retire');
      else
        await apiClient.post('/subscriptions/licenses', {
          schoolId: school?.id,
          planId,
          revision: school?.license?.revision ?? 0,
          action,
          startDate: start,
          note: form.get('note'),
        });
      dialog.current?.close();
      window.dispatchEvent(new Event('subscriptions-changed'));
      setNotice('Changes saved.');
      reload((n) => n + 1);
    } catch (e) {
      setProblem(getApiErrorMessage(e, 'Unable to confirm the change. Refresh before retrying.'));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap justify-between gap-4 items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Subscriptions</h1>
          <p className="muted mt-1">Manage school licenses, plans and renewal dates.</p>
        </div>
        <div className="flex gap-2">
          <button
            className="field"
            disabled={loading}
            onClick={() => reload((n) => n + 1)}
            aria-label="Refresh subscriptions"
          >
            <RefreshCw size={16} />
          </button>
          <button className="cta" disabled={!data || loading} onClick={() => open('Create plan')}>
            <Plus size={17} />
            Create plan
          </button>
        </div>
      </header>
      {error && (
        <p role="alert" className="p-4 rounded-lg bg-red-50 text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-emerald-700">
          {notice}
        </p>
      )}
      {loading && <p role="status">Loading subscriptions...</p>}
      {data && !loading && (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {['Active', 'Due soon', 'Expired', 'Unassigned'].map((k) => (
              <button
                key={k}
                className={
                  'panel text-left p-5 hover:border-primary ' +
                  (tab === 'Licenses' && filter === k ? 'border-primary' : '')
                }
                onClick={() => {
                  setFilter(k);
                  search('');
                  setTab('Licenses');
                  setParams({});
                }}
              >
                <span className="muted">
                  {k === 'Active'
                    ? 'Active licenses'
                    : k === 'Due soon'
                      ? 'Due within ' + data.reminderDays + ' days'
                      : k}
                </span>
                <span
                  className={
                    'block text-2xl font-bold mt-2 ' +
                    (k === 'Expired' ? 'text-red-700' : k === 'Due soon' ? 'text-amber-700' : '')
                  }
                >
                  {
                    schools.filter((s) => s.state === k || (k === 'Active' && s.state === 'Due soon'))
                      .length
                  }
                </span>
              </button>
            ))}
          </div>
          <div className="flex gap-5 border-b">
            {['Licenses', 'Plans'].map((t) => (
              <button
                key={t}
                className={
                  'pb-3 font-semibold ' +
                  (tab === t ? 'border-b-2 border-primary text-primary' : 'text-slate-500')
                }
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <p className="muted">
            License dates use India time. Changes here do not collect payments or change Campus access,
            modules or student limits.
          </p>
          {tab === 'Plans' ? (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {!plans.length && <p>No plans yet. Create the first plan to assign a license.</p>}
              {plans.map((p) => (
                <article key={p.id} className="panel p-5 space-y-3 break-words">
                  <h2 className="section-title">{p.name}</h2>
                  <p className="text-xl font-semibold">{terms(p)}</p>
                  <p className="muted">{p.seats ? p.seats + ' student seats' : 'Unlimited seats'}</p>
                  {p.retiredAt ? (
                    <span className="text-slate-500">Retired</span>
                  ) : (
                    <button className="text-red-700" onClick={() => open('Retire plan', undefined, p)}>
                      Retire plan
                    </button>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <section className="panel overflow-hidden">
              <div className="flex items-center flex-wrap gap-3 p-4">
                <input
                  className="field"
                  placeholder="Search schools"
                  aria-label="Search schools"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select
                  className="field"
                  aria-label="License status"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">All statuses</option>
                  {states.map((k) => (
                    <option key={k} value={k}>
                      {k === 'Active' ? 'Active including due soon' : k}
                    </option>
                  ))}
                </select>
                {(target || filter || query) && (
                  <button
                    className="text-primary"
                    onClick={() => {
                      search('');
                      setFilter('');
                      setParams({});
                    }}
                  >
                    Show all schools
                  </button>
                )}
                {owner && (
                  <Link className="ml-auto text-primary" to="/operations">
                    Sync registry
                  </Link>
                )}
              </div>
              {!available.length && (
                <p className="px-4 pb-4 text-amber-800">Create a plan to start assigning licenses.</p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      {['School', 'Plan', 'Status', 'Valid through', 'Actions'].map((k) => (
                        <th key={k} className="px-4 py-3">
                          {k}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((s) => {
                      const l = s.license;
                      const assign = ['Expired', 'Cancelled', 'Unassigned'].includes(s.state);
                      const eligible = ['ACTIVE', 'PAUSED'].includes(s.status);
                      return (
                        <tr key={s.id} className="border-t">
                          <td className="p-4">
                            {!owner ? (
                              s.name
                            ) : (
                              <Link className="font-semibold text-primary" to={'/schools/' + s.id}>
                                {s.name}
                              </Link>
                            )}
                            <p className="text-xs text-slate-500">{s.status}</p>
                          </td>
                          <td className="p-4">
                            {l ? (
                              <>
                                {l.plan.name}
                                <p className="text-xs text-slate-500">{terms(l.plan)}</p>
                                {!assign && l.plan.seats !== s.maxStudents && (
                                  <p className="text-xs text-amber-700">Seats differ from Campus cap</p>
                                )}
                              </>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="p-4">
                            <span
                              className={
                                'rounded-md px-2 py-1 whitespace-nowrap ' +
                                (s.state === 'Active'
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : s.state === 'Expired'
                                    ? 'bg-red-50 text-red-800'
                                    : s.state === 'Due soon'
                                      ? 'bg-amber-50 text-amber-800'
                                      : 'bg-slate-100')
                              }
                            >
                              {s.state}
                            </span>
                          </td>
                          <td className="p-4 whitespace-nowrap">
                            {l && s.state !== 'Cancelled' ? date(l.end) : '-'}
                          </td>
                          <td className="p-4">
                            <div className="flex gap-3 text-primary font-medium">
                              {eligible && assign && available.length > 0 && (
                                <button onClick={() => open('Assign', s)}>Assign</button>
                              )}
                              {eligible && !assign && s.state !== 'Scheduled' && (
                                <button onClick={() => open('Renew', s)}>Renew</button>
                              )}
                              {l && <button onClick={() => open('History', s)}>History</button>}
                              {!assign && (
                                <button className="text-red-700" onClick={() => open('Cancel', s)}>
                                  Cancel
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {!rows.length && (
                <p className="p-6 muted">
                  No matching schools. If a school is missing, sync the registry in Operations.
                </p>
              )}
            </section>
          )}
        </>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="subscription-heading"
        className="w-[min(94vw,510px)] rounded-2xl p-6 text-foreground"
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <div className="flex justify-between mb-4">
          <div>
            <h2 id="subscription-heading" className="text-xl font-bold">
              {['Assign', 'Renew', 'Cancel'].includes(action) ? action + ' license' : action}
            </h2>
            <p className="muted">{school?.name}</p>
          </div>
          <button aria-label="Close" disabled={saving} onClick={() => dialog.current?.close()}>
            <X size={19} />
          </button>
        </div>
        {problem && (
          <p role="alert" className="text-red-700 mb-3">
            {problem}
          </p>
        )}
        {action === 'History' ? (
          <div>
            {history?.map((l) => (
              <div key={l.id} className="py-3 border-t break-words">
                <strong>
                  {l.action} &middot; {l.plan.name}
                </strong>
                <p>
                  {date(l.start)} &ndash; {date(l.end)} &middot; {terms(l.plan)}
                </p>
                <p>{l.note}</p>
                <p className="muted">
                  {l.owner} &middot;{' '}
                  {new Date(l.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                </p>
              </div>
            ))}
            {!history && !problem && 'Loading history...'}
          </div>
        ) : (
          <form key={formKey} onSubmit={save} className="space-y-4">
            {action === 'Create plan' ? (
              <>
                <label className="block">
                  Plan name
                  <input name="name" required maxLength={80} className="field block w-full mt-1" />
                </label>
                <label className="block">
                  Term in months
                  <input
                    className="field block w-full mt-1"
                    name="months"
                    type="number"
                    min="1"
                    max="60"
                    defaultValue={12}
                    required
                  />
                </label>
                <label className="block">
                  Price per term (INR)
                  <input
                    className="field block w-full mt-1"
                    name="price"
                    type="number"
                    min="0"
                    max="9999999999.99"
                    step="0.01"
                    required
                  />
                </label>
                <label className="block">
                  Student seats
                  <input
                    className="field block w-full mt-1"
                    placeholder="Unlimited"
                    name="seats"
                    type="number"
                    min="1"
                    max="2147483647"
                  />
                </label>
                <p className="muted">
                  For new prices or terms, create a new plan and retire the old one.
                </p>
              </>
            ) : action === 'Retire plan' ? (
              <p>
                Retire {selected?.name}? Existing schools can renew this plan. New assignments will stop.
              </p>
            ) : (
              <>
                {action === 'Assign' && (
                  <>
                    <label className="block">
                      Plan
                      <select
                        className="field w-full mt-1"
                        required
                        value={planId}
                        onChange={(e) => selectPlan(e.target.value)}
                      >
                        <option value="">Choose plan</option>
                        {available.map((p) => (
                          <option value={p.id} key={p.id}>
                            {p.name} / {terms(p)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      Start date
                      <input
                        className="field w-full mt-1"
                        required
                        type="date"
                        min={today}
                        max="9990-12-31"
                        value={start}
                        onChange={(e) => setStart(e.target.value)}
                      />
                    </label>
                  </>
                )}
                {selected && (
                  <div className="rounded-xl p-4 bg-blue-50 space-y-1">
                    <strong>
                      {selected.name} &middot; {terms(selected)}
                    </strong>
                    <p>
                      Licensed seats {selected.seats ?? 'Unlimited'} &middot; Campus cap{' '}
                      {school?.maxStudents ?? 'Unlimited'}
                    </p>
                    {action === 'Cancel' ? (
                      <p>This ends the license immediately. Campus access stays unchanged.</p>
                    ) : (
                      <>
                        {action === 'Renew' && school?.license && (
                          <p>Current expiry {date(school.license.end)}</p>
                        )}
                        <p>
                          Valid through{' '}
                          {expiry(start, selected, action === 'Renew' ? school?.license : null)}
                        </p>
                      </>
                    )}
                  </div>
                )}
                <label className="block">
                  {action === 'Cancel' ? 'Cancellation reason' : 'Notes'}
                  <textarea
                    name="note"
                    required={action === 'Cancel'}
                    className="field block w-full mt-1"
                    maxLength={500}
                  />
                </label>
              </>
            )}
            <footer className="flex justify-end gap-5">
              <button type="button" disabled={saving} onClick={() => dialog.current?.close()}>
                Back
              </button>
              <button
                disabled={saving}
                className={
                  action === 'Cancel' || action === 'Retire plan'
                    ? 'rounded-lg px-4 py-2 bg-red-600 text-white'
                    : 'cta'
                }
              >
                {saving ? 'Saving...' : action === 'Cancel' ? 'Confirm cancellation' : action}
              </button>
            </footer>
          </form>
        )}
      </dialog>
    </div>
  );
}
