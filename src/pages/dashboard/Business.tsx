import { useState, useEffect, useRef, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Printer, RefreshCw, X } from 'lucide-react';
import { apiClient } from '../../lib/axios';
import { getApiErrorMessage } from '../../lib/errors';
import { useAuth } from '../../context/AuthContext';

type Term = {
  id: string;
  school: string;
  plan: string;
  amount: string;
  fromDate: string;
  through: string;
};
type Invoice = Term & {
  tax: string;
  taxRate: string;
  net: string;
  credited: string;
  corrections: {
    id: string;
    number: number;
    kind: string;
    reason: string;
    paymentId: string | null;
    amount: string;
    createdAt: string;
  }[];
  checkout?: { id: string; externalId?: string; url?: string; state: string };
  number: number;
  issuer: string;
  issued: string;
  due: string;
  state: string;
  remaining: string;
  payments: { id: string; paid: string; method: string; amount: string; reference: string | null }[];
};
type Billing = {
  online: boolean;
  taxRate: string;
  issuer: string;
  defaultDue: string;
  today: string;
  invoices: Invoice[];
  terms: Term[];
};
type Member = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
  role: string;
};
type Config = { taxRate: string; issuer: string; dueDays: number; reminderDays: number };
type Usage = { id: string; name: string; staff: number; recent: number };
type Factor = { enabled: boolean; configured: boolean };
const date = (v: string) =>
  new Date(v).toLocaleDateString('en-IN', { timeZone: 'UTC', dateStyle: 'medium' });
const money = (v: string | number) =>
  Number(v).toLocaleString('en-IN', { currency: 'INR', style: 'currency' });
const serial = (n: number) => 'VY-' + String(n).padStart(6, '0');
const sum = (values: string[]) => values.reduce((a, b) => a + Math.round(Number(b) * 100), 0) / 100;
const headings: Record<string, string> = {
  billing: 'Billing',
  insights: 'Business insights',
  team: 'Team access',
  settings: 'Platform settings',
  security: 'Account security',
};
const url = (page: string) =>
  page === 'security' ? '/security' : '/business/' + (page === 'insights' ? 'billing' : page);

export default function Business({ page }: { page: string }) {
  const { user, logout } = useAuth();
  const [reload, refresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [billing, setBilling] = useState<Billing>();
  const [members, setMembers] = useState<Member[]>([]);
  const [config, setConfig] = useState<Config>();
  const [factor, setFactor] = useState<Factor>();
  const [backup, setBackup] = useState('');
  const [fix, setFix] = useState<{ kind: string; paymentId?: string }>();
  const [secret, setSecret] = useState('');
  const [usage, setUsage] = useState<Usage[]>();
  const [growth, setGrowth] = useState<{ createdAt: string }[]>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<Invoice>();
  const [termId, setTerm] = useState('');
  const [method, setMethod] = useState('Bank transfer');
  const [key, setKey] = useState('');
  const [query, search] = useState('');
  const [status, filter] = useState('');
  const [modal, setModal] = useState('');
  const [problem, setProblem] = useState('');
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setError('');
    const get = (path: string) => apiClient.get(path, { signal: c.signal });
    get(url(page))
      .then(({ data }) => {
        if (c.signal.aborted) return;
        if (page === 'team') setMembers(data);
        else if (page === 'settings') setConfig(data);
        else if (page === 'security') setFactor(data);
        else setBilling(data);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(getApiErrorMessage(e, 'Unable to load this page.'));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    if (page === 'insights') {
      setUsage(undefined);
      setGrowth(undefined);
      get('/platform/adoption')
        .then((r) => {
          if (!c.signal.aborted) setUsage(r.data);
        })
        .catch(() => {});
      get('/platform/schools')
        .then((r) => {
          if (!c.signal.aborted) setGrowth(r.data);
        })
        .catch(() => {});
    }
    return () => c.abort();
  }, [page, reload]);
  function open(kind: string, i?: Invoice) {
    setKey(crypto.randomUUID());
    setFix(undefined);
    setModal(kind);
    select(i);
    setProblem('');
    setNotice('');
    setError('');
    setMethod('Bank transfer');
    setTerm('');
    dialog.current?.showModal();
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    const target = form.dataset.target || '';
    const inDialog = dialog.current?.open;
    setError('');
    setNotice('');
    setProblem('');
    setBusy(true);
    try {
      let payload: object = body;
      if (page === 'settings')
        payload = { ...body, dueDays: Number(body.dueDays), reminderDays: Number(body.reminderDays) };
      if (target === '/invoices') payload = { ...body, taxRate: billing?.taxRate };
      if (target === '/corrections') payload = { ...body, ...fix, id: key, invoiceId: selected?.id };
      if (target === '/links')
        payload = { ...body, invoiceId: selected?.id, linkId: selected?.checkout?.id };
      if (target === '/payments') payload = { ...body, id: key, invoiceId: selected?.id };
      const { data } = await apiClient.post(url(page) + target, payload);
      if (data.backup) setBackup(data.backup);
      if (data.secret) {
        setSecret(data.secret);
        return;
      }
      if (data.reauth) {
        await logout();
        return;
      }
      if (page === 'settings') window.dispatchEvent(new Event('subscriptions-changed'));
      if (inDialog) dialog.current?.close();
      setNotice(
        target === '/invoices'
          ? 'Invoice issued.'
          : target === '/payments'
            ? 'Payment recorded.'
            : 'Changes saved.',
      );
      refresh((n) => n + 1);
    } catch (e) {
      (inDialog ? setProblem : setError)(getApiErrorMessage(e, 'Could not save changes.'));
    } finally {
      setBusy(false);
    }
  }
  const invoices = billing?.invoices || [];
  const terms = billing?.terms || [];
  const term = terms.find((t) => t.id === termId);
  const rows = invoices.filter(
    (i) =>
      (!status || i.state === status) &&
      (i.school + ' ' + serial(i.number)).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const payments = invoices.flatMap((i) =>
    i.payments.filter((p) => !i.corrections.some((c) => c.paymentId === p.id)),
  );
  const tax =
    term && billing
      ? Number(
          (BigInt(Math.round(Number(term.amount) * 100)) *
            BigInt(Math.round(Number(billing.taxRate) * 100)) +
            5000n) /
            10000n,
        ) / 100
      : 0;

  const now = new Date(Date.now() + 330 * 60000);
  const months = Array.from({ length: 6 }, (_, i) => {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
    const prefix = month.toISOString().slice(0, 7);
    return {
      label: month.toLocaleDateString('en-IN', { timeZone: 'UTC', month: 'short', year: 'numeric' }),
      collected: sum(payments.filter((p) => p.paid.startsWith(prefix)).map((p) => p.amount)),
      issued: sum(invoices.filter((r) => r.issued.startsWith(prefix)).map((r) => r.net)),
      schools: growth?.filter((s) =>
        new Date(Date.parse(s.createdAt) + 330 * 60000).toISOString().startsWith(prefix),
      ).length,
    };
  });
  const roles = ['finance', 'sales', 'support'];
  const submitButton = (text: string) => (
    <button disabled={busy} className="cta">
      {busy ? 'Saving...' : text}
    </button>
  );
  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{headings[page]}</h1>
        <div className="flex gap-2">
          <button
            aria-label="Reload"
            className="field"
            disabled={busy || loading}
            onClick={() => refresh((n) => n + 1)}
          >
            <RefreshCw size={16} />
          </button>
          {page === 'billing' && (
            <button
              className="cta"
              disabled={!terms.length || loading}
              onClick={() => open('Issue invoice')}
            >
              Issue invoice
            </button>
          )}
          {page === 'team' && (
            <button className="cta" onClick={() => open('Add team member')}>
              Add team member
            </button>
          )}
        </div>
      </header>
      {loading && <p role="status">Loading...</p>}
      {error && (
        <p className="bg-red-50 text-red-800 p-4 rounded-xl" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="text-emerald-700" role="status">
          {notice}
        </p>
      )}
      {billing && (
        <>
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[
              ['Net invoiced', sum(invoices.map((i) => i.net))],
              ['Collected', sum(payments.map((p) => p.amount))],
              ['Outstanding', sum(invoices.map((i) => i.remaining))],
              ['Overdue', sum(invoices.filter((i) => i.state === 'Overdue').map((i) => i.remaining))],
            ].map(([k, v]) => (
              <div className="panel p-5" key={k}>
                <p className="muted">{k}</p>
                <p className="font-semibold mt-2 text-xl">{money(v)}</p>
              </div>
            ))}
          </div>
          {page === 'billing' ? (
            <>
              <p className="muted">
                {terms.length} unbilled paid-plan terms. Invoices are issued manually. Only record
                payments already received.
              </p>
              <section className="panel overflow-hidden">
                <div className="flex flex-wrap gap-3 p-4">
                  <input
                    className="field"
                    aria-label="Find invoice"
                    placeholder="School or invoice number"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  <select
                    className="field"
                    aria-label="Invoice status"
                    value={status}
                    onChange={(e) => filter(e.target.value)}
                  >
                    <option value="">All statuses</option>
                    {['Paid', 'Partial', 'Unpaid', 'Overdue', 'Credited', 'Void'].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full whitespace-nowrap">
                    <thead>
                      <tr>
                        {['Invoice', 'School', 'Due date', 'Amount', 'Balance', 'Status', 'Actions'].map(
                          (k) => (
                            <th className="p-4" key={k}>
                              {k}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((i) => (
                        <tr key={i.id} className="border-t">
                          <td className="p-4">
                            <button
                              className="text-primary font-medium"
                              onClick={() => open('Invoice', i)}
                            >
                              {serial(i.number)}
                            </button>
                          </td>
                          <td className="p-4">{i.school}</td>
                          <td className="p-4">{date(i.due)}</td>
                          <td className="p-4">{money(i.amount)}</td>
                          <td className="p-4">{money(i.remaining)}</td>
                          <td
                            className={
                              'p-4 ' +
                              (i.state === 'Paid'
                                ? 'text-emerald-700'
                                : i.state === 'Overdue'
                                  ? 'text-red-700'
                                  : 'text-amber-700')
                            }
                          >
                            {i.state}
                          </td>
                          <td className="p-4">
                            <button className="text-primary" onClick={() => open('Invoice', i)}>
                              View
                            </button>
                            {Number(i.remaining) > 0 && !i.checkout && (
                              <button
                                className="text-primary ml-4"
                                onClick={() => open('Record payment', i)}
                              >
                                Record payment
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!rows.length && <p className="p-6 text-center muted">No matching invoices.</p>}
              </section>
            </>
          ) : (
            <>
              <section className="panel p-5 overflow-auto">
                <h2 className="section-title mb-4">Six-month growth and collections</h2>
                <table className="w-full whitespace-nowrap">
                  <thead>
                    <tr>
                      {['Month', 'Schools added', 'Net invoiced', 'Collected'].map((x) => (
                        <th key={x} className="p-3">
                          {x}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {months.map((m) => (
                      <tr key={m.label} className="border-t">
                        <td className="p-3">{m.label}</td>
                        <td className="p-3">{m.schools ?? 'Unavailable'}</td>
                        <td className="p-3">{money(m.issued)}</td>
                        <td className="p-3">{money(m.collected)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              <section className="panel p-5">
                <h2 className="section-title">Staff adoption</h2>
                <p className="muted mb-4">
                  Active staff who signed in during the last 30 days. A login counts for each school
                  where that person holds a current role.
                </p>
                {!usage
                  ? 'Activity data unavailable.'
                  : !usage.length
                    ? 'No active schools.'
                    : usage.map((s) => (
                        <div key={s.id} className="border-t py-4 flex items-center gap-3">
                          <Link className="flex-1 text-primary" to={'/schools/' + s.id}>
                            {s.name}
                          </Link>
                          <progress
                            className="w-1/3 accent-primary"
                            value={s.recent}
                            max={s.staff || 1}
                          />
                          <span>
                            {s.recent} of {s.staff}
                          </span>
                        </div>
                      ))}
              </section>
            </>
          )}
        </>
      )}
      {page === 'team' && (
        <>
          <p className="muted">
            Finance manages invoices and payments. Sales manages subscriptions. Support handles tickets
            through the inviting owner's Campus access.
          </p>
          {members.map((m) => (
            <form
              onSubmit={submit}
              key={m.id + m.role + m.status}
              data-target={'/' + m.id}
              className="panel p-5 flex items-center gap-3 flex-wrap"
            >
              <div className="flex-1 break-all">
                <strong>
                  {m.firstName} {m.lastName}
                </strong>
                <p>{m.email}</p>
              </div>
              <select className="field" name="role" aria-label="Role" defaultValue={m.role}>
                {roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <select
                className="field"
                name="status"
                aria-label="Account status"
                defaultValue={m.status}
              >
                <option>active</option>
                <option>disabled</option>
              </select>
              {submitButton('Save')}
            </form>
          ))}
          {!members.length && !loading && !error && (
            <p className="panel p-6">No delegated accounts yet.</p>
          )}
        </>
      )}
      {config && (
        <form className="panel max-w-xl p-6 space-y-4" onSubmit={submit}>
          <label className="block">
            Invoice issuer
            <input
              className="field block w-full mt-2"
              name="issuer"
              maxLength={100}
              defaultValue={config.issuer}
              required
            />
          </label>
          <label className="block">
            Default payment period in days
            <input
              className="field block w-full mt-2"
              type="number"
              min={0}
              max={365}
              name="dueDays"
              defaultValue={config.dueDays}
              required
            />
          </label>
          <label className="block">
            Show renewal reminders this many days before expiry
            <input
              className="field block w-full mt-2"
              type="number"
              name="reminderDays"
              min={1}
              max={365}
              defaultValue={config.reminderDays}
              required
            />
          </label>
          <label className="block">
            Tax added to plan price (%)
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              name="taxRate"
              required
              className="field block mt-2 w-full"
              defaultValue={config.taxRate}
            />
          </label>
          <p className="muted">Issued invoices retain the original issuer and dates.</p>
          {submitButton('Save settings')}
        </form>
      )}
      {factor && (
        <>
          <form className="panel max-w-xl p-6 space-y-4" onSubmit={submit}>
            <h2 className="section-title">Two-factor authentication</h2>
            <p>{factor.enabled ? 'Enabled' : 'Off'}</p>
            {!factor.configured ? (
              <p>Set PORTAL_MFA_KEY on the admin server to enable authenticator setup.</p>
            ) : (
              <>
                <input
                  type="hidden"
                  name="action"
                  value={factor.enabled ? 'disable' : secret ? 'enable' : 'setup'}
                />
                <label className="block">
                  Current password
                  <input
                    name="password"
                    className="field block w-full mt-2"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                {secret && (
                  <div className="bg-blue-50 p-4 rounded-xl">
                    <p>
                      Add a time-based account for {user?.email} in your authenticator app. Enter this
                      private key and keep a secure backup.
                    </p>
                    <code className="block mt-2 break-all">{secret}</code>
                    <p className="mt-4 font-semibold">Single-use recovery code</p>
                    <code className="block break-all select-all">{backup}</code>
                    <p>
                      Store this separately. Using it with your password disables the lost authenticator
                      and signs out all sessions.
                    </p>
                    <label className="block mt-3">
                      <input type="checkbox" required /> I saved the recovery code
                    </label>
                  </div>
                )}
                {(secret || factor.enabled) && (
                  <label className="block">
                    Six-digit code
                    <input
                      className="field block w-full mt-2"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      name="code"
                      required
                    />
                  </label>
                )}
                {submitButton(
                  factor.enabled
                    ? 'Disable and sign out'
                    : secret
                      ? 'Enable and sign out'
                      : 'Set up authenticator',
                )}
              </>
            )}
          </form>
          {user?.role !== 'platform_owner' && (
            <form className="panel p-6 max-w-xl space-y-4" onSubmit={submit}>
              <h2 className="section-title">Change password</h2>
              <input name="action" type="hidden" value="password" />
              <label className="block">
                Current password
                <input className="field block w-full" name="password" type="password" required />
              </label>
              <label className="block">
                New password
                <input
                  className="field block w-full"
                  name="newPassword"
                  type="password"
                  minLength={14}
                  required
                />
              </label>
              {submitButton('Change and sign out')}
            </form>
          )}
        </>
      )}
      <dialog
        ref={dialog}
        aria-label={modal}
        className="business-dialog w-[min(94vw,580px)] rounded-2xl p-6 text-foreground"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="flex justify-between mb-5">
          <h2 className="text-xl font-bold">{modal}</h2>
          <button
            disabled={busy}
            className="print:hidden"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </div>
        {problem && (
          <p role="alert" className="text-red-700 mb-4">
            {problem}
          </p>
        )}
        {modal === 'Add team member' && (
          <form key={key} onSubmit={submit} className="space-y-4">
            {['firstName', 'lastName', 'email', 'password'].map((k, i) => (
              <label className="block" key={k}>
                {['First name', 'Last name', 'Email', 'Initial password (14+ characters)'][i]}
                <input
                  required
                  className="field w-full block mt-1"
                  name={k}
                  type={i === 3 ? 'password' : i === 2 ? 'email' : 'text'}
                  autoComplete={i === 3 ? 'new-password' : 'off'}
                  minLength={i === 3 ? 14 : 1}
                />
              </label>
            ))}
            <label className="block">
              Role
              <select name="role" className="field block mt-1">
                {roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            {submitButton('Create account')}
          </form>
        )}
        {modal === 'Issue invoice' && billing && (
          <form className="space-y-5" key={key} onSubmit={submit} data-target="/invoices">
            <label className="block">
              License term
              <select
                name="revisionId"
                required
                className="field w-full mt-2"
                value={termId}
                onChange={(e) => setTerm(e.target.value)}
              >
                <option value="">Choose a term</option>
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.school} / {t.plan} / {date(t.fromDate)}
                  </option>
                ))}
              </select>
            </label>
            {term && (
              <div className="bg-blue-50 rounded-xl p-4">
                <p>
                  {billing.issuer} &rarr; {term.school}
                </p>
                <p>
                  {date(term.fromDate)} &ndash; {date(term.through)}
                </p>
                <p>
                  Plan {money(term.amount)} &middot; Tax ({billing.taxRate}%) {money(tax)}
                </p>
                <strong>Total {money(Number(term.amount) + tax)}</strong>
              </div>
            )}
            <label className="block">
              Due date
              <input
                required
                className="field w-full mt-2"
                type="date"
                name="due"
                defaultValue={billing.defaultDue.slice(0, 10)}
                min={billing.today.slice(0, 10)}
              />
            </label>
            <p className="muted">This creates a permanent invoice. It does not send it to the school.</p>
            {submitButton('Confirm invoice')}
          </form>
        )}
        {selected && billing && (
          <div className="space-y-4">
            <div className="border-b pb-4">
              <strong>
                {selected.issuer} &middot; {serial(selected.number)}
              </strong>
              <p>Bill to {selected.school}</p>
              <p>
                Issued {date(selected.issued)} &middot; Due {date(selected.due)}
              </p>
            </div>
            <p>
              {selected.plan} &middot; {date(selected.fromDate)} &ndash; {date(selected.through)}
            </p>
            <div className="flex justify-between font-semibold">
              <span>Total {money(selected.amount)}</span>
              <span>Balance {money(selected.remaining)}</span>
            </div>
            <p className="muted">
              Base {money(Number(selected.amount) - Number(selected.tax))} &middot; Tax (
              {selected.taxRate}%) {money(selected.tax)} &middot; Credits / voids{' '}
              {money(selected.credited)}
            </p>
            {modal === 'Invoice' ? (
              <>
                {selected.payments.map((p) => {
                  const reversed = selected.corrections.some((c) => c.paymentId === p.id);
                  return (
                    <div key={p.id} className="border-t pt-2 break-words">
                      {date(p.paid)} &middot; {p.method} {p.reference} &middot; {money(p.amount)}
                      {reversed
                        ? ' (reversed)'
                        : !selected.checkout &&
                          p.method !== 'Razorpay' && (
                            <button
                              className="text-red-700 ml-2 print:hidden"
                              onClick={() => setFix({ kind: 'Reversal', paymentId: p.id })}
                            >
                              Reverse payment
                            </button>
                          )}
                    </div>
                  );
                })}
                {selected.corrections.map((c) => (
                  <div key={c.id} className="border-t pt-2 break-words">
                    <strong>
                      {c.kind === 'Credit' ? 'Credit note' : c.kind} #{c.number} &middot;{' '}
                      {money(c.amount)}
                    </strong>
                    <p>
                      {new Date(c.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                      &middot; {c.reason}
                    </p>
                  </div>
                ))}
                {fix ? (
                  <form
                    onSubmit={submit}
                    data-target="/corrections"
                    className="space-y-3 border-t pt-4 print:hidden"
                  >
                    <strong>
                      {fix.kind === 'Void'
                        ? 'Void invoice'
                        : fix.kind === 'Credit'
                          ? 'Issue credit note'
                          : 'Reverse recorded payment'}
                    </strong>
                    {fix.kind === 'Credit' && (
                      <label className="block">
                        Credit including tax (INR)
                        <input
                          className="field w-full"
                          type="number"
                          required
                          min="0.01"
                          max={selected.remaining}
                          step="0.01"
                          name="amount"
                        />
                      </label>
                    )}
                    <label className="block">
                      Reason
                      <textarea required maxLength={500} className="field w-full" name="reason" />
                    </label>
                    <p className="muted">
                      This updates the ledger only. No money will be transferred.{' '}
                      {fix.kind === 'Void' ? 'This term cannot be invoiced again.' : ''}
                    </p>
                    <div className="flex justify-end gap-4">
                      <button type="button" disabled={busy} onClick={() => setFix(undefined)}>
                        Back
                      </button>
                      {submitButton('Confirm ' + fix.kind.toLowerCase())}
                    </div>
                  </form>
                ) : (
                  <div className="print:hidden space-y-3">
                    {!selected.checkout && Number(selected.remaining) > 0 && (
                      <div className="flex gap-4">
                        <button className="text-primary" onClick={() => setFix({ kind: 'Credit' })}>
                          Issue credit note
                        </button>
                        {Number(selected.amount) === Number(selected.remaining) && (
                          <button className="text-red-700" onClick={() => setFix({ kind: 'Void' })}>
                            Void invoice
                          </button>
                        )}
                      </div>
                    )}
                    {selected.checkout && (
                      <div className="rounded-lg p-3 bg-blue-50 break-all">
                        Payment link &middot; {selected.checkout.state}
                        <p>Reference {selected.checkout.id}</p>
                        {selected.checkout.url && (
                          <a
                            className="text-primary underline"
                            href={selected.checkout.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {selected.checkout.url}
                          </a>
                        )}
                      </div>
                    )}
                    {billing.online && Number(selected.remaining) >= 1 && (
                      <form data-target="/links" onSubmit={submit}>
                        {selected.checkout && !selected.checkout.externalId && (
                          <label>
                            Razorpay link ID
                            <input name="externalId" required className="field w-full" />
                          </label>
                        )}
                        {submitButton(
                          selected.checkout ? 'Refresh payment status' : 'Create Razorpay payment link',
                        )}
                      </form>
                    )}
                  </div>
                )}
                <button className="cta print:hidden" onClick={() => window.print()}>
                  <Printer size={16} />
                  Print / Save PDF
                </button>
              </>
            ) : (
              <form key={key} className="space-y-4" onSubmit={submit} data-target="/payments">
                <label className="block">
                  Amount (INR)
                  <input
                    type="number"
                    className="field w-full mt-1"
                    name="amount"
                    defaultValue={selected.remaining}
                    required
                    min="0.01"
                    max={selected.remaining}
                    step="0.01"
                  />
                </label>
                <label className="block">
                  Received on
                  <input
                    type="date"
                    className="field w-full mt-1"
                    name="paid"
                    required
                    min={selected.issued.slice(0, 10)}
                    max={billing.today.slice(0, 10)}
                    defaultValue={billing.today.slice(0, 10)}
                  />
                </label>
                <label className="block">
                  Method
                  <select
                    className="field w-full mt-1"
                    name="method"
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                  >
                    {['Bank transfer', 'UPI', 'Card', 'Cheque', 'Cash'].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  Payment reference
                  <input
                    className="field w-full mt-1"
                    name="reference"
                    required={method !== 'Cash'}
                    maxLength={100}
                  />
                </label>
                <p className="muted">
                  Record cleared payments only. Never enter card numbers or security codes.
                </p>
                {submitButton('Confirm payment')}
              </form>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
