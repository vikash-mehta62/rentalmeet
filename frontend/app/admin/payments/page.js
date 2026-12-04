'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import {
  CreditCard, Search, Filter, Eye, X, Calendar, IndianRupee,
  CheckCircle, XCircle, Clock, AlertCircle, User, Building2,
  TrendingUp, Download, Plus, RefreshCw, History, Coins,
  ChevronLeft, ChevronRight
} from 'lucide-react';
import toast from 'react-hot-toast';
import InvoiceDownload from '@/components/booking/InvoiceDownload';
import PaymentHistoryModal from '@/components/admin/PaymentHistoryModal';

export default function AdminPayments() {
  const { token } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState([]);
  const [filteredPayments, setFilteredPayments] = useState([]);
  const [stats, setStats] = useState({ total: 0, paid: 0, pending: 0, failed: 0, refunded: 0, totalRevenue: 0, ownerEarnings: 0 });
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [ledgerAction, setLedgerAction] = useState(null);
  const [ledgerForm, setLedgerForm] = useState({ amount: '', note: '', txnId: '' });
  const [ledgerSubmitting, setLedgerSubmitting] = useState(false);
  const [historyBooking, setHistoryBooking] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsPeriod, setAnalyticsPeriod] = useState('all');
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [dateFilter, setDateFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('');
  const [fyFilter, setFyFilter] = useState('');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // Payment Initiated / Follow-up Leads Tab
  const [activeView, setActiveView] = useState('transactions'); // 'transactions' | 'attempts' | 'withdrawals'
  const [attempts, setAttempts] = useState([]);
  const [attemptsLoading, setAttemptsLoading] = useState(false);
  const [attemptsSummary, setAttemptsSummary] = useState({ initiated: 0, failed: 0, cancelled: 0, paid: 0, recoveredViaWebhook: 0, pendingFollowUp: 0 });
  const [attemptTypeFilter, setAttemptTypeFilter] = useState('all');
  const [attemptStatusFilter, setAttemptStatusFilter] = useState('all');
  const [attemptSearch, setAttemptSearch] = useState('');
  const [attemptPage, setAttemptPage] = useState(1);
  const [attemptTotalPages, setAttemptTotalPages] = useState(1);

  // Owner Wallet Withdrawal Requests Tab
  const [withdrawals, setWithdrawals] = useState([]);
  const [wdLoading, setWdLoading] = useState(false);
  const [wdSummary, setWdSummary] = useState({ pendingCount: 0, pendingAmount: 0, paidCount: 0, paidAmount: 0 });
  const [wdStatusFilter, setWdStatusFilter] = useState('all');

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => currentYear - i);
  // FY options: e.g. "2024-25"
  const fyOptions = Array.from({ length: 5 }, (_, i) => {
    const y = currentYear - i;
    return `${y}-${String(y + 1).slice(-2)}`;
  });

  useEffect(() => { if (token && showAnalytics) fetchAnalytics(); }, [token, analyticsPeriod, showAnalytics]);

  const fetchPaymentAttempts = async (pNum = 1) => {
    if (!token) return;
    setAttemptsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', pNum);
      params.set('limit', 20);
      if (attemptTypeFilter !== 'all') params.set('type', attemptTypeFilter);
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
    } catch (err) {
      console.error('Fetch payment attempts error:', err);
      toast.error('Failed to load payment attempts');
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
      }
    } catch {
      toast.error('Failed to update follow-up');
    }
  };

  useEffect(() => {
    if (token && activeView === 'attempts') {
      fetchPaymentAttempts(attemptPage);
    }
  }, [token, activeView, attemptPage, attemptTypeFilter, attemptStatusFilter, attemptSearch]);

  const fetchWithdrawals = async () => {
    if (!token) return;
    setWdLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/withdrawals?status=${wdStatusFilter}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setWithdrawals(data.withdrawals || []);
        if (data.summary) setWdSummary(data.summary);
      }
    } catch {
      toast.error('Failed to load withdrawal requests');
    } finally {
      setWdLoading(false);
    }
  };

  const handleProcessWithdrawal = async (wdId, nextStatus) => {
    let transactionRef = '';
    let rejectionReason = '';
    if (nextStatus === 'paid') {
      const ref = prompt('Enter Bank / UPI UTR / Transaction Reference (optional):', '');
      if (ref === null) return;
      transactionRef = ref;
    } else if (nextStatus === 'rejected') {
      const reason = prompt('Enter rejection reason for owner:', '');
      if (!reason || !reason.trim()) return;
      rejectionReason = reason.trim();
    }
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/withdrawals/${wdId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus, transactionRef, rejectionReason })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Withdrawal updated');
        fetchWithdrawals();
      } else {
        toast.error(data.message || 'Failed to update');
      }
    } catch {
      toast.error('Error processing withdrawal');
    }
  };

  useEffect(() => {
    if (token && activeView === 'withdrawals') {
      fetchWithdrawals();
    }
  }, [token, activeView, wdStatusFilter]);

  // Fetch payments when page changes
  useEffect(() => {
    if (token) {
      fetchPayments(page);
    }
  }, [token, page]);

  // Reset page to 1 when filters change. If page is already 1, manually fetch page 1.
  useEffect(() => {
    if (!token) return;
    if (page === 1) {
      fetchPayments(1);
    } else {
      setPage(1);
    }
  }, [token, statusFilter, dateFilter, yearFilter, fyFilter, customFrom, customTo, searchQuery]);

  const fetchPayments = async (pageNum = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', pageNum);
      params.set('limit', 10);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (dateFilter !== 'all') params.set('dateFilter', dateFilter);
      if (dateFilter === 'year' && yearFilter) params.set('year', yearFilter);
      if (dateFilter === 'fy' && fyFilter) params.set('fyYear', fyFilter.split('-')[0]);
      if (dateFilter === 'custom' && customFrom) params.set('from', customFrom);
      if (dateFilter === 'custom' && customTo) params.set('to', customTo);
      if (searchQuery) params.set('search', searchQuery);

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/admin/payments?${params.toString()}`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );
      const data = await response.json();
      if (data.success) {
        setPayments(data.payments);
        setFilteredPayments(data.payments);
        setTotalPages(data.totalPages || 1);
        setTotal(data.total || 0);
        if (data.stats) setStats(data.stats);
      }
    } catch (error) {
      console.error('Error fetching payments:', error);
      toast.error('Failed to load payments');
    } finally {
      setLoading(false);
    }
  };

  const fetchAnalytics = async () => {
    setAnalyticsLoading(true);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/admin/payments/venue-analytics?period=${analyticsPeriod}`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );
      const data = await res.json();
      if (data.success) setAnalytics(data);
    } catch (e) {
      console.error('Analytics fetch error:', e);
    } finally {
      setAnalyticsLoading(false);
    }
  };

  // filterPayments removed — backend handles all filtering

  // CSV Export — exports currently filtered data
  const exportCSV = async () => {
    if (filteredPayments.length === 0) { toast.error('No data to export'); return; }

    const loadToast = toast.loading('Preparing CSV export...');
    try {
      const params = new URLSearchParams();
      params.set('export', 'true');
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (dateFilter !== 'all') params.set('dateFilter', dateFilter);
      if (dateFilter === 'year' && yearFilter) params.set('year', yearFilter);
      if (dateFilter === 'fy' && fyFilter) params.set('fyYear', fyFilter.split('-')[0]);
      if (dateFilter === 'custom' && customFrom) params.set('from', customFrom);
      if (dateFilter === 'custom' && customTo) params.set('to', customTo);
      if (searchQuery) params.set('search', searchQuery);

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/admin/payments?${params.toString()}`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );
      const data = await response.json();
      if (!data.success || !data.payments || data.payments.length === 0) {
        toast.dismiss(loadToast);
        toast.error('No data to export');
        return;
      }

      // Build filename with active filter info
      let filterLabel = 'all';
      if (dateFilter === 'today') filterLabel = 'today';
      else if (dateFilter === 'week') filterLabel = 'this_week';
      else if (dateFilter === 'month') filterLabel = 'this_month';
      else if (dateFilter === 'year' && yearFilter) filterLabel = `year_${yearFilter}`;
      else if (dateFilter === 'fy' && fyFilter) filterLabel = `FY_${fyFilter}`;
      else if (dateFilter === 'custom' && customFrom && customTo) filterLabel = `${customFrom}_to_${customTo}`;
      if (statusFilter !== 'all') filterLabel += `_${statusFilter}`;

      const headers = [
        'S.No', 'Booking No', 'Payment ID', 'Order ID',
        'Customer', 'Email', 'Phone',
        'Venue', 'City',
        'Booking Date', 'Booking Type',
        'Base Price', 'GST', 'Platform Fee', 'Discount', 'Total Amount',
        'Owner Earnings', 'Payment Status', 'Booking Status',
        'Paid At', 'Created At'
      ];

      const rows = data.payments.map((p, i) => {
        const pb = p.priceBreakdown || {};
        return [
          i + 1,
          p.bookingNumber || 'N/A',
          p.paymentDetails?.razorpay_payment_id || 'N/A',
          p.paymentDetails?.razorpay_order_id || 'N/A',
          p.customer?.name || '',
          p.customer?.email || '',
          p.customerDetails?.phone || p.customer?.phone || '',
          p.venue?.businessName || '',
          p.venue?.location?.city || '',
          p.bookingDate ? new Date(p.bookingDate).toLocaleDateString('en-IN') : '',
          p.bookingType || '',
          pb.basePrice || 0,
          pb.gst || 0,
          pb.platformFee || 0,
          pb.discount || 0,
          p.amount || 0,
          p.ownerEarnings || 0,
          p.paymentStatus || '',
          p.status || '',
          p.paymentDetails?.paidAt ? new Date(p.paymentDetails.paidAt).toLocaleDateString('en-IN') : '',
          new Date(p.createdAt).toLocaleDateString('en-IN')
        ];
      });

      const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `payments_${filterLabel}_${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.dismiss(loadToast);
      toast.success(`${data.payments.length} records exported!`);
    } catch (error) {
      console.error('Export error:', error);
      toast.dismiss(loadToast);
      toast.error('Failed to export CSV');
    }
  };

  const openModal = (payment) => {
    setSelectedPayment(payment);
    setModalOpen(true);
  };

  const closeModal = () => {
    setSelectedPayment(null);
    setModalOpen(false);
    setLedgerAction(null);
    setLedgerForm({ amount: '', note: '', txnId: '' });
  };

  const handleLedgerSubmit = async (e) => {
    e.preventDefault();
    if (!selectedPayment || !ledgerAction) return;
    const amt = parseFloat(ledgerForm.amount);
    if (!amt || amt <= 0) return toast.error('Enter a valid amount');
    setLedgerSubmitting(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/bookings/${selectedPayment._id}/ledger/${ledgerAction}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ amount: amt, note: ledgerForm.note, txnId: ledgerForm.txnId })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(ledgerAction === 'payment' ? 'Payment recorded' : 'Refund recorded');
        setSelectedPayment(data.booking);
        setLedgerAction(null);
        setLedgerForm({ amount: '', note: '', txnId: '' });
        fetchPayments();
      } else {
        toast.error(data.message || 'Failed');
      }
    } catch (err) {
      toast.error('Something went wrong');
    } finally {
      setLedgerSubmitting(false);
    }
  };

  const getPaymentStatusBadge = (status) => {
    const badges = {
      paid: { bg: 'bg-green-100', text: 'text-green-700', icon: CheckCircle },
      pending: { bg: 'bg-yellow-100', text: 'text-yellow-700', icon: Clock },
      failed: { bg: 'bg-red-100', text: 'text-red-700', icon: XCircle },
      refunded: { bg: 'bg-gray-100', text: 'text-gray-700', icon: AlertCircle }
    };
    const badge = badges[status] || badges.pending;
    const Icon = badge.icon;
    return (
      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${badge.bg} ${badge.text} flex items-center gap-1 w-fit`}>
        <Icon className="w-3 h-3" />
        {status}
      </span>
    );
  };

  // stats come from backend — no frontend computation needed

  if (loading) {
    return (
      <AdminLayout title="Payments Management" subtitle="Loading payments...">
        <div className="flex items-center justify-center py-12">
          <div className="w-16 h-16 border-4 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout title="Payments Management" subtitle={`Showing ${filteredPayments.length} transactions`}>
      <PermissionGuard permission="payments">
        {/* View Switcher Tabs */}
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <button
            type="button"
            onClick={() => setActiveView('transactions')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
              activeView === 'transactions'
                ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                : 'bg-white text-gray-700 border-gray-200 hover:border-primary-400'
            }`}
          >
            Transactions &amp; Bookings
          </button>
          <button
            type="button"
            onClick={() => setActiveView('attempts')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 ${
              activeView === 'attempts'
                ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                : 'bg-white text-gray-700 border-gray-200 hover:border-primary-400'
            }`}
          >
            <span>Payment Initiated / Follow-up Leads</span>
            {attemptsSummary.pendingFollowUp > 0 && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeView === 'attempts' ? 'bg-white text-primary-700' : 'bg-amber-100 text-amber-800'
              }`}>
                {attemptsSummary.pendingFollowUp}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveView('withdrawals')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 ${
              activeView === 'withdrawals'
                ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                : 'bg-white text-gray-700 border-gray-200 hover:border-primary-400'
            }`}
          >
            <span>Owner Withdrawal Requests</span>
            {wdSummary.pendingCount > 0 && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeView === 'withdrawals' ? 'bg-white text-primary-700' : 'bg-emerald-100 text-emerald-800'
              }`}>
                {wdSummary.pendingCount}
              </span>
            )}
          </button>
        </div>

        {activeView === 'withdrawals' ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-amber-50 rounded-xl border border-amber-200 p-3">
                <p className="text-[11px] text-amber-700 font-semibold">Pending Requests</p>
                <p className="text-2xl font-black text-amber-800">{wdSummary.pendingCount}</p>
              </div>
              <div className="bg-orange-50 rounded-xl border border-orange-200 p-3">
                <p className="text-[11px] text-orange-700 font-semibold">Pending Amount</p>
                <p className="text-2xl font-black text-orange-800">₹{Number(wdSummary.pendingAmount || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-3">
                <p className="text-[11px] text-emerald-700 font-semibold">Total Paid Count</p>
                <p className="text-2xl font-black text-emerald-800">{wdSummary.paidCount}</p>
              </div>
              <div className="bg-teal-50 rounded-xl border border-teal-200 p-3">
                <p className="text-[11px] text-teal-700 font-semibold">Total Paid Amount</p>
                <p className="text-2xl font-black text-teal-800">₹{Number(wdSummary.paidAmount || 0).toLocaleString('en-IN')}</p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center justify-between gap-3 flex-wrap">
              <select
                value={wdStatusFilter}
                onChange={e => setWdStatusFilter(e.target.value)}
                className="px-3 py-2 border border-gray-200 rounded-lg text-xs font-semibold"
              >
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="paid">Paid</option>
                <option value="rejected">Rejected</option>
              </select>
              <button
                type="button"
                onClick={fetchWithdrawals}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-bold inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 uppercase font-bold">
                  <tr>
                    <th className="px-4 py-3">Request ID</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Bank / UPI Details</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">UTR / Reason</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {wdLoading ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">Loading withdrawals...</td></tr>
                  ) : withdrawals.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">No withdrawal requests found.</td></tr>
                  ) : (
                    withdrawals.map((w) => (
                      <tr key={w._id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-mono font-bold text-primary-700">{w.requestNumber}</td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-gray-900">{w.user?.name || 'Owner'}</p>
                          <p className="text-[11px] text-gray-500">{w.user?.phone || w.user?.email || ''}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-black text-gray-900">₹{Number(w.amount || 0).toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3 text-[11px] text-gray-600">
                          {w.bankSnapshot?.accountNumber && <div>A/C: {w.bankSnapshot.accountNumber} ({w.bankSnapshot.ifsc})</div>}
                          {w.bankSnapshot?.upiId && <div>UPI: {w.bankSnapshot.upiId}</div>}
                          {w.bankSnapshot?.accountHolderName && <div className="text-gray-400">{w.bankSnapshot.accountHolderName}</div>}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            w.status === 'paid' ? 'bg-emerald-100 text-emerald-700' :
                            w.status === 'approved' ? 'bg-blue-100 text-blue-700' :
                            w.status === 'rejected' ? 'bg-red-100 text-red-700' :
                            'bg-amber-100 text-amber-700'
                          }`}>
                            {w.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-gray-500">
                          {w.transactionRef || w.rejectionReason || w.adminNote || '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                          {['pending', 'approved'].includes(w.status) && (
                            <>
                              {w.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => handleProcessWithdrawal(w._id, 'approved')}
                                  className="px-2.5 py-1 rounded-lg bg-blue-100 text-blue-700 hover:bg-blue-200 font-bold text-[11px]"
                                >
                                  Approve
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleProcessWithdrawal(w._id, 'paid')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-bold text-[11px]"
                              >
                                Mark Paid
                              </button>
                              <button
                                type="button"
                                onClick={() => handleProcessWithdrawal(w._id, 'rejected')}
                                className="px-2.5 py-1 rounded-lg bg-red-100 text-red-700 hover:bg-red-200 font-bold text-[11px]"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeView === 'attempts' ? (
          <div className="space-y-5">
            {/* Summary Cards */}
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

            {/* Filters */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search user name, phone, email, plan, venue, order ID..."
                  value={attemptSearch}
                  onChange={(e) => { setAttemptSearch(e.target.value); setAttemptPage(1); }}
                  className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <select
                value={attemptTypeFilter}
                onChange={(e) => { setAttemptTypeFilter(e.target.value); setAttemptPage(1); }}
                className="px-3 py-2 border border-gray-200 rounded-lg text-xs font-semibold"
              >
                <option value="all">All Types</option>
                <option value="subscription">Subscriptions</option>
                <option value="venue_booking">Venue Bookings</option>
                <option value="service_booking">Vendor / Service Bookings</option>
              </select>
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
                onClick={() => fetchPaymentAttempts(attemptPage)}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-bold inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>

            {/* Table */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 uppercase font-bold">
                  <tr>
                    <th className="px-4 py-3">Date / Time</th>
                    <th className="px-4 py-3">User / Owner</th>
                    <th className="px-4 py-3">Type &amp; Item</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Attempt Status</th>
                    <th className="px-4 py-3">Order / Sub ID</th>
                    <th className="px-4 py-3">Follow-Up</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {attemptsLoading ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">Loading attempts...</td></tr>
                  ) : attempts.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">No payment attempts found.</td></tr>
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
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase mb-1 ${
                              a.type === 'subscription' ? 'bg-purple-100 text-purple-700' :
                              a.type === 'venue_booking' ? 'bg-blue-100 text-blue-700' :
                              'bg-amber-100 text-amber-700'
                            }`}>
                              {a.type.replace('_', ' ')}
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
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={attemptPage <= 1}
                  onClick={() => setAttemptPage((p) => p - 1)}
                  className="px-3 py-1.5 border rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  Prev
                </button>
                <span className="text-xs font-semibold text-gray-600">Page {attemptPage} / {attemptTotalPages}</span>
                <button
                  type="button"
                  disabled={attemptPage >= attemptTotalPages}
                  onClick={() => setAttemptPage((p) => p + 1)}
                  className="px-3 py-1.5 border rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        ) : (
        <>
        {/* Stats Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          <div className="bg-white rounded-lg shadow-soft border border-gray-100 p-3 min-w-0">
            <p className="text-xs text-gray-500 mb-1">Total</p>
            <p className="text-2xl font-bold text-dark-800">{stats.total}</p>
          </div>
          <div className="bg-green-50 rounded-lg shadow-soft border border-green-200 p-3 min-w-0">
            <p className="text-xs text-green-600 mb-1">Paid</p>
            <p className="text-2xl font-bold text-green-700">{stats.paid}</p>
          </div>
          <div className="bg-yellow-50 rounded-lg shadow-soft border border-yellow-200 p-3 min-w-0">
            <p className="text-xs text-yellow-600 mb-1">Pending</p>
            <p className="text-2xl font-bold text-yellow-700">{stats.pending}</p>
          </div>
          <div className="bg-red-50 rounded-lg shadow-soft border border-red-200 p-3 min-w-0">
            <p className="text-xs text-red-600 mb-1">Failed</p>
            <p className="text-2xl font-bold text-red-700">{stats.failed}</p>
          </div>
          <div className="bg-blue-50 rounded-lg shadow-soft border border-blue-200 p-3 min-w-0">
            <p className="text-xs text-blue-600 mb-1">Paid Amount</p>
            <p className="text-base font-bold text-blue-700 truncate">₹{stats.totalRevenue.toLocaleString('en-IN')}</p>
          </div>
          <div className="bg-teal-50 rounded-lg shadow-soft border border-teal-200 p-3 min-w-0">
            <p className="text-xs text-teal-600 mb-1">Owner Earnings</p>
            <p className="text-base font-bold text-teal-700 truncate">₹{stats.ownerEarnings.toLocaleString('en-IN')}</p>
          </div>
        </div>

      {/* ── Top Venues Analytics — collapsible tab ── */}
      <div className="mb-6">
        <button
          onClick={() => setShowAnalytics(p => !p)}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors border ${
            showAnalytics
              ? 'bg-primary-600 text-white border-primary-600'
              : 'bg-white text-gray-700 border-gray-200 hover:border-primary-400 hover:text-primary-600'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          Top Venues Performance
          {analytics?.summary && showAnalytics && (
            <span className="ml-1 text-xs opacity-80">· {analytics.summary.uniqueVenueCount} venues</span>
          )}
          <span className="ml-1 text-xs opacity-70">{showAnalytics ? '▲' : '▼'}</span>
        </button>

        {showAnalytics && (
      <div className="bg-white rounded-xl shadow-soft border border-gray-100 p-5 mt-3">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-gray-900">Top Venues Performance</h2>
            {analytics?.summary && (
              <span className="text-xs text-gray-500 ml-1">
                · {analytics.summary.uniqueVenueCount} venues · {analytics.summary.totalBookings} bookings
              </span>
            )}
          </div>
          <div className="flex gap-1.5">
            {[
              { val: 'all',   label: 'All Time' },
              { val: 'month', label: 'This Month' },
              { val: 'week',  label: 'This Week' },
              { val: 'year',  label: 'This Year' },
            ].map(opt => (
              <button key={opt.val} onClick={() => setAnalyticsPeriod(opt.val)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  analyticsPeriod === opt.val
                    ? 'bg-primary-500 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}>
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {analyticsLoading ? (
          <div className="flex items-center justify-center py-10">
            <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : analytics && analytics.topVenues && analytics.topVenues.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-xs text-gray-500 uppercase">
                  <th className="px-4 py-2.5 text-left">Sr. No.</th>
                  <th className="px-4 py-2.5 text-left">Venue</th>
                  <th className="px-4 py-2.5 text-center">Bookings</th>
                  <th className="px-4 py-2.5 text-center">Confirmed</th>
                  <th className="px-4 py-2.5 text-center">Completed</th>
                  <th className="px-4 py-2.5 text-center">Cancelled</th>
                  <th className="px-4 py-2.5 text-right">Total Revenue</th>
                  <th className="px-4 py-2.5 text-right">Paid Revenue</th>
                  <th className="px-4 py-2.5 text-right">Avg Booking</th>
                  <th className="px-4 py-2.5 text-right">Owner Earnings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {analytics.topVenues.map((v, i) => {
                  const total = v.totalBookings || 1;
                  const successRate = Math.round(((v.confirmedCount + v.completedCount) / total) * 100);
                  return (
                    <tr key={v._id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3">
                        <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                          i === 0 ? 'bg-yellow-100 text-yellow-700' :
                          i === 1 ? 'bg-gray-200 text-gray-600' :
                          i === 2 ? 'bg-orange-100 text-orange-600' :
                          'bg-gray-100 text-gray-500'
                        }`}>{i + 1}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0 overflow-hidden">
                            {v.venue?.images?.[0]?.url
                              ? <img src={v.venue.images[0].url} alt="" className="w-full h-full object-cover" />
                              : <Building2 className="w-4 h-4 text-gray-400" />}
                          </div>
                          <div>
                            <p className="font-semibold text-gray-800 text-xs">{v.venue?.businessName || 'Unknown'}</p>
                            <p className="text-xs text-gray-400">{v.venue?.location?.city}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="font-bold text-gray-800">{v.totalBookings}</span>
                        <div className="w-full bg-gray-200 rounded-full h-1 mt-1">
                          <div className="bg-primary-500 h-1 rounded-full" style={{ width: `${successRate}%` }} />
                        </div>
                        <p className="text-[10px] text-gray-400 mt-0.5">{successRate}% success</p>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs font-semibold">{v.confirmedCount}</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-semibold">{v.completedCount}</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-xs font-semibold">{v.cancelledCount}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-gray-800">₹{(v.totalRevenue || 0).toLocaleString()}</td>
                      <td className="px-4 py-3 text-right font-bold text-green-600">₹{(v.paidRevenue || 0).toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-gray-600">₹{Math.round(v.avgBookingValue || 0).toLocaleString()}</td>
                      <td className="px-4 py-3 text-right font-bold text-primary-600">₹{(v.ownerEarnings || 0).toLocaleString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-10 text-gray-400">
            <Building2 className="w-10 h-10 mx-auto mb-2 opacity-40" />
            <p className="text-sm">No data available</p>
          </div>
        )}
      </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg shadow-soft border border-gray-100 p-4 mb-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col md:flex-row gap-3">
            {/* Search */}
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="text"
                placeholder="Search by payment ID, customer, or venue..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
              />
            </div>
            {/* Status Filter */}
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white">
              <option value="all">All Status</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
            {/* CSV Export */}
            <button onClick={exportCSV}
              className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold text-sm transition-colors">
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </div>

          {/* Date Filters Row */}
          <div className="flex flex-wrap gap-2 items-center">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Filter by:</span>
            {[
              { val: 'all', label: 'All Time' },
              { val: 'today', label: 'Today' },
              { val: 'week', label: 'This Week' },
              { val: 'month', label: 'This Month' },
              { val: 'year', label: 'Year' },
              { val: 'fy', label: 'Financial Year' },
              { val: 'custom', label: 'Custom Range' },
            ].map(opt => (
              <button key={opt.val} onClick={() => setDateFilter(opt.val)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  dateFilter === opt.val ? 'bg-primary-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}>
                {opt.label}
              </button>
            ))}
            {dateFilter === 'year' && (
              <select value={yearFilter} onChange={e => setYearFilter(e.target.value)}
                className="px-3 py-1 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500">
                <option value="">Select Year</option>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            )}
            {dateFilter === 'fy' && (
              <select value={fyFilter} onChange={e => setFyFilter(e.target.value)}
                className="px-3 py-1 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500">
                <option value="">Select FY</option>
                {fyOptions.map(fy => <option key={fy} value={fy}>FY {fy}</option>)}
              </select>
            )}
            {dateFilter === 'custom' && (
              <div className="flex items-center gap-2">
                <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
                  className="px-3 py-1 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500" />
                <span className="text-gray-400 text-xs">to</span>
                <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
                  className="px-3 py-1 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500" />
              </div>
            )}
          </div>
          <p className="text-xs text-gray-500">Showing {filteredPayments.length} of {total} payments</p>
        </div>
      </div>

      {/* Payments Table */}
      <div className="bg-white rounded-lg shadow-soft border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Sr. No.</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Payment ID</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Customer</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Venue</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Amount</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Owner Gets</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Status</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Settlement</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Date</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan="10" className="px-6 py-8 text-center text-gray-500">
                    No payments found
                  </td>
                </tr>
              ) : (
                filteredPayments.map((payment, index) => (
                  <tr key={payment._id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <span className="font-semibold text-gray-700">{(page - 1) * 10 + index + 1}</span>
                    </td>
                    <td className="px-6 py-4">
                      {payment.paymentDetails?.razorpay_payment_id ? (
                        <p className="font-mono text-xs font-semibold text-dark-800">
                          {payment.paymentDetails.razorpay_payment_id.slice(0, 20)}...
                        </p>
                      ) : (
                        <p className="font-mono text-xs font-semibold text-gray-400">N/A</p>
                      )}
                      {payment.paymentDetails?.razorpay_order_id ? (
                        <p className="font-mono text-xs text-gray-500">
                          {payment.paymentDetails.razorpay_order_id.slice(0, 20)}...
                        </p>
                      ) : (
                        <p className="font-mono text-xs text-gray-400">N/A</p>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
                          <User className="w-4 h-4 text-blue-600" />
                        </div>
                        <div>
                          <p className="font-medium text-dark-800">{payment.customer?.name}</p>
                          <p className="text-xs text-gray-500">{payment.customer?.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-gray-200 flex items-center justify-center">
                          <Building2 className="w-4 h-4 text-gray-600" />
                        </div>
                        <div>
                          <p className="font-medium text-dark-800">{payment.venue?.businessName}</p>
                          <p className="text-xs text-gray-500">{payment.venue?.location?.city}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <p className="font-bold text-lg text-primary-600">₹{payment.amount?.toLocaleString()}</p>
                    </td>
                    <td className="px-6 py-4">
                      <p className="font-semibold text-green-600">₹{payment.ownerEarnings?.toLocaleString()}</p>
                    </td>
                    <td className="px-6 py-4">
                      {getPaymentStatusBadge(payment.paymentStatus)}
                    </td>
                    <td className="px-6 py-4">
                      {payment.paymentStatus === 'paid' && payment.status === 'completed' ? (
                        <div>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                             payment.settlementStatus === 'settled' ? 'bg-green-100 text-green-700' :
                             payment.settlementStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                          }`}>
                            {payment.settlementStatus || 'unsettled'}
                          </span>
                          {payment.settlementDetails?.transactionId && (
                            <p className="text-[10px] text-gray-400 font-mono mt-1 select-all truncate max-w-[80px]" title={payment.settlementDetails.transactionId}>
                              {payment.settlementDetails.transactionId}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-[10px] text-gray-400 italic">N/A</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-sm text-gray-700 flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-gray-400" />
                        {payment.paymentDetails?.paidAt 
                          ? new Date(payment.paymentDetails.paidAt).toLocaleDateString()
                          : new Date(payment.createdAt).toLocaleDateString()
                        }
                      </p>
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => openModal(payment)}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-sm font-semibold transition-colors"
                      >
                        <Eye className="w-4 h-4" />
                        View
                      </button>
                      <button
                        onClick={() => setHistoryBooking(payment)}
                        className="flex items-center gap-2 px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-semibold transition-colors"
                        title="Payment History"
                      >
                        <History className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-5">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed bg-white"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm text-gray-600 font-medium bg-white px-3 py-1.5 rounded-xl border border-gray-200">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed bg-white"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Payment Details Modal */}
      {modalOpen && selectedPayment && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-dark-800">Payment Details</h2>
                <p className="text-sm text-gray-600">Transaction ID: #{selectedPayment._id.slice(-8).toUpperCase()}</p>
              </div>
              <div className="flex items-center gap-2">
                <InvoiceDownload booking={selectedPayment} userRole="admin" />
                <button
                  onClick={closeModal}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-6">
              {/* Payment Status */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600 mb-1">Payment Status</p>
                  {getPaymentStatusBadge(selectedPayment.paymentStatus)}
                </div>
                <div className="text-right">
                  <p className="text-sm text-gray-600 mb-1">Total Amount</p>
                  <p className="text-3xl font-bold text-primary-600">₹{selectedPayment.amount?.toLocaleString()}</p>
                </div>
              </div>

              {/* Razorpay Payment Details */}
              <div className="bg-gradient-to-r from-blue-50 to-purple-50 rounded-lg p-4 border border-blue-200">
                <h3 className="text-lg font-semibold mb-3 text-blue-900 flex items-center gap-2">
                  <CreditCard className="w-5 h-5" />
                  Razorpay Transaction Details
                </h3>
                <div className="grid grid-cols-1 gap-3 text-sm">
                  <div className="bg-white rounded-lg p-3">
                    <p className="text-gray-600 mb-1">Payment ID</p>
                    <p className="font-mono text-xs font-semibold text-gray-900 break-all">
                      {selectedPayment.paymentDetails?.razorpay_payment_id || 'N/A'}
                    </p>
                  </div>
                  <div className="bg-white rounded-lg p-3">
                    <p className="text-gray-600 mb-1">Order ID</p>
                    <p className="font-mono text-xs font-semibold text-gray-900 break-all">
                      {selectedPayment.paymentDetails?.razorpay_order_id || 'N/A'}
                    </p>
                  </div>
                  {selectedPayment.paymentDetails?.paidAt && (
                    <div className="bg-white rounded-lg p-3">
                      <p className="text-gray-600 mb-1">Payment Date & Time</p>
                      <p className="font-semibold text-gray-900">
                        {new Date(selectedPayment.paymentDetails.paidAt).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Financial Breakdown */}
              <div className="bg-gradient-to-r from-green-50 to-teal-50 rounded-lg p-4 border border-green-200">
                <h3 className="text-lg font-semibold mb-3 text-green-900 flex items-center gap-2">
                  <IndianRupee className="w-5 h-5" />
                  Financial Breakdown
                </h3>
                <div className="space-y-3">
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center">
                    <span className="text-gray-700">Total Amount Paid</span>
                    <span className="text-xl font-bold text-primary-600">
                      ₹{selectedPayment.amount?.toLocaleString()}
                    </span>
                  </div>
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center">
                    <div>
                      <span className="text-gray-700">Platform Fee</span>
                    </div>
                    <span className="text-xl font-bold text-purple-600">
                      ₹{selectedPayment.commission?.toLocaleString()}
                    </span>
                  </div>
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center border-2 border-green-300">
                    <span className="text-lg font-semibold text-gray-900">Owner Receives</span>
                    <span className="text-2xl font-bold text-green-600">
                      ₹{selectedPayment.ownerEarnings?.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Settlement Payout Details */}
                {selectedPayment.paymentStatus === 'paid' && selectedPayment.status === 'completed' && (
                  <div className="bg-gradient-to-r from-purple-50 to-indigo-50 rounded-lg p-4 border border-purple-200 space-y-3">
                    <h3 className="text-lg font-semibold text-purple-900 flex items-center gap-2">
                      <Coins className="w-5 h-5" />
                      Payout Settlement Details
                    </h3>
                    
                    <div className="grid grid-cols-2 gap-4 text-sm bg-white rounded-lg p-3">
                      <div>
                        <p className="text-gray-500 text-xs">Settlement Status</p>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize inline-block mt-1 ${
                          selectedPayment.settlementStatus === 'settled' ? 'bg-green-100 text-green-700' :
                          selectedPayment.settlementStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                        }`}>
                          {selectedPayment.settlementStatus || 'unsettled'}
                        </span>
                      </div>
                      <div>
                        <p className="text-gray-500 text-xs">Payout Amount (Excl. Platform Fee)</p>
                        <p className="font-bold text-gray-900 mt-1">₹{selectedPayment.ownerEarnings?.toLocaleString('en-IN')}</p>
                      </div>
                      {selectedPayment.settlementDetails?.transactionId && (
                        <div className="col-span-2">
                          <p className="text-gray-500 text-xs">Reference ID / Txn Hash</p>
                          <code className="text-xs font-mono bg-gray-50 px-1.5 py-0.5 rounded block mt-1 break-all select-all text-gray-800">
                            {selectedPayment.settlementDetails.transactionId}
                          </code>
                        </div>
                      )}
                      {selectedPayment.settlementDetails?.remarks && (
                        <div className="col-span-2">
                          <p className="text-gray-500 text-xs">Details / Remarks</p>
                          <p className="text-xs text-gray-700 mt-1 italic">{selectedPayment.settlementDetails.remarks}</p>
                        </div>
                      )}
                      {selectedPayment.settlementDetails?.settledAt && (
                        <div className="col-span-2">
                          <p className="text-gray-500 text-xs">Settled Date & Time</p>
                          <p className="text-xs font-semibold text-gray-800 mt-1">
                            {new Date(selectedPayment.settlementDetails.settledAt).toLocaleString('en-IN')}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Owner Bank details preview */}
                    <div className="bg-white rounded-lg p-3 text-xs space-y-2 border border-gray-100">
                      <p className="font-bold text-gray-800">Linked Bank Account Details</p>
                      {selectedPayment.venue?.bankDetails ? (
                        <div className="grid grid-cols-2 gap-2 text-gray-600">
                          <p>Holder: <span className="font-semibold text-gray-800">{selectedPayment.venue.bankDetails.accountHolderName || '—'}</span></p>
                          <p>Bank: <span className="font-semibold text-gray-800">{selectedPayment.venue.bankDetails.bankName || '—'}</span></p>
                          <p>A/C No: <span className="font-semibold text-gray-800">
                            {selectedPayment.venue.bankDetails.accountNumber ? `••••••••${selectedPayment.venue.bankDetails.accountNumber.slice(-4)}` : '—'}
                          </span></p>
                          <p>IFSC: <span className="font-semibold text-gray-800">{selectedPayment.venue.bankDetails.ifscCode || '—'}</span></p>
                        </div>
                      ) : (
                        <p className="text-red-500 italic">No bank account linked to this venue.</p>
                      )}
                    </div>

                    {/* Action Buttons for Admin */}
                    {selectedPayment.settlementStatus !== 'settled' && (
                      <div className="flex gap-2 pt-2">
                        <button
                          onClick={async () => {
                            try {
                              const loadingToast = toast.loading('Attempting automatic settlement...');
                              const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/bookings/${selectedPayment._id}/settle`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                                body: JSON.stringify({ method: 'automatic' })
                              });
                              const rData = await res.json();
                              toast.dismiss(loadingToast);
                              if (rData.success) {
                                toast.success('Payout automatic settlement completed successfully!');
                                setSelectedPayment(rData.booking);
                                fetchPayments();
                              } else {
                                toast.error(rData.message || 'Settlement failed. Please check bank details.');
                                fetchPayments();
                              }
                            } catch (err) {
                              toast.error('Network error triggering settlement.');
                            }
                          }}
                          className="flex-1 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm"
                        >
                          Retry Auto-Payout
                        </button>
                        
                        <button
                          onClick={() => {
                            const txn = prompt('Enter manual bank transaction reference/UTN ID:');
                            if (txn === null) return;
                            const remark = prompt('Enter manual settlement remarks (optional):', 'Settled manually after verification');
                            if (remark === null) return;
                            
                            (async () => {
                              try {
                                const loadingToast = toast.loading('Recording manual settlement...');
                                const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/bookings/${selectedPayment._id}/settle`, {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                                  body: JSON.stringify({ method: 'manual', transactionId: txn, remarks: remark })
                                });
                                const rData = await res.json();
                                toast.dismiss(loadingToast);
                                if (rData.success) {
                                  toast.success('Booking payout marked settled successfully!');
                                  setSelectedPayment(rData.booking);
                                  fetchPayments();
                                } else {
                                  toast.error(rData.message || 'Action failed.');
                                }
                              } catch (err) {
                                toast.error('Network error.');
                              }
                            })();
                          }}
                          className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-bold transition-colors border border-gray-200"
                        >
                          Mark Settled Manually
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Customer Details */}
              <div className="bg-blue-50 rounded-lg p-4">
                <h3 className="text-lg font-semibold mb-3 text-blue-900 flex items-center gap-2">
                  <User className="w-5 h-5" />
                  Customer Information
                </h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-gray-600">Name</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.customer?.name}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Email</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.customer?.email}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Phone</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.customerDetails?.phone || selectedPayment.customer?.phone}</p>
                  </div>
                  {selectedPayment.customerDetails?.eventType && (
                    <div>
                      <p className="text-gray-600">Event Type</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.customerDetails.eventType}</p>
                    </div>
                  )}
                  {selectedPayment.customerDetails?.guestCount && (
                    <div>
                      <p className="text-gray-600">Guest Count</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.customerDetails.guestCount} Guests</p>
                    </div>
                  )}
                </div>
                {selectedPayment.customerDetails?.specialRequirements && (
                  <div className="mt-3 pt-3 border-t border-blue-200">
                    <p className="text-gray-600 text-xs mb-1">Special Requirements:</p>
                    <p className="text-sm text-gray-900">{selectedPayment.customerDetails.specialRequirements}</p>
                  </div>
                )}
              </div>

              {/* Venue Details */}
              <div className="bg-orange-50 rounded-lg p-4">
                <h3 className="text-lg font-semibold mb-3 text-orange-900 flex items-center gap-2">
                  <Building2 className="w-5 h-5" />
                  Venue Information
                </h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-gray-600">Venue Name</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.venue?.businessName}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Location</p>
                    <p className="font-semibold text-gray-900">
                      {selectedPayment.venue?.location?.city}, {selectedPayment.venue?.location?.area}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-600">Owner</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.venue?.owner?.name}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Owner Contact</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.venue?.owner?.phone}</p>
                  </div>
                </div>
              </div>

              {/* Booking Details */}
              <div>
                <h3 className="text-lg font-semibold mb-3">Booking Information</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                  <div className="col-span-2 md:col-span-1 bg-yellow-50/50 p-3 rounded-lg border border-yellow-100">
                    <p className="text-gray-500 text-xs font-semibold">Booking Date & Time</p>
                    <p className="font-bold text-gray-900 mt-1 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-primary-500" />
                      {new Date(selectedPayment.bookingDate).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric'
                      })}
                    </p>
                    <p className="text-xs text-gray-600 mt-0.5 flex items-center gap-1 font-medium">
                      <Clock className="w-3.5 h-3.5 text-primary-500" />
                      {selectedPayment.startTime} - {selectedPayment.endTime}
                    </p>
                  </div>
                  <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                    <p className="text-gray-500 text-xs font-semibold">Booked On (Creation Date)</p>
                    <p className="font-bold text-gray-955 mt-1">
                      {new Date(selectedPayment.createdAt).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </p>
                  </div>
                  <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                    <p className="text-gray-500 text-xs font-semibold">Booking Type</p>
                    <p className="font-bold text-gray-955 mt-1 capitalize">{selectedPayment.bookingType}</p>
                  </div>
                </div>
              </div>

              {/* Cancellation & Refund Details */}
              {selectedPayment.status === 'cancelled' && (
                <div className="bg-red-50 rounded-xl p-4 border border-red-200 text-xs">
                  <p className="font-bold text-red-800 mb-2 flex items-center gap-1.5 font-sans">
                    <XCircle className="w-4 h-4 text-red-600" /> Cancellation & Refund Details
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-gray-500 text-xs">Cancelled By</p>
                      <p className="font-semibold text-gray-900 capitalize">
                        {selectedPayment.cancelledByRole || 'system'} 
                        {selectedPayment.cancellationType ? ` (${selectedPayment.cancellationType})` : ''}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500 text-xs">Cancellation Reason</p>
                      <p className="font-semibold text-gray-900">
                        {selectedPayment.cancellationReason || 'No reason provided'}
                      </p>
                    </div>
                    {selectedPayment.paymentStatus === 'refunded' || selectedPayment.refundDetails?.refundStatus ? (
                      <>
                        <div>
                          <p className="text-gray-500 text-xs">Refund Status</p>
                          <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold capitalize mt-0.5 ${
                            selectedPayment.refundDetails?.refundStatus === 'processed' || selectedPayment.paymentStatus === 'refunded'
                              ? 'bg-purple-100 text-purple-700'
                              : selectedPayment.refundDetails?.refundStatus === 'failed'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-yellow-100 text-yellow-700'
                          }`}>
                            {selectedPayment.refundDetails?.refundStatus || (selectedPayment.paymentStatus === 'refunded' ? 'processed' : 'pending')}
                          </span>
                        </div>
                        <div>
                          <p className="text-gray-500 text-xs">Refund Amount</p>
                          <p className="font-semibold text-gray-900">
                            ₹{(selectedPayment.refundDetails?.refundAmount || 0).toLocaleString()}
                          </p>
                        </div>
                        {selectedPayment.refundDetails?.refundId && (
                          <div>
                            <p className="text-gray-500 text-xs">Refund ID</p>
                            <code className="font-mono text-xs bg-white border px-1 rounded">
                              {selectedPayment.refundDetails.refundId}
                            </code>
                          </div>
                        )}
                        {selectedPayment.refundDetails?.refundedAt && (
                          <div>
                            <p className="text-gray-500 text-xs">Refunded At</p>
                            <p className="font-semibold text-gray-900">
                              {new Date(selectedPayment.refundDetails.refundedAt).toLocaleString('en-IN')}
                            </p>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="col-span-2">
                        <p className="text-xs text-gray-500 italic">No refund processed (Booking was unpaid or pending at cancellation)</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── Payment Ledger (Admin) ── */}
              {(() => {
                const ledger = selectedPayment.paymentLedger;
                const amountDue = ledger?.amountDue ?? selectedPayment.amount;
                const totalPaid = ledger?.totalPaid ?? 0;
                const refundDue = ledger?.refundDue ?? 0;
                const txns = ledger?.transactions || [];
                const adjustments = ledger?.adjustments || [];
                return (
                  <div className="border-2 border-gray-200 rounded-xl overflow-hidden">
                    {/* Header */}
                    <div className="bg-gray-50 px-5 py-3 flex items-center justify-between border-b border-gray-200">
                      <h3 className="font-bold text-gray-800 flex items-center gap-2"><History className="w-4 h-4" />Payment Ledger</h3>
                      <div className="flex gap-2">
                        <button onClick={() => setLedgerAction('payment')} className="px-3 py-1.5 bg-green-500 hover:bg-green-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1">
                          <Plus className="w-3.5 h-3.5" /> Record Payment
                        </button>
                        <button onClick={() => setLedgerAction('refund')} className="px-3 py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1">
                          <RefreshCw className="w-3.5 h-3.5" /> Record Refund
                        </button>
                      </div>
                    </div>

                    {/* Balance Summary */}
                    <div className="grid grid-cols-3 divide-x divide-gray-200 bg-white">
                      <div className="p-4 text-center">
                        <p className="text-xs text-gray-500 mb-1">Total Amount</p>
                        <p className="text-xl font-black text-gray-900">₹{selectedPayment.amount?.toLocaleString()}</p>
                      </div>
                      <div className="p-4 text-center bg-green-50">
                        <p className="text-xs text-gray-500 mb-1">Total Paid</p>
                        <p className="text-xl font-black text-green-600">₹{totalPaid.toLocaleString()}</p>
                      </div>
                      <div className={`p-4 text-center ${refundDue > 0 ? 'bg-blue-50' : amountDue > 0 ? 'bg-red-50' : 'bg-green-50'}`}>
                        <p className="text-xs text-gray-500 mb-1">{refundDue > 0 ? '🔵 Refund Due' : amountDue > 0 ? '🔴 Balance Due' : '✅ Balance Due'}</p>
                        <p className={`text-xl font-black ${refundDue > 0 ? 'text-blue-600' : amountDue > 0 ? 'text-red-600' : 'text-green-600'}`}>
                          {refundDue > 0 ? `₹${refundDue.toLocaleString()}` : amountDue > 0 ? `₹${amountDue.toLocaleString()}` : 'Fully Paid'}
                        </p>
                      </div>
                    </div>

                    {/* Record Payment/Refund Form */}
                    {ledgerAction && (
                      <form onSubmit={handleLedgerSubmit} className="border-t border-gray-200 p-4 bg-white">
                        <p className="text-sm font-bold text-gray-800 mb-3">
                          {ledgerAction === 'payment' ? '💵 Record Manual Payment (Cash/Cheque/Bank Transfer)' : '↩️ Record Refund'}
                        </p>
                        <div className="grid grid-cols-3 gap-3 mb-3">
                          <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Amount (₹) *</label>
                            <input type="number" required min="1" value={ledgerForm.amount} onChange={e => setLedgerForm({...ledgerForm, amount: e.target.value})}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500"
                              placeholder={ledgerAction === 'payment' ? `Due: ₹${amountDue}` : `Refund: ₹${refundDue}`} />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Txn Ref / UTR</label>
                            <input type="text" value={ledgerForm.txnId} onChange={e => setLedgerForm({...ledgerForm, txnId: e.target.value})}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500"
                              placeholder="UTR / Cheque No." />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Note</label>
                            <input type="text" value={ledgerForm.note} onChange={e => setLedgerForm({...ledgerForm, note: e.target.value})}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500"
                              placeholder="Cash / NEFT / UPI..." />
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button type="submit" disabled={ledgerSubmitting}
                            className={`px-4 py-2 text-white rounded-lg text-sm font-semibold disabled:opacity-60 ${ledgerAction === 'payment' ? 'bg-green-500 hover:bg-green-600' : 'bg-blue-500 hover:bg-blue-600'}`}>
                            {ledgerSubmitting ? 'Saving...' : ledgerAction === 'payment' ? 'Save Payment' : 'Save Refund'}
                          </button>
                          <button type="button" onClick={() => setLedgerAction(null)} className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-semibold hover:bg-gray-50">Cancel</button>
                        </div>
                      </form>
                    )}

                    {/* Transaction History */}
                    <div className="border-t border-gray-200 p-4 bg-white">
                      <p className="text-xs font-bold text-gray-600 mb-3">Transaction History</p>
                      {txns.length === 0 && adjustments.length === 0 ? (
                        <p className="text-xs text-gray-400 text-center py-3">No transactions recorded yet</p>
                      ) : (
                        <div className="space-y-3">
                          {adjustments.map((adj, i) => (
                            <div key={`adj-${i}`} className="flex items-start gap-3 text-xs p-3 bg-orange-50 rounded-lg border border-orange-100">
                              <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-sm ${adj.difference > 0 ? 'bg-orange-200 text-orange-700' : 'bg-blue-200 text-blue-700'}`}>
                                {adj.difference > 0 ? '▲' : '▼'}
                              </div>
                              <div className="flex-1">
                                <p className="font-bold text-gray-800">Booking Modified</p>
                                <p className="text-gray-600">{adj.difference > 0 ? `+₹${adj.difference.toLocaleString()} additional due` : `₹${Math.abs(adj.difference).toLocaleString()} refund due`}</p>
                                <p className="text-gray-400 mt-0.5">{new Date(adj.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                              </div>
                              <div className="text-right text-gray-500">
                                <p>₹{adj.oldAmount?.toLocaleString()}</p>
                                <p className="text-gray-400">→</p>
                                <p className="font-bold text-gray-800">₹{adj.newAmount?.toLocaleString()}</p>
                              </div>
                            </div>
                          ))}
                          {txns.filter(t => t.type !== 'adjustment' && !t.txnId?.startsWith('BOOKING-')).map((txn, i) => (
                            <div key={`txn-${i}`} className={`flex items-start gap-3 text-xs p-3 rounded-lg border ${['payment','manual_payment'].includes(txn.type) ? 'bg-green-50 border-green-100' : 'bg-red-50 border-red-100'}`}>
                              <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${['payment','manual_payment'].includes(txn.type) ? 'bg-green-200' : 'bg-red-200'}`}>
                                {['payment','manual_payment'].includes(txn.type) ? <CheckCircle className="w-4 h-4 text-green-700" /> : <XCircle className="w-4 h-4 text-red-700" />}
                              </div>
                              <div className="flex-1">
                                <p className="font-bold text-gray-800">
                                  {txn.type === 'payment' ? 'Online Payment (Razorpay)' : txn.type === 'manual_payment' ? 'Manual Payment' : 'Refund Processed'}
                                </p>
                                {txn.txnId && <p className="text-gray-500 font-mono">{txn.txnId}</p>}
                                {txn.note && <p className="text-gray-600">{txn.note}</p>}
                                <p className="text-gray-400 mt-0.5">{new Date(txn.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                              </div>
                              <p className={`font-black text-base ${['payment','manual_payment'].includes(txn.type) ? 'text-green-600' : 'text-red-600'}`}>
                                {['payment','manual_payment'].includes(txn.type) ? '+' : '-'}₹{txn.amount?.toLocaleString()}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      {/* Payment History Modal */}
      {historyBooking && (
        <PaymentHistoryModal
          booking={historyBooking}
          token={token}
          onClose={() => setHistoryBooking(null)}
          onUpdate={(updated) => {
            setHistoryBooking(updated);
            setPayments(prev => prev.map(p => p._id === updated._id ? updated : p));
          }}
        />
      )}
        </>
        )}
      </PermissionGuard>
    </AdminLayout>
  );
}
