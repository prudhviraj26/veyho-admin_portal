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

export const SupportTickets: React.FC = () => {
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
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Response Form in Modal/Drawer
  const [responseNotes, setResponseNotes] = useState('');
  const [newStatus, setNewStatus] = useState<string>('RESOLVED');
  const [updating, setUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchTickets = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      if (priorityFilter !== 'ALL') params.append('priority', priorityFilter);
      if (searchQuery.trim()) params.append('search', searchQuery.trim());

      const [ticketsRes, statsRes] = await Promise.all([
        apiClient.get(`/platform/support-tickets?${params.toString()}`),
        apiClient.get('/platform/support-tickets/stats'),
      ]);

      setTickets(ticketsRes.data.tickets || []);
      setStats(statsRes.data || {});
    } catch (err: any) {
      console.error('Failed to load support tickets', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, [statusFilter, priorityFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchTickets();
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

      // Refresh stats
      const statsRes = await apiClient.get('/platform/support-tickets/stats');
      setStats(statsRes.data || {});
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
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
            Urgent
          </span>
        );
      case 'HIGH':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30">
            High
          </span>
        );
      case 'LOW':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-500/15 text-zinc-400 border border-zinc-700/50">
            Low
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-sky-500/15 text-sky-400 border border-sky-500/30">
            Medium
          </span>
        );
    }
  };

  const getStatusBadge = (s: string) => {
    switch (s) {
      case 'RESOLVED':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            Resolved
          </span>
        );
      case 'IN_PROGRESS':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
            In Progress
          </span>
        );
      case 'CLOSED':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-600/30 text-zinc-400 border border-zinc-700">
            Closed
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/20 text-blue-400 border border-blue-500/40">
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
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <LifeBuoy className="w-4 h-4" />
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight">Support Tickets</h1>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Help requests, bug reports, and assistance queries submitted by school administrators
          </p>
        </div>

        <button
          onClick={fetchTickets}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 hover:bg-zinc-800 text-xs text-zinc-300 transition-colors w-fit"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border border-zinc-800/80 bg-zinc-950/60 flex flex-col justify-between">
          <span className="text-xs text-zinc-400 font-medium">Open Tickets</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold text-blue-400">{stats.openCount}</span>
            <span className="text-[11px] text-zinc-500">awaiting action</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-rose-900/30 bg-rose-950/10 flex flex-col justify-between">
          <span className="text-xs text-rose-400 font-medium">Urgent Issues</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold text-rose-400">{stats.urgentCount}</span>
            <span className="text-[11px] text-rose-400/70">priority</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-zinc-800/80 bg-zinc-950/60 flex flex-col justify-between">
          <span className="text-xs text-zinc-400 font-medium">In Progress</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold text-cyan-400">{stats.inProgressCount}</span>
            <span className="text-[11px] text-zinc-500">being handled</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-zinc-800/80 bg-zinc-950/60 flex flex-col justify-between">
          <span className="text-xs text-zinc-400 font-medium">Total Lifetime</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold text-zinc-200">{stats.totalCount}</span>
            <span className="text-[11px] text-zinc-500">all tickets</span>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between p-3 rounded-xl border border-zinc-800/80 bg-zinc-950/50">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            placeholder="Search by ticket #, subject, or school name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-zinc-900/80 border border-zinc-800 rounded-lg text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-sky-500"
          />
        </form>

        <div className="flex items-center gap-2">
          {/* Status filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-zinc-300 focus:outline-none focus:border-sky-500 cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>

          {/* Priority filter */}
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-zinc-300 focus:outline-none focus:border-sky-500 cursor-pointer"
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
      <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-zinc-500">
            <Loader2 className="w-6 h-6 animate-spin mb-2 text-sky-500" />
            <span className="text-xs font-mono">LOADING TICKETS...</span>
          </div>
        ) : tickets.length === 0 ? (
          <div className="text-center py-20 text-zinc-500">
            <LifeBuoy className="w-10 h-10 mx-auto text-zinc-700 mb-2 stroke-[1.5]" />
            <p className="text-sm font-medium text-zinc-300">No support tickets found</p>
            <p className="text-xs text-zinc-500 mt-0.5">Tickets filed by school admins will appear here</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800/80 bg-zinc-900/40 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                  <th className="py-3 px-4">Ticket</th>
                  <th className="py-3 px-4">School & Submitter</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 text-xs">
                {tickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => openTicketDetail(t)}
                    className="hover:bg-zinc-900/50 transition-colors cursor-pointer group"
                  >
                    <td className="py-3.5 px-4 font-mono font-semibold text-zinc-300 whitespace-nowrap">
                      {t.ticketNumber}
                      <span className="block text-[10px] font-sans font-normal text-zinc-500">
                        {new Date(t.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-zinc-200">{t.school.name}</div>
                      <div className="text-[11px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
                        <UserIcon className="w-3 h-3 text-zinc-500" />
                        <span>
                          {t.createdBy.firstName} {t.createdBy.lastName}
                        </span>
                      </div>
                      {(t.contactPhone || t.createdBy.mobilePrimary) && (
                        <div className="text-[11px] text-sky-400 font-mono flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3" />
                          <span>{t.contactPhone || t.createdBy.mobilePrimary}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-medium text-zinc-200 truncate">{t.subject}</div>
                      <span className="inline-block text-[10px] text-zinc-500 uppercase tracking-wider font-mono">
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
                          className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-sky-400 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-zinc-300 transition-colors" />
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
      {selectedTicket && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="p-5 border-b border-zinc-800/80 flex items-start justify-between bg-zinc-900/40">
              <div>
                <div className="flex items-center gap-2.5 mb-1">
                  <span className="font-mono text-xs font-bold text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20">
                    {selectedTicket.ticketNumber}
                  </span>
                  {getPriorityBadge(selectedTicket.priority)}
                  {getStatusBadge(selectedTicket.status)}
                </div>
                <h3 className="text-base font-bold text-white">{selectedTicket.subject}</h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400 mt-1">
                  <span>
                    School: <strong className="text-zinc-200">{selectedTicket.school.name}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    By: {selectedTicket.createdBy.firstName} {selectedTicket.createdBy.lastName}
                  </span>
                  {(selectedTicket.contactPhone || selectedTicket.createdBy.mobilePrimary) && (
                    <>
                      <span>•</span>
                      <span className="flex items-center gap-1 text-sky-400 font-mono font-medium">
                        <Phone className="w-3 h-3" />
                        <span>{selectedTicket.contactPhone || selectedTicket.createdBy.mobilePrimary}</span>
                      </span>
                    </>
                  )}
                  {(selectedTicket.contactEmail || selectedTicket.createdBy.email) && (
                    <>
                      <span>•</span>
                      <span className="flex items-center gap-1 text-zinc-300">
                        <Mail className="w-3 h-3 text-zinc-500" />
                        <span>{selectedTicket.contactEmail || selectedTicket.createdBy.email}</span>
                      </span>
                    </>
                  )}
                </div>
              </div>
              <button
                onClick={() => setSelectedTicket(null)}
                className="p-1 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div>
                <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2 font-mono">
                  Initial Issue Description
                </h4>
                <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800/80 text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {selectedTicket.description}
                </div>
              </div>

              {/* Conversation / Messages Thread */}
              <div>
                <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2 font-mono flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                  <span>Conversation History ({selectedTicket.messages?.length || 0})</span>
                </h4>

                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {(!selectedTicket.messages || selectedTicket.messages.length === 0) ? (
                    <div className="p-3 rounded-lg bg-zinc-900/40 border border-zinc-800/60 text-xs text-zinc-400 italic">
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
                              ? 'bg-sky-950/30 border border-sky-800/40 text-sky-200 ml-6'
                              : 'bg-zinc-900/80 border border-zinc-800 text-zinc-200 mr-6'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span
                              className={`font-semibold text-[11px] ${
                                isSupport ? 'text-sky-400' : 'text-zinc-300'
                              }`}
                            >
                              {isSupport
                                ? 'Veyho Support'
                                : `${m.senderStaff?.firstName || 'School Admin'} (${selectedTicket.school.name})`}
                            </span>
                            <span className="text-[10px] text-zinc-500">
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
              <div className="flex items-center justify-between p-3 rounded-lg bg-sky-950/20 border border-sky-800/30">
                <div className="text-xs text-sky-300">
                  Need to inspect or reproduce this directly in the school's account?
                </div>
                <button
                  type="button"
                  onClick={() => enterSupportMode(selectedTicket.school.id)}
                  className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Enter Support Mode</span>
                </button>
              </div>

              {/* Operator Response / Triage Section */}
              <div className="border-t border-zinc-800/80 pt-4 space-y-3">
                <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider font-mono">
                  Post Reply & Update Status
                </h4>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 font-medium mb-1">
                      Status
                    </label>
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value)}
                      className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-zinc-200 focus:outline-none focus:border-sky-500"
                    >
                      <option value="OPEN">Open (Awaiting triage)</option>
                      <option value="IN_PROGRESS">In Progress (Investigating)</option>
                      <option value="RESOLVED">Resolved (Issue addressed)</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 font-medium mb-1">
                    Reply Message (Appears instantly in School Admin's ticket conversation)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Type guidance, resolution update, or ask the school admin for more information..."
                    value={responseNotes}
                    onChange={(e) => setResponseNotes(e.target.value)}
                    className="w-full p-3 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-sky-500 leading-relaxed"
                  />
                </div>

                {errorMsg && (
                  <p className="text-xs text-rose-400 bg-rose-950/20 border border-rose-900/30 p-2.5 rounded-lg">
                    {errorMsg}
                  </p>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-zinc-800/80 bg-zinc-900/40 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="px-4 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleUpdateTicket}
                disabled={updating}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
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
