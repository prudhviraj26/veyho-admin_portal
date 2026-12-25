import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Key, Plus, Trash2, ShieldAlert, Loader2, Clock, X, Shield } from 'lucide-react';
import { apiClient } from '../../lib/axios';
import { getApiErrorMessage } from '../../lib/errors';
import { enterSupportMode } from '../../lib/support';

interface SchoolOption {
  id: string;
  name: string;
}

interface SupportGrant {
  id: string;
  schoolId: string;
  reason: string;
  duration: number;
  requestedAt: string;
  expiresAt: string;
  school: {
    name: string;
  };
  platformOwner?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
}

export const SupportGrants: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSchoolId = searchParams.get('schoolId') ?? '';
  const [grants, setGrants] = useState<SupportGrant[]>([]);
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Form state
  const [modalOpen, setModalOpen] = useState(() => Boolean(initialSchoolId));
  const [requesting, setRequesting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    schoolId: initialSchoolId,
    reason: '',
    duration: 4, // Default to 4 hours
  });

  useEffect(() => {
    if (searchParams.has('schoolId')) {
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [grantsRes, schoolsRes] = await Promise.all([
        apiClient.get('/platform/support-access/active'),
        apiClient.get('/platform/schools'),
      ]);
      setGrants(grantsRes.data);
      setSchools(schoolsRes.data);
      setNowMs(Date.now());
      setError(null);
    } catch {
      setError('Failed to load support registry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loadInitial = async () => {
      try {
        const [grantsRes, schoolsRes] = await Promise.all([
          apiClient.get('/platform/support-access/active'),
          apiClient.get('/platform/schools'),
        ]);
        if (!cancelled) {
          setGrants(grantsRes.data);
          setSchools(schoolsRes.data);
          setNowMs(Date.now());
          setError(null);
        }
      } catch {
        if (!cancelled) {
          setError('Failed to load support registry.');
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

  const handleCreateGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.schoolId || !formData.reason) {
      setFormError('Please select a school and specify a valid audit reason.');
      return;
    }

    setRequesting(true);
    setFormError(null);

    try {
      await apiClient.post('/platform/support-access/grant', {
        schoolId: formData.schoolId,
        reason: formData.reason,
        duration: Number(formData.duration),
      });
      setModalOpen(false);
      setFormData({ schoolId: '', reason: '', duration: 4 });
      fetchData();
    } catch (err: unknown) {
      setFormError(getApiErrorMessage(err, 'Failed to request support access grant.'));
    } finally {
      setRequesting(false);
    }
  };

  const [revoking, setRevoking] = useState<SupportGrant | null>(null);
  const revokeDialog = React.useRef<HTMLDialogElement>(null);
  const handleRevoke = async (id: string) => {
    try {
      await apiClient.post(`/platform/support-access/revoke/${id}`);
      fetchData();
    } catch {
      setError('Failed to revoke access grant.');
    }
  };

  return (
    <div className="space-y-6">
      <dialog ref={revokeDialog} className="rounded-xl p-6 max-w-md w-[92vw] text-foreground">
        <h2 className="section-title">Revoke support access?</h2>
        <p className="my-4">Active support sessions for {revoking?.school.name} will end immediately.</p>
        <div className="flex justify-end gap-4">
          <button onClick={() => revokeDialog.current?.close()}>Cancel</button>
          <button
            className="rounded-lg bg-red-600 text-white px-4 py-2"
            onClick={() => {
              revokeDialog.current?.close();
              if (revoking) handleRevoke(revoking.id);
            }}
          >
            Revoke access
          </button>
        </div>
      </dialog>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Key className="w-6 h-6 text-amber-700" />
            Support Access Grants
          </h2>
          <p className="text-slate-600 text-sm">
            Auditable, temporary access keys allowing operators to resolve customer issues.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2.5 rounded-lg flex items-center gap-2 shadow-lg shadow-amber-600/10 transition-all text-xs shrink-0 self-start sm:self-center"
        >
          <Plus className="w-4 h-4" />
          <span>Request Support Access</span>
        </button>
      </div>

      {/* Warning Notice */}
      <div className="p-4 bg-white border border-slate-200 rounded-xl flex gap-3 text-xs leading-relaxed max-w-4xl text-slate-600">
        <Shield className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
        <div>
          <strong className="text-slate-700">Zero-Trust Protocol Active:</strong> Every support session
          creates an immutable audit trail mapping back to your operator account. Downstream portals will
          display a visual banner to school administrators signaling active internal access.
        </div>
      </div>

      {/* Grants Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-12 text-center text-slate-600 text-xs tabular-nums flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-amber-700" />
            LOADING ACTIVE ACCESS GRANTS...
          </div>
        ) : error ? (
          <div className="p-12 text-center text-red-700 text-xs tabular-nums">{error}</div>
        ) : grants.length === 0 ? (
          <div className="p-12 text-center text-slate-600 text-xs tabular-nums">
            NO ACTIVE SUPPORT SESSIONS
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="p-4">Target School</th>
                  <th className="p-4">Audited Operator</th>
                  <th className="p-4">Reason / Purpose</th>
                  <th className="p-4">Expires</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {grants.map((g) => {
                  const expiryDate = new Date(g.expiresAt);
                  const timeLeftMs = expiryDate.getTime() - nowMs;
                  const hoursLeft = Math.max(0, Math.ceil(timeLeftMs / (1000 * 60 * 60)));

                  return (
                    <tr key={g.id} className="hover:bg-slate-100 transition-colors">
                      <td className="p-4">
                        <div className="font-semibold text-slate-900 text-sm">{g.school.name}</div>
                        <div className="text-xs text-slate-600 tabular-nums mt-0.5">{g.schoolId}</div>
                      </td>
                      <td className="p-4">
                        <div className="text-slate-700 font-semibold">
                          {g.platformOwner
                            ? `${g.platformOwner.firstName} ${g.platformOwner.lastName}`
                            : 'Platform Operator'}
                        </div>
                        <div className="text-xs text-slate-600 tabular-nums">
                          {g.platformOwner?.email || '—'}
                        </div>
                      </td>
                      <td className="p-4 max-w-xs truncate text-slate-700" title={g.reason}>
                        {g.reason}
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-1.5 text-slate-700 tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-amber-700" />
                          <span>
                            {hoursLeft} hr{hoursLeft !== 1 && 's'} left
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {expiryDate.toLocaleTimeString(undefined, {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </td>
                      <td className="p-4 text-right space-x-2">
                        <button
                          onClick={() => enterSupportMode(g.schoolId)}
                          className="text-xs bg-amber-50 hover:bg-amber-50 text-amber-700 font-semibold px-2.5 py-1.5 rounded border border-amber-200 transition-colors"
                        >
                          Enter Support
                        </button>
                        <button
                          onClick={() => {
                            setRevoking(g);
                            revokeDialog.current?.showModal();
                          }}
                          className="text-xs bg-white hover:bg-red-50 text-slate-600 hover:text-red-700 font-semibold px-2.5 py-1.5 rounded border border-slate-200 transition-colors inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Request Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setModalOpen(false)}
          />

          <div className="relative w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl p-6 overflow-hidden">
            <button
              onClick={() => setModalOpen(false)}
              className="absolute right-4 top-4 text-slate-600 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleCreateGrant} className="space-y-4">
              <div className="mb-2">
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-amber-700" />
                  Request Access Key
                </h3>
                <p className="text-slate-600 text-xs">
                  Temporary bypass key scoped to one customer database.
                </p>
              </div>

              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs">
                  {formError}
                </div>
              )}

              <div className="space-y-3.5">
                {/* Select School */}
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                    Target School
                  </label>
                  <select
                    required
                    value={formData.schoolId}
                    onChange={(e) => setFormData({ ...formData, schoolId: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-amber-500 text-xs"
                  >
                    <option value="">-- Choose Target Instance --</option>
                    {schools.map((school) => (
                      <option key={school.id} value={school.id}>
                        {school.name} ({school.id.substring(0, 8)}...)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Duration */}
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                    Session Duration
                  </label>
                  <select
                    value={formData.duration}
                    onChange={(e) => setFormData({ ...formData, duration: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-amber-500 text-xs"
                  >
                    <option value={1}>1 Hour (Quick fix)</option>
                    <option value={4}>4 Hours (Standard debugging)</option>
                    <option value={8}>8 Hours (Full Shift)</option>
                    <option value={24}>24 Hours (Extended audit)</option>
                  </select>
                </div>

                {/* Audit Reason */}
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                    Reason for Access
                  </label>
                  <textarea
                    required
                    rows={3}
                    maxLength={500}
                    value={formData.reason}
                    onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                    placeholder="Provide specific task description (e.g. Troubleshooting fee receipt pdf layout issues for Springfield)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-amber-500 text-xs resize-none"
                  />
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-600 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={requesting}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-55"
                >
                  {requesting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Creating grant...</span>
                    </>
                  ) : (
                    <span>Authorize Grant</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
