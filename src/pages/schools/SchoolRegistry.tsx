import * as Menu from '@radix-ui/react-dropdown-menu';
import { useParams, useSearchParams } from 'react-router-dom';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  School,
  Plus,
  Search,
  Mail,
  Phone,
  Copy,
  Check,
  ShieldAlert,
  Loader2,
  X,
  Pause,
  Play,
  Archive,
  RefreshCw,
  Trash2,
  History,
  AlertTriangle,
  ChevronDown,
  Calendar,
  User,
  FileText,
  Lock,
  LayoutDashboard,
  Users,
  GraduationCap,
  Settings,
  ClipboardList,
  Clock,
  CreditCard,
  MessageSquare,
  BarChart3,
  Bell,
} from 'lucide-react';
import { apiClient } from '../../lib/axios';
import { getApiErrorMessage } from '../../lib/errors';
import { enterSupportMode } from '../../lib/support';

const getModuleIcon = (key: string) => {
  switch (key) {
    case 'dashboard':
      return <LayoutDashboard className="w-4 h-4" />;
    case 'staff':
      return <Users className="w-4 h-4" />;
    case 'students':
      return <GraduationCap className="w-4 h-4" />;
    case 'settings':
      return <Settings className="w-4 h-4" />;
    case 'admissions':
      return <ClipboardList className="w-4 h-4" />;
    case 'attendance':
      return <Clock className="w-4 h-4" />;
    case 'fees':
      return <CreditCard className="w-4 h-4" />;
    case 'communication':
      return <MessageSquare className="w-4 h-4" />;
    case 'reports':
      return <BarChart3 className="w-4 h-4" />;
    case 'certificates':
      return <FileText className="w-4 h-4" />;
    default:
      return <Settings className="w-4 h-4" />;
  }
};

export interface SchoolData {
  id: string;
  name: string;
  shortName: string | null;
  status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED' | 'DELETED' | 'PURGED';
  restoreDeadline: string | null;
  purgeStatus: 'PENDING' | 'COMPLETED' | 'FAILED' | null;
  createdAt: string;
  phonePrimary: string | null;
  emailPrimary: string | null;
  maxStudents: number | null;
  studentCount: number;
  staffCount: number;
  classCount: number;
  groupId?: string | null;
  admin: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobilePrimary: string | null;
  } | null;
}

interface NewSchoolCredentials {
  school: {
    id: string;
    name: string;
  };
  admin: {
    firstName: string;
    lastName: string;
    email: string;
    mobilePrimary: string;
  };
  tempPassword?: string;
}

interface HistoryLog {
  id: string;
  fromStatus: string;
  toStatus: string;
  reason: string;
  changedAt: string;
  operatorName: string;
}

export const SchoolRegistry: React.FC = () => {
  const navigate = useNavigate();
  const [schools, setSchools] = useState<SchoolData[]>([]);
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [step, setStep] = useState(0);
  const search = params.get('q') || '';
  useEffect(() => {
    if (params.has('new')) {
      setModalOpen(true);
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
  }, [params, setParams]);
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form states
  const [modalOpen, setModalOpen] = useState(params.has('new'));
  const [registering, setRegistering] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Registration result
  const [credentials, setCredentials] = useState<NewSchoolCredentials | null>(null);
  const [copied, setCopied] = useState(false);

  // Edit Cap states
  const [capSchool, setCapSchool] = useState<SchoolData | null>(null);
  const [capModalOpen, setCapModalOpen] = useState(false);
  const [capValue, setCapValue] = useState<string>('');
  const [updatingCap, setUpdatingCap] = useState(false);
  const [capError, setCapError] = useState<string | null>(null);

  // Reset Password states
  const [resetSchool, setResetSchool] = useState<SchoolData | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetCredentials, setResetCredentials] = useState<{
    temporaryPassword: string;
    adminName: string;
    adminEmail: string;
    schoolName: string;
  } | null>(null);
  const [copiedReset, setCopiedReset] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    phonePrimary: '',
    emailPrimary: '',
    maxStudents: '',
    adminFirstName: '',
    adminLastName: '',
    adminEmail: '',
    adminMobile: '',
  });

  // Lifecycle action state
  const [actionType, setActionType] = useState<
    'pause' | 'unpause' | 'archive' | 'unarchive' | 'delete' | 'restore' | 'purge' | 'retry-purge' | null
  >(null);
  const [selectedSchool, setSelectedSchool] = useState<SchoolData | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [confirmationInput, setConfirmationInput] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // History Drawer state
  const [historySchool, setHistorySchool] = useState<SchoolData | null>(null);
  const [historyLogs, setHistoryLogs] = useState<HistoryLog[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Dropdown states keyed by school ID

  // Module Entitlements Drawer state
  interface ModuleItem {
    moduleKey: string;
    moduleName: string;
    isEnabled: boolean;
    disabledAt: string | null;
    disabledReason: string | null;
    isCore?: boolean;
  }

  const [activeSchool, setActiveSchool] = useState<SchoolData | null>(null);
  const [drawerTab, setDrawerTab] = useState<'details' | 'modules'>('modules');
  const [modulesList, setModulesList] = useState<ModuleItem[]>([]);
  const [loadingModules, setLoadingModules] = useState(false);
  const [modulesError, setModulesError] = useState<string | null>(null);

  // Disable confirmation modal state
  const [disablingModule, setDisablingModule] = useState<ModuleItem | null>(null);
  const [disableReason, setDisableReason] = useState('');
  const [submittingDisable, setSubmittingDisable] = useState(false);
  const [disableError, setDisableError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeSchool) return;
    let cancelled = false;
    const loadModules = async () => {
      setLoadingModules(true);
      setModulesError(null);
      try {
        const res = await apiClient.get(`/platform/schools/${activeSchool.id}/modules`);
        if (!cancelled) {
          setModulesList(res.data);
        }
      } catch (err: unknown) {
        console.error('Failed to fetch modules', err);
        if (!cancelled) {
          setModulesError(getApiErrorMessage(err, 'Failed to retrieve modules. Please try again.'));
        }
      } finally {
        if (!cancelled) {
          setLoadingModules(false);
        }
      }
    };
    void loadModules();
    return () => {
      cancelled = true;
    };
  }, [activeSchool]);

  const handleToggleModule = async (module: ModuleItem) => {
    if (!activeSchool) return;

    if (module.isEnabled) {
      setDisablingModule(module);
      setDisableReason('');
      setDisableError(null);
    } else {
      try {
        const res = await apiClient.patch(
          `/platform/schools/${activeSchool.id}/modules/${module.moduleKey}`,
          { isEnabled: true },
        );
        setModulesList(res.data);
      } catch (err: unknown) {
        console.error('Failed to enable module', err);
        setModulesError(getApiErrorMessage(err, 'Failed to enable module.'));
      }
    }
  };

  const handleConfirmDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSchool || !disablingModule) return;

    if (disableReason.trim().length < 10) {
      setDisableError('Reason must be at least 10 characters.');
      return;
    }

    setSubmittingDisable(true);
    setDisableError(null);
    try {
      const res = await apiClient.patch(
        `/platform/schools/${activeSchool.id}/modules/${disablingModule.moduleKey}`,
        {
          isEnabled: false,
          reason: disableReason.trim(),
        },
      );
      setModulesList(res.data);
      setDisablingModule(null);
    } catch (err: unknown) {
      console.error('Failed to disable module', err);
      setDisableError(getApiErrorMessage(err, 'Failed to disable module.'));
    } finally {
      setSubmittingDisable(false);
    }
  };

  const fetchSchools = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/platform/schools');
      setSchools(res.data);
      setError(null);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load schools.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loadSchools = async () => {
      try {
        const res = await apiClient.get('/platform/schools');
        if (!cancelled) {
          setSchools(res.data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, 'Could not load schools.'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void loadSchools();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    setRegistering(true);
    setFormError(null);

    try {
      const res = await apiClient.post('/platform/schools', formData);
      setCredentials(res.data);
      fetchSchools();
      setFormData({
        name: '',
        phonePrimary: '',
        emailPrimary: '',
        maxStudents: '',
        adminFirstName: '',
        adminLastName: '',
        adminEmail: '',
        adminMobile: '',
      });
    } catch (err: unknown) {
      setFormError(getApiErrorMessage(err, 'Failed to register school.'));
    } finally {
      setRegistering(false);
    }
  };

  const handleUpdateCap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capSchool) return;
    setUpdatingCap(true);
    setCapError(null);

    try {
      await apiClient.patch(`/platform/schools/${capSchool.id}/student-cap`, {
        maxStudents: capValue.trim() === '' ? null : parseInt(capValue, 10),
      });
      setCapModalOpen(false);
      setCapSchool(null);
      fetchSchools();
    } catch (err: unknown) {
      setCapError(getApiErrorMessage(err, 'Failed to update student cap.'));
    } finally {
      setUpdatingCap(false);
    }
  };

  const copyToClipboard = () => {
    if (!credentials) return;
    const text = `Veyho Schools Success!
School: ${credentials.school.name}
School ID: ${credentials.school.id}
Admin: ${credentials.admin.firstName} ${credentials.admin.lastName}
Admin Email: ${credentials.admin.email}
Admin Mobile: ${credentials.admin.mobilePrimary}
Temporary Password: ${credentials.tempPassword || 'Check DB/Platform Logs'}

Link: https://schools.veyho.com/login (or local portal)`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyResetToClipboard = () => {
    if (!resetCredentials) return;
    const text = `Veyho Reset Admin Password Success!
School: ${resetCredentials.schoolName}
Admin: ${resetCredentials.adminName}
Admin Email: ${resetCredentials.adminEmail}
Temporary Password: ${resetCredentials.temporaryPassword}

Link: https://schools.veyho.com/login (or local portal)`;

    navigator.clipboard.writeText(text);
    setCopiedReset(true);
    setTimeout(() => setCopiedReset(false), 2000);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetSchool) return;
    setResettingPassword(true);
    setResetError(null);
    try {
      const res = await apiClient.post(`/platform/schools/${resetSchool.id}/reset-admin-password`, {
        adminStaffId: resetSchool.admin?.id,
        adminEmail: resetSchool.admin?.email,
      });
      setResetCredentials({
        temporaryPassword: res.data.temporaryPassword,
        adminName: `${resetSchool.admin?.firstName || ''} ${resetSchool.admin?.lastName || ''}`.trim(),
        adminEmail: resetSchool.admin?.email || '',
        schoolName: resetSchool.name,
      });
      setResetConfirmOpen(false);
    } catch (err: unknown) {
      setResetError(getApiErrorMessage(err, 'Failed to reset admin password.'));
    } finally {
      setResettingPassword(false);
    }
  };

  const handleLifecycleAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchool || !actionType) return;

    const minLength = actionType === 'purge' ? 20 : 10;
    if (actionReason.trim().length < minLength) {
      setActionError(`Audit reason must be at least ${minLength} characters.`);
      return;
    }

    if (actionType === 'purge') {
      const expected = `PERMANENTLY DELETE ${selectedSchool.shortName || selectedSchool.id}`;
      if (confirmationInput !== expected) {
        setActionError(`Confirmation phrase must match exactly: "${expected}"`);
        return;
      }
    }

    setSubmittingAction(true);
    setActionError(null);

    try {
      if (actionType === 'purge') {
        await apiClient.post(`/platform/schools/${selectedSchool.id}/purge`, {
          reason: actionReason,
          confirmationPhrase: confirmationInput,
        });
      } else {
        await apiClient.post(`/platform/schools/${selectedSchool.id}/${actionType}`, {
          reason: actionReason,
        });
      }

      setActionType(null);
      setSelectedSchool(null);
      setActionReason('');
      setConfirmationInput('');
      fetchSchools();
    } catch (err: unknown) {
      setActionError(getApiErrorMessage(err, `Failed to perform ${actionType} action.`));
    } finally {
      setSubmittingAction(false);
    }
  };

  const fetchHistory = async (school: SchoolData) => {
    setHistorySchool(school);
    setLoadingHistory(true);
    setHistoryLogs([]);
    try {
      const res = await apiClient.get(`/platform/schools/${school.id}/history`);
      setHistoryLogs(res.data);
    } catch (err) {
      console.error('Failed to retrieve status history', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    setActiveSchool(schools.find((s) => s.id === id) ?? null);
  }, [schools, id]);
  useEffect(() => setDrawerTab('details'), [id]);
  const openSchool = (s: SchoolData) => navigate('/schools/' + s.id + location.search);
  const status = params.get('status') || '';
  const sort = params.get('sort') || '';
  const matches = schools
    .filter(
      (s) =>
        (!status || s.status === status) &&
        [
          s.name,
          s.shortName,
          s.emailPrimary,
          s.phonePrimary,
          s.admin?.email,
          s.admin?.firstName,
          s.admin?.lastName,
        ].some((v) => v?.toLowerCase().includes(search.trim().toLowerCase())),
    )
    .sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  const pageCount = Math.max(1, Math.ceil(matches.length / 10));
  const page = Math.min(pageCount, Math.max(1, parseInt(params.get('page') || '1') || 1));
  const filtered = matches.slice((page - 1) * 10, page * 10);
  function download() {
    const rows = [
      ['School', 'Status', 'Students', 'Classes', 'Created'],
      ...matches.map((s) => [s.name, s.status, s.studentCount, s.classCount, s.createdAt]),
    ];
    const csv = rows
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v)
                .replace(/^(?=\s*[=+@-])/, "'")
                .replaceAll('"', '""') +
              '"',
          )
          .join(','),
      )
      .join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'schools.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const getStatusBadge = (school: SchoolData) => {
    if (school.status === 'PURGED' && school.purgeStatus === 'PENDING') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200 animate-pulse">
          <Loader2 className="w-3 h-3 animate-spin" />
          PURGING...
        </span>
      );
    }
    if (school.status === 'PURGED' && school.purgeStatus === 'FAILED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
          <AlertTriangle className="w-3 h-3 text-red-700" />
          PURGE FAILED
        </span>
      );
    }

    switch (school.status) {
      case 'ACTIVE':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            ACTIVE
          </span>
        );
      case 'PAUSED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            PAUSED
          </span>
        );
      case 'ARCHIVED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            ARCHIVED
          </span>
        );
      case 'DELETED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
            DELETED
          </span>
        );
      case 'PURGED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            PURGED
          </span>
        );
      default:
        return null;
    }
  };

  const getActionLabel = (type: string) => {
    switch (type) {
      case 'pause':
        return 'Pause Operations';
      case 'unpause':
        return 'Reactivate School';
      case 'archive':
        return 'Archive school';
      case 'unarchive':
        return 'Unarchive school';
      case 'delete':
        return 'Mark for Deletion';
      case 'restore':
        return 'Restore to Active';
      case 'purge':
        return 'Permanently Purge';
      case 'retry-purge':
        return 'Retry Purge Operation';
      default:
        return '';
    }
  };

  return (
    <div className="space-y-6 relative min-h-[500px]">
      {!id && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <School className="w-6 h-6 text-blue-700" />
                Schools
              </h2>
              <p className="text-slate-600 text-sm">Manage school accounts, modules and access.</p>
            </div>
            <button
              onClick={() => {
                setCredentials(null);
                setStep(0);
                setFormError(null);
                setModalOpen(true);
              }}
              className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2.5 rounded-lg flex items-center gap-2 shadow-lg shadow-sky-600/10 transition-all text-xs shrink-0 self-start sm:self-center"
            >
              <Plus className="w-4 h-4" />
              <span>Register school</span>
            </button>
          </div>

          {/* Registry Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="p-4 border-b flex flex-wrap items-center gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-600" />
                <input
                  type="text"
                  aria-label="Search schools"
                  placeholder="Search schools or contacts"
                  value={search}
                  onChange={(e) => change('q', e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg py-2 pl-9 pr-4 text-slate-700 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all text-xs"
                />
              </div>
              <select
                aria-label="School status"
                className="field"
                value={status}
                onChange={(e) => change('status', e.target.value)}
              >
                <option value="">All statuses</option>
                {['ACTIVE', 'PAUSED', 'ARCHIVED', 'DELETED', 'PURGED'].map((x) => (
                  <option key={x} value={x}>
                    {x[0] + x.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
              <select
                className="field"
                aria-label="Sort schools"
                value={sort}
                onChange={(e) => change('sort', e.target.value)}
              >
                <option value="">Newest first</option>
                <option value="name">School name</option>
              </select>
              <button disabled={!matches.length} className="field ml-auto" onClick={download}>
                Export CSV
              </button>
            </div>

            {loading ? (
              <div className="p-12 text-center text-slate-600 text-xs tabular-nums flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                LOADING PLATFORM RECORDS...
              </div>
            ) : error ? (
              <div className="p-12 text-center text-red-700 text-xs tabular-nums">{error}</div>
            ) : filtered.length === 0 ? (
              <div className="p-12 text-center text-slate-600 text-xs tabular-nums">
                NO RECORDS MATCHING CRITERIA
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="p-4">School Profile</th>
                      <th className="p-4">Status</th>
                      <th className="p-4">Primary Contact</th>
                      <th className="p-4">Metrics</th>
                      <th className="p-4">Registered</th>
                      <th className="p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filtered.map((s) => {
                      const isDeletedExpired =
                        s.status === 'DELETED' &&
                        s.restoreDeadline &&
                        new Date() > new Date(s.restoreDeadline);
                      return (
                        <tr
                          key={s.id}
                          onClick={() => openSchool(s)}
                          className="hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <td className="p-4">
                            <div className="flex items-center gap-2">
                              <button
                                className="font-semibold text-primary text-sm text-left"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openSchool(s);
                                }}
                              >
                                {s.name}
                              </button>
                              {s.shortName && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 tabular-nums text-xs border border-slate-200">
                                  {s.shortName}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-600 tabular-nums mt-0.5">{s.id}</div>
                          </td>
                          <td className="p-4">
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2">
                                {getStatusBadge(s)}
                                {s.status === 'PURGED' && s.purgeStatus === 'FAILED' && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedSchool(s);
                                      setActionType('retry-purge');
                                    }}
                                    className="text-xs bg-red-50 hover:bg-red-50 text-red-700 hover:text-slate-900 font-semibold px-2 py-0.5 rounded border border-red-200 transition-colors flex items-center gap-1"
                                  >
                                    <RefreshCw
                                      className="w-2.5 h-2.5 animate-spin"
                                      style={{ animationDuration: '3s' }}
                                    />
                                    Retry Purge
                                  </button>
                                )}
                              </div>
                              {s.status === 'DELETED' && s.restoreDeadline && (
                                <div className="text-xs text-slate-600 flex items-center gap-1">
                                  <Calendar className="w-3 h-3" />
                                  <span>
                                    {isDeletedExpired
                                      ? 'Restoration expired'
                                      : `Restore by: ${new Date(s.restoreDeadline).toLocaleDateString()}`}
                                  </span>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="p-4 space-y-1">
                            {s.admin ? (
                              <>
                                <div className="flex items-center gap-1.5 text-slate-900 font-medium">
                                  <User className="w-3.5 h-3.5 text-slate-600" />
                                  <span>
                                    {s.admin.firstName} {s.admin.lastName}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 text-slate-600">
                                  <Mail className="w-3.5 h-3.5 text-slate-600" />
                                  <span>{s.admin.email}</span>
                                </div>
                                {s.admin.mobilePrimary && (
                                  <div className="flex items-center gap-1.5 text-slate-600">
                                    <Phone className="w-3.5 h-3.5 text-slate-600" />
                                    <span>{s.admin.mobilePrimary}</span>
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                {s.emailPrimary && (
                                  <div className="flex items-center gap-1.5 text-slate-600">
                                    <Mail className="w-3.5 h-3.5 text-slate-600" />
                                    <span>{s.emailPrimary}</span>
                                  </div>
                                )}
                                {s.phonePrimary && (
                                  <div className="flex items-center gap-1.5 text-slate-600">
                                    <Phone className="w-3.5 h-3.5 text-slate-600" />
                                    <span>{s.phonePrimary}</span>
                                  </div>
                                )}
                              </>
                            )}
                          </td>
                          <td className="p-4">
                            <div className="flex gap-4">
                              <div>
                                <span className="text-xs text-slate-600 uppercase tabular-nums block">
                                  Students
                                </span>
                                <span className="text-slate-700 font-semibold">
                                  {s.studentCount}
                                  <span className="text-slate-600 text-xs font-normal ml-0.5">
                                    {s.maxStudents !== null && s.maxStudents !== undefined
                                      ? `/ ${s.maxStudents}`
                                      : ' (Cap: ∞)'}
                                  </span>
                                </span>
                              </div>
                              <div>
                                <span className="text-xs text-slate-600 uppercase tabular-nums block">
                                  Staff
                                </span>
                                <span className="text-slate-700 font-semibold">{s.staffCount}</span>
                              </div>
                              <div>
                                <span className="text-xs text-slate-600 uppercase tabular-nums block">
                                  Classes
                                </span>
                                <span className="text-slate-700 font-semibold">{s.classCount}</span>
                              </div>
                            </div>
                          </td>
                          <td className="p-4 text-slate-600 tabular-nums">
                            {new Date(s.createdAt).toLocaleDateString(undefined, {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </td>
                          <td className="p-4 text-right">
                            <div
                              className="relative inline-flex items-center gap-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {(s.status === 'ACTIVE' || s.status === 'PAUSED') && (
                                <button
                                  onClick={async () => {
                                    try {
                                      const res = await apiClient.get('/platform/support-access/active');
                                      const activeGrants = Array.isArray(res.data) ? res.data : [];
                                      const hasGrant = activeGrants.some(
                                        (g: { schoolId: string }) => g.schoolId === s.id,
                                      );
                                      if (hasGrant) {
                                        enterSupportMode(s.id);
                                        return;
                                      }
                                    } catch {
                                      // Fall back to requesting an audited grant
                                    }
                                    navigate(`/support?schoolId=${encodeURIComponent(s.id)}`);
                                  }}
                                  className="text-xs bg-blue-50 hover:bg-blue-50 text-blue-700 font-semibold px-2.5 py-1.5 rounded border border-blue-200 transition-colors"
                                >
                                  Support Mode
                                </button>
                              )}

                              <button
                                onClick={() => fetchHistory(s)}
                                className="p-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded text-slate-600 hover:text-slate-900 transition-colors"
                                title="View Status History Logs"
                              >
                                <History className="w-3.5 h-3.5" />
                              </button>

                              {s.status !== 'PURGED' && (
                                <Menu.Root>
                                  <Menu.Trigger
                                    className="bg-slate-50 hover:bg-slate-100 border text-slate-700 font-medium px-2 py-1.5 rounded-lg flex items-center gap-1.5 text-xs"
                                    aria-label={'Manage ' + s.name}
                                  >
                                    Manage <ChevronDown size={14} />
                                  </Menu.Trigger>
                                  <Menu.Portal>
                                    <Menu.Content
                                      align="end"
                                      sideOffset={6}
                                      collisionPadding={10}
                                      className="z-40 w-52 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto bg-white border rounded-lg shadow-lg py-1"
                                    >
                                      <Menu.Item
                                        onSelect={() => {
                                          navigate(`/notifications?schoolId=${s.id}`);
                                        }}
                                        className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 border-b border-slate-200"
                                      >
                                        <Bell className="w-3.5 h-3.5" /> Send Update
                                      </Menu.Item>
                                      <Menu.Item
                                        onSelect={() => {
                                          setCapSchool(s);
                                          setCapValue(
                                            s.maxStudents !== null && s.maxStudents !== undefined
                                              ? String(s.maxStudents)
                                              : '',
                                          );
                                          setCapModalOpen(true);
                                        }}
                                        className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-blue-700 hover:bg-blue-50 flex items-center gap-2 border-b border-slate-200"
                                      >
                                        <GraduationCap className="w-3.5 h-3.5" /> Edit Student Cap
                                      </Menu.Item>
                                      {s.admin?.id && (
                                        <Menu.Item
                                          onSelect={() => {
                                            setResetSchool(s);
                                            setResetConfirmOpen(true);
                                          }}
                                          className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2 border-b border-slate-200"
                                        >
                                          <Lock className="w-3.5 h-3.5 text-slate-600" /> Reset Password
                                        </Menu.Item>
                                      )}
                                      {s.status === 'ACTIVE' && (
                                        <>
                                          <Menu.Item
                                            onSelect={() => {
                                              setSelectedSchool(s);
                                              setActionType('pause');
                                            }}
                                            className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-amber-700 hover:bg-amber-50 hover:text-amber-700 flex items-center gap-2"
                                          >
                                            <Pause className="w-3.5 h-3.5" /> Pause School
                                          </Menu.Item>
                                          <Menu.Item
                                            onSelect={() => {
                                              setSelectedSchool(s);
                                              setActionType('archive');
                                            }}
                                            className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-blue-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                                          >
                                            <Archive className="w-3.5 h-3.5" /> Archive school
                                          </Menu.Item>
                                        </>
                                      )}

                                      {s.status === 'PAUSED' && (
                                        <>
                                          <Menu.Item
                                            onSelect={() => {
                                              setSelectedSchool(s);
                                              setActionType('unpause');
                                            }}
                                            className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-emerald-700 hover:bg-emerald-50 hover:text-emerald-700 flex items-center gap-2"
                                          >
                                            <Play className="w-3.5 h-3.5" /> Reactivate School
                                          </Menu.Item>
                                          <Menu.Item
                                            onSelect={() => {
                                              setSelectedSchool(s);
                                              setActionType('archive');
                                            }}
                                            className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-blue-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                                          >
                                            <Archive className="w-3.5 h-3.5" /> Archive school
                                          </Menu.Item>
                                        </>
                                      )}

                                      {s.status === 'ARCHIVED' && (
                                        <Menu.Item
                                          onSelect={() => {
                                            setSelectedSchool(s);
                                            setActionType('unarchive');
                                          }}
                                          className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-emerald-700 hover:bg-emerald-50 hover:text-emerald-700 flex items-center gap-2"
                                        >
                                          <RefreshCw className="w-3.5 h-3.5" /> Unarchive school
                                        </Menu.Item>
                                      )}

                                      {s.status !== 'DELETED' && (
                                        <Menu.Item
                                          onSelect={() => {
                                            setSelectedSchool(s);
                                            setActionType('delete');
                                          }}
                                          className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-red-700 hover:bg-red-50 hover:text-red-700 border-t border-slate-200 flex items-center gap-2"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" /> Delete School
                                        </Menu.Item>
                                      )}

                                      {s.status === 'DELETED' && (
                                        <>
                                          {!isDeletedExpired && (
                                            <Menu.Item
                                              onSelect={() => {
                                                setSelectedSchool(s);
                                                setActionType('restore');
                                              }}
                                              className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-emerald-700 hover:bg-emerald-50 hover:text-emerald-700 flex items-center gap-2"
                                            >
                                              <RefreshCw className="w-3.5 h-3.5" /> Restore School
                                            </Menu.Item>
                                          )}
                                          <Menu.Item
                                            onSelect={() => {
                                              setSelectedSchool(s);
                                              setActionType('purge');
                                            }}
                                            className="cursor-pointer focus:bg-slate-100 w-full text-left px-3 py-2 text-xs text-red-700 hover:bg-red-50 hover:text-red-700 flex items-center gap-2"
                                          >
                                            <AlertTriangle className="w-3.5 h-3.5 text-red-700" />{' '}
                                            Permanently Purge
                                          </Menu.Item>
                                        </>
                                      )}
                                    </Menu.Content>
                                  </Menu.Portal>
                                </Menu.Root>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {!loading && !error && (
              <div className="flex items-center justify-between p-4 border-t">
                <span>{matches.length} schools</span>
                <div className="flex gap-3">
                  <button
                    disabled={page === 1}
                    className="text-primary disabled:text-slate-400"
                    onClick={() => change('page', String(page - 1))}
                  >
                    Previous
                  </button>
                  {page} / {pageCount}
                  <button
                    className="text-primary disabled:text-slate-400"
                    disabled={page === pageCount}
                    onClick={() => change('page', String(page + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Register Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setModalOpen(false)}
          />

          <div className="relative w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl p-6 overflow-hidden">
            <button
              onClick={() => setModalOpen(false)}
              className="absolute right-4 top-4 text-slate-600 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>

            {!credentials ? (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="mb-2">
                  <h3 className="text-lg font-bold text-slate-900">Register school</h3>
                  <p className="text-slate-600 text-xs">
                    Add school details and create the first administrator account.
                  </p>
                </div>

                {formError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs">
                    {formError}
                  </div>
                )}

                <ol className="flex gap-4 text-sm">
                  {['School', 'Administrator', 'Review'].map((label, i) => (
                    <li
                      key={label}
                      className={
                        step === i
                          ? 'font-semibold text-primary border-b-2 border-primary'
                          : 'text-slate-500'
                      }
                    >
                      {i + 1}. {label}
                    </li>
                  ))}
                </ol>
                <fieldset disabled={step !== 0} hidden={step !== 0} className="space-y-3">
                  {/* School name */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                      School Name
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="e.g. Springfield High School"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-blue-500 text-xs"
                    />
                  </div>

                  {/* Contacts */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                        Primary Phone
                      </label>
                      <input
                        type="text"
                        value={formData.phonePrimary}
                        onChange={(e) => setFormData({ ...formData, phonePrimary: e.target.value })}
                        placeholder="+91 9999988888"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-blue-500 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                        Primary Email
                      </label>
                      <input
                        type="email"
                        value={formData.emailPrimary}
                        onChange={(e) => setFormData({ ...formData, emailPrimary: e.target.value })}
                        placeholder="info@springfield.edu"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-blue-500 text-xs"
                      />
                    </div>
                  </div>

                  {/* Student Cap */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block flex items-center justify-between">
                      <span>Max Student Capacity (Cap)</span>
                      <span className="text-xs text-slate-600 font-normal">
                        Leave empty for unlimited
                      </span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formData.maxStudents}
                      onChange={(e) => setFormData({ ...formData, maxStudents: e.target.value })}
                      placeholder="e.g. 500 (or blank for no limit)"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-blue-500 text-xs tabular-nums"
                    />
                  </div>
                </fieldset>
                <fieldset disabled={step !== 1} hidden={step !== 1} className="space-y-3">
                  <div className="pt-2 border-t border-slate-200 mt-2">
                    <span className="text-xs font-bold text-slate-700 block mb-3">
                      Principal / Administrator Profile
                    </span>
                  </div>

                  {/* Admin Names */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                        First Name
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.adminFirstName}
                        onChange={(e) => setFormData({ ...formData, adminFirstName: e.target.value })}
                        placeholder="John"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-blue-500 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                        Last Name
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.adminLastName}
                        onChange={(e) => setFormData({ ...formData, adminLastName: e.target.value })}
                        placeholder="Doe"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-blue-500 text-xs"
                      />
                    </div>
                  </div>

                  {/* Admin Email / Mobile */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                        Admin Email
                      </label>
                      <input
                        type="email"
                        required
                        value={formData.adminEmail}
                        onChange={(e) => setFormData({ ...formData, adminEmail: e.target.value })}
                        placeholder="admin@springfield.edu"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-blue-500 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                        Admin Mobile
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.adminMobile}
                        onChange={(e) => setFormData({ ...formData, adminMobile: e.target.value })}
                        placeholder="9999988888"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-blue-500 text-xs"
                      />
                    </div>
                  </div>
                </fieldset>
                {step === 2 && (
                  <dl className="space-y-3 bg-slate-50 rounded-xl p-4 break-words">
                    <dt className="font-semibold">{formData.name}</dt>
                    <dd>
                      {formData.emailPrimary} {formData.phonePrimary}
                    </dd>
                    <dd>Student limit: {formData.maxStudents || 'Unlimited'}</dd>
                    <dt className="font-semibold">
                      {formData.adminFirstName} {formData.adminLastName}
                    </dt>
                    <dd>
                      {formData.adminEmail} {formData.adminMobile}
                    </dd>
                  </dl>
                )}

                <div className="pt-4 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={registering}
                    onClick={() => (step ? setStep(step - 1) : setModalOpen(false))}
                    className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-600 text-xs font-semibold"
                  >
                    {step ? 'Back' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={registering}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-55"
                  >
                    {registering ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Registering...</span>
                      </>
                    ) : (
                      <span>{step === 2 ? 'Register school' : 'Continue'}</span>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-5">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto mb-2">
                    <Check className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">School registered</h3>
                  <p className="text-slate-600 text-xs">The administrator account is ready.</p>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3 tabular-nums text-xs">
                  <div>
                    <span className="text-slate-600 text-xs block uppercase">School ID</span>
                    <span className="text-slate-700 select-all">{credentials.school.id}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <span className="text-slate-600 text-xs block uppercase">Admin Username</span>
                      <span className="text-slate-700 select-all">{credentials.admin.email}</span>
                    </div>
                    <div>
                      <span className="text-slate-600 text-xs block uppercase">Temporary Password</span>
                      <span className="text-amber-700 font-bold select-all">
                        {credentials.tempPassword}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex gap-2.5 text-xs text-amber-700 leading-relaxed">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Important:</strong> Copy these credentials now. The temporary password will
                    not be shown again and requires a password change upon first administrative login.
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={copyToClipboard}
                    className="flex-1 py-2.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-900 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all"
                  >
                    {copied ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-700" />
                        <span>Copied to Clipboard</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-slate-600" />
                        <span>Copy Profile Summary</span>
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => setModalOpen(false)}
                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lifecycle Action Modal */}
      {actionType && selectedSchool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => {
              setActionType(null);
              setActionError(null);
            }}
          />

          <div className="relative w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl p-6 overflow-hidden">
            <button
              onClick={() => {
                setActionType(null);
                setActionError(null);
              }}
              className="absolute right-4 top-4 text-slate-600 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleLifecycleAction} className="space-y-4">
              <div className="flex gap-3 mb-2">
                <div
                  className={`p-2.5 rounded-lg shrink-0 ${
                    actionType === 'purge' || actionType === 'delete'
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : actionType === 'pause'
                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                        : 'bg-blue-50 text-blue-700 border border-blue-200'
                  }`}
                >
                  {actionType === 'purge' || actionType === 'delete' ? (
                    <Trash2 className="w-5 h-5" />
                  ) : actionType === 'pause' ? (
                    <Pause className="w-5 h-5" />
                  ) : (
                    <Play className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{getActionLabel(actionType)}</h3>
                  <p className="text-slate-600 text-xs mt-0.5">
                    Target: <strong className="text-slate-700">{selectedSchool.name}</strong>
                  </p>
                </div>
              </div>

              {/* Informative warnings */}
              {actionType === 'retry-purge' && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-normal">
                  <strong>Warning:</strong> Retrying a purge will restart the permanent data scrubbing
                  job. This is destructive and cannot be undone.
                </div>
              )}
              {actionType === 'pause' && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 leading-normal">
                  <strong>Warning:</strong> Pausing a school blocks all administrative and parent logins.
                  The portal will display a read-only message. Operational data is protected, and the
                  subscription dates stay unchanged.
                </div>
              )}
              {actionType === 'archive' && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700 leading-normal">
                  <strong>Notice:</strong> Archiving restricts general system login. Records are
                  preserved intact in a read-only state. This action can be reversed at any time by
                  unarchiving.
                </div>
              )}
              {actionType === 'delete' && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-normal">
                  <strong>Important:</strong> Deleting a school starts a 90-day grace period where school
                  data is suspended but restorable. After the 90 days elapse, the school becomes eligible
                  for permanent purging.
                </div>
              )}
              {actionType === 'purge' && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg space-y-2 text-xs leading-normal">
                  <span className="text-red-700 font-bold block flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> CRITICAL: DESTRUCTIVE AND IRREVERSIBLE
                    ACTION
                  </span>
                  <span className="text-slate-600 block">
                    This will permanently anonymise student PII (names, Aadhaar, DOB, photos). All staff
                    records and operational tables (attendance, notices, chat threads) will be erased.
                    Fee logs will be preserved anonymously for 7 years.
                  </span>
                </div>
              )}

              {actionError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs">
                  {actionError}
                </div>
              )}

              <div className="space-y-3">
                {/* Reason Text Input */}
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
                    Audit Reason (Min {actionType === 'purge' ? 20 : 10} characters)
                  </label>
                  <textarea
                    required
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                    placeholder="e.g. Account suspended due to non-payment of license fees."
                    rows={3}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-blue-500 text-xs placeholder-slate-400"
                  />
                </div>

                {/* Purge confirmation phrase */}
                {actionType === 'purge' && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200">
                    <label className="text-xs font-semibold text-red-700 uppercase tracking-wider block">
                      To confirm, type:{' '}
                      <code className="text-slate-900 select-all tabular-nums">
                        PERMANENTLY DELETE {selectedSchool.shortName || selectedSchool.id}
                      </code>
                    </label>
                    <input
                      type="text"
                      required
                      value={confirmationInput}
                      onChange={(e) => setConfirmationInput(e.target.value)}
                      placeholder="Type the confirmation phrase exactly"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-red-500 text-xs tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setActionType(null);
                    setActionError(null);
                  }}
                  className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-600 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAction}
                  className={`px-4 py-2 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-55 ${
                    actionType === 'purge' || actionType === 'delete'
                      ? 'bg-red-600 hover:bg-red-500'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {submittingAction ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Processing...</span>
                    </>
                  ) : (
                    <span>Confirm Action</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Status History Drawer */}
      {historySchool && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          <div
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity"
            onClick={() => setHistorySchool(null)}
          />

          <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
            <div className="w-screen max-w-md">
              <div className="h-full flex flex-col bg-slate-50 border-l border-slate-200 shadow-2xl">
                {/* Header */}
                <div className="p-6 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <History className="w-4 h-4 text-blue-700" />
                      Status Log Audit
                    </h3>
                    <p className="text-slate-600 text-xs mt-0.5">{historySchool.name}</p>
                  </div>
                  <button
                    onClick={() => setHistorySchool(null)}
                    className="p-1 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                  {loadingHistory ? (
                    <div className="flex flex-col items-center justify-center h-48 gap-3 text-slate-600 text-xs tabular-nums">
                      <Loader2 className="w-6 h-6 animate-spin text-blue-700" />
                      RETRIEVING STATUS LOGS...
                    </div>
                  ) : historyLogs.length === 0 ? (
                    <div className="text-center py-12 text-slate-600 text-xs tabular-nums">
                      NO STATUS TRANSITION LOGS FOUND FOR THIS SCHOOL
                    </div>
                  ) : (
                    <div className="relative border-l border-slate-200 ml-3.5 space-y-8 py-2">
                      {historyLogs.map((log) => (
                        <div key={log.id} className="relative pl-6">
                          {/* Dot marker */}
                          <span className="absolute -left-2.5 top-1.5 w-5 h-5 rounded-full bg-slate-50 border-2 border-blue-500 flex items-center justify-center">
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                          </span>

                          <div className="space-y-2">
                            {/* Header details */}
                            <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                              <div className="flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                <span>{new Date(log.changedAt).toLocaleString()}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <User className="w-3 h-3 text-slate-600" />
                                <span>{log.operatorName}</span>
                              </div>
                            </div>

                            {/* Status badge transitions */}
                            <div className="flex items-center gap-2 pt-0.5">
                              <span className="px-2 py-0.5 rounded text-xs tabular-nums bg-slate-100 text-slate-600 border border-slate-200">
                                {log.fromStatus}
                              </span>
                              <span className="text-slate-600">➔</span>
                              <span
                                className={`px-2 py-0.5 rounded text-xs tabular-nums border ${
                                  log.toStatus === 'ACTIVE'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : log.toStatus === 'PAUSED'
                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                      : log.toStatus === 'ARCHIVED'
                                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                                        : 'bg-red-50 text-red-700 border-red-200'
                                }`}
                              >
                                {log.toStatus}
                              </span>
                            </div>

                            {/* Reason details */}
                            <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 flex items-start gap-2">
                              <FileText className="w-3.5 h-3.5 text-slate-600 shrink-0 mt-0.5" />
                              <p className="leading-relaxed italic">"{log.reason}"</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Confirmation Modal */}
      {resetConfirmOpen && resetSchool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => {
              setResetConfirmOpen(false);
              setResetSchool(null);
              setResetError(null);
            }}
          />

          <div className="relative w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl p-6 overflow-hidden">
            <button
              onClick={() => {
                setResetConfirmOpen(false);
                setResetSchool(null);
                setResetError(null);
              }}
              className="absolute right-4 top-4 text-slate-600 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="flex gap-3 mb-2">
                <div className="p-2.5 rounded-lg shrink-0 bg-blue-50 text-blue-700 border border-blue-200">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Reset Admin Password</h3>
                  <p className="text-slate-600 text-xs mt-0.5">
                    Reset password for{' '}
                    <strong className="text-slate-700">
                      {resetSchool.admin?.firstName} {resetSchool.admin?.lastName}
                    </strong>{' '}
                    at <strong className="text-slate-700">{resetSchool.name}</strong>?
                  </p>
                </div>
              </div>

              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700 leading-normal">
                A new temporary password will be generated and displayed once. Share it directly with the
                admin.
              </div>

              {resetError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs">
                  {resetError}
                </div>
              )}

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setResetConfirmOpen(false);
                    setResetSchool(null);
                    setResetError(null);
                  }}
                  className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-600 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resettingPassword}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-55"
                >
                  {resettingPassword ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Resetting...</span>
                    </>
                  ) : (
                    <span>Reset Password</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Success Modal */}
      {resetCredentials && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => {
              setResetCredentials(null);
            }}
          />

          <div className="relative w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl p-6 overflow-hidden">
            <button
              onClick={() => {
                setResetCredentials(null);
              }}
              className="absolute right-4 top-4 text-slate-600 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="space-y-5">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto mb-2">
                  <Check className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">Password Reset Successful!</h3>
                <p className="text-slate-600 text-xs">A new temporary password has been generated.</p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3 tabular-nums text-xs">
                <div>
                  <span className="text-slate-600 text-xs block uppercase">School</span>
                  <span className="text-slate-700">{resetCredentials.schoolName}</span>
                </div>
                <div>
                  <span className="text-slate-600 text-xs block uppercase">Admin Name</span>
                  <span className="text-slate-700">{resetCredentials.adminName}</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-slate-600 text-xs block uppercase">Admin Username</span>
                    <span className="text-slate-700 select-all">{resetCredentials.adminEmail}</span>
                  </div>
                  <div>
                    <span className="text-slate-600 text-xs block uppercase">Temporary Password</span>
                    <span className="text-amber-700 font-bold select-all">
                      {resetCredentials.temporaryPassword}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex gap-2.5 text-xs text-amber-700 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Important:</strong> Copy this password now. It will not be shown again and the
                  admin must change it upon logging in.
                </span>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={copyResetToClipboard}
                  className="flex-1 py-2.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-900 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all"
                >
                  {copiedReset ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-700" />
                      <span>Copied to Clipboard</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-600" />
                      <span>Copy Credentials</span>
                    </>
                  )}
                </button>
                <button
                  onClick={() => setResetCredentials(null)}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* School Details & Modules Drawer */}
      {id && !activeSchool && (
        <div className="panel p-6">
          {loading ? 'Loading school...' : error || 'School not found.'}{' '}
          <button className="text-primary" onClick={() => navigate('/schools')}>
            Back to schools
          </button>
        </div>
      )}
      {id && activeSchool && activeSchool.id === id && (
        <div className="panel overflow-hidden">
          <div>
            <div>
              <div>
                {/* Header */}
                <div className="p-6 border-b border-slate-200">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <School className="w-4 h-4 text-blue-700" />
                        {activeSchool.name}
                      </h3>
                      <p className="muted">
                        {activeSchool.status} &middot; {activeSchool.studentCount} students &middot;{' '}
                        {activeSchool.classCount} classes
                      </p>
                      <div className="flex gap-4 mt-3 text-primary flex-wrap">
                        <button onClick={() => fetchHistory(activeSchool)}>View history</button>
                        <button onClick={() => navigate('/subscriptions?school=' + activeSchool.id)}>
                          Manage subscription
                        </button>
                        {activeSchool.status === 'ACTIVE' && (
                          <>
                            <button onClick={() => navigate('/support?schoolId=' + activeSchool.id)}>
                              Support access
                            </button>
                            <button
                              onClick={() => navigate('/notifications?schoolId=' + activeSchool.id)}
                            >
                              Send notification
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <button className="field" onClick={() => navigate('/schools' + location.search)}>
                      Back to schools
                    </button>
                  </div>

                  {/* Tabs Selector */}
                  <div className="flex border-b border-slate-200 mt-5 -mb-6">
                    <button
                      onClick={() => setDrawerTab('modules')}
                      className={`flex-1 pb-3 text-xs font-semibold border-b-2 transition-colors ${
                        drawerTab === 'modules'
                          ? 'border-blue-500 text-blue-700'
                          : 'border-transparent text-slate-600 hover:text-slate-700'
                      }`}
                    >
                      Module Entitlements
                    </button>
                    <button
                      onClick={() => setDrawerTab('details')}
                      className={`flex-1 pb-3 text-xs font-semibold border-b-2 transition-colors ${
                        drawerTab === 'details'
                          ? 'border-blue-500 text-blue-700'
                          : 'border-transparent text-slate-600 hover:text-slate-700'
                      }`}
                    >
                      General Details
                    </button>
                  </div>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6">
                  {drawerTab === 'modules' ? (
                    <div className="space-y-4">
                      {loadingModules ? (
                        <div className="flex flex-col items-center justify-center h-48 gap-3 text-slate-600 text-xs tabular-nums">
                          <Loader2 className="w-6 h-6 animate-spin text-blue-700" />
                          RETRIEVING MODULES...
                        </div>
                      ) : modulesError ? (
                        <div className="text-center py-12 text-red-700 text-xs font-semibold">
                          {modulesError}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {modulesList.map((mod) => {
                            const isCore = mod.isCore;
                            return (
                              <div
                                key={mod.moduleKey}
                                className={`p-4 border rounded-xl flex items-center justify-between transition-all ${
                                  isCore
                                    ? 'bg-white border-slate-200 opacity-55'
                                    : mod.isEnabled
                                      ? 'bg-white border-slate-200 hover:border-slate-200'
                                      : 'bg-red-50 border-red-200'
                                }`}
                              >
                                <div className="flex items-center gap-3">
                                  <div
                                    className={`p-2 rounded-lg ${
                                      isCore
                                        ? 'bg-white text-slate-600'
                                        : mod.isEnabled
                                          ? 'bg-blue-50 text-blue-700'
                                          : 'bg-red-50 text-red-700'
                                    }`}
                                  >
                                    {getModuleIcon(mod.moduleKey)}
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-bold text-slate-900">
                                        {mod.moduleName}
                                      </span>
                                      {isCore ? (
                                        <span className="text-xs text-slate-600 font-medium px-1.5 py-0.5 rounded bg-white uppercase tracking-wider">
                                          Core
                                        </span>
                                      ) : mod.isEnabled ? (
                                        <span className="text-xs text-emerald-700 font-medium px-1.5 py-0.5 rounded bg-emerald-50 uppercase tracking-wider">
                                          Active
                                        </span>
                                      ) : (
                                        <span className="text-xs text-red-700 font-medium px-1.5 py-0.5 rounded bg-red-50 uppercase tracking-wider">
                                          Disabled
                                        </span>
                                      )}
                                    </div>
                                    {isCore ? (
                                      <p className="text-xs text-slate-600 mt-0.5 font-medium">
                                        Core — always enabled
                                      </p>
                                    ) : !mod.isEnabled ? (
                                      <div className="mt-1 space-y-0.5 text-xs text-slate-600 leading-normal">
                                        <p className="font-semibold text-red-700">
                                          Reason: {mod.disabledReason}
                                        </p>
                                        {mod.disabledAt && (
                                          <p>
                                            Disabled on: {new Date(mod.disabledAt).toLocaleDateString()}
                                          </p>
                                        )}
                                      </div>
                                    ) : (
                                      <p className="text-xs text-slate-600 mt-0.5">
                                        Toggle to control access
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {!isCore && (
                                  <button
                                    onClick={() => handleToggleModule(mod)}
                                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                      mod.isEnabled ? 'bg-blue-500' : 'bg-slate-100'
                                    }`}
                                  >
                                    <span
                                      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                                        mod.isEnabled ? 'translate-x-4' : 'translate-x-0'
                                      }`}
                                    />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-6">
                      <div className="space-y-4">
                        <div>
                          <span className="text-xs text-slate-600 uppercase tabular-nums block">
                            School ID
                          </span>
                          <span className="text-slate-700 text-xs tabular-nums select-all bg-white px-2 py-1 rounded border border-slate-200 mt-1 block w-fit">
                            {activeSchool.id}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs text-slate-600 uppercase tabular-nums block">
                            Group ID
                          </span>
                          <span className="text-slate-700 text-xs tabular-nums select-all bg-white px-2 py-1 rounded border border-slate-200 mt-1 block w-fit">
                            {activeSchool.groupId || 'None'}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs text-slate-600 uppercase tabular-nums block">
                            Status
                          </span>
                          <div className="mt-1">{getStatusBadge(activeSchool)}</div>
                        </div>
                        {activeSchool.admin && (
                          <div className="pt-4 border-t border-slate-200 space-y-3">
                            <h4 className="text-xs font-bold text-slate-600">Primary Contact (Admin)</h4>
                            <div>
                              <span className="text-xs text-slate-600 uppercase tabular-nums block">
                                Name
                              </span>
                              <span className="text-slate-700 text-xs">
                                {activeSchool.admin.firstName} {activeSchool.admin.lastName}
                              </span>
                            </div>
                            <div>
                              <span className="text-xs text-slate-600 uppercase tabular-nums block">
                                Email
                              </span>
                              <span className="text-slate-700 text-xs">{activeSchool.admin.email}</span>
                            </div>
                            {activeSchool.admin.mobilePrimary && (
                              <div>
                                <span className="text-xs text-slate-600 uppercase tabular-nums block">
                                  Mobile
                                </span>
                                <span className="text-slate-700 text-xs">
                                  {activeSchool.admin.mobilePrimary}
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Disable Module Confirmation Modal */}
      {disablingModule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setDisablingModule(null)}
          />

          <div className="relative bg-slate-50 border border-slate-200 rounded-xl max-w-md w-full shadow-2xl p-6 overflow-hidden z-10">
            <div className="flex items-start gap-3 mb-4">
              <div className="p-2 bg-red-50 text-red-700 rounded-lg shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Disable {disablingModule.moduleName}?
                </h3>
                <p className="text-slate-600 text-xs mt-1 leading-normal">
                  Disabling this module locks access for the School Admin and staff at{' '}
                  <strong>{activeSchool?.name}</strong>. Existing data remains safe and preserved.
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmDisable} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block">
                  Disable Reason <span className="text-red-700">*</span>
                </label>
                <textarea
                  required
                  value={disableReason}
                  onChange={(e) => setDisableReason(e.target.value)}
                  placeholder="e.g. Disabling the module due to client's plan downgrade."
                  rows={3}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:border-red-500 text-xs placeholder-slate-400"
                />
                <p className="text-xs text-slate-600">Minimum 10 characters required.</p>
              </div>

              {disableError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-medium">
                  {disableError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setDisablingModule(null)}
                  className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-600 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingDisable || disableReason.trim().length < 10}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-55"
                >
                  {submittingDisable ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Disabling...</span>
                    </>
                  ) : (
                    <span>Disable Module</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Student Cap Modal */}
      {capModalOpen && capSchool && (
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl relative">
            <button
              onClick={() => {
                setCapModalOpen(false);
                setCapSchool(null);
              }}
              className="absolute top-4 right-4 text-slate-600 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">Edit Student Capacity</h3>
                <p className="text-xs text-slate-600">{capSchool.name}</p>
              </div>
            </div>

            <form onSubmit={handleUpdateCap} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block flex items-center justify-between">
                  <span>Maximum Active Students (Cap)</span>
                  <span className="text-xs text-slate-600 font-normal">Leave blank for unlimited</span>
                </label>
                <input
                  type="number"
                  min="0"
                  value={capValue}
                  onChange={(e) => setCapValue(e.target.value)}
                  placeholder="e.g. 500 (or leave empty)"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:border-blue-500 text-xs tabular-nums"
                />
                <p className="text-xs text-slate-600">
                  Current active students:{' '}
                  <strong className="text-slate-700">{capSchool.studentCount}</strong>
                </p>
              </div>

              {capError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs">
                  {capError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCapModalOpen(false);
                    setCapSchool(null);
                  }}
                  className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-600 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updatingCap}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-55"
                >
                  {updatingCap ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Student Cap</span>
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
