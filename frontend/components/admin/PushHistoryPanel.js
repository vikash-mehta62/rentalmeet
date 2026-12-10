'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  Download,
  RotateCcw,
  Filter,
  Send,
  Bell,
  Users,
  Building2,
  Briefcase,
  Cpu,
  CheckCircle2,
  AlertCircle,
  Eye,
  X,
  Calendar,
  ExternalLink
} from 'lucide-react';
import toast from 'react-hot-toast';

const ROLE_BADGE_MAP = {
  admin: 'bg-amber-100 text-amber-800 border-amber-200',
  subadmin: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  owner: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  vendor: 'bg-purple-100 text-purple-800 border-purple-200',
  ambassador: 'bg-cyan-100 text-cyan-800 border-cyan-200',
  system: 'bg-slate-100 text-slate-700 border-slate-200'
};

const SOURCE_LABELS = {
  manual: 'Admin Manual',
  owner_broadcast: 'Owner Broadcast',
  vendor_broadcast: 'Vendor Broadcast',
  booking: 'Venue Booking',
  service_booking: 'Service Booking',
  settlement: 'Payout Settlement',
  venue_remark: 'Ambassador Remark',
  topic: 'Topic Broadcast',
  venue: 'Venue Update',
  system: 'System Alert'
};

const STATUS_BADGE_MAP = {
  sent: { label: 'FCM Delivered', cls: 'bg-green-100 text-green-700 border-green-200' },
  partial: { label: 'Partial FCM', cls: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
  in_app_only: { label: 'In-App Saved', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  failed: { label: 'Failed', cls: 'bg-red-100 text-red-700 border-red-200' }
};

export default function PushHistoryPanel({ token, onResend }) {
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    adminCount: 0,
    subadminCount: 0,
    ownerCount: 0,
    vendorCount: 0,
    ambassadorCount: 0,
    systemCount: 0,
    fcmSentCount: 0,
    inAppOnlyCount: 0,
    totalSuccessDevices: 0,
    totalFailedDevices: 0
  });
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1, limit: 25 });
  const [loading, setLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [senderRole, setSenderRole] = useState('all');
  const [source, setSource] = useState('all');
  const [targetType, setTargetType] = useState('all');
  const [status, setStatus] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const [detailLog, setDetailLog] = useState(null);

  const fetchLogs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        search,
        senderRole,
        source,
        targetType,
        status,
        startDate,
        endDate,
        page: String(page),
        limit: '25'
      });
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/notifications/history?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setLogs(data.logs || []);
        if (data.stats) setStats(data.stats);
        if (data.pagination) setPagination(data.pagination);
      } else {
        toast.error(data.message || 'Failed to load push history');
      }
    } catch (err) {
      console.error('Error fetching push history:', err);
      toast.error('Failed to load push history');
    } finally {
      setLoading(false);
    }
  }, [token, search, senderRole, source, targetType, status, startDate, endDate, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchLogs();
    }, 220);
    return () => clearTimeout(timer);
  }, [fetchLogs]);

  const handleReset = () => {
    setSearch('');
    setSenderRole('all');
    setSource('all');
    setTargetType('all');
    setStatus('all');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const handleExportCsv = async () => {
    try {
      const params = new URLSearchParams({
        search,
        senderRole,
        source,
        targetType,
        status,
        startDate,
        endDate,
        page: '1',
        limit: '500'
      });
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/notifications/history?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      const rows = data.logs || [];
      if (rows.length === 0) {
        toast.error('No push notification logs to export');
        return;
      }
      const headers = [
        'Sr No',
        'Sent At',
        'Sender Role',
        'Sender Name',
        'Sender Email',
        'Source',
        'Title',
        'Message',
        'Target Type',
        'Target Value',
        'Venue / Service',
        'Booking #',
        'Recipients',
        'FCM Success',
        'FCM Failed',
        'Status'
      ];
      const csvLines = [headers.join(',')];
      rows.forEach((row, i) => {
        const vals = [
          i + 1,
          new Date(row.createdAt).toLocaleString('en-IN'),
          row.senderRole || 'system',
          row.senderName || 'System',
          row.senderEmail || '',
          SOURCE_LABELS[row.source] || row.source || '',
          row.title || '',
          row.body || '',
          row.targetType || '',
          row.targetValue || '',
          row.venueName || row.venue?.businessName || '',
          row.bookingNumber || '',
          row.recipientCount || 0,
          row.successCount || 0,
          row.failureCount || 0,
          row.status || ''
        ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
        csvLines.push(vals.join(','));
      });
      const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `push-notification-history-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${rows.length} push logs`);
    } catch {
      toast.error('Export failed');
    }
  };

  const statCards = [
    {
      label: 'All Logs',
      value: stats.total || 0,
      role: 'all',
      icon: Bell,
      tone: 'bg-white border-gray-200 text-gray-900',
      activeCls: 'ring-2 ring-amber-500 border-amber-400 bg-amber-50/40'
    },
    {
      label: 'Admin Sent',
      value: stats.adminCount || 0,
      role: 'admin',
      icon: Send,
      tone: 'bg-amber-50/50 border-amber-200 text-amber-900',
      activeCls: 'ring-2 ring-amber-500 border-amber-500 bg-amber-100/70'
    },
    {
      label: 'SubAdmin Sent',
      value: stats.subadminCount || 0,
      role: 'subadmin',
      icon: Users,
      tone: 'bg-indigo-50/50 border-indigo-200 text-indigo-900',
      activeCls: 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-100/70'
    },
    {
      label: 'Venue Owners',
      value: stats.ownerCount || 0,
      role: 'owner',
      icon: Building2,
      tone: 'bg-emerald-50/50 border-emerald-200 text-emerald-900',
      activeCls: 'ring-2 ring-emerald-500 border-emerald-500 bg-emerald-100/70'
    },
    {
      label: 'Vendors & Services',
      value: stats.vendorCount || 0,
      role: 'vendor',
      icon: Briefcase,
      tone: 'bg-purple-50/50 border-purple-200 text-purple-900',
      activeCls: 'ring-2 ring-purple-500 border-purple-500 bg-purple-100/70'
    },
    {
      label: 'System & Auto',
      value: (stats.systemCount || 0) + (stats.ambassadorCount || 0),
      role: 'system',
      icon: Cpu,
      tone: 'bg-slate-50 border-slate-200 text-slate-800',
      activeCls: 'ring-2 ring-slate-500 border-slate-500 bg-slate-200/70'
    }
  ];

  return (
    <div className="space-y-5">
      {/* Clickable Summary Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {statCards.map((card) => {
          const Icon = card.icon;
          const isActive = senderRole === card.role;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => {
                setSenderRole(card.role);
                setPage(1);
              }}
              className={`p-3.5 rounded-2xl border text-left transition-all shadow-2xs ${
                isActive ? card.activeCls : `${card.tone} hover:shadow-sm`
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider opacity-75">{card.label}</span>
                <Icon className="w-4 h-4 opacity-70" />
              </div>
              <p className="text-2xl font-black mt-1.5">{card.value}</p>
            </button>
          );
        })}
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-gray-700 uppercase tracking-wider">
            <Filter className="w-4 h-4 text-amber-500" />
            Filter Unified Push History
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={fetchLogs}
              className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV ({pagination.total})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          {/* Search */}
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search title, body, sender, venue, booking#..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
            />
          </div>

          {/* Sender Role */}
          <select
            value={senderRole}
            onChange={(e) => {
              setSenderRole(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          >
            <option value="all">All Senders / Roles</option>
            <option value="admin">Admin</option>
            <option value="subadmin">SubAdmin</option>
            <option value="owner">Venue Owner</option>
            <option value="vendor">Vendor</option>
            <option value="ambassador">Ambassador</option>
            <option value="system">System / Automated</option>
          </select>

          {/* Source / Event */}
          <select
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          >
            <option value="all">All Sources / Events</option>
            <option value="manual">Admin Manual Broadcast</option>
            <option value="owner_broadcast">Owner Broadcast</option>
            <option value="booking">Venue Booking Event</option>
            <option value="service_booking">Vendor Service Event</option>
            <option value="settlement">Payout Settlement</option>
            <option value="venue_remark">Ambassador Remark</option>
            <option value="topic">Topic Push</option>
            <option value="system">System Alert</option>
          </select>

          {/* Target Type */}
          <select
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          >
            <option value="all">All Target Types</option>
            <option value="all_devices">All Devices</option>
            <option value="customer">Customers</option>
            <option value="owner">Venue Owners</option>
            <option value="vendor">Vendors</option>
            <option value="user">Specific User</option>
            <option value="topic">Topic</option>
            <option value="all_customers">Owner Past Customers</option>
            <option value="active_bookings">Upcoming Bookings</option>
          </select>

          {/* Status */}
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          >
            <option value="all">All Delivery Status</option>
            <option value="sent">FCM Delivered</option>
            <option value="in_app_only">In-App Saved</option>
            <option value="partial">Partial FCM</option>
            <option value="failed">Failed</option>
          </select>

          {/* Date range */}
          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              title="From date"
              className="flex-1 min-w-0 px-2.5 py-2 text-xs border border-gray-200 rounded-xl bg-white"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              title="To date"
              className="flex-1 min-w-0 px-2.5 py-2 text-xs border border-gray-200 rounded-xl bg-white"
            />
          </div>
        </div>
      </div>

      {/* History Table */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-gray-900">
              All Push Notifications Log ({pagination.total})
            </h3>
            <p className="text-[11px] text-gray-400">
              Unified audit trail of notifications sent by Admin, SubAdmin, Venue Owners, Vendors &amp; Automated Events
            </p>
          </div>
          <div className="text-xs text-gray-500">
            FCM Success Devices: <strong className="text-green-600">{stats.totalSuccessDevices || 0}</strong>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/70 text-[10px] font-bold text-gray-500 uppercase">
                <th className="py-2.5 px-2">#</th>
                <th className="py-2.5 px-2">Date</th>
                <th className="py-2.5 px-2">Sender</th>
                <th className="py-2.5 px-2">Source</th>
                <th className="py-2.5 px-2">Title &amp; Message</th>
                <th className="py-2.5 px-2">Target / Venue</th>
                <th className="py-2.5 px-2">Delivery</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 px-2 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-gray-400">Loading push notification logs...</td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-gray-400">No push notifications match your current filters.</td>
                </tr>
              ) : (
                logs.map((log, idx) => {
                  const roleCls = ROLE_BADGE_MAP[log.senderRole] || ROLE_BADGE_MAP.system;
                  const statusMeta = STATUS_BADGE_MAP[log.status] || STATUS_BADGE_MAP.in_app_only;
                  const srNo = (pagination.page - 1) * (pagination.limit || 25) + idx + 1;
                  return (
                    <tr key={log._id} className="hover:bg-gray-50/60 transition-colors text-[11px]">
                      <td className="py-2.5 px-2 font-semibold text-gray-500">{srNo}</td>
                      <td className="py-2.5 px-2 whitespace-nowrap text-gray-500">
                        <div>{new Date(log.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })}</div>
                        <div className="text-[10px] text-gray-400">
                          {new Date(log.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <span className={`inline-block px-1.5 py-0.5 rounded-full text-[9.5px] font-bold uppercase border ${roleCls}`}>
                          {log.senderRole || 'system'}
                        </span>
                        <div className="font-semibold text-gray-800 mt-0.5 truncate max-w-[95px]">
                          {log.senderName || log.sender?.name || 'System'}
                        </div>
                        {(log.senderEmail || log.sender?.email) && (
                          <div className="text-[9.5px] text-gray-400 truncate max-w-[95px]">
                            {log.senderEmail || log.sender?.email}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 font-semibold rounded-md text-[10px] whitespace-nowrap">
                          {SOURCE_LABELS[log.source] || log.source || 'System'}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 max-w-[165px]">
                        <div className="flex items-start gap-1.5">
                          {log.imageUrl && (
                            <a href={log.imageUrl} target="_blank" rel="noopener noreferrer" className="shrink-0">
                              <img src={log.imageUrl} alt="" className="w-7 h-7 rounded-md object-cover border border-gray-200" />
                            </a>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-gray-900 truncate" title={log.title}>{log.title}</div>
                            <div className="text-[10.5px] text-gray-500 line-clamp-2" title={log.body}>{log.body}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 max-w-[105px]">
                        <div className="font-semibold text-gray-800 capitalize truncate">
                          {log.targetType === 'topic'
                            ? `Topic: ${log.targetValue}`
                            : `${log.targetType || 'User'}${log.targetRole ? ` (${log.targetRole})` : ''}`}
                        </div>
                        {(log.venueName || log.venue?.businessName) && (
                          <div className="text-[10px] text-amber-700 font-medium truncate">
                            {log.venueName || log.venue?.businessName}
                          </div>
                        )}
                        {log.bookingNumber && (
                          <div className="text-[9.5px] font-mono text-gray-500 truncate">#{log.bookingNumber}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <div className="text-gray-700 font-semibold">{log.recipientCount || 1} tgt</div>
                        <div className="text-[10px] text-green-600 font-bold">✓ {log.successCount || 0} FCM</div>
                        {log.failureCount > 0 && (
                          <div className="text-[10px] text-red-500 font-semibold">✗ {log.failureCount} Fail</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <span className={`inline-block px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border whitespace-nowrap ${statusMeta.cls}`}>
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailLog(log)}
                            className="p-1 border border-gray-200 rounded-md hover:bg-gray-50 text-gray-600"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {onResend && (
                            <button
                              type="button"
                              onClick={() => onResend(log)}
                              className="px-2 py-1 border border-amber-200 text-amber-700 hover:bg-amber-50 rounded-md font-bold text-[10.5px]"
                            >
                              Resend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.pages > 1 && (
          <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600">
            <span>
              Page <strong>{pagination.page}</strong> of <strong>{pagination.pages}</strong> ({pagination.total} logs)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-gray-200 disabled:opacity-40 hover:bg-gray-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.pages}
                onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                className="px-3 py-1 rounded-lg border border-gray-200 disabled:opacity-40 hover:bg-gray-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Log Detail Modal */}
      {detailLog && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailLog(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-slate-900 text-white">
              <div>
                <h4 className="font-bold text-sm">Push Notification Details</h4>
                <p className="text-[11px] text-slate-300">
                  {new Date(detailLog.createdAt).toLocaleString('en-IN')}
                </p>
              </div>
              <button type="button" onClick={() => setDetailLog(null)} className="p-1 hover:bg-white/10 rounded-full">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <span className="text-[10px] font-bold uppercase text-gray-400">Title</span>
                <p className="font-bold text-sm text-gray-900 mt-0.5">{detailLog.title}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-gray-400">Message Body</span>
                <p className="text-gray-700 mt-0.5 whitespace-pre-wrap">{detailLog.body}</p>
              </div>
              {detailLog.imageUrl && (
                <div>
                  <span className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Banner Image</span>
                  <a href={detailLog.imageUrl} target="_blank" rel="noopener noreferrer">
                    <img src={detailLog.imageUrl} alt="" className="w-full max-h-48 object-cover rounded-xl border border-gray-200" />
                  </a>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
                <div>
                  <span className="text-[10px] text-gray-400 block">Sender Role &amp; Name</span>
                  <span className="font-bold capitalize">{detailLog.senderRole}</span> — {detailLog.senderName || 'System'}
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 block">Source / Event</span>
                  <span className="font-bold">{SOURCE_LABELS[detailLog.source] || detailLog.source}</span>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 block">Target</span>
                  <span className="font-semibold">{detailLog.targetType} ({detailLog.targetValue || '-'})</span>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 block">Delivery Stats</span>
                  <span className="font-bold text-green-600">{detailLog.successCount || 0} FCM</span> /{' '}
                  <span className="font-semibold text-gray-700">{detailLog.recipientCount || 0} recipients</span>
                </div>
                {detailLog.link && (
                  <div className="col-span-2">
                    <span className="text-[10px] text-gray-400 block">Redirect Link</span>
                    <span className="font-mono text-amber-700 break-all">{detailLog.link}</span>
                  </div>
                )}
              </div>
            </div>
            <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-2">
              {onResend && (
                <button
                  type="button"
                  onClick={() => {
                    const item = detailLog;
                    setDetailLog(null);
                    onResend(item);
                  }}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-xs"
                >
                  Load in Composer &amp; Resend
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailLog(null)}
                className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold rounded-xl text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
