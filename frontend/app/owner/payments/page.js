'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/lib/store';
import OwnerLayout from '@/components/owner/OwnerLayout';
import { downloadCsv, matchesDateRange } from '@/lib/csvExport';
import PaymentHistoryModal from '@/components/admin/PaymentHistoryModal';
import toast from 'react-hot-toast';
import {
  IndianRupee, TrendingUp, Clock, RefreshCw, Search,
  ChevronLeft, ChevronRight, Eye, Building2, Calendar, User, Wallet, ArrowDownToLine, CheckCircle2, X
} from 'lucide-react';

const STATUS_STYLE = {
  paid:     'bg-green-100 text-green-700',
  pending:  'bg-yellow-100 text-yellow-700',
  refunded: 'bg-blue-100 text-blue-700',
};

const BOOKING_STATUS_STYLE = {
  confirmed: 'bg-green-100 text-green-700',
  pending:   'bg-yellow-100 text-yellow-700',
  cancelled: 'bg-red-100 text-red-700',
  completed: 'bg-blue-100 text-blue-700',
};

export default function OwnerPayments() {
  const { token } = useAuthStore();
  const [bookings, setBookings] = useState([]);
  const [stats, setStats] = useState({ totalRevenue: 0, paid: 0, pending: 0, refunded: 0 });
  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [venueFilter, setVenueFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [historyBooking, setHistoryBooking] = useState(null);
  const [wallet, setWallet] = useState({ pendingBalance: 0, completedBalance: 0, withdrawableBalance: 0, reservedAmount: 0, totalWithdrawn: 0, totalOwnerFeeDeducted: 0, pendingCount: 0, completedCount: 0 });
  const [venueOwnerCostSlabs, setVenueOwnerCostSlabs] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [withdrawModal, setWithdrawModal] = useState({ open: false, amount: '', accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', accountType: 'Savings', upiId: '', submitting: false });
  const LIMIT = 20;

  const fetchWallet = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/wallet`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        if (data.wallet) setWallet(data.wallet);
        if (Array.isArray(data.venueOwnerCostSlabs)) setVenueOwnerCostSlabs(data.venueOwnerCostSlabs);
        setWithdrawals(data.withdrawals || []);
        if (data.bankDetails) {
          setWithdrawModal(prev => ({
            ...prev,
            accountHolderName: prev.accountHolderName || data.bankDetails.accountHolderName || '',
            accountNumber: prev.accountNumber || data.bankDetails.accountNumber || '',
            ifsc: prev.ifsc || data.bankDetails.ifsc || data.bankDetails.ifscCode || '',
            bankName: prev.bankName || data.bankDetails.bankName || '',
            accountType: prev.accountType || data.bankDetails.accountType || 'Savings',
            upiId: prev.upiId || data.bankDetails.upiId || ''
          }));
        }
      }
    } catch {}
  }, [token]);

  const fetchPayments = useCallback(async (pg = 1) => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: pg, limit: LIMIT });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (venueFilter !== 'all') params.set('venueId', venueFilter);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/payments?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setBookings(data.bookings);
        setStats(data.stats);
        setVenues(data.venues || []);
        setTotalPages(data.totalPages || 1);
        setTotal(data.total || 0);
      }
    } catch { toast.error('Failed to load payments'); }
    finally { setLoading(false); }
  }, [token, statusFilter, venueFilter, startDate, endDate]);

  useEffect(() => { setPage(1); fetchPayments(1); fetchWallet(); }, [statusFilter, venueFilter, startDate, endDate, fetchWallet]);
  useEffect(() => { fetchPayments(page); }, [page]);

  const handleRequestWithdrawal = async (e) => {
    e.preventDefault();
    const amt = Number(withdrawModal.amount);
    if (!amt || amt <= 0) {
      toast.error('Valid withdrawal amount daalein');
      return;
    }
    if (amt > wallet.withdrawableBalance) {
      toast.error(`Maximum withdrawable balance ₹${wallet.withdrawableBalance.toLocaleString('en-IN')} hai`);
      return;
    }
    setWithdrawModal(p => ({ ...p, submitting: true }));
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/wallet/withdraw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: amt,
          accountHolderName: withdrawModal.accountHolderName,
          accountNumber: withdrawModal.accountNumber,
          ifsc: withdrawModal.ifsc,
          bankName: withdrawModal.bankName,
          accountType: withdrawModal.accountType,
          upiId: withdrawModal.upiId
        })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Withdrawal request submitted!');
        if (data.wallet) setWallet(data.wallet);
        if (data.withdrawals) setWithdrawals(data.withdrawals);
        setWithdrawModal(p => ({ ...p, open: false, amount: '', submitting: false }));
      } else {
        toast.error(data.message || 'Failed to submit withdrawal request');
        setWithdrawModal(p => ({ ...p, submitting: false }));
      }
    } catch {
      toast.error('Error submitting withdrawal request');
      setWithdrawModal(p => ({ ...p, submitting: false }));
    }
  };

  // Debounced search (client-side filter)
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const filtered = bookings.filter((b) => {
    if (startDate || endDate) {
      if (!matchesDateRange(b.bookingDate || b.createdAt, startDate, endDate)) return false;
    }
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      b.bookingNumber?.toLowerCase().includes(q) ||
      b.customer?.name?.toLowerCase().includes(q) ||
      b.customerDetails?.name?.toLowerCase().includes(q) ||
      b.venue?.businessName?.toLowerCase().includes(q)
    );
  });

  const handleHistoryUpdate = (updated) => {
    setBookings(prev => prev.map(b => b._id === updated._id ? updated : b));
    setHistoryBooking(updated);
  };

  return (
    <>
      <OwnerLayout title="Wallet & Payments" subtitle="Track pending bookings, completed earnings, withdrawable wallet balance & withdrawals">

        {/* Owner Wallet 4-Card Summary */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-5 sm:p-6 text-white shadow-lg mb-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-2xl bg-white/10 border border-white/10">
                <Wallet className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black tracking-tight">Owner Earnings Wallet</h2>
                <p className="text-[11px] text-slate-300">
                  Paid bookings pehle Pending me rehti hain; event complete hone par Withdrawable Wallet me credit hoti hain.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setWithdrawModal(p => ({ ...p, open: true, amount: String(wallet.withdrawableBalance || '') }))}
              disabled={wallet.withdrawableBalance <= 0}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:bg-white/10 disabled:text-slate-400 text-white text-xs font-black inline-flex items-center gap-2 shadow-md transition-all self-start sm:self-auto"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>Request Withdrawal</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/30 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-200">Pending (In Progress)</p>
              <p className="text-2xl font-black text-white mt-1">₹{wallet.pendingBalance.toLocaleString('en-IN')}</p>
              <p className="text-[10px] text-amber-200/80 mt-0.5">{wallet.pendingCount} active paid booking(s)</p>
            </div>
            <div className="rounded-2xl bg-blue-500/15 border border-blue-400/30 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-blue-200">Completed Earnings</p>
              <p className="text-2xl font-black text-white mt-1">₹{wallet.completedBalance.toLocaleString('en-IN')}</p>
              <p className="text-[10px] text-blue-200/80 mt-0.5">{wallet.completedCount} completed booking(s)</p>
            </div>
            <div className="rounded-2xl bg-emerald-500/20 border border-emerald-400/40 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">Withdrawable Balance</p>
              <p className="text-2xl font-black text-emerald-300 mt-1">₹{wallet.withdrawableBalance.toLocaleString('en-IN')}</p>
              <p className="text-[10px] text-emerald-200/80 mt-0.5">
                {wallet.reservedAmount > 0 ? `₹${wallet.reservedAmount.toLocaleString('en-IN')} in pending request` : 'Ready to withdraw'}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300">Total Withdrawn</p>
              <p className="text-2xl font-black text-white mt-1">₹{wallet.totalWithdrawn.toLocaleString('en-IN')}</p>
              <p className="text-[10px] text-slate-300 mt-0.5">Paid to your bank/UPI</p>
            </div>
          </div>

          {venueOwnerCostSlabs.length > 0 && (
            <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-amber-300">Active Venue Fee Slabs (Deducted from Wallet):</span>
                {[...venueOwnerCostSlabs]
                  .sort((a, b) => Number(a.minCost || 0) - Number(b.minCost || 0))
                  .map((s, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded-lg bg-white/10 text-slate-100 text-[11px] font-semibold">
                      {s.label || `₹${Number(s.minCost || 0).toLocaleString('en-IN')}+`}: {s.feeType === 'fixed' ? `₹${Number(s.feeValue || 0).toLocaleString('en-IN')}` : `${Number(s.feeValue || 0)}%`}
                    </span>
                  ))}
              </div>
              {wallet.totalOwnerFeeDeducted > 0 && (
                <span className="text-rose-200 font-bold">
                  Total Fee Deducted: ₹{Number(wallet.totalOwnerFeeDeducted || 0).toLocaleString('en-IN')}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Withdrawal Requests History */}
        {withdrawals.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-black text-gray-900">Recent Withdrawal Requests</h3>
              <span className="text-xs font-semibold text-gray-500">{withdrawals.length} request(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-500 uppercase font-bold border-b">
                  <tr>
                    <th className="px-3 py-2.5">Request ID</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5">Bank / UPI</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">UTR / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {withdrawals.slice(0, 8).map((w) => (
                    <tr key={w._id} className="hover:bg-gray-50">
                      <td className="px-3 py-2.5 font-mono font-bold text-primary-700">{w.requestNumber}</td>
                      <td className="px-3 py-2.5 text-gray-600">{new Date(w.createdAt).toLocaleDateString('en-IN')}</td>
                      <td className="px-3 py-2.5 text-right font-black text-gray-900">₹{Number(w.amount || 0).toLocaleString('en-IN')}</td>
                      <td className="px-3 py-2.5 text-gray-600">
                        {w.bankSnapshot?.accountNumber ? (
                          <div>
                            <div className="font-semibold text-gray-800">
                              {w.bankSnapshot.bankName ? `${w.bankSnapshot.bankName} ` : ''}
                              {w.bankSnapshot.accountType ? `(${w.bankSnapshot.accountType})` : ''}
                            </div>
                            <div className="text-[11px] text-gray-500">
                              A/C ****{w.bankSnapshot.accountNumber.slice(-4)}{w.bankSnapshot.ifsc ? ` (${w.bankSnapshot.ifsc})` : ''}
                            </div>
                          </div>
                        ) : w.bankSnapshot?.upiId || '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          w.status === 'paid' ? 'bg-emerald-100 text-emerald-700' :
                          w.status === 'approved' ? 'bg-blue-100 text-blue-700' :
                          w.status === 'rejected' ? 'bg-red-100 text-red-700' :
                          'bg-amber-100 text-amber-700'
                        }`}>
                          {w.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-gray-500">
                        {w.transactionRef || w.rejectionReason || w.adminNote || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Booking Payment Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {[
            { label: 'Total Bookings', value: stats.total ?? ((stats.paid || 0) + (stats.pending || 0) + (stats.refunded || 0) + (stats.failed || 0)), icon: Building2, cls: 'bg-white border-gray-200 text-gray-800', filter: 'all' },
            { label: 'Total Revenue',  value: `₹${(stats.totalRevenue || 0).toLocaleString('en-IN')}`, icon: TrendingUp, cls: 'bg-green-50 border-green-200 text-green-700', filter: null },
            { label: 'Paid',           value: stats.paid || 0,     icon: IndianRupee, cls: 'bg-emerald-50 border-emerald-200 text-emerald-700', filter: 'paid' },
            { label: 'Pending',        value: stats.pending || 0,  icon: Clock,       cls: 'bg-yellow-50 border-yellow-200 text-yellow-700', filter: 'pending' },
            { label: 'Refunded',       value: stats.refunded || 0, sub: stats.totalRefunded ? `₹${Number(stats.totalRefunded).toLocaleString('en-IN')}` : null, icon: RefreshCw,   cls: 'bg-blue-50 border-blue-200 text-blue-700', filter: 'refunded' },
            { label: 'Cancelled',      value: stats.cancelled || 0, icon: X,          cls: 'bg-orange-50 border-orange-200 text-orange-800', filter: 'cancelled' },
          ].map(({ label, value, sub, icon: Icon, cls, filter }) => (
            <div
              key={label}
              onClick={() => filter && setStatusFilter(filter)}
              className={`rounded-2xl border shadow-sm p-4 ${cls} ${filter ? 'cursor-pointer hover:shadow-md transition-all' : ''} ${filter && statusFilter === filter ? 'ring-2 ring-primary-400' : ''}`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{label}</p>
                <Icon className="w-4 h-4 opacity-60" />
              </div>
              <p className="text-xl font-black">{value}</p>
              {sub && <p className="text-[11px] font-semibold opacity-75 mt-0.5">{sub}</p>}
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-5 flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              placeholder="Search booking, customer, venue..."
              className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-primary-500 bg-white"
          >
            <option value="all">All Payments</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="refunded">Refunded</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled Bookings</option>
          </select>
          {venues.length > 0 && (
            <select
              value={venueFilter}
              onChange={e => setVenueFilter(e.target.value)}
              className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-primary-500 bg-white"
            >
              <option value="all">All Venues</option>
              {venues.map(v => (
                <option key={v._id} value={v._id}>{v.businessName}</option>
              ))}
            </select>
          )}
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 border border-gray-200 rounded-xl bg-gray-50">
            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="bg-transparent text-xs outline-none" title="From Date" />
            <span className="text-xs text-gray-400">to</span>
            <input type="date" value={endDate} min={startDate || undefined} onChange={e => setEndDate(e.target.value)} className="bg-transparent text-xs outline-none" title="To Date" />
          </div>
          <button
            type="button"
            onClick={() => {
              downloadCsv(
                `owner-payments-${new Date().toISOString().split('T')[0]}.csv`,
                ['Sr. No.', 'Booking #', 'Customer', 'Phone', 'Venue', 'Booking Date', 'Amount (INR)', 'Payment Status', 'Booking Status', 'Settlement'],
                filtered.map((b, i) => [
                  (page - 1) * LIMIT + i + 1,
                  b.bookingNumber,
                  b.customer?.name || b.customerDetails?.name || '',
                  b.customer?.phone || b.customerDetails?.phone || '',
                  b.venue?.businessName || '',
                  b.bookingDate ? new Date(b.bookingDate).toLocaleDateString('en-IN') : '',
                  b.amount || 0,
                  b.paymentStatus || '',
                  b.status || '',
                  b.settlementStatus || 'unsettled'
                ])
              );
              toast.success('Payments exported to CSV');
            }}
            className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            Export CSV ({filtered.length})
          </button>
          <span className="text-xs text-gray-400">{total} bookings</span>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <IndianRupee className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="font-semibold text-gray-500">No payments found</p>
              <p className="text-sm mt-1">Payments will appear here once bookings are made</p>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      {['Sr. No.', 'Booking #', 'Customer', 'Venue', 'Date', 'Amount', 'Payment', 'Booking Status', 'Settlement', ''].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {filtered.map((b, idx) => {
                      const totalPaid = b.paymentLedger?.transactions
                        ?.filter(t => ['payment','manual_payment'].includes(t.type) && t.status === 'completed')
                        ?.reduce((s, t) => s + (t.amount || 0), 0) ?? 0;
                      return (
                        <tr key={b._id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 text-xs font-semibold text-gray-500">{(page - 1) * LIMIT + idx + 1}</td>
                          <td className="px-4 py-3">
                            <code className="text-xs font-mono text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded">
                              {b.bookingNumber}
                            </code>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-gray-800 text-xs">{b.customer?.name || b.customerDetails?.name || '—'}</p>
                            <p className="text-xs text-gray-400">{b.customer?.phone || b.customerDetails?.phone || ''}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-xs font-semibold text-gray-700 truncate max-w-[140px]">{b.venue?.businessName || '—'}</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                            {b.bookingDate ? new Date(b.bookingDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-gray-800">₹{(b.amount || 0).toLocaleString('en-IN')}</p>
                            {totalPaid > 0 && totalPaid !== b.amount && (
                              <p className="text-xs text-green-600">Paid: ₹{totalPaid.toLocaleString('en-IN')}</p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_STYLE[b.paymentStatus] || STATUS_STYLE.pending}`}>
                              {b.paymentStatus}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${BOOKING_STATUS_STYLE[b.status] || ''}`}>
                              {b.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                              b.settlementStatus === 'settled' ? 'bg-green-100 text-green-700' :
                              b.settlementStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                            }`}>
                              {b.settlementStatus || 'unsettled'}
                            </span>
                            {b.settlementDetails?.transactionId && (
                              <p className="text-[10px] text-gray-400 font-mono mt-1 select-all truncate max-w-[80px]" title={b.settlementDetails.transactionId}>
                                {b.settlementDetails.transactionId}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => setHistoryBooking(b)}
                              className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-primary-600 bg-primary-50 hover:bg-primary-100 rounded-lg transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" /> Details
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-gray-100">
                {filtered.map(b => (
                  <div key={b._id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <code className="text-xs font-mono text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded">{b.bookingNumber}</code>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_STYLE[b.paymentStatus] || STATUS_STYLE.pending}`}>
                        {b.paymentStatus}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-600">
                      <User className="w-3.5 h-3.5" />
                      <span>{b.customer?.name || b.customerDetails?.name || '—'}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-600">
                      <Building2 className="w-3.5 h-3.5" />
                      <span className="truncate">{b.venue?.businessName || '—'}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs text-gray-600">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{b.bookingDate ? new Date(b.bookingDate).toLocaleDateString('en-IN') : '—'}</span>
                      </div>
                      <p className="font-bold text-gray-800">₹{(b.amount || 0).toLocaleString('en-IN')}</p>
                    </div>
                    <div className="flex justify-between items-center text-xs pt-1.5 border-t border-gray-100">
                      <span className="text-gray-500">Settlement:</span>
                      <div className="text-right">
                        <span className={`px-2 py-0.5 rounded-full font-semibold capitalize ${
                          b.settlementStatus === 'settled' ? 'bg-green-100 text-green-700' :
                          b.settlementStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                        }`}>
                          {b.settlementStatus || 'unsettled'}
                        </span>
                        {b.settlementDetails?.transactionId && (
                          <p className="text-[10px] text-gray-400 font-mono mt-0.5" title={b.settlementDetails.transactionId}>
                            Ref: {b.settlementDetails.transactionId}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => setHistoryBooking(b)}
                      className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-primary-600 bg-primary-50 hover:bg-primary-100 rounded-lg transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" /> View Payment Details
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 mt-5">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-gray-600 font-medium">Page {page} of {totalPages}</span>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

      </OwnerLayout>

      {historyBooking && (
        <PaymentHistoryModal
          booking={historyBooking}
          token={token}
          onClose={() => setHistoryBooking(null)}
          onUpdate={handleHistoryUpdate}
        />
      )}

      {/* Request Withdrawal Modal */}
      {withdrawModal.open && (
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-gray-200">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-black text-gray-900">Request Wallet Withdrawal</h3>
                <p className="text-xs text-gray-500">
                  Available Withdrawable Balance: <strong className="text-emerald-700">₹{wallet.withdrawableBalance.toLocaleString('en-IN')}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWithdrawModal(p => ({ ...p, open: false }))}
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRequestWithdrawal} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Withdrawal Amount (₹) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={wallet.withdrawableBalance}
                  value={withdrawModal.amount}
                  onChange={e => setWithdrawModal(p => ({ ...p, amount: e.target.value }))}
                  className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl font-black text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Account Holder</label>
                  <input
                    type="text"
                    value={withdrawModal.accountHolderName}
                    onChange={e => setWithdrawModal(p => ({ ...p, accountHolderName: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={withdrawModal.bankName}
                    onChange={e => setWithdrawModal(p => ({ ...p, bankName: e.target.value }))}
                    placeholder="e.g. HDFC Bank, SBI"
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Account Type</label>
                  <select
                    value={withdrawModal.accountType || 'Savings'}
                    onChange={e => setWithdrawModal(p => ({ ...p, accountType: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl bg-white"
                  >
                    <option value="Savings">Savings</option>
                    <option value="Current">Current</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">UPI ID (Optional)</label>
                  <input
                    type="text"
                    value={withdrawModal.upiId}
                    onChange={e => setWithdrawModal(p => ({ ...p, upiId: e.target.value }))}
                    placeholder="name@upi"
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Bank Account No.</label>
                  <input
                    type="text"
                    value={withdrawModal.accountNumber}
                    onChange={e => setWithdrawModal(p => ({ ...p, accountNumber: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">IFSC Code</label>
                  <input
                    type="text"
                    value={withdrawModal.ifsc}
                    onChange={e => setWithdrawModal(p => ({ ...p, ifsc: e.target.value.toUpperCase() }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl uppercase"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setWithdrawModal(p => ({ ...p, open: false }))}
                  className="px-4 py-2 rounded-xl border border-gray-300 font-bold text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={withdrawModal.submitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                >
                  {withdrawModal.submitting ? 'Submitting...' : 'Submit Withdrawal Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
