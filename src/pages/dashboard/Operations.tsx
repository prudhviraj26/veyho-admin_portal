import { useState, useEffect } from 'react';
import { RefreshCw, Database } from 'lucide-react';
import { apiClient } from '../../lib/axios';
import { getApiErrorMessage } from '../../lib/errors';

type RecordRow = {
  id: string;
  owner: string;
  path: string;
  method: string;
  createdAt: string;
  status: number | null;
};
type Overview = {
  actions: RecordRow[];
  total: number;
  registry: {
    schools: number;
    lastSuccess: number | null;
    lastFailure: number | null;
    refreshing: boolean;
    retryAt: number | null;
  };
};
const time = (value: number | string | null) =>
  value ? new Date(value).toLocaleString('en-IN') : 'No record';
const areas = [
  ['schools', 'Schools'],
  ['support-access', 'Support access'],
  ['support-tickets', 'Support tickets'],
  ['notifications', 'Notifications'],
];

export function Operations() {
  const [data, setData] = useState<Overview>();
  const [error, setError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [busy, setBusy] = useState(false);
  const [area, setArea] = useState('');
  const [result, setResult] = useState('');
  const [page, setPage] = useState(1);
  const [revision, reload] = useState(0);
  const [delivery, setDelivery] = useState<{
    enabled: boolean;
    notices: { revisionId: string; school?: string; status: string; createdAt: string }[];
  } | null>();
  useEffect(() => {
    const controller = new AbortController();
    apiClient
      .get('/operations/notices', { signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted) setDelivery(r.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDelivery(null);
      });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    const load = async () => {
      try {
        const response = await apiClient.get<Overview>('/operations', {
          params: { area, result, page },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setData(response.data);
        setError('');
        const state = response.data.registry;
        if (state.refreshing || state.retryAt)
          timer = window.setTimeout(load, state.refreshing ? 3000 : 10000);
      } catch (e) {
        if (!controller.signal.aborted) setError(getApiErrorMessage(e, 'Operations unavailable.'));
      }
    };
    setData(undefined);
    setError('');
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [area, result, page, revision]);
  async function sync() {
    setBusy(true);
    setSyncError('');
    try {
      await apiClient.post('/operations/sync');
    } catch (e) {
      setSyncError(getApiErrorMessage(e, 'Could not start a sync.'));
    } finally {
      setBusy(false);
      reload((n) => n + 1);
    }
  }
  const state = data?.registry;
  const failed = state?.lastFailure && state.lastFailure > (state.lastSuccess || 0);
  const pages = Math.max(1, Math.ceil((data?.total || 0) / 20));
  return (
    <div className="space-y-6">
      <header className="flex justify-between gap-3 items-center">
        <h1 className="font-bold text-2xl tracking-tight">Operations</h1>
        <button onClick={() => reload((n) => n + 1)} className="field inline-flex items-center gap-2">
          <RefreshCw size={16} />
          Refresh
        </button>
      </header>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <section className="panel p-5 space-y-4">
        <div className="flex justify-between gap-3 flex-wrap items-center">
          <h2 className="section-title flex gap-2 items-center">
            <Database size={18} className="text-primary" />
            School registry
          </h2>
          <button disabled={busy || !state || state.refreshing} className="cta" onClick={sync}>
            {busy || state?.refreshing ? 'Syncing...' : 'Sync now'}
          </button>
        </div>
        <p className="muted">
          Sync copies school details, module settings and status history from Campus into the admin
          database. Times reflect this server instance since startup.
        </p>
        {syncError && (
          <p role="alert" className="text-red-700">
            {syncError}
          </p>
        )}
        {state && (
          <dl className="grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="muted">Schools in registry</dt>
              <dd className="font-semibold mt-1">{state.schools}</dd>
            </div>
            <div>
              <dt className="muted">Last successful sync</dt>
              <dd className="font-semibold mt-1">{time(state.lastSuccess)}</dd>
            </div>
            <div>
              <dt className="muted">Sync status</dt>
              <dd className={failed ? 'text-amber-800 mt-1' : 'mt-1 font-semibold'}>
                {state.refreshing
                  ? 'Syncing'
                  : state.retryAt
                    ? 'Retry scheduled for ' + time(state.retryAt)
                    : failed
                      ? 'Failed at ' + time(state.lastFailure)
                      : state.lastSuccess
                        ? 'Completed'
                        : 'No sync recorded'}
              </dd>
            </div>
          </dl>
        )}
      </section>
      <details className="panel p-5">
        <summary className="cursor-pointer font-semibold">
          Campus renewal notices &middot;{' '}
          {delivery === undefined
            ? 'Loading'
            : delivery === null
              ? 'Unavailable'
              : delivery.enabled
                ? 'Enabled'
                : 'Off'}
        </summary>
        <p className="muted my-3">
          The last 30 delivery attempts to school administrators. Check unconfirmed deliveries in
          Notifications before sending another notice.
        </p>
        {delivery?.notices.map((n) => (
          <div key={n.revisionId} className="flex flex-wrap gap-4 py-3 border-t">
            <span className="mr-auto">{n.school || n.revisionId}</span>
            <span>{time(n.createdAt)}</span>
            <strong>{n.status}</strong>
          </div>
        ))}
        {delivery && !delivery.notices.length && <p>No automated notices yet.</p>}
      </details>
      <section className="panel overflow-hidden">
        <div className="p-5 space-y-3">
          <h2 className="section-title">Admin activity</h2>
          <p className="muted">
            Changes sent to Campus. An unconfirmed request may still be processing. Check the affected
            record before repeating an action.
          </p>
          <div className="flex flex-wrap gap-3">
            <select
              aria-label="Area"
              className="field"
              value={area}
              onChange={(e) => {
                setArea(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All areas</option>
              {areas.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label="Outcome"
              className="field"
              value={result}
              onChange={(e) => {
                setResult(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All outcomes</option>
              <option value="success">Successful</option>
              <option value="failed">Failed</option>
              <option value="unknown">Unconfirmed</option>
            </select>
          </div>
        </div>
        {!data ? (
          <p className="p-5">{error ? 'History unavailable' : 'Loading history...'}</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    {['Time', 'Administrator', 'Request', 'Outcome'].map((h) => (
                      <th key={h} className="px-5 py-3">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.actions.map((row) => (
                    <tr key={row.id} className="border-t">
                      <td className="p-4 whitespace-nowrap">{time(row.createdAt)}</td>
                      <td className="p-4">{row.owner}</td>
                      <td className="p-4">
                        <details>
                          <summary className="cursor-pointer font-medium">
                            {row.path === '/schools'
                              ? 'Register school'
                              : row.path.startsWith('/support-tickets/')
                                ? 'Update ticket'
                                : row.path.includes('/modules/')
                                  ? 'Update module'
                                  : row.path.startsWith('/support-access/revoke/')
                                    ? 'Revoke access'
                                    : row.path.split('/').filter(Boolean).pop()?.replaceAll('-', ' ')}
                          </summary>
                          <p className="text-xs break-all mt-2">
                            {row.method} {row.path}
                          </p>
                          <p className="text-xs">Reference {row.id}</p>
                        </details>
                      </td>
                      <td className="p-4">
                        <span
                          className={
                            row.status === null
                              ? 'text-amber-800'
                              : row.status >= 300
                                ? 'text-red-700'
                                : 'text-emerald-700'
                          }
                        >
                          {row.status === null
                            ? 'Unconfirmed'
                            : row.status >= 300
                              ? 'Failed (' + row.status + ')'
                              : 'Successful'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.actions.length && <p className="p-5 muted">No matching actions.</p>}
            <footer className="p-4 border-t flex gap-3 flex-wrap">
              <span className="mr-auto">{data.total} actions</span>
              <button
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="disabled:opacity-50"
              >
                Previous
              </button>
              {page} / {pages}
              <button
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
                className="disabled:opacity-50"
              >
                Next
              </button>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
