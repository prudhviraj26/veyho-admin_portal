import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Bell,
  Send,
  Search,
  Check,
  AlertTriangle,
  Info,
  ShieldAlert,
  Loader2,
  Pin,
  Clock,
  Eye,
  XCircle,
  ExternalLink,
} from 'lucide-react';
import { apiClient } from '../../lib/axios';
import { getApiErrorMessage } from '../../lib/errors';

type Priority = 'INFO' | 'WARNING' | 'CRITICAL';

interface SchoolOption {
  id: string;
  name: string;
  shortName: string | null;
  status: string;
}

interface NotificationRecord {
  id: string;
  title: string;
  message: string;
  priority: Priority;
  isPinnedBanner: boolean;
  actionLabel: string | null;
  actionUrl: string | null;
  expiresAt: string | null;
  createdAt: string;
  createdBy: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
  targets: Array<{
    schoolId: string;
    schoolName: string | null;
    shortName: string | null;
  }>;
  readCount: number;
}

const PRIORITY_STYLES: Record<Priority, { label: string; badge: string; icon: React.ReactNode }> = {
  INFO: {
    label: 'Info',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: <Info className="w-3.5 h-3.5 text-blue-700" />,
  },
  WARNING: {
    label: 'Warning',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />,
  },
  CRITICAL: {
    label: 'Critical',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: <ShieldAlert className="w-3.5 h-3.5 text-rose-700" />,
  },
};

export const PlatformNotifications: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialSchoolId = searchParams.get('schoolId');

  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [expiringId, setExpiringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [schoolSearch, setSchoolSearch] = useState('');
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<string[]>(
    initialSchoolId ? [initialSchoolId] : [],
  );
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<Priority>('INFO');
  const [isPinnedBanner, setIsPinnedBanner] = useState(false);
  const [actionLabel, setActionLabel] = useState('');
  const [actionUrl, setActionUrl] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const fetchData = async () => {
    setLoading(true);
    try {
      const [schoolsRes, notifRes] = await Promise.all([
        apiClient.get('/platform/schools'),
        apiClient.get('/platform/notifications'),
      ]);
      setSchools(
        Array.isArray(schoolsRes.data)
          ? schoolsRes.data.filter((s: SchoolOption) => s.status !== 'PURGED')
          : [],
      );
      setNotifications(Array.isArray(notifRes.data) ? notifRes.data : []);
    } catch {
      setError('Failed to load schools or notification history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loadInitial = async () => {
      try {
        const [schoolsRes, notifRes] = await Promise.all([
          apiClient.get('/platform/schools'),
          apiClient.get('/platform/notifications'),
        ]);
        if (cancelled) return;
        setSchools(
          Array.isArray(schoolsRes.data)
            ? schoolsRes.data.filter((s: SchoolOption) => s.status !== 'PURGED')
            : [],
        );
        setNotifications(Array.isArray(notifRes.data) ? notifRes.data : []);
      } catch {
        if (!cancelled) {
          setError('Failed to load schools or notification history.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter(
      (s) => s.name.toLowerCase().includes(q) || (s.shortName && s.shortName.toLowerCase().includes(q)),
    );
  }, [schools, schoolSearch]);

  const activeSchools = useMemo(() => schools.filter((s) => s.status === 'ACTIVE'), [schools]);

  const toggleSchool = (id: string) => {
    setSelectedSchoolIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectAllActive = () => {
    setSelectedSchoolIds(activeSchools.map((s) => s.id));
  };

  const preview = React.useRef<HTMLDialogElement>(null);
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (selectedSchoolIds.length === 0) {
      setError('Select at least one target school.');
      return;
    }
    if (!title.trim() || !message.trim()) {
      setError('Both title and message are required.');
      return;
    }

    preview.current?.showModal();
  };
  const sendNotification = async () => {
    preview.current?.close();
    setSubmitting(true);
    try {
      await apiClient.post('/platform/notifications', {
        title: title.trim(),
        message: message.trim(),
        priority,
        schoolIds: selectedSchoolIds,
        isPinnedBanner,
        actionLabel: actionLabel.trim() || undefined,
        actionUrl: actionUrl.trim() || undefined,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
      });

      setSuccessMsg(
        `Notification dispatched to ${selectedSchoolIds.length} school(s) (school_admin users).`,
      );
      setTitle('');
      setMessage('');
      setPriority('INFO');
      setIsPinnedBanner(false);
      setActionLabel('');
      setActionUrl('');
      setExpiresAt('');
      await fetchData();
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Failed to send notification.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleExpire = async (id: string) => {
    setExpiringId(id);
    try {
      await apiClient.post(`/platform/notifications/${id}/expire`);
      await fetchData();
    } catch {
      setError('Failed to expire notification.');
    } finally {
      setExpiringId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
          <Bell className="w-6 h-6 text-blue-700" />
          School Notifications
        </h2>
        <p className="text-slate-600 text-sm mt-1">
          Send targeted platform updates and critical notices directly to{' '}
          <code className="text-slate-700">school_admin</code> users in selected schools.
        </p>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-rose-700 hover:text-slate-900 ml-4">
            Dismiss
          </button>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-xl text-xs flex items-center justify-between">
          <span>{successMsg}</span>
          <button
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-700 hover:text-slate-900 ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Compose Notification Form */}
        <dialog
          ref={preview}
          className="rounded-xl w-[min(94vw,520px)] p-6 text-foreground space-y-4 break-words"
        >
          <h2 className="section-title">Review notification</h2>
          <p>
            {priority} &middot; Administrators at {selectedSchoolIds.length} schools
          </p>
          <p className="max-h-28 overflow-auto muted">
            {schools
              .filter((s) => selectedSchoolIds.includes(s.id))
              .map((s) => s.name)
              .join(', ')}
          </p>
          <div className="p-4 rounded-xl bg-slate-50">
            <strong>{title}</strong>
            <p className="whitespace-pre-wrap">{message}</p>
            <p>
              {actionLabel} {actionUrl}
            </p>
          </div>
          {isPinnedBanner && <p>Pinned banner</p>}
          {expiresAt && <p>Expires {new Date(expiresAt).toLocaleString()}</p>}
          <div className="flex justify-end gap-4">
            <button onClick={() => preview.current?.close()}>Edit</button>
            <button disabled={submitting} className="cta" onClick={sendNotification}>
              Send notification
            </button>
          </div>
        </dialog>
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-2xl p-6 space-y-5 self-start"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
              Compose Update
            </h3>
            <span className="text-xs tabular-nums text-slate-600">Audience: school_admin only</span>
          </div>

          {/* Target Schools Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Target School(s) ({selectedSchoolIds.length} selected)
              </label>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={selectAllActive}
                  className="text-blue-700 hover:text-blue-700 font-medium"
                >
                  Select All Active ({activeSchools.length})
                </button>
                <span className="text-slate-600">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedSchoolIds([])}
                  className="text-slate-600 hover:text-slate-700"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={schoolSearch}
                onChange={(e) => setSchoolSearch(e.target.value)}
                placeholder="Search schools..."
                className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-2 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="max-h-44 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
              {loading ? (
                <div className="p-4 text-center text-xs text-slate-600">Loading schools...</div>
              ) : filteredSchools.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-600">No matching schools found.</div>
              ) : (
                filteredSchools.map((s) => {
                  const checked = selectedSchoolIds.includes(s.id);
                  return (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => toggleSchool(s.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                        checked ? 'bg-blue-50 text-slate-900' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-blue-600 border-blue-500 text-white'
                              : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className="truncate font-medium">{s.name}</span>
                      </div>
                      <span
                        className={`text-xs tabular-nums px-1.5 py-0.5 rounded shrink-0 ml-2 ${
                          s.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {s.status}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Priority */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">Priority</label>
            <div className="grid grid-cols-3 gap-2">
              {(['INFO', 'WARNING', 'CRITICAL'] as Priority[]).map((p) => {
                const active = priority === p;
                return (
                  <button
                    type="button"
                    key={p}
                    onClick={() => setPriority(p)}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-medium transition-all ${
                      active
                        ? PRIORITY_STYLES[p].badge
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-700'
                    }`}
                  >
                    {PRIORITY_STYLES[p].icon}
                    {PRIORITY_STYLES[p].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">Title</label>
            <input
              type="text"
              maxLength={200}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Scheduled Maintenance Window on Sunday"
              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Message */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">Message</label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write the update details for the school administrators..."
              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 resize-y"
            />
          </div>

          {/* Pinned Banner Toggle */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={isPinnedBanner}
              onChange={(e) => setIsPinnedBanner(e.target.checked)}
              className="mt-0.5 rounded border-slate-200 bg-slate-50 text-blue-700 focus:ring-blue-500"
            />
            <div className="text-xs">
              <div className="font-medium text-slate-700 flex items-center gap-1.5">
                <Pin className="w-3.5 h-3.5 text-amber-700" />
                Pin as dismissible top banner
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Displays prominently at the top of the School Web App header until dismissed by each
                admin.
              </p>
            </div>
          </label>

          {/* Optional Action Link + Expiry */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Action Label (optional)</label>
              <input
                type="text"
                maxLength={80}
                value={actionLabel}
                onChange={(e) => setActionLabel(e.target.value)}
                placeholder="e.g., View Settings"
                className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Action URL (optional)</label>
              <input
                type="text"
                maxLength={500}
                value={actionUrl}
                onChange={(e) => setActionUrl(e.target.value)}
                placeholder="/settings/general or https://..."
                className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600">Expires At (optional)</label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors shadow-lg shadow-sky-600/10"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Sending Update...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Review notification
              </>
            )}
          </button>
        </form>

        {/* Sent Notifications History */}
        <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
              Sent History
            </h3>
            <span className="text-xs text-slate-600 tabular-nums">{notifications.length} record(s)</span>
          </div>

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-600">Loading history...</div>
          ) : notifications.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-600 border border-dashed border-slate-200 rounded-xl">
              No notifications sent yet. Use the form on the left to message a school.
            </div>
          ) : (
            <div className="space-y-3">
              {notifications.map((n) => {
                const isExpired = !!n.expiresAt && new Date(n.expiresAt) <= new Date();
                const style = PRIORITY_STYLES[n.priority] || PRIORITY_STYLES.INFO;

                return (
                  <div
                    key={n.id}
                    className={`p-4 rounded-xl border transition-colors ${
                      isExpired ? 'bg-white border-slate-200 opacity-60' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${style.badge}`}
                          >
                            {style.icon}
                            {style.label}
                          </span>
                          {n.isPinnedBanner && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-amber-700 border border-slate-200">
                              <Pin className="w-2.5 h-2.5" />
                              Pinned Banner
                            </span>
                          )}
                          {isExpired && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs tabular-nums bg-white text-slate-600 border border-slate-200">
                              EXPIRED
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm font-semibold text-slate-900">{n.title}</h4>
                      </div>

                      {!isExpired && (
                        <button
                          type="button"
                          onClick={() => handleExpire(n.id)}
                          disabled={expiringId === n.id}
                          className="text-xs text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 px-2.5 py-1 rounded-lg flex items-center gap-1 shrink-0 transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {expiringId === n.id ? 'Expiring...' : 'Expire'}
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 mt-2 whitespace-pre-wrap leading-relaxed">
                      {n.message}
                    </p>

                    {n.actionUrl && (
                      <div className="mt-2 inline-flex items-center gap-1 text-xs text-blue-700">
                        <ExternalLink className="w-3 h-3" />
                        <span>{n.actionLabel || 'Link'}:</span>
                        <code className="text-blue-700">{n.actionUrl}</code>
                      </div>
                    )}

                    {/* Target schools chips */}
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {n.targets.map((t) => (
                        <span
                          key={t.schoolId}
                          className="text-xs bg-slate-50 border border-slate-200 text-slate-700 px-2 py-0.5 rounded-md"
                        >
                          {t.schoolName || t.schoolId}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-200 text-xs text-slate-600">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(n.createdAt).toLocaleString()}
                        </span>
                        {n.createdBy && (
                          <span>
                            by {n.createdBy.firstName} {n.createdBy.lastName}
                          </span>
                        )}
                      </div>
                      <span className="flex items-center gap-1 text-slate-600 tabular-nums">
                        <Eye className="w-3 h-3 text-emerald-700" />
                        {n.readCount} admin read(s)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
