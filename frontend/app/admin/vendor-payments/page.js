'use client';

import { useEffect, useState } from 'react';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import StateCityFilter from '@/components/common/StateCityFilter';
import { Search, Download, Coins, Clock, CheckCircle, AlertCircle, Eye, X, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { matchesDateRange } from '@/lib/csvExport';

const fmtRs = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const BADGE = {
  paid: 'bg-green-100 text-green-700',
  pending: 'bg-yellow-100 text-yellow-700',
  failed: 'bg-red-100 text-red-700'
};

export default function AdminVendorPaymentsPage() {
  const { token } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState([]);
  const [stats, setStats] = useState({
    total: 0, paid: 0, refunded: 0, pending: 0, failed: 0, cancelled: 0, paidAmount: 0, refundedAmount: 0, pendingAmount: 0, failedAmount: 0, cancelledAmount: 0, vendorPayout: 0
  });
  const [search, setSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [settlementFilter, setSettlementFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedVendorBank, setSelectedVendorBank] = useState(null);
  const [bankModalOpen, setBankModalOpen] = useState(false);

  // Shifted Vendor / Service Bookings Initiated & Follow-up Leads
  const [activeView, setActiveView] = useState('transactions'); // 'transactions' | 'leads'
  const [attempts, setAttempts] = useState([]);
  const [attemptsLoading, setAttemptsLoading] = useState(false);
  const [attemptsSummary, setAttemptsSummary] = useState({ initiated: 0, failed: 0, cancelled: 0, paid: 0, recoveredViaWebhook: 0, pendingFollowUp: 0 });
  const [attemptStatusFilter, setAttemptStatusFilter] = useState('all');
  const [attemptSearch, setAttemptSearch] = useState('');
  const [attemptPage, setAttemptPage] = useState(1);
  const [attemptTotalPages, setAttemptTotalPages] = useState(1);

  const viewBankDetails = async (vendorId) => {
    if (!vendorId) return toast.error('No vendor linked to this service booking.');
    try {
      const loadingToast = toast.loading('Loading vendor bank details...');
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/vendors/${vendorId}/profile`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      toast.dismiss(loadingToast);
      if (json.success && json.profile?.bankDetails) {
        setSelectedVendorBank({
          vendorName: json.vendor?.name || 'Vendor',
          ...json.profile.bankDetails
        });
        setBankModalOpen(true);
      } else {
        toast.error('No bank details linked for this vendor profile.');
      }
    } catch {
      toast.error('Failed to load bank details.');
    }
  };

  const fetchPayments = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (paymentStatus !== 'all') params.set('paymentStatus', paymentStatus);
      if (stateFilter !== 'all') params.set('state', stateFilter);
      if (cityFilter !== 'all') params.set('city', cityFilter);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/vendor-payments?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setPayments(data.payments || []);
        setStats(data.stats || stats);
      } else {
        toast.error(data.message || 'Failed to load vendor payments');
      }
    } catch (e) {
      toast.error('Failed to load vendor payments');
    } finally {
      setLoading(false);
    }
  };

  const fetchVendorAttempts = async (pNum = 1) => {
    if (!token) return;
    setAttemptsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', pNum);
      params.set('limit', 20);
      params.set('type', 'service_booking');
      if (attemptStatusFilter !== 'all') params.set('status', attemptStatusFilter);
      if (attemptSearch.trim()) params.set('search', attemptSearch.trim());
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/payment-attempts?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setAttempts(data.attempts || []);
        setAttemptTotalPages(data.totalPages || 1);
        if (data.summary) setAttemptsSummary(data.summary);
      }
    } catch {
      toast.error('Failed to load vendor payment leads');
    } finally {
      setAttemptsLoading(false);
    }
  };

  const handleUpdateFollowUp = async (id, followUpStatus) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/payment-attempts/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ followUpStatus })
      });
      const data = await res.json();
      if (data.success) {
        setAttempts((prev) => prev.map((a) => (a._id === id ? { ...a, followUpStatus } : a)));
        toast.success('Follow-up status updated');
      } else {
        toast.error(data.message || 'Failed to update');
      }
    } catch {
      toast.error('Update failed');
    }
  };

  useEffect(() => {
    if (token) fetchPayments();
  }, [token, paymentStatus, stateFilter, cityFilter, startDate, endDate]);

  useEffect(() => {
    if (token) fetchVendorAttempts(attemptPage);
  }, [token, activeView, attemptPage, attemptStatusFilter, attemptSearch]);

  const categoryOptions = Array.from(
    new Set(payments.map((p) => p.serviceSnapshot?.category || p.service?.category).filter(Boolean))
  ).sort();

  const displayedPayments = payments.filter((p) => {
    const cat = p.serviceSnapshot?.category || p.service?.category || '';
    if (categoryFilter !== 'all' && cat.toLowerCase() !== categoryFilter.toLowerCase()) return false;
    if (settlementFilter !== 'all' && (p.settlementStatus || 'unsettled') !== settlementFilter) return false;
    return true;
  });

  const handleExportCSV = () => {
    const rows = [
      ['#', 'Booking No', 'Vendor', 'Vendor Email', 'Customer', 'Customer Email', 'Service', 'Category', 'State', 'City', 'Total', 'Platform Fee+GST', 'Vendor Payout', 'Payment Status', 'Paid At', 'Settlement Status', 'Settled Reference', 'Settled At'],
      ...displayedPayments.map((p, idx) => {
        const meta = p.paymentMeta || {};
        const feeGst = (meta.platformFee || 0) + (meta.platformFeeGST || 0);
        return [
          idx + 1,
          p.bookingNumber || '',
          p.vendor?.name || '',
          p.vendor?.email || '',
          p.customerInfo?.name || '',
          p.customerInfo?.email || '',
          p.serviceSnapshot?.title || p.service?.title || '',
          p.serviceSnapshot?.category || p.service?.category || '',
          p.service?.state || '',
          p.service?.city || '',
          meta.total || 0,
          feeGst,
          meta.vendorPayout || 0,
          p.paymentStatus || 'pending',
          p.paymentDetails?.paidAt ? new Date(p.paymentDetails.paidAt).toLocaleString('en-IN') : '',
          p.settlementStatus || 'unsettled',
          p.settlementDetails?.transactionId || '',
          p.settlementDetails?.settledAt ? new Date(p.settlementDetails.settledAt).toLocaleString('en-IN') : '',
        ];
      })
    ];
    const csv = rows.map(r => r.map(c => `"${c ?? ''}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `Vendor_Payments_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    toast.success('CSV downloaded');
  };

  return (
    <AdminLayout title="Service Payments" subtitle={activeView === 'leads' ? `Service checkout leads (${attemptsSummary.pendingFollowUp || 0} pending follow-up)` : `Showing ${payments.length} service payment records`}>
      <PermissionGuard permission="vendorPayments">
        {/* View Switcher Tabs */}
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <button
            type="button"
            onClick={() => setActiveView('transactions')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 ${
              activeView === 'transactions'
                ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                : 'bg-white text-gray-700 border-gray-200 hover:border-primary-400'
            }`}
          >
            <span>Service Payments</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
              activeView === 'transactions' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-700'
            }`}>
              {stats.total || 0}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('leads')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 ${
              activeView === 'leads'
                ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                : 'bg-white text-gray-700 border-gray-200 hover:border-primary-400'
            }`}
          >
            <span>Vendor Payment Leads (Initiated / Follow-up)</span>
            {attemptsSummary.pendingFollowUp > 0 && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeView === 'leads' ? 'bg-white text-primary-700' : 'bg-amber-100 text-amber-800'
              }`}>
                {attemptsSummary.pendingFollowUp}
              </span>
            )}
          </button>
        </div>

        {activeView === 'leads' ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="bg-amber-50 rounded-xl border border-amber-200 p-3">
                <p className="text-[11px] text-amber-700 font-semibold">Initiated (Drop-off)</p>
                <p className="text-2xl font-black text-amber-800">{attemptsSummary.initiated}</p>
              </div>
              <div className="bg-orange-50 rounded-xl border border-orange-200 p-3">
                <p className="text-[11px] text-orange-700 font-semibold">Cancelled</p>
                <p className="text-2xl font-black text-orange-800">{attemptsSummary.cancelled}</p>
              </div>
              <div className="bg-red-50 rounded-xl border border-red-200 p-3">
                <p className="text-[11px] text-red-700 font-semibold">Failed</p>
                <p className="text-2xl font-black text-red-800">{attemptsSummary.failed}</p>
              </div>
              <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-3">
                <p className="text-[11px] text-emerald-700 font-semibold">Paid</p>
                <p className="text-2xl font-black text-emerald-800">{attemptsSummary.paid}</p>
              </div>
              <div className="bg-indigo-50 rounded-xl border border-indigo-200 p-3">
                <p className="text-[11px] text-indigo-700 font-semibold">Webhook Recovered</p>
                <p className="text-2xl font-black text-indigo-800">{attemptsSummary.recoveredViaWebhook}</p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search user name, phone, email, service, order ID..."
                  value={attemptSearch}
                  onChange={(e) => { setAttemptSearch(e.target.value); setAttemptPage(1); }}
                  className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <select
                value={attemptStatusFilter}
                onChange={(e) => { setAttemptStatusFilter(e.target.value); setAttemptPage(1); }}
                className="px-3 py-2 border border-gray-200 rounded-lg text-xs font-semibold"
              >
                <option value="all">All Attempt Status</option>
                <option value="initiated">Initiated (Not Paid)</option>
                <option value="cancelled">Cancelled</option>
                <option value="failed">Failed</option>
                <option value="paid">Paid</option>
              </select>
              <button
                type="button"
                onClick={() => fetchVendorAttempts(attemptPage)}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-bold inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 uppercase font-bold">
                  <tr>
                    <th className="px-4 py-3">Date / Time</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Service Booking</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Attempt Status</th>
                    <th className="px-4 py-3">Order / Pay ID</th>
                    <th className="px-4 py-3">Follow-Up</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {attemptsLoading ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">Loading vendor leads...</td></tr>
                  ) : attempts.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">No vendor payment leads found.</td></tr>
                  ) : (
                    attempts.map((a) => {
                      const u = a.user || a.userSnapshot || {};
                      return (
                        <tr key={a._id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                            {new Date(a.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-gray-900">{u.name || a.userSnapshot?.name || 'Guest'}</p>
                            <p className="text-[11px] text-gray-500">{u.phone || a.userSnapshot?.phone || '—'}</p>
                            <p className="text-[10px] text-gray-400">{u.email || a.userSnapshot?.email || ''}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase mb-1 bg-amber-100 text-amber-700">
                              SERVICE BOOKING
                            </span>
                            <p className="font-semibold text-gray-800">{a.targetTitle || '—'}</p>
                          </td>
                          <td className="px-4 py-3 text-right font-black text-gray-900">
                            ₹{Number(a.amount || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              a.status === 'paid' ? 'bg-emerald-100 text-emerald-700' :
                              a.status === 'failed' ? 'bg-red-100 text-red-700' :
                              a.status === 'cancelled' ? 'bg-orange-100 text-orange-700' :
                              'bg-amber-100 text-amber-700'
                            }`}>
                              {a.status}
                            </span>
                            {a.recoveredViaWebhook && (
                              <span className="ml-1 inline-block px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">
                                Webhook Recovered
                              </span>
                            )}
                            {a.failureReason && (
                              <p className="text-[10px] text-red-500 mt-0.5 max-w-[180px] truncate" title={a.failureReason}>
                                {a.failureReason}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-[10px] text-gray-500">
                            {a.razorpayOrderId || a.razorpaySubscriptionId || '—'}
                            {a.razorpayPaymentId && <div className="text-emerald-600">{a.razorpayPaymentId}</div>}
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={a.followUpStatus || 'pending'}
                              onChange={(e) => handleUpdateFollowUp(a._id, e.target.value)}
                              className="px-2 py-1 border border-gray-200 rounded-lg text-[11px] font-semibold bg-white"
                            >
                              <option value="pending">Pending</option>
                              <option value="contacted">Contacted</option>
                              <option value="converted">Converted</option>
                              <option value="closed">Closed</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {attemptTotalPages > 1 && (
              <div className="flex justify-center items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={attemptPage <= 1}
                  onClick={() => setAttemptPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border text-xs font-bold disabled:opacity-40 bg-white"
                >
                  Prev
                </button>
                <span className="text-xs font-semibold text-gray-600">Page {attemptPage} of {attemptTotalPages}</span>
                <button
                  type="button"
                  disabled={attemptPage >= attemptTotalPages}
                  onClick={() => setAttemptPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg border text-xs font-bold disabled:opacity-40 bg-white"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        ) : (
        <>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mb-5">
          <button type="button" onClick={() => setPaymentStatus('all')}
            className={`text-left bg-white border border-gray-200 rounded-xl p-3 hover:shadow-sm transition-all ${paymentStatus === 'all' ? 'ring-2 ring-primary-400' : ''}`}>
            <p className="text-[11px] text-gray-500 font-semibold">Total</p>
            <p className="text-xl font-bold text-gray-900">{stats.total || 0}</p>
          </button>
          <button type="button" onClick={() => setPaymentStatus('paid')}
            className={`text-left bg-green-50 border border-green-200 rounded-xl p-3 hover:shadow-sm transition-all ${paymentStatus === 'paid' ? 'ring-2 ring-green-500' : ''}`}>
            <p className="text-[11px] text-green-700 font-semibold">Paid ({stats.paid || 0})</p>
            <p className="text-lg font-bold text-green-700 truncate">{fmtRs(stats.paidAmount)}</p>
          </button>
          <button type="button" onClick={() => setPaymentStatus('refunded')}
            className={`text-left bg-indigo-50 border border-indigo-200 rounded-xl p-3 hover:shadow-sm transition-all ${paymentStatus === 'refunded' ? 'ring-2 ring-indigo-500' : ''}`}>
            <p className="text-[11px] text-indigo-700 font-semibold">Refunded ({stats.refunded || 0})</p>
            <p className="text-lg font-bold text-indigo-700 truncate">{fmtRs(stats.refundedAmount || 0)}</p>
          </button>
          <button type="button" onClick={() => setPaymentStatus('pending')}
            className={`text-left bg-yellow-50 border border-yellow-200 rounded-xl p-3 hover:shadow-sm transition-all ${paymentStatus === 'pending' ? 'ring-2 ring-yellow-500' : ''}`}>
            <p className="text-[11px] text-yellow-700 font-semibold">Pending ({stats.pending || 0})</p>
            <p className="text-lg font-bold text-yellow-700 truncate">{fmtRs(stats.pendingAmount)}</p>
          </button>
          <button type="button" onClick={() => setPaymentStatus('failed')}
            className={`text-left bg-red-50 border border-red-200 rounded-xl p-3 hover:shadow-sm transition-all ${paymentStatus === 'failed' ? 'ring-2 ring-red-500' : ''}`}>
            <p className="text-[11px] text-red-700 font-semibold">Failed ({stats.failed || 0})</p>
            <p className="text-lg font-bold text-red-700 truncate">{fmtRs(stats.failedAmount || 0)}</p>
          </button>
          <button type="button" onClick={() => setPaymentStatus('cancelled')}
            className={`text-left bg-orange-50 border border-orange-200 rounded-xl p-3 hover:shadow-sm transition-all ${paymentStatus === 'cancelled' ? 'ring-2 ring-orange-500' : ''}`}>
            <p className="text-[11px] text-orange-700 font-semibold">Cancelled ({stats.cancelled || 0})</p>
            <p className="text-lg font-bold text-orange-800 truncate">{fmtRs(stats.cancelledAmount || 0)}</p>
          </button>
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
            <p className="text-[11px] text-blue-700 font-semibold">Vendor Payout</p>
            <p className="text-lg font-bold text-blue-700 truncate">{fmtRs(stats.vendorPayout)}</p>
          </div>
        </div>

        <div className="bg-white border border-gray-200/80 rounded-xl p-4 mb-5 space-y-3 shadow-soft">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="flex-1 min-w-[240px] relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchPayments()}
                placeholder="Search booking no, vendor, customer, payment id..."
                className="w-full h-10 pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 outline-none bg-white"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(startDate || endDate || categoryFilter !== 'all' || settlementFilter !== 'all' || stateFilter !== 'all' || cityFilter !== 'all' || search) && (
                <button type="button" onClick={() => { setStartDate(''); setEndDate(''); setCategoryFilter('all'); setSettlementFilter('all'); setStateFilter('all'); setCityFilter('all'); setSearch(''); }}
                  className="h-10 px-3 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg">
                  Clear
                </button>
              )}
              <button onClick={fetchPayments} className="h-10 px-4 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-sm font-semibold">
                Search
              </button>
              <button onClick={handleExportCSV} disabled={displayedPayments.length === 0}
                className="inline-flex items-center gap-2 h-10 px-4 bg-green-500 hover:bg-green-600 text-white rounded-lg text-sm font-semibold disabled:opacity-50">
                <Download className="w-4 h-4" /> CSV
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-gray-100">
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value)}
              className="h-[38px] px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white font-medium"
            >
              <option value="all">All Status</option>
              <option value="paid">Paid</option>
              <option value="refunded">Refunded</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled Bookings</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-[38px] px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white font-medium"
            >
              <option value="all">All Categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <select
              value={settlementFilter}
              onChange={(e) => setSettlementFilter(e.target.value)}
              className="h-[38px] px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white font-medium"
            >
              <option value="all">All Settlements</option>
              <option value="unsettled">Unsettled</option>
              <option value="settled">Settled</option>
              <option value="failed">Failed</option>
            </select>
            <StateCityFilter
              stateValue={stateFilter}
              cityValue={cityFilter}
              onStateChange={setStateFilter}
              onCityChange={setCityFilter}
              extraStates={payments.map((p) => p.service?.state).filter(Boolean)}
              extraCities={payments.map((p) => ({ state: p.service?.state, city: p.service?.city })).filter((x) => x.city)}
            />
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-gray-500">From</span>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                className="h-[38px] px-2.5 border border-gray-300 rounded-lg text-xs bg-white" />
              <span className="text-xs text-gray-500">To</span>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                className="h-[38px] px-2.5 border border-gray-300 rounded-lg text-xs bg-white" />
            </div>
          </div>
        </div>

        <div className="bg-white border border-gray-100 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  {['Sr. No.', 'Booking No', 'Vendor', 'Customer', 'Service', 'Total', 'Platform Fee + GST', 'Vendor Payout', 'Payment', 'Paid At', 'Settlement', 'Actions'].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={12} className="px-4 py-10 text-center text-gray-400">Loading...</td></tr>
                ) : displayedPayments.length === 0 ? (
                  <tr><td colSpan={12} className="px-4 py-10 text-center text-gray-400">No vendor payments found</td></tr>
                ) : (
                  displayedPayments.map((p, idx) => {
                    const meta = p.paymentMeta || {};
                    const feeGst = (meta.platformFee || 0) + (meta.platformFeeGST || 0);
                    return (
                      <tr key={p._id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 text-xs text-gray-500">{idx + 1}</td>
                        <td className="px-4 py-3"><code className="text-xs font-semibold text-primary-600">{p.bookingNumber || '—'}</code></td>
                        <td className="px-4 py-3">
                          <p className="text-xs font-semibold text-gray-800">{p.vendor?.name || '—'}</p>
                          <p className="text-xs text-gray-400">{p.vendor?.companyName || p.vendor?.email || '—'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-xs font-semibold text-gray-800">{p.customerInfo?.name || '—'}</p>
                          <p className="text-xs text-gray-400">{p.customerInfo?.email || '—'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-xs font-semibold text-gray-800">{p.serviceSnapshot?.title || p.service?.title || '—'}</p>
                          <p className="text-xs text-gray-400">{p.serviceSnapshot?.category || p.service?.category || '—'}</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-bold text-gray-900">{fmtRs(meta.total)}</td>
                        <td className="px-4 py-3 text-xs text-purple-700 font-semibold">{fmtRs(feeGst)}</td>
                        <td className="px-4 py-3 text-xs text-blue-700 font-bold">{fmtRs(meta.vendorPayout)}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${BADGE[p.paymentStatus] || BADGE.pending}`}>
                            {p.paymentStatus || 'pending'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-600">
                          {p.paymentDetails?.paidAt ? new Date(p.paymentDetails.paidAt).toLocaleString('en-IN') : '—'}
                        </td>
                        <td className="px-4 py-3">
                          {p.paymentStatus === 'paid' && p.status === 'completed' ? (
                            <div>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                                p.settlementStatus === 'settled' ? 'bg-green-100 text-green-700' :
                                p.settlementStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                              }`}>
                                {p.settlementStatus || 'unsettled'}
                              </span>
                              {p.settlementDetails?.transactionId && (
                                <p className="text-[10px] text-gray-400 font-mono mt-1 select-all truncate max-w-[80px]" title={p.settlementDetails.transactionId}>
                                  {p.settlementDetails.transactionId}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10px] text-gray-400 italic">N/A</span>
                          )}
                        </td>
                        <td className="px-4 py-3 space-y-1 md:space-y-0 md:space-x-1 whitespace-nowrap flex flex-wrap gap-1">
                          <button
                            onClick={() => viewBankDetails(p.vendor?._id)}
                            className="px-2 py-1 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-xs font-semibold flex items-center gap-1"
                            title="View Vendor Bank Details"
                          >
                            <Eye className="w-3 h-3" /> Bank Info
                          </button>
                          {p.paymentStatus === 'paid' && p.status === 'completed' && p.settlementStatus !== 'settled' && (
                            <>
                              <button
                                onClick={async () => {
                                  try {
                                    const loadingToast = toast.loading('Attempting automatic settlement...');
                                    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/service-bookings/${p._id}/settle`, {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                                      body: JSON.stringify({ method: 'automatic' })
                                    });
                                    const rData = await res.json();
                                    toast.dismiss(loadingToast);
                                    if (rData.success) {
                                      toast.success('Automatic service payout completed successfully!');
                                      fetchPayments();
                                    } else {
                                      toast.error(rData.message || 'Settlement failed. Check bank details.');
                                      fetchPayments();
                                    }
                                  } catch (err) {
                                    toast.error('Network error.');
                                  }
                                }}
                                className="px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs font-bold"
                              >
                                Retry Auto
                              </button>
                              
                              <button
                                onClick={() => {
                                  const txn = prompt('Enter manual transaction ID / UTN reference:');
                                  if (txn === null) return;
                                  const remark = prompt('Enter manual settlement remarks (optional):', 'Settled manually');
                                  if (remark === null) return;
                                  
                                  (async () => {
                                    try {
                                      const loadingToast = toast.loading('Marking manual payout...');
                                      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/service-bookings/${p._id}/settle`, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                                        body: JSON.stringify({ method: 'manual', transactionId: txn, remarks: remark })
                                      });
                                      const rData = await res.json();
                                      toast.dismiss(loadingToast);
                                      if (rData.success) {
                                        toast.success('Service payout marked settled!');
                                        fetchPayments();
                                      } else {
                                        toast.error(rData.message || 'Action failed.');
                                      }
                                    } catch (err) {
                                      toast.error('Network error.');
                                    }
                                  })();
                                }}
                                className="px-2 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-xs font-bold"
                              >
                                Manual Settle
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Vendor Bank Details Modal */}
        {bankModalOpen && selectedVendorBank && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
              <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4 flex items-center justify-between text-white">
                <div>
                  <h3 className="font-bold text-lg">Vendor Bank Details</h3>
                  <p className="text-xs text-blue-100">{selectedVendorBank.vendorName}</p>
                </div>
                <button
                  onClick={() => { setBankModalOpen(false); setSelectedVendorBank(null); }}
                  className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-4 text-sm text-gray-700">
                <div className="bg-gray-50 rounded-lg p-4 space-y-2.5">
                  <div className="flex justify-between border-b border-gray-100 pb-1.5">
                    <span className="text-gray-500">Account Holder Name</span>
                    <span className="font-semibold text-gray-900">{selectedVendorBank.accountHolderName || '—'}</span>
                  </div>
                  <div className="flex justify-between border-b border-gray-100 pb-1.5">
                    <span className="text-gray-500">Bank Name</span>
                    <span className="font-semibold text-gray-900">{selectedVendorBank.bankName || '—'}</span>
                  </div>
                  <div className="flex justify-between border-b border-gray-100 pb-1.5">
                    <span className="text-gray-500">Branch Name</span>
                    <span className="font-semibold text-gray-900">{selectedVendorBank.branchName || '—'}</span>
                  </div>
                  <div className="flex justify-between border-b border-gray-100 pb-1.5">
                    <span className="text-gray-500">Account Number</span>
                    <span className="font-mono font-semibold text-gray-900 select-all">{selectedVendorBank.accountNumber || '—'}</span>
                  </div>
                  <div className="flex justify-between border-b border-gray-100 pb-1.5">
                    <span className="text-gray-500">IFSC Code</span>
                    <span className="font-mono font-semibold text-gray-900 select-all">{selectedVendorBank.ifsc || '—'}</span>
                  </div>
                  <div className="flex justify-between border-b border-gray-100 pb-1.5">
                    <span className="text-gray-500">Account Type</span>
                    <span className="font-semibold text-gray-900 capitalize">{selectedVendorBank.accountType || '—'}</span>
                  </div>
                  {selectedVendorBank.upiId && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">UPI ID</span>
                      <span className="font-mono font-semibold text-gray-900 select-all">{selectedVendorBank.upiId}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="bg-gray-50 px-6 py-3 flex justify-end border-t border-gray-100">
                <button
                  onClick={() => { setBankModalOpen(false); setSelectedVendorBank(null); }}
                  className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-lg text-xs font-semibold transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
        </>
        )}
      </PermissionGuard>
    </AdminLayout>
  );
}
