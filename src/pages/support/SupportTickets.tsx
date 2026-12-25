import { useSearchParams } from 'react-router-dom';
import React, { useState, useEffect } from 'react';
import {
  LifeBuoy,
  Search,
  Send,
  User as UserIcon,
  ExternalLink,
  ChevronRight,
  Loader2,
  RefreshCw,
  X,
  MessageSquare,
  Phone,
  Mail,
} from 'lucide-react';
import { apiClient } from '../../lib/axios';
import { enterSupportMode } from '../../lib/support';

interface TicketMessage {
  id: string;
  senderType: 'SCHOOL' | 'SUPPORT';
  message: string;
  createdAt: string;
  senderStaff?: {
    id: string;
    firstName: string;
    lastName: string;
  } | null;
  senderPlatform?: {
    id: string;
    firstName: string;
    lastName: string;
  } | null;
}

interface SupportTicket {
  id: string;
  ticketNumber: string;
  subject: string;
  category: string;
  priority: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  status: string;
  description: string;
  adminResponse?: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
  school: {
    id: string;
    name: string;
    shortName?: string | null;
    phonePrimary?: string | null;
    emailPrimary?: string | null;
  };
  createdBy: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobilePrimary?: string | null;
  };
  resolvedBy?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
  messages?: TicketMessage[];
}

interface Stats {
  openCount: number;
  urgentCount: number;
  inProgressCount: number;
  totalCount: number;
}

export function SupportTickets() {
  const [params] = useSearchParams();
  return <TicketList key={params.toString()} />;
}
const TicketList: React.FC = () => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [stats, setStats] = useState<Stats>({
    openCount: 0,
    urgentCount: 0,
    inProgressCount: 0,
    totalCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);

  // Filters
  const [params] = useSearchParams();
  const [failed, setFailed] = useState(false);
  const [statusFilter, setStatusFilter] = useState(params.get('status') || 'ALL');
  const [priorityFilter, setPriorityFilter] = useState(params.get('priority') || 'ALL');
  const [searchQuery, setSearchQuery] = useState(params.get('q') || '');

  // Response Form in Modal/Drawer
  const [responseNotes, setResponseNotes] = useState('');
  const [newStatus, setNewStatus] = useState<string>('RESOLVED');
  const [updating, setUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const requestId = React.useRef(0);
  const fetchTickets = async () => {
    const current = ++requestId.current;
    try {
      setFailed(false);
      setLoading(true);
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      if (priorityFilter !== 'ALL') params.append('priority', priorityFilter);
      if (searchQuery.trim()) params.append('search', searchQuery.trim());

      const [ticketsRes, statsRes] = await Promise.all([
        apiClient.get(`/platform/support-tickets?${params.toString()}`),
        apiClient.get('/platform/support-tickets/stats'),
      ]);

      if (current !== requestId.current) return;
      const pages = Math.max(1, ticketsRes.data.totalPages || 1);
      setPageCount(pages);
      if (page > pages) {
        setPage(pages);
        return;
      }
      setTickets(ticketsRes.data.tickets || []);
      setStats(statsRes.data || {});
    } catch (err: any) {
      if (current !== requestId.current) return;
      setFailed(true);
      console.error('Failed to load support tickets', err);
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
    return () => {
      requestId.current++;
    };
  }, [statusFilter, priorityFilter, page]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (page !== 1) setPage(1);
    else fetchTickets();
  };

  const openTicketDetail = (ticket: SupportTicket) => {
    setSelectedTicket(ticket);
    setResponseNotes('');
    setNewStatus(ticket.status === 'RESOLVED' ? 'RESOLVED' : 'IN_PROGRESS');
    setErrorMsg(null);
  };

  const handleUpdateTicket = async () => {
    if (!selectedTicket) return;
    try {
      setUpdating(true);
      setErrorMsg(null);
      const res = await apiClient.patch(`/platform/support-tickets/${selectedTicket.id}`, {
        status: newStatus,
        adminResponse: responseNotes.trim() || null,
      });

      // Update in local state
      const updated = res.data;
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setSelectedTicket(updated);
      setResponseNotes('');

      // A refresh failure must not be reported as a failed update.
      void fetchTickets();
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || err.message || 'Failed to update ticket');
    } finally {
      setUpdating(false);
    }
  };

  const getPriorityBadge = (p: string) => {
    switch (p) {
      case 'URGENT':
        return (
          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-500 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
            Urgent
          </span>
        );
      case 'HIGH':
        return (
          <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700 border border-amber-500">
            High
          </span>
        );
      case 'LOW':
        return (
          <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
            Low
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-500">
            Medium
          </span>
        );
    }
  };

  const getStatusBadge = (s: string) => {
    switch (s) {
      case 'RESOLVED':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-500">
            Resolved
          </span>
        );
      case 'IN_PROGRESS':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-50 text-cyan-700 border border-cyan-500">
            In Progress
          </span>
        );
      case 'CLOSED':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            Closed
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-500">
            Open
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-500 flex items-center justify-center text-blue-700">
              <LifeBuoy className="w-4 h-4" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Support Tickets</h1>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Help requests, bug reports, and assistance queries submitted by school administrators
          </p>
        </div>

        <button
          onClick={fetchTickets}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs text-slate-700 transition-colors w-fit"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between">
          <span className="text-xs text-slate-600 font-medium">Open Tickets</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold text-blue-700">
              {failed || loading ? '--' : stats.openCount}
            </span>
            <span className="text-xs text-slate-600">awaiting action</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 flex flex-col justify-between">
          <span className="text-xs text-rose-700 font-medium">Urgent Issues</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold text-rose-700">
              {failed || loading ? '--' : stats.urgentCount}
            </span>
            <span className="text-xs text-rose-700">priority</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between">
          <span className="text-xs text-slate-600 font-medium">In Progress</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold text-cyan-700">
              {failed || loading ? '--' : stats.inProgressCount}
            </span>
            <span className="text-xs text-slate-600">being handled</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between">
          <span className="text-xs text-slate-600 font-medium">Total Lifetime</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold text-slate-700">
              {failed || loading ? '--' : stats.totalCount}
            </span>
            <span className="text-xs text-slate-600">all tickets</span>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
          <input
            type="text"
            placeholder="Search by ticket #, subject, or school name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:border-blue-500"
          />
        </form>

        <div className="flex items-center gap-2">
          {/* Status filter */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            <option value="UNRESOLVED">Open and in progress</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>

          {/* Priority filter */}
          <select
            value={priorityFilter}
            onChange={(e) => {
              setPage(1);
              setPriorityFilter(e.target.value);
            }}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="ALL">All Priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>
      </div>

      {/* Tickets Table */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-600">
            <Loader2 className="w-6 h-6 animate-spin mb-2 text-blue-700" />
            <span className="text-xs tabular-nums">LOADING TICKETS...</span>
          </div>
        ) : failed ? (
          <p role="alert" className="p-6">
            Unable to load tickets. <button onClick={fetchTickets}>Retry</button>
          </p>
        ) : tickets.length === 0 ? (
          <div className="text-center py-20 text-slate-600">
            <LifeBuoy className="w-10 h-10 mx-auto text-slate-600 mb-2 stroke-[1.5]" />
            <p className="text-sm font-medium text-slate-700">No support tickets found</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Tickets filed by school admins will appear here
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Ticket</th>
                  <th className="py-3 px-4">School & Submitter</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {tickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => openTicketDetail(t)}
                    className="hover:bg-slate-100 transition-colors cursor-pointer group"
                  >
                    <td className="py-3.5 px-4 tabular-nums font-semibold text-slate-700 whitespace-nowrap">
                      {t.ticketNumber}
                      <span className="block text-xs font-sans font-normal text-slate-600">
                        {new Date(t.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-700">{t.school.name}</div>
                      <div className="text-xs text-slate-600 flex items-center gap-1.5 mt-0.5">
                        <UserIcon className="w-3 h-3 text-slate-600" />
                        <span>
                          {t.createdBy.firstName} {t.createdBy.lastName}
                        </span>
                      </div>
                      {(t.contactPhone || t.createdBy.mobilePrimary) && (
                        <div className="text-xs text-blue-700 tabular-nums flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3" />
                          <span>{t.contactPhone || t.createdBy.mobilePrimary}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-medium text-slate-700 truncate">{t.subject}</div>
                      <span className="inline-block text-xs text-slate-600 uppercase tracking-wider tabular-nums">
                        {t.category.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{getPriorityBadge(t.priority)}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{getStatusBadge(t.status)}</td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            enterSupportMode(t.school.id);
                          }}
                          title="Enter Support Mode for this school"
                          className="p-1.5 rounded-md hover:bg-slate-100 text-slate-600 hover:text-blue-700 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-slate-700 transition-colors" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail & Response Drawer / Modal */}
      {!loading && !failed && pageCount > 1 && (
        <div className="flex gap-4 justify-end">
          <button
            disabled={page === 1}
            className="text-primary disabled:opacity-50"
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          {page} / {pageCount}
          <button
            disabled={page >= pageCount}
            className="text-primary disabled:opacity-50"
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
      {selectedTicket && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-50 border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-200 flex items-start justify-between bg-white">
              <div>
                <div className="flex items-center gap-2.5 mb-1">
                  <span className="tabular-nums text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-500">
                    {selectedTicket.ticketNumber}
                  </span>
                  {getPriorityBadge(selectedTicket.priority)}
                  {getStatusBadge(selectedTicket.status)}
                </div>
                <h3 className="text-base font-bold text-slate-900">{selectedTicket.subject}</h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 mt-1">
                  <span>
                    School: <strong className="text-slate-700">{selectedTicket.school.name}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    By: {selectedTicket.createdBy.firstName} {selectedTicket.createdBy.lastName}
                  </span>
                  {(selectedTicket.contactPhone || selectedTicket.createdBy.mobilePrimary) && (
                    <>
                      <span>•</span>
                      <span className="flex items-center gap-1 text-blue-700 tabular-nums font-medium">
                        <Phone className="w-3 h-3" />
                        <span>
                          {selectedTicket.contactPhone || selectedTicket.createdBy.mobilePrimary}
                        </span>
                      </span>
                    </>
                  )}
                  {(selectedTicket.contactEmail || selectedTicket.createdBy.email) && (
                    <>
                      <span>•</span>
                      <span className="flex items-center gap-1 text-slate-700">
                        <Mail className="w-3 h-3 text-slate-600" />
                        <span>{selectedTicket.contactEmail || selectedTicket.createdBy.email}</span>
                      </span>
                    </>
                  )}
                </div>
              </div>
              <button
                onClick={() => setSelectedTicket(null)}
                className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div>
                <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2 tabular-nums">
                  Initial Issue Description
                </h4>
                <div className="p-4 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {selectedTicket.description}
                </div>
              </div>

              {/* Conversation / Messages Thread */}
              <div>
                <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2 tabular-nums flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-blue-700" />
                  <span>Conversation History ({selectedTicket.messages?.length || 0})</span>
                </h4>

                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {!selectedTicket.messages || selectedTicket.messages.length === 0 ? (
                    <div className="p-3 rounded-lg bg-white border border-slate-200 text-xs text-slate-600 italic">
                      {selectedTicket.adminResponse
                        ? `Last response: "${selectedTicket.adminResponse}"`
                        : 'No additional thread messages exchanged yet.'}
                    </div>
                  ) : (
                    selectedTicket.messages.map((m) => {
                      const isSupport = m.senderType === 'SUPPORT';
                      return (
                        <div
                          key={m.id}
                          className={`p-3 rounded-xl text-xs leading-relaxed ${
                            isSupport
                              ? 'bg-blue-50 border border-blue-200 text-blue-700 ml-6'
                              : 'bg-white border border-slate-200 text-slate-700 mr-6'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span
                              className={`font-semibold text-xs ${
                                isSupport ? 'text-blue-700' : 'text-slate-700'
                              }`}
                            >
                              {isSupport
                                ? 'Veyho Support'
                                : `${m.senderStaff?.firstName || 'School Admin'} (${selectedTicket.school.name})`}
                            </span>
                            <span className="text-xs text-slate-600">
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap">{m.message}</p>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Quick Jump to School Portal */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-blue-50 border border-blue-200">
                <div className="text-xs text-blue-700">
                  Need to inspect or reproduce this directly in the school's account?
                </div>
                <button
                  type="button"
                  onClick={() => enterSupportMode(selectedTicket.school.id)}
                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Enter Support Mode</span>
                </button>
              </div>

              {/* Operator Response / Triage Section */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wider tabular-nums">
                  Post Reply & Update Status
                </h4>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-600 font-medium mb-1">Status</label>
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-blue-500"
                    >
                      <option value="OPEN">Open (Awaiting triage)</option>
                      <option value="IN_PROGRESS">In Progress (Investigating)</option>
                      <option value="RESOLVED">Resolved (Issue addressed)</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 font-medium mb-1">
                    Reply Message (Appears instantly in School Admin's ticket conversation)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Type guidance, resolution update, or ask the school admin for more information..."
                    value={responseNotes}
                    onChange={(e) => setResponseNotes(e.target.value)}
                    className="w-full p-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:border-blue-500 leading-relaxed"
                  />
                </div>

                {errorMsg && (
                  <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-lg">
                    {errorMsg}
                  </p>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-200 bg-white flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleUpdateTicket}
                disabled={updating}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {updating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Reply & Update Status</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
