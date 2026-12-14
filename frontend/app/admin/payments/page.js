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
import AdminPaymentDetailModal from '@/components/admin/AdminPaymentDetailModal';
import { downloadSubscriptionInvoice } from '@/lib/subscriptionInvoice';

export default function AdminPayments() {
  const { token } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState([]);
  const [filteredPayments, setFilteredPayments] = useState([]);
  const [stats, setStats] = useState({ total: 0, paid: 0, pending: 0, failed: 0, refunded: 0, cancelled: 0, totalRevenue: 0, ownerEarnings: 0, typeCounts: { all: 0, venue: 0, service: 0, subscription: 0 } });
  const [tabCounts, setTabCounts] = useState({ all: 0, venue: 0, service: 0, subscription: 0 });
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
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
      params.set('excludeType', 'service_booking');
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
  }, [token, statusFilter, typeFilter, dateFilter, yearFilter, fyFilter, customFrom, customTo, searchQuery]);

  const fetchPayments = async (pageNum = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', pageNum);
      params.set('limit', 10);
      params.set('excludeType', 'service');
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (typeFilter !== 'all') params.set('type', typeFilter);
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
        if (data.stats) {
          setStats(data.stats);
          if (data.stats.typeCounts) setTabCounts(data.stats.typeCounts);
        }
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
      params.set('excludeType', 'service');
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (typeFilter !== 'all') params.set('type', typeFilter);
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
      let filterLabel = typeFilter !== 'all' ? `${typeFilter}_` : '';
      if (dateFilter === 'today') filterLabel += 'today';
      else if (dateFilter === 'week') filterLabel += 'this_week';
      else if (dateFilter === 'month') filterLabel += 'this_month';
      else if (dateFilter === 'year' && yearFilter) filterLabel += `year_${yearFilter}`;
      else if (dateFilter === 'fy' && fyFilter) filterLabel += `FY_${fyFilter}`;
      else if (dateFilter === 'custom' && customFrom && customTo) filterLabel += `${customFrom}_to_${customTo}`;
      else filterLabel += 'all';
      if (statusFilter !== 'all') filterLabel += `_${statusFilter}`;

      const headers = [
        'S.No', 'Type', 'Ref / Booking / Sub No', 'Payment ID', 'Order ID',
        'Customer / Owner', 'Email', 'Phone',
        'Venue / Service / Plan', 'City / Cycle',
        'Event / Start Date', 'Base Price', 'GST', 'Platform Fee', 'Discount', 'Total Amount',
        'Owner / Vendor Gets', 'Payment Status', 'Item Status',
        'Paid At', 'Created At'
      ];

      const rows = data.payments.map((p, i) => {
        const pb = p.priceBreakdown || {};
        const isSvc = p.bookingType === 'service';
        const isSub = p.bookingType === 'subscription';
        const entityName = isSub
          ? (p.planName || p.venue?.businessName || 'Subscription')
          : isSvc
          ? (p.service?.title || 'Vendor Service')
          : (p.venue?.businessName || 'Venue');
        const payeeGets = isSub ? 0 : (p.vendorEarnings ?? p.ownerEarnings ?? 0);
        return [
          i + 1,
          (p.bookingType || 'venue').toUpperCase(),
          p.bookingNumber || p.subscriptionId || 'N/A',
          p.paymentDetails?.razorpay_payment_id || 'N/A',
          p.paymentDetails?.razorpay_order_id || p.razorpaySubscriptionId || 'N/A',
          p.customer?.name || p.customerInfo?.name || p.owner?.name || '',
          p.customer?.email || p.customerInfo?.email || p.owner?.email || '',
          p.customerDetails?.phone || p.customerInfo?.phone || p.customer?.phone || '',
          entityName,
          isSub ? (p.billingCycle || '') : (p.venue?.location?.city || p.service?.city || ''),
          (p.bookingDate || p.startDate) ? new Date(p.bookingDate || p.startDate).toLocaleDateString('en-IN') : '',
          pb.basePrice || p.pricing?.subtotal || 0,
          pb.gst || (p.pricing?.serviceCGST || 0) + (p.pricing?.serviceSGST || 0) + (p.pricing?.platformFeeGST || 0) || 0,
          pb.platformFeeTotal || pb.platformFee || (p.pricing?.platformFee || 0) + (p.pricing?.platformFeeGST || 0) || 0,
          pb.discount || p.coupon?.discountAmount || 0,
          p.amount || 0,
          payeeGets,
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
      <AdminLayout title="Venue Payments" subtitle="Loading payments...">
        <div className="flex items-center justify-center py-12">
          <div className="w-16 h-16 border-4 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout title="Venue Payments" subtitle={`Showing ${filteredPayments.length} transactions`}>
      <PermissionGuard permission="payments">
        {/* View Switcher Tabs — Dedicated tabs for Venues, Vendor Services & Subscriptions */}
        <div className="flex flex-wrap items-center gap-2 mb-5">
          {[
            { id: 'all', label: 'All Transactions', count: tabCounts.all },
            { id: 'venue', label: 'Venue Bookings', count: tabCounts.venue },
            { id: 'subscription', label: 'Subscriptions', count: tabCounts.subscription }
          ].map((t) => {
            const active = activeView === 'transactions' && typeFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveView('transactions');
                  setTypeFilter(t.id);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 ${
                  active
                    ? t.id === 'subscription'
                      ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                      : t.id === 'service'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-primary-600 text-white border-primary-600 shadow-sm'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-primary-400'
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                    active ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  {t.count || 0}
                </span>
              </button>
            );
          })}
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
                    <th className="px-4 py-3">Partner</th>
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
                          <div className="flex items-center gap-1.5">
                            <p className="font-bold text-gray-900">{w.user?.name || (w.role === 'vendor' ? 'Vendor' : 'Owner')}</p>
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              w.role === 'vendor' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                            }`}>
                              {w.role === 'vendor' ? 'Vendor' : 'Owner'}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-500">{w.user?.phone || w.user?.email || ''}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-black text-gray-900">₹{Number(w.amount || 0).toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3 text-[11px] text-gray-600">
                          {(w.bankSnapshot?.bankName || w.bankSnapshot?.accountType) && (
                            <div className="font-semibold text-gray-800">
                              {w.bankSnapshot.bankName || 'Bank'}
                              {w.bankSnapshot.accountType ? ` (${w.bankSnapshot.accountType})` : ''}
                            </div>
                          )}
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
        {/* Stats Cards — Complete Breakup matching Total */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <button type="button" onClick={() => setStatusFilter('all')}
            className={`text-left bg-white rounded-xl shadow-soft border border-gray-200 p-3 min-w-0 hover:shadow-md transition-all ${statusFilter === 'all' ? 'ring-2 ring-primary-400' : ''}`}>
            <p className="text-[11px] font-semibold text-gray-500 mb-1">Total Txns</p>
            <p className="text-2xl font-bold text-dark-800">{stats.total || 0}</p>
          </button>
          <button type="button" onClick={() => setStatusFilter('paid')}
            className={`text-left bg-green-50 rounded-xl shadow-soft border border-green-200 p-3 min-w-0 hover:shadow-md transition-all ${statusFilter === 'paid' ? 'ring-2 ring-green-500' : ''}`}>
            <p className="text-[11px] font-semibold text-green-700 mb-1">Paid</p>
            <p className="text-2xl font-bold text-green-700">{stats.paid || 0}</p>
          </button>
          <button type="button" onClick={() => setStatusFilter('refunded')}
            className={`text-left bg-indigo-50 rounded-xl shadow-soft border border-indigo-200 p-3 min-w-0 hover:shadow-md transition-all ${statusFilter === 'refunded' ? 'ring-2 ring-indigo-500' : ''}`}>
            <p className="text-[11px] font-semibold text-indigo-700 mb-1">Refunded</p>
            <p className="text-2xl font-bold text-indigo-700">{stats.refunded || 0}</p>
            {Number(stats.refundedAmount || 0) > 0 && (
              <p className="text-[10px] font-semibold text-indigo-600 truncate">₹{Number(stats.refundedAmount).toLocaleString('en-IN')}</p>
            )}
          </button>
          <button type="button" onClick={() => setStatusFilter('pending')}
            className={`text-left bg-yellow-50 rounded-xl shadow-soft border border-yellow-200 p-3 min-w-0 hover:shadow-md transition-all ${statusFilter === 'pending' ? 'ring-2 ring-yellow-500' : ''}`}>
            <p className="text-[11px] font-semibold text-yellow-700 mb-1">Pending</p>
            <p className="text-2xl font-bold text-yellow-700">{stats.pending || 0}</p>
          </button>
          <button type="button" onClick={() => setStatusFilter('failed')}
            className={`text-left bg-red-50 rounded-xl shadow-soft border border-red-200 p-3 min-w-0 hover:shadow-md transition-all ${statusFilter === 'failed' ? 'ring-2 ring-red-500' : ''}`}>
            <p className="text-[11px] font-semibold text-red-700 mb-1">Failed</p>
            <p className="text-2xl font-bold text-red-700">{stats.failed || 0}</p>
          </button>
          <button type="button" onClick={() => setStatusFilter('cancelled')}
            className={`text-left bg-orange-50 rounded-xl shadow-soft border border-orange-200 p-3 min-w-0 hover:shadow-md transition-all ${statusFilter === 'cancelled' ? 'ring-2 ring-orange-500' : ''}`}
            title="Filter bookings whose booking status is Cancelled">
            <p className="text-[11px] font-semibold text-orange-700 mb-1">Cancelled Bookings</p>
            <p className="text-2xl font-bold text-orange-800">{stats.cancelled || 0}</p>
          </button>
          <div className="bg-blue-50 rounded-xl shadow-soft border border-blue-200 p-3 min-w-0">
            <p className="text-[11px] font-semibold text-blue-700 mb-1">Paid Amount</p>
            <p className="text-base font-bold text-blue-700 truncate">₹{Number(stats.totalRevenue || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="bg-teal-50 rounded-xl shadow-soft border border-teal-200 p-3 min-w-0">
            <p className="text-[11px] font-semibold text-teal-700 mb-1">Owner Earnings</p>
            <p className="text-base font-bold text-teal-700 truncate">₹{Number(stats.ownerEarnings || 0).toLocaleString('en-IN')}</p>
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
      <div className="bg-white rounded-xl shadow-soft border border-gray-200/80 p-4 mb-6">
        <div className="flex flex-col gap-3">
          {/* Type-wise Filter Pills */}
          <div className="flex flex-wrap items-center gap-2 pb-2.5 border-b border-gray-100">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider mr-1">Payment Type:</span>
            {[
              { id: 'all', label: `All Types (${stats.typeCounts?.all ?? stats.total ?? 0})` },
              { id: 'venue', label: `Venue Bookings (${stats.typeCounts?.venue ?? 0})` },
              { id: 'subscription', label: `Subscriptions (${stats.typeCounts?.subscription ?? 0})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  typeFilter === t.id
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col md:flex-row flex-wrap gap-3 items-stretch md:items-center">
            {/* Search */}
            <div className="flex-1 min-w-[240px] relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search by payment ID, customer, venue, or plan..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-10 pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 text-sm outline-none"
              />
            </div>
            {/* Type Select */}
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}
              className="h-10 px-3.5 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white text-sm font-medium">
              <option value="all">All Types</option>
              <option value="venue">Venue Bookings</option>
              <option value="subscription">Subscriptions</option>
            </select>
            {/* Status Filter */}
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white text-sm font-medium">
              <option value="all">All Status</option>
              <option value="paid">Paid</option>
              <option value="refunded">Refunded</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled Bookings</option>
            </select>
            {/* CSV Export */}
            <button onClick={exportCSV}
              className="flex items-center gap-2 h-10 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold text-sm transition-colors">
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
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">#</th>
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">Payment / Order ID</th>
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">
                  {typeFilter === 'subscription' ? 'Owner' : 'Customer'}
                </th>
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">
                  {typeFilter === 'subscription' ? 'Plan' : typeFilter === 'service' ? 'Service' : 'Venue / Service / Plan'}
                </th>
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">Amount</th>
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">
                  {typeFilter === 'subscription' ? 'Share' : typeFilter === 'service' ? 'Vendor' : 'Gets'}
                </th>
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">Status</th>
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">
                  {typeFilter === 'subscription' ? 'Validity' : 'Settle'}
                </th>
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">Date</th>
                <th className="px-2 py-2.5 text-left text-[11px] font-semibold text-gray-600 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan="10" className="px-4 py-8 text-center text-gray-500">
                    No payments found
                  </td>
                </tr>
              ) : (
                filteredPayments.map((payment, index) => {
                  const isSub = payment.bookingType === 'subscription';
                  const isSvc = payment.bookingType === 'service';
                  const payeeGets = isSvc
                    ? Number(payment.vendorEarnings ?? payment.ownerEarnings ?? payment.paymentMeta?.vendorPayout ?? 0)
                    : Number(payment.ownerEarnings ?? 0);
                  const payId = payment.paymentDetails?.razorpay_payment_id;
                  const ordId = payment.paymentDetails?.razorpay_order_id || payment.razorpaySubscriptionId;

                  return (
                    <tr key={payment._id} className="hover:bg-gray-50 text-xs">
                      <td className="px-2 py-2.5">
                        <span className="font-semibold text-gray-700">{(page - 1) * 10 + index + 1}</span>
                      </td>
                      <td className="px-2 py-2.5 max-w-[120px]">
                        {payId ? (
                          <p className="font-mono text-[10px] font-semibold text-dark-800 break-all select-all leading-tight" title={payId}>
                            {payId}
                          </p>
                        ) : (
                          <p className="font-mono text-[10px] font-semibold text-gray-400">Pending</p>
                        )}
                        {ordId ? (
                          <p className="font-mono text-[9.5px] text-gray-500 break-all select-all mt-0.5 leading-tight" title={ordId}>
                            {ordId}
                          </p>
                        ) : (
                          <p className="font-mono text-[9.5px] text-gray-400">
                            {payment.bookingNumber || '—'}
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-2.5 max-w-[115px]">
                        <p className="font-medium text-dark-800 truncate" title={payment.customer?.name || payment.customerInfo?.name || payment.owner?.name || 'Customer'}>
                          {payment.customer?.name || payment.customerInfo?.name || payment.owner?.name || 'Customer'}
                        </p>
                        <p className="text-[10px] text-gray-500 truncate" title={payment.customer?.email || payment.customerInfo?.email || payment.owner?.email || ''}>
                          {payment.customer?.email || payment.customerInfo?.email || payment.owner?.email || ''}
                        </p>
                      </td>
                      <td className="px-2 py-2.5 max-w-[135px]">
                        <div className="flex items-center gap-1 flex-wrap">
                          <p className="font-medium text-dark-800 truncate max-w-[125px]" title={isSub ? (payment.planName || payment.venue?.businessName) : isSvc ? payment.service?.title : payment.venue?.businessName}>
                            {isSub
                              ? (payment.planName || payment.venue?.businessName || 'Subscription Plan')
                              : isSvc
                              ? (payment.service?.title || 'Vendor Service')
                              : (payment.venue?.businessName || 'Venue')}
                          </p>
                          <span className={`px-1 py-0.5 rounded text-[9px] font-bold uppercase ${
                            isSub ? 'bg-purple-100 text-purple-700' :
                            isSvc ? 'bg-indigo-100 text-indigo-700' :
                            'bg-amber-100 text-amber-800'
                          }`}>
                            {isSub ? 'Sub' : isSvc ? 'Svc' : 'Venue'}
                          </span>
                        </div>
                        <p className="text-[10px] text-gray-500 truncate">
                          {isSub
                            ? `${payment.billingCycle || 'monthly'} • ${payment.source === 'admin' ? 'Admin' : 'Razorpay'}`
                            : isSvc
                            ? `${payment.vendor?.name ? `${payment.vendor.name}` : payment.service?.city || ''}`
                            : [payment.priceBreakdown?.selectedSpace?.name ? `Area: ${payment.priceBreakdown.selectedSpace.name}` : '', payment.venue?.location?.city || ''].filter(Boolean).join(' • ')}
                        </p>
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <p className="font-bold text-xs text-primary-600">₹{Number(payment.amount || 0).toLocaleString('en-IN')}</p>
                        {isSub && (
                          <p className="text-[9.5px] text-gray-500">
                            ₹{Number(payment.subBaseAmount ?? payment.priceBreakdown?.basePrice ?? 0).toLocaleString('en-IN')}+₹{Number(payment.taxAmount ?? payment.priceBreakdown?.gst ?? 0).toLocaleString('en-IN')}
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        {isSub ? (
                          <span className="inline-block px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-purple-100 text-purple-700">
                            100% Plat.
                          </span>
                        ) : (
                          <p className="font-semibold text-green-600">₹{payeeGets.toLocaleString('en-IN')}</p>
                        )}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-0.5">
                          {getPaymentStatusBadge(payment.paymentStatus)}
                          {payment.status && (
                            <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold capitalize ${
                              payment.status === 'cancelled' ? 'bg-orange-100 text-orange-800' :
                              payment.status === 'completed' || payment.status === 'active' ? 'bg-blue-100 text-blue-700' :
                              payment.status === 'confirmed' ? 'bg-emerald-100 text-emerald-700' :
                              'bg-gray-100 text-gray-600'
                            }`}>
                              {isSub ? `Plan: ${payment.status}` : isSvc ? `Svc: ${payment.status}` : payment.status}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        {isSub ? (
                          <div className="text-[10px] text-gray-600">
                            <span className="font-semibold text-purple-700 block">
                              {payment.startDate ? new Date(payment.startDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—'}
                              {'→'}
                              {payment.expiryDate ? new Date(payment.expiryDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : 'Life'}
                            </span>
                          </div>
                        ) : payment.paymentStatus === 'paid' && payment.status === 'completed' ? (
                          <div>
                            <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold capitalize ${
                              payment.settlementStatus === 'settled' ? 'bg-green-100 text-green-700' :
                              payment.settlementStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                            }`}>
                              {payment.settlementStatus || 'unsettled'}
                            </span>
                            {payment.settlementDetails?.transactionId && (
                              <p className="text-[9.5px] text-gray-400 font-mono mt-0.5 select-all truncate max-w-[70px]" title={payment.settlementDetails.transactionId}>
                                {payment.settlementDetails.transactionId}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-gray-400 italic">N/A</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap text-[11px] text-gray-700">
                        {payment.paymentDetails?.paidAt
                          ? new Date(payment.paymentDetails.paidAt).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit' })
                          : new Date(payment.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit' })}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openModal(payment)}
                            className="flex items-center gap-1 px-2 py-1 bg-primary-500 hover:bg-primary-600 text-white rounded-md text-[11px] font-semibold transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            View
                          </button>
                          {isSub ? (
                            <button
                              type="button"
                              onClick={() => downloadSubscriptionInvoice(payment, payment.owner || payment.customer || {})}
                              className="flex items-center gap-0.5 px-1.5 py-1 bg-purple-100 hover:bg-purple-200 text-purple-800 rounded-md text-[11px] font-bold transition-colors"
                              title="Download Subscription Tax Invoice PDF"
                            >
                              <Download className="w-3 h-3" />
                              Inv
                            </button>
                          ) : (
                            <button
                              onClick={() => setHistoryBooking(payment)}
                              className="flex items-center px-1.5 py-1 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-md text-[11px] font-semibold transition-colors"
                              title="Payment History"
                            >
                              <History className="w-3 h-3" />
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

      {/* Tailored Venue / Vendor Service / Subscription Detail & Invoice Modal */}
      {modalOpen && selectedPayment && (
        <AdminPaymentDetailModal
          selectedPayment={selectedPayment}
          token={token}
          getPaymentStatusBadge={getPaymentStatusBadge}
          onClose={closeModal}
          onRefresh={fetchPayments}
          setSelectedPayment={setSelectedPayment}
          ledgerAction={ledgerAction}
          setLedgerAction={setLedgerAction}
          ledgerForm={ledgerForm}
          setLedgerForm={setLedgerForm}
          ledgerSubmitting={ledgerSubmitting}
          handleLedgerSubmit={handleLedgerSubmit}
        />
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
