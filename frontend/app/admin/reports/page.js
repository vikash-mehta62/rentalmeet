'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import { Download, Calendar, IndianRupee, Building2, Users, BookOpen, PieChart, Package, Star, Briefcase, TrendingUp, Coins, Tag, Percent, Receipt, CheckCircle, AlertCircle, Clock, RefreshCw, Crown, BarChart3, MapPin, Wallet, Phone, Mail, Eye, Copy, ExternalLink, Search, X, ShieldCheck, Sparkles } from 'lucide-react';
import StateCityFilter from '@/components/common/StateCityFilter';
import DatePicker from 'react-datepicker';
import toast from 'react-hot-toast';
import 'react-datepicker/dist/react-datepicker.css';

const fmt = (n) => (n || 0).toLocaleString('en-IN');
const fmtRs = (n) => `₹${fmt(n)}`;

function StatCard({ label, value, sub, color = 'text-gray-800', bg = 'bg-white', icon: Icon }) {
  return (
    <div className={`${bg} rounded-xl border border-gray-100 p-5 shadow-sm flex justify-between items-start transition-all duration-200 hover:shadow-md`}>
      <div className="space-y-1 flex-1">
        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">{label}</p>
        <p className={`text-2xl font-bold tracking-tight ${color}`}>{value}</p>
        {sub && <p className="text-[10px] text-gray-500 mt-1 leading-relaxed font-normal">{sub}</p>}
      </div>
      {Icon && (
        <div className="p-2 rounded-lg bg-gray-50 border border-gray-100 ml-3">
          <Icon className="w-5 h-5 text-gray-400" />
        </div>
      )}
    </div>
  );
}

export default function AdminReports() {
  const { token } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('revenue'); // 'revenue', 'bookings', 'settlements', 'pnl', 'subscribers'
  const [dateMode, setDateMode] = useState('financial');
  const [selectedFY, setSelectedFY] = useState('');
  const [startDate, setStartDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  const [financialYears, setFinancialYears] = useState([]);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [retryingSettlement, setRetryingSettlement] = useState(false);

  // Active Subscriptions & Venues Tab State
  const [subsLoading, setSubsLoading] = useState(false);
  const [subsData, setSubsData] = useState(null);
  const [subSearch, setSubSearch] = useState('');
  const [subPlanFilter, setSubPlanFilter] = useState('all'); // 'all' | 'paid' | 'pro' | 'business' | 'custom' | 'starter'
  const [subStateFilter, setSubStateFilter] = useState('all');
  const [subCityFilter, setSubCityFilter] = useState('all');
  const [selectedSubscriber, setSelectedSubscriber] = useState(null);

  useEffect(() => {
    const years = [];
    const now = new Date();
    const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    for (let i = 0; i < 10; i++) {
      const s = fyStart - i, e = s + 1;
      years.push({ label: `FY ${s}-${e}`, value: `${s}-${e}`, startDate: new Date(s, 3, 1), endDate: new Date(e, 2, 31, 23, 59, 59) });
    }
    setFinancialYears(years);
    setSelectedFY(years[0].value);
  }, []);

  useEffect(() => {
    if (token && (selectedFY || (startDate && endDate))) fetchReports();
  }, [token, selectedFY, startDate, endDate, dateMode]);

  const fetchSubscribersReport = async () => {
    if (!token) return;
    setSubsLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/reports/active-subscriptions`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success) setSubsData(json);
      else toast.error(json.message || 'Failed to load active subscriptions report');
    } catch {
      toast.error('Failed to load active subscriptions report');
    } finally {
      setSubsLoading(false);
    }
  };

  useEffect(() => {
    if (token && activeTab === 'subscribers' && !subsData) {
      fetchSubscribersReport();
    }
  }, [token, activeTab]);

  const getRange = () => {
    if (dateMode === 'financial' && selectedFY) {
      const fy = financialYears.find(f => f.value === selectedFY);
      if (!fy) return null;
      return { startDate: fy.startDate.toISOString(), endDate: fy.endDate.toISOString() };
    }
    if (dateMode === 'custom' && startDate && endDate)
      return { startDate: startDate.toISOString(), endDate: endDate.toISOString() };
    return null;
  };

  const fetchReports = async () => {
    setLoading(true);
    try {
      const range = getRange();
      if (!range) return;
      const params = new URLSearchParams(range);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/reports?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success) setData(json.reports);
    } catch { toast.error('Failed to load reports'); }
    finally { setLoading(false); }
  };

  const mergeSettlementRecord = (record, booking) => ({
    ...record,
    settlementStatus: booking.settlementStatus || 'unsettled',
    settlementDetails: booking.settlementDetails || {},
    completedAt: booking.settlementDetails?.settledAt || record.completedAt
  });

  const handleRetrySettlement = async () => {
    if (!selectedRecord || retryingSettlement) return;

    setRetryingSettlement(true);
    const loadingToast = toast.loading('Registering Razorpay account and retrying payout...');

    try {
      const route = selectedRecord.type === 'service' ? 'service-bookings' : 'bookings';
      const endpoint = process.env.NEXT_PUBLIC_API_URL + '/admin/' + route + '/' + selectedRecord.id + '/settle';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ method: 'automatic' })
      });
      const json = await res.json();
      toast.dismiss(loadingToast);

      if (json.booking) {
        const updatedRecord = mergeSettlementRecord(selectedRecord, json.booking);
        setSelectedRecord(updatedRecord);
        setData(prev => prev ? {
          ...prev,
          settlements: {
            ...prev.settlements,
            records: (prev.settlements?.records || []).map(r =>
              String(r.id) === String(updatedRecord.id) && r.type === updatedRecord.type ? updatedRecord : r
            )
          }
        } : prev);
      }

      if (json.success) {
        toast.success('Payout settled successfully!');
        fetchReports();
      } else {
        toast.error(json.message || 'Automatic payout retry failed');
      }
    } catch {
      toast.dismiss(loadingToast);
      toast.error('Network error while retrying payout');
    } finally {
      setRetryingSettlement(false);
    }
  };

  const handleExport = () => {
    if (!data) return;
    const period = dateMode === 'financial' ? selectedFY : `${startDate?.toLocaleDateString()} to ${endDate?.toLocaleDateString()}`;
    const rows = [
      ['RentalMeet Report'], ['Period:', period], ['Generated:', new Date().toLocaleString('en-IN')], [],
      ['REVENUE & PLATFORM INCOME'],
      ['Grand Total GMV (Venues + Services)', fmtRs(data.revenue?.grandTotal)],
      ['Venue Revenue', fmtRs(data.revenue?.total)],
      ['Service Revenue', fmtRs(data.revenue?.serviceRevenue)],
      ['Subscription Revenue (Total)', fmtRs(data.revenue?.subscriptionRevenue)],
      ['- Subscription Base', fmtRs(data.revenue?.subscriptionBase)],
      ['- Subscription GST', fmtRs(data.revenue?.subscriptionGST)],
      ['Platform Fee (Combined Bookings)', fmtRs(data.revenue?.platformFee)],
      ['- Venue Platform Fee', fmtRs(data.revenue?.venuePlatformFee)],
      ['- Service Platform Fee', fmtRs(data.revenue?.servicePlatformFee)],
      ['Total Platform Income (Fees + Subs)', fmtRs(data.revenue?.totalPlatformIncome)],
      [],
      ['PROFIT & LOSS SUMMARY'],
      ['Total Platform Income', fmtRs(data.profitLoss?.totalPlatformIncome)],
      ['Operating Expenses', fmtRs(data.profitLoss?.totalExpenses)],
      ['Direct Liabilities Paid/Recorded', fmtRs(data.profitLoss?.directLiabilities)],
      ['Net Profit', fmtRs(data.profitLoss?.netProfit)],
      ['Net Margin (%)', `${data.profitLoss?.profitMarginPct || 0}%`],
      [],
      ['GST TAX SUMMARY (CA VIEW)'],
      ['Platform Fee GST (Output)', fmtRs(data.taxSummary?.platformFeeGST)],
      ['Subscription GST (Output)', fmtRs(data.taxSummary?.subscriptionGST)],
      ['Venue Booking GST (Output)', fmtRs(data.taxSummary?.venueBookingGST)],
      ['Service Booking GST (Output)', fmtRs(data.taxSummary?.serviceBookingGST)],
      ['Total Output GST', fmtRs(data.taxSummary?.totalOutputGST)],
      ['Expense GST Input Credit (ITC)', fmtRs(data.taxSummary?.expenseGSTInput)],
      ['Estimated Net GST Payable', fmtRs(data.taxSummary?.netGstPayableEstimate)],
      ['Venue Owner Earnings', fmtRs(data.revenue?.ownerEarnings)],
      ['Vendor Earnings', fmtRs(data.revenue?.vendorEarnings)],
      ['Venue GST', fmtRs(data.revenue?.venueGST)],
      ['Service GST', fmtRs(data.revenue?.serviceGST)],
      ['Discounts Given', fmtRs(data.revenue?.discountGiven)], [],
      ['PAYOUT SETTLEMENTS'],
      ['Total Settled to Partners', fmtRs(data.settlements?.totalSettled)],
      ['Pending Settlements', fmtRs(data.settlements?.totalPending)],
      ['Venue Settled Amount', fmtRs(data.settlements?.venueSettled)],
      ['Venue Pending Settlement', fmtRs(data.settlements?.venuePending)],
      ['Service Settled Amount', fmtRs(data.settlements?.serviceSettled)],
      ['Service Pending Settlement', fmtRs(data.settlements?.servicePending)],
      ['Venue Failed Payouts', data.settlements?.venueFailedCount || 0],
      ['Service Failed Payouts', data.settlements?.serviceFailedCount || 0], [],
      ['VENUE BOOKINGS'],
      ['Total', data.bookings?.total], ['Completed', data.bookings?.completed],
      ['Confirmed', data.bookings?.confirmed], ['Pending', data.bookings?.pending],
      ['Cancelled', data.bookings?.cancelled], [],
      ['SERVICE BOOKINGS'],
      ['Total', data.svcByStatus?.total], ['Enquiry', data.svcByStatus?.enquiry],
      ['Confirmed', data.svcByStatus?.confirmed], ['Cancelled', data.svcByStatus?.cancelled],
      ['Paid', data.svcByStatus?.paid], [],
      ['USERS'],
      ['Total', data.users?.total], ['Customers', data.users?.customers],
      ['Owners', data.users?.owners], ['Vendors', data.users?.vendors],
      ['New in Period', data.users?.newInPeriod], [],
      ['VENUES'],
      ['Total', data.venues?.total], ['Approved', data.venues?.approved],
      ['Pending', data.venues?.pending], ['Rejected', data.venues?.rejected], [],
      ['VENDOR SERVICES'],
      ['Total', data.services?.total], ['Approved', data.services?.approved], [],
      ['VENUE PAYMENTS'],
      ['Paid', data.payments?.paid, fmtRs(data.payments?.paidAmount)],
      ['Pending', data.payments?.pending, fmtRs(data.payments?.pendingAmount)],
      ['Failed', data.payments?.failed, fmtRs(data.payments?.failedAmount)],
      ['Refunded', data.payments?.refunded, fmtRs(data.payments?.refundedAmount)], [],
      ['SERVICE PAYMENTS'],
      ['Paid', data.svcPayments?.paid, fmtRs(data.svcPayments?.paidAmount)],
      ['Pending', data.svcPayments?.pending, fmtRs(data.svcPayments?.pendingAmount)],
      ['Failed', data.svcPayments?.failed, fmtRs(data.svcPayments?.failedAmount)], [],
      ['TOP VENUES BY REVENUE'], ['Name', 'City', 'Revenue', 'Bookings'],
      ...(data.topVenues || []).map(v => [v.name, v.city, fmtRs(v.revenue), v.bookings]), [],
      ['TOP OWNERS BY EARNINGS'], ['Name', 'Email', 'Earnings', 'Bookings'],
      ...(data.topOwners || []).map(o => [o.name, o.email, fmtRs(o.earnings), o.bookings]), [],
      ['TOP VENDORS BY SERVICE REVENUE'], ['Name', 'Email', 'Revenue', 'Bookings'],
      ...(data.topVendors || []).map(v => [v.name, v.email, fmtRs(v.revenue), v.bookings]), [],
      ['TOP SERVICES BY REVENUE'], ['Service', 'Category', 'Vendor', 'Revenue', 'Bookings'],
      ...(data.topServices || []).map(s => [s.title, s.category, s.vendor, fmtRs(s.revenue), s.bookings]),
      [],
      ['SUBSCRIPTIONS BY PLAN'], ['Plan', 'Count', 'Revenue'],
      ...(data.revenue?.subscriptionsByPlan || []).map(p => [p.plan, p.count, fmtRs(p.revenue)]),
      [],
      ['MONTHLY REVENUE VS EXPENSE TREND'], ['Month', 'GMV', 'Platform Income', 'Expenses', 'Net Profit', 'Bookings'],
      ...(data.monthlyTrend || []).map(m => [m.label, fmtRs(m.gmv), fmtRs(m.platformIncome), fmtRs(m.expenses), fmtRs(m.net), m.bookings]),
      [],
      ['CITY BREAKDOWN'], ['City', 'Bookings', 'GMV', 'Platform Fee'],
      ...(data.cityBreakdown || []).map(c => [c.city, c.bookings, fmtRs(c.gmv), fmtRs(c.platformFee)]),
      [],
      ['SETTLEMENT AGING & AMBASSADOR PAYOUTS'],
      ['Pending 0-7 Days', `${data.settlements?.aging?.d0_7Count || 0} payouts`, fmtRs(data.settlements?.aging?.d0_7Amount)],
      ['Pending 8-30 Days', `${data.settlements?.aging?.d8_30Count || 0} payouts`, fmtRs(data.settlements?.aging?.d8_30Amount)],
      ['Pending 30+ Days', `${data.settlements?.aging?.d30PlusCount || 0} payouts`, fmtRs(data.settlements?.aging?.d30PlusAmount)],
      ['Ambassador Paid', fmtRs(data.settlements?.ambassadorPaid)],
      ['Ambassador Pending', fmtRs(data.settlements?.ambassadorPending)],
    ];
    const csv = rows.map(r => r.map(c => `"${c ?? ''}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `RentalMeet_Report_${period.replace(/\s/g, '_')}.csv`;
    a.click();
    toast.success('Exported!');
  };

  const filteredSubscribers = (subsData?.subscribers || []).filter((item) => {
    if (subPlanFilter === 'paid' && !item.subscription?.isPaid) return false;
    if (!['all', 'paid'].includes(subPlanFilter) && item.subscription?.plan !== subPlanFilter) return false;

    const ownerState = (item.owner?.state || '').toLowerCase();
    const ownerCity = (item.owner?.city || '').toLowerCase();
    const venueStates = (item.venues || []).map((v) => (v.location?.state || '').toLowerCase());
    const venueCities = (item.venues || []).map((v) => (v.location?.city || '').toLowerCase());

    if (subStateFilter && subStateFilter !== 'all') {
      const st = subStateFilter.toLowerCase();
      if (!ownerState.includes(st) && !venueStates.some((s) => s.includes(st))) return false;
    }
    if (subCityFilter && subCityFilter !== 'all') {
      const ct = subCityFilter.toLowerCase();
      if (!ownerCity.includes(ct) && !venueCities.some((c) => c.includes(ct))) return false;
    }
    if (subSearch.trim()) {
      const q = subSearch.trim().toLowerCase();
      const venueMatch = (item.venues || []).some((v) =>
        `${v.businessName || ''} ${v.venueId || ''} ${v.location?.city || ''} ${v.location?.area || ''}`.toLowerCase().includes(q)
      );
      const ownerText = `${item.owner?.name || ''} ${item.owner?.phone || ''} ${item.owner?.email || ''} ${item.owner?.userId || ''} ${item.owner?.companyName || ''} ${item.owner?.city || ''} ${item.subscription?.planName || ''}`.toLowerCase();
      if (!venueMatch && !ownerText.includes(q)) return false;
    }
    return true;
  });

  const handleExportSubscribers = () => {
    if (filteredSubscribers.length === 0) {
      toast.error('No subscribers to export');
      return;
    }
    const headers = [
      'Sr. No.', 'Owner ID', 'Owner Name', 'Phone', 'Email', 'Company', 'City', 'State',
      'Active Plan', 'Billing Cycle', 'Plan Amount (INR)', 'Expiry Date',
      'Total Venues Listed', 'Approved Venues', 'Verified Venues',
      'Online Bookings', 'Offline Bookings', 'Total Bookings', 'Avg Rating', 'Reviews',
      'Total Revenue (INR)', 'Owner Earnings (INR)', 'Venue Names'
    ];
    const rows = [
      headers,
      ...filteredSubscribers.map((item, idx) => [
        idx + 1,
        item.owner?.userId || '',
        item.owner?.name || '',
        item.owner?.phone || '',
        item.owner?.email || '',
        item.owner?.companyName || '',
        item.owner?.city || '',
        item.owner?.state || '',
        item.subscription?.planName || item.subscription?.plan || '',
        item.subscription?.billingCycle || '',
        item.subscription?.totalAmount || 0,
        item.subscription?.expiryDate ? new Date(item.subscription.expiryDate).toLocaleDateString('en-IN') : 'Lifetime / Free',
        item.stats?.totalVenues || 0,
        item.stats?.approvedVenues || 0,
        item.stats?.verifiedVenues || 0,
        item.stats?.totalOnlineBookings || 0,
        item.stats?.totalOfflineBookings || 0,
        item.stats?.totalBookings || 0,
        item.stats?.avgRating || 0,
        item.stats?.totalReviews || 0,
        item.stats?.paidRevenue || 0,
        item.stats?.ownerEarnings || 0,
        (item.venues || []).map((v) => v.businessName).join(' | ')
      ])
    ];
    const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `Active_Subscribers_Venues_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    toast.success('Subscribers report exported!');
  };

  return (
    <AdminLayout title="Reports & Analytics" subtitle="Comprehensive business insights">
      <PermissionGuard permission="reports">

        {/* Filter Bar */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-6 flex flex-wrap items-center gap-3">
          <div className="flex gap-2">
            {['financial', 'custom'].map(m => (
              <button key={m} onClick={() => setDateMode(m)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${dateMode === m ? 'bg-primary-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                {m === 'financial' ? 'Financial Year' : 'Custom Range'}
              </button>
            ))}
          </div>
          {dateMode === 'financial' && (
            <select value={selectedFY} onChange={e => setSelectedFY(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 bg-white">
              {financialYears.map(fy => <option key={fy.value} value={fy.value}>{fy.label}</option>)}
            </select>
          )}
          {dateMode === 'custom' && (
            <div className="flex items-center gap-2">
              <DatePicker selected={startDate} onChange={setStartDate} maxDate={endDate || new Date()} dateFormat="dd/MM/yyyy" placeholderText="From" className="px-3 py-2 border border-gray-300 rounded-lg text-sm w-32" />
              <span className="text-gray-400">—</span>
              <DatePicker selected={endDate} onChange={setEndDate} minDate={startDate} maxDate={new Date()} dateFormat="dd/MM/yyyy" placeholderText="To" className="px-3 py-2 border border-gray-300 rounded-lg text-sm w-32" />
            </div>
          )}
          <button
            onClick={activeTab === 'subscribers' ? handleExportSubscribers : handleExport}
            disabled={activeTab === 'subscribers' ? filteredSubscribers.length === 0 : !data}
            className="ml-auto flex items-center gap-2 px-5 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex flex-wrap border-b border-gray-200 mb-6 gap-1">
          {[
            { id: 'revenue', label: 'Revenue & Earnings', icon: TrendingUp },
            { id: 'bookings', label: 'Bookings & Stats', icon: BookOpen },
            { id: 'settlements', label: 'Payout Settlements', icon: Coins },
            { id: 'pnl', label: 'P&L & Tax (CA View)', icon: Receipt },
            { id: 'subscribers', label: 'Active Subscriptions & Venues', icon: Crown }
          ].map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2.5 border-b-2 font-semibold text-xs sm:text-sm whitespace-nowrap transition-all duration-200 ${
                  activeTab === t.id
                    ? 'border-primary-500 text-primary-600 bg-primary-50/20'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'subscribers' ? (
          <div className="space-y-5">
            {subsLoading && !subsData ? (
              <div className="flex items-center justify-center py-20 bg-white rounded-2xl border border-gray-100">
                <div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <>
                {/* Summary KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <StatCard
                    label="Active Subscribers"
                    value={fmt(subsData?.summary?.totalActiveOwners || 0)}
                    sub={`Paid: ${subsData?.summary?.paidOwners || 0} • Free Starter: ${subsData?.summary?.starterOwners || 0}`}
                    color="text-amber-700"
                    bg="bg-amber-50/70"
                    icon={Crown}
                  />
                  <StatCard
                    label="Listed Venues (Subscribers)"
                    value={fmt(subsData?.summary?.totalVenues || 0)}
                    sub={`Approved: ${subsData?.summary?.approvedVenues || 0} • Verified: ${subsData?.summary?.verifiedVenues || 0}`}
                    color="text-teal-700"
                    bg="bg-teal-50/70"
                    icon={Building2}
                  />
                  <StatCard
                    label="Subscriber Bookings"
                    value={fmt(subsData?.summary?.totalBookings || 0)}
                    sub="Combined online + offline bookings"
                    color="text-blue-700"
                    bg="bg-blue-50/70"
                    icon={BookOpen}
                  />
                  <StatCard
                    label="Subscriber Revenue"
                    value={fmtRs(subsData?.summary?.totalRevenue || 0)}
                    sub="Gross booking value on subscriber venues"
                    color="text-emerald-700"
                    bg="bg-emerald-50/70"
                    icon={IndianRupee}
                  />
                </div>

                {/* Filters Bar */}
                <div className="bg-white rounded-xl border border-gray-200/80 shadow-sm p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="relative flex-1 min-w-[240px]">
                      <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={subSearch}
                        onChange={(e) => setSubSearch(e.target.value)}
                        placeholder="Search owner name, phone, email, owner ID, or venue name..."
                        className="w-full h-10 pl-10 pr-8 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 outline-none bg-white"
                      />
                      {subSearch && (
                        <button
                          type="button"
                          onClick={() => setSubSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={fetchSubscribersReport}
                        disabled={subsLoading}
                        className="inline-flex items-center gap-1.5 h-10 px-3.5 border border-gray-300 hover:bg-gray-50 rounded-lg text-xs font-bold text-gray-700"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${subsLoading ? 'animate-spin' : ''}`} />
                        Refresh
                      </button>
                      <button
                        type="button"
                        onClick={handleExportSubscribers}
                        disabled={filteredSubscribers.length === 0}
                        className="inline-flex items-center gap-1.5 h-10 px-4 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" /> Export CSV ({filteredSubscribers.length})
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-gray-100">
                    <select
                      value={subPlanFilter}
                      onChange={(e) => setSubPlanFilter(e.target.value)}
                      className="h-[38px] px-3 py-1.5 border border-gray-300 rounded-lg text-sm font-medium bg-white text-gray-700"
                    >
                      <option value="all">All Active Plans</option>
                      <option value="paid">Paid Plans Only (Pro / Business / Custom)</option>
                      <option value="pro">Pro Plan</option>
                      <option value="business">Business Premium</option>
                      <option value="custom">Custom Plan</option>
                      <option value="starter">Starter (Free Forever)</option>
                    </select>

                    <StateCityFilter
                      stateValue={subStateFilter}
                      cityValue={subCityFilter}
                      onStateChange={setSubStateFilter}
                      onCityChange={setSubCityFilter}
                      extraStates={(subsData?.subscribers || []).flatMap((s) => [s.owner?.state, ...(s.venues || []).map((v) => v.location?.state)]).filter(Boolean)}
                      extraCities={(subsData?.subscribers || []).flatMap((s) => [
                        { state: s.owner?.state, city: s.owner?.city },
                        ...(s.venues || []).map((v) => ({ state: v.location?.state, city: v.location?.city }))
                      ]).filter((x) => x.city)}
                    />

                    {(subSearch || subPlanFilter !== 'all' || subStateFilter !== 'all' || subCityFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSubSearch('');
                          setSubPlanFilter('all');
                          setSubStateFilter('all');
                          setSubCityFilter('all');
                        }}
                        className="h-[38px] px-3 rounded-lg bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-700"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {/* Subscribers Table */}
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-600 font-bold">
                        <tr>
                          <th className="px-4 py-3 text-left">Sr. No.</th>
                          <th className="px-4 py-3 text-left">Owner &amp; Direct Contact</th>
                          <th className="px-4 py-3 text-left">Active Subscription</th>
                          <th className="px-4 py-3 text-left">Venues Listed</th>
                          <th className="px-4 py-3 text-left">Bookings &amp; Rating</th>
                          <th className="px-4 py-3 text-right">Revenue / Earnings</th>
                          <th className="px-4 py-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredSubscribers.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-6 py-12 text-center text-gray-400">
                              No active subscription owners found matching these filters.
                            </td>
                          </tr>
                        ) : (
                          filteredSubscribers.map((item, idx) => {
                            const o = item.owner || {};
                            const sub = item.subscription || {};
                            const st = item.stats || {};
                            const planColor =
                              sub.plan === 'pro' ? 'bg-amber-100 text-amber-800 border-amber-300' :
                              sub.plan === 'business' ? 'bg-indigo-100 text-indigo-800 border-indigo-300' :
                              sub.plan === 'custom' ? 'bg-slate-900 text-amber-300 border-slate-700' :
                              'bg-emerald-100 text-emerald-800 border-emerald-200';

                            return (
                              <tr key={o._id || idx} className="hover:bg-gray-50/70 transition-colors">
                                <td className="px-4 py-3.5 text-xs font-bold text-gray-500">{idx + 1}</td>

                                {/* Owner & Direct Contact */}
                                <td className="px-4 py-3.5">
                                  <p className="font-bold text-gray-900 text-sm">{o.name}</p>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                    <span className="font-mono text-[10px] font-semibold bg-gray-100 text-gray-700 px-1.5 py-0.5 rounded border border-gray-200">
                                      {o.userId}
                                    </span>
                                    {(o.city || o.state) && (
                                      <span className="text-[11px] text-gray-500">{[o.city, o.state].filter(Boolean).join(', ')}</span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                    {o.phone && (
                                      <a
                                        href={`tel:${o.phone}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold"
                                        title="Click to call owner"
                                      >
                                        <Phone className="w-3 h-3" /> {o.phone}
                                      </a>
                                    )}
                                    {o.email && (
                                      <a
                                        href={`mailto:${o.email}`}
                                        className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline truncate max-w-[180px]"
                                        title={o.email}
                                      >
                                        <Mail className="w-3 h-3 shrink-0" /> {o.email}
                                      </a>
                                    )}
                                  </div>
                                </td>

                                {/* Active Subscription */}
                                <td className="px-4 py-3.5">
                                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black uppercase border ${planColor}`}>
                                    {sub.isPaid && <Crown className="w-3 h-3" />}
                                    {sub.planName}
                                  </span>
                                  <p className="text-xs text-gray-600 font-semibold mt-1 capitalize">
                                    {sub.billingCycle} • {sub.totalAmount > 0 ? fmtRs(sub.totalAmount) : 'Free'}
                                  </p>
                                  <p className="text-[11px] text-gray-400">
                                    {sub.expiryDate
                                      ? `Expires: ${new Date(sub.expiryDate).toLocaleDateString('en-IN')}`
                                      : 'No Expiry'}
                                  </p>
                                </td>

                                {/* Venues Listed */}
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-primary-50 text-primary-700 font-black text-sm border border-primary-200">
                                      {st.totalVenues || 0}
                                    </span>
                                    <div className="text-xs">
                                      <p className="font-bold text-gray-800">{st.approvedVenues || 0} Approved</p>
                                      <p className="text-[11px] text-gray-500">{st.verifiedVenues || 0} Verified • {st.pendingVenues || 0} Pending</p>
                                    </div>
                                  </div>
                                  {(item.venues || []).length > 0 && (
                                    <p className="text-[11px] text-gray-500 mt-1 line-clamp-1 max-w-[210px]" title={(item.venues || []).map((v) => v.businessName).join(', ')}>
                                      {(item.venues || []).slice(0, 2).map((v) => v.businessName).join(', ')}
                                      {(item.venues || []).length > 2 ? ` +${item.venues.length - 2} more` : ''}
                                    </p>
                                  )}
                                </td>

                                {/* Bookings & Rating */}
                                <td className="px-4 py-3.5">
                                  <p className="text-xs font-bold text-gray-800">
                                    {st.totalBookings || 0} Bookings
                                  </p>
                                  <p className="text-[11px] text-gray-500">
                                    Online: {st.totalOnlineBookings || 0} • Offline: {st.totalOfflineBookings || 0}
                                  </p>
                                  <div className="mt-1">
                                    {st.avgRating > 0 ? (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold">
                                        {st.avgRating} <Star className="w-2.5 h-2.5 fill-current" />
                                        <span className="opacity-90 font-normal">({st.totalReviews})</span>
                                      </span>
                                    ) : (
                                      <span className="text-[11px] text-gray-400">No reviews yet</span>
                                    )}
                                  </div>
                                </td>

                                {/* Revenue & Earnings */}
                                <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                  <p className="text-sm font-black text-emerald-700">{fmtRs(st.ownerEarnings || 0)}</p>
                                  <p className="text-[11px] text-gray-500">GMV: {fmtRs(st.paidRevenue || 0)}</p>
                                </td>

                                {/* View Button */}
                                <td className="px-4 py-3.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedSubscriber(item)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors whitespace-nowrap"
                                  >
                                    <Eye className="w-3.5 h-3.5" /> View All ({st.totalVenues || 0})
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-12 h-12 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !data ? null : (
          <div className="space-y-6">

            {/* TAB 1: REVENUE & EARNINGS */}
            {activeTab === 'revenue' && (
              <div className="space-y-6">
                {/* Platform Financial Summary */}
                <section className="bg-gray-50/50 p-5 rounded-2xl border border-gray-100">
                  <h3 className="text-xs font-bold text-gray-500 mb-4 flex items-center gap-2 uppercase tracking-widest">
                    <TrendingUp className="w-4 h-4 text-green-500" /> Platform Financial Summary
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                    <StatCard label="Total Platform Income" value={fmtRs(data.revenue?.totalPlatformIncome)} color="text-purple-700" bg="bg-purple-50" icon={Coins} sub={`Fees: ${fmtRs(data.revenue?.platformFee)} + Subs: ${fmtRs(data.revenue?.subscriptionRevenue)}`} />
                    <StatCard label="Net Profit (After Expenses)" value={fmtRs(data.profitLoss?.netProfit)} color={(data.profitLoss?.netProfit || 0) >= 0 ? 'text-emerald-700' : 'text-red-600'} bg={(data.profitLoss?.netProfit || 0) >= 0 ? 'bg-emerald-50' : 'bg-red-50'} icon={TrendingUp} sub={`Margin: ${data.profitLoss?.profitMarginPct || 0}% • Exp: ${fmtRs(data.profitLoss?.totalExpenses)}`} />
                    <StatCard label="Grand Total GMV" value={fmtRs(data.revenue?.grandTotal)} color="text-blue-700" bg="bg-blue-50" icon={BarChart3} sub={`Venues: ${fmtRs(data.revenue?.total)} • Services: ${fmtRs(data.revenue?.serviceRevenue)}`} />
                    <StatCard label="Subscription Revenue" value={fmtRs(data.revenue?.subscriptionRevenue)} color="text-amber-700" bg="bg-amber-50" icon={Crown} sub={`${data.revenue?.subscriptionCount || 0} plan purchase(s)`} />
                    <StatCard label="Coupon Discounts" value={fmtRs(data.revenue?.discountGiven)} color="text-rose-700" bg="bg-rose-50" icon={Tag} sub="Total discounts given" />
                  </div>
                </section>

                {/* Venue Financials */}
                <section className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
                  <h3 className="text-xs font-bold text-gray-500 mb-4 flex items-center gap-2 uppercase tracking-widest">
                    <Building2 className="w-4 h-4 text-teal-600" /> Venue Revenue & Earnings
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <StatCard label="Venue Revenue" value={fmtRs(data.revenue?.total)} color="text-teal-600" sub="Total from venue bookings" icon={Building2} />
                    <StatCard label="Venue Owner Earnings" value={fmtRs(data.revenue?.ownerEarnings)} color="text-orange-600" sub="Amount paid to venue owners" icon={Users} />
                    <StatCard label="Venue Platform Fee" value={fmtRs(data.revenue?.venuePlatformFee)} color="text-purple-600" sub="Earnings from venue commission" icon={Percent} />
                    <StatCard label="Venue GST Collected" value={fmtRs(data.revenue?.venueGST)} color="text-gray-700" sub="GST on venue services (govt)" icon={Receipt} />
                  </div>
                </section>

                {/* Vendor & Service Financials */}
                <section className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
                  <h3 className="text-xs font-bold text-gray-500 mb-4 flex items-center gap-2 uppercase tracking-widest">
                    <Briefcase className="w-4 h-4 text-blue-600" /> Vendor & Service Revenue & Earnings
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <StatCard label="Service Revenue" value={fmtRs(data.revenue?.serviceRevenue)} color="text-blue-600" sub="Total from vendor services" icon={Briefcase} />
                    <StatCard label="Vendor Earnings" value={fmtRs(data.revenue?.vendorEarnings)} color="text-indigo-600" sub="Amount paid to service vendors" icon={Users} />
                    <StatCard label="Service Platform Fee" value={fmtRs(data.revenue?.servicePlatformFee)} color="text-purple-600" sub="Earnings from vendor commission" icon={Percent} />
                    <StatCard label="Service GST Collected" value={fmtRs(data.revenue?.serviceGST)} color="text-gray-700" sub="GST on vendor services (govt)" icon={Receipt} />
                  </div>
                </section>

                {/* Top Tables */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                    <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2"><Star className="w-4 h-4 text-yellow-500" /> Top Venues by Revenue</h2>
                    {!(data.topVenues?.length) ? <p className="text-xs text-gray-400">No data</p> :
                      data.topVenues.map((v, i) => (
                        <div key={i} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0">
                          <div><p className="text-xs font-semibold text-gray-800">{v.name}</p><p className="text-[10px] text-gray-400">{v.city} · {v.bookings} bookings</p></div>
                          <span className="text-sm font-bold text-green-600">{fmtRs(v.revenue)}</span>
                        </div>
                      ))}
                  </div>

                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                    <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2"><Building2 className="w-4 h-4 text-orange-500" /> Top Owners by Earnings</h2>
                    {!(data.topOwners?.length) ? <p className="text-xs text-gray-400">No data</p> :
                      data.topOwners.map((o, i) => (
                        <div key={i} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0">
                          <div><p className="text-xs font-semibold text-gray-800">{o.name}</p><p className="text-[10px] text-gray-400">{o.email} · {o.bookings} bookings</p></div>
                          <span className="text-sm font-bold text-orange-600">{fmtRs(o.earnings)}</span>
                        </div>
                      ))}
                  </div>

                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                    <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2"><Briefcase className="w-4 h-4 text-blue-500" /> Top Vendors by Revenue</h2>
                    {!(data.topVendors?.length) ? <p className="text-xs text-gray-400">No data</p> :
                      data.topVendors.map((v, i) => (
                        <div key={i} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0">
                          <div><p className="text-xs font-semibold text-gray-800">{v.name}</p><p className="text-[10px] text-gray-400">{v.email} · {v.bookings} bookings</p></div>
                          <span className="text-sm font-bold text-blue-600">{fmtRs(v.revenue)}</span>
                        </div>
                      ))}
                  </div>
                </div>

                {/* Top Services */}
                <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                  <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2"><Package className="w-4 h-4 text-purple-500" /> Top Services by Revenue</h2>
                  {!(data.topServices?.length) ? <p className="text-xs text-gray-400">No data</p> : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead><tr className="border-b border-gray-100">
                          <th className="text-left py-2 pr-3 text-xs font-semibold text-gray-500">Sr. No.</th>
                          <th className="text-left py-2 text-xs font-semibold text-gray-500">Service</th>
                          <th className="text-left py-2 text-xs font-semibold text-gray-500">Category</th>
                          <th className="text-left py-2 text-xs font-semibold text-gray-500">Vendor</th>
                          <th className="text-right py-2 text-xs font-semibold text-gray-500">Bookings</th>
                          <th className="text-right py-2 text-xs font-semibold text-gray-500">Revenue</th>
                        </tr></thead>
                        <tbody>
                          {data.topServices.map((s, i) => (
                            <tr key={i} className="border-b border-gray-50 last:border-0">
                              <td className="py-2 pr-3 text-xs font-semibold text-gray-500">{i + 1}</td>
                              <td className="py-2 font-semibold text-gray-800">{s.title}</td>
                              <td className="py-2 text-gray-500 text-xs">{s.category}</td>
                              <td className="py-2 text-gray-500 text-xs">{s.vendor}</td>
                              <td className="py-2 text-right text-gray-700">{s.bookings}</td>
                              <td className="py-2 text-right font-bold text-purple-600">{fmtRs(s.revenue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Monthly Income vs Expense Visual Bar Chart */}
                <div className="bg-white rounded-2xl border p-5 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                    <div>
                      <h3 className="font-bold text-gray-900 flex items-center gap-2 text-sm uppercase tracking-wide">
                        <BarChart3 className="w-4 h-4 text-purple-600" /> Monthly Income vs Expense Trend
                      </h3>
                      <p className="text-xs text-gray-400">Easy comparison of Platform Income (Fees + Subscriptions) vs Operating Expenses</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-medium text-gray-600">
                      <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-purple-600 inline-block" /> Platform Income</span>
                      <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-rose-500 inline-block" /> Expenses</span>
                    </div>
                  </div>
                  {(data.monthlyTrend || []).length === 0 ? (
                    <p className="text-sm text-gray-400 py-8 text-center">No monthly trend data recorded in this period</p>
                  ) : (() => {
                    const maxBar = Math.max(1, ...(data.monthlyTrend || []).flatMap(m => [m.platformIncome || 0, m.expenses || 0]));
                    return (
                      <div className="space-y-3">
                        {(data.monthlyTrend || []).map((m) => {
                          const incPct = Math.round(((m.platformIncome || 0) / maxBar) * 100);
                          const expPct = Math.round(((m.expenses || 0) / maxBar) * 100);
                          return (
                            <div key={m.key} className="p-3 rounded-xl border border-gray-100 bg-gray-50/50">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
                                <span className="font-bold text-gray-800">{m.label}</span>
                                <div className="flex flex-wrap items-center gap-3 text-gray-600">
                                  <span>Bookings: <strong className="text-gray-900">{m.bookings}</strong></span>
                                  <span>GMV: <strong className="text-gray-900">{fmtRs(m.gmv)}</strong></span>
                                  <span className={m.net >= 0 ? 'text-emerald-700 font-bold' : 'text-red-600 font-bold'}>
                                    Net: {fmtRs(m.net)}
                                  </span>
                                </div>
                              </div>
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="w-16 text-gray-500 font-medium">Income</span>
                                  <div className="flex-1 h-3 bg-gray-200 rounded-full overflow-hidden">
                                    <div className="h-full bg-purple-600 rounded-full transition-all" style={{ width: `${Math.max(incPct, m.platformIncome > 0 ? 2 : 0)}%` }} />
                                  </div>
                                  <span className="w-24 text-right font-bold text-purple-700">{fmtRs(m.platformIncome)}</span>
                                </div>
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="w-16 text-gray-500 font-medium">Expense</span>
                                  <div className="flex-1 h-3 bg-gray-200 rounded-full overflow-hidden">
                                    <div className="h-full bg-rose-500 rounded-full transition-all" style={{ width: `${Math.max(expPct, m.expenses > 0 ? 2 : 0)}%` }} />
                                  </div>
                                  <span className="w-24 text-right font-bold text-rose-600">{fmtRs(m.expenses)}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {/* Subscription Revenue & City Breakdown */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white rounded-2xl border p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-bold text-gray-900 flex items-center gap-2 text-sm uppercase tracking-wide">
                        <Crown className="w-4 h-4 text-amber-500" /> Subscription Revenue by Plan
                      </h3>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700">
                        Total: {fmtRs(data.revenue?.subscriptionRevenue)} ({data.revenue?.subscriptionCount || 0})
                      </span>
                    </div>
                    {(data.revenue?.subscriptionsByPlan || []).length === 0 ? (
                      <p className="text-sm text-gray-400 py-8 text-center">No subscription purchases in this period</p>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3 text-xs bg-amber-50/50 border border-amber-100 rounded-xl p-3">
                          <div><span className="text-gray-500">Base Plan Value:</span> <strong className="text-gray-900">{fmtRs(data.revenue?.subscriptionBase)}</strong></div>
                          <div><span className="text-gray-500">GST Collected:</span> <strong className="text-amber-700">{fmtRs(data.revenue?.subscriptionGST)}</strong></div>
                        </div>
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-left text-xs text-gray-400 border-b">
                              <th className="pb-2">Plan</th>
                              <th className="pb-2 text-right">Active/Sold</th>
                              <th className="pb-2 text-right">Revenue</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {(data.revenue?.subscriptionsByPlan || []).map((p) => (
                              <tr key={p.plan} className="hover:bg-gray-50">
                                <td className="py-2 font-semibold text-gray-800">{p.plan}</td>
                                <td className="py-2 text-right text-gray-600">{p.count}</td>
                                <td className="py-2 text-right font-bold text-amber-600">{fmtRs(p.revenue)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-2xl border p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-bold text-gray-900 flex items-center gap-2 text-sm uppercase tracking-wide">
                        <MapPin className="w-4 h-4 text-blue-600" /> Top Cities by Volume
                      </h3>
                      <span className="text-xs text-gray-400">Venue + Service Bookings</span>
                    </div>
                    {(data.cityBreakdown || []).length === 0 ? (
                      <p className="text-sm text-gray-400 py-8 text-center">No city-wise bookings in this period</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-left text-xs text-gray-400 border-b">
                              <th className="pb-2">City</th>
                              <th className="pb-2 text-right">Bookings</th>
                              <th className="pb-2 text-right">GMV</th>
                              <th className="pb-2 text-right">Platform Fee</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {(data.cityBreakdown || []).map((c) => (
                              <tr key={c.city} className="hover:bg-gray-50">
                                <td className="py-2 font-semibold text-gray-800">{c.city}</td>
                                <td className="py-2 text-right text-gray-600">{c.bookings}</td>
                                <td className="py-2 text-right font-semibold text-gray-800">{fmtRs(c.gmv)}</td>
                                <td className="py-2 text-right font-bold text-blue-600">{fmtRs(c.platformFee)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: BOOKINGS & STATS */}
            {activeTab === 'bookings' && (
              <div className="space-y-6">
                {/* Bookings */}
                <section>
                  <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2 uppercase tracking-wide">
                    <BookOpen className="w-4 h-4 text-blue-500" /> Venue Bookings
                  </h2>
                  <div className="grid grid-cols-3 md:grid-cols-5 gap-3">
                    {[
                      { label: 'Total', value: data.bookings?.total, color: 'text-blue-600' },
                      { label: 'Completed', value: data.bookings?.completed, color: 'text-green-600' },
                      { label: 'Confirmed', value: data.bookings?.confirmed, color: 'text-teal-600' },
                      { label: 'Pending', value: data.bookings?.pending, color: 'text-yellow-600' },
                      { label: 'Cancelled', value: data.bookings?.cancelled, color: 'text-red-500' },
                    ].map(s => (
                      <div key={s.label} className="bg-white rounded-xl border border-gray-100 p-3 text-center shadow-sm">
                        <p className="text-[11px] text-gray-500 mb-1">{s.label}</p>
                        <p className={`text-2xl font-bold ${s.color}`}>{s.value || 0}</p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Service Bookings */}
                <section>
                  <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2 uppercase tracking-wide">
                    <Briefcase className="w-4 h-4 text-purple-500" /> Service Bookings
                  </h2>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                    {[
                      { label: 'Total', value: data.svcByStatus?.total, color: 'text-purple-600' },
                      { label: 'Enquiry', value: data.svcByStatus?.enquiry, color: 'text-yellow-600' },
                      { label: 'Confirmed', value: data.svcByStatus?.confirmed, color: 'text-teal-600' },
                      { label: 'Cancelled', value: data.svcByStatus?.cancelled, color: 'text-red-500' },
                      { label: 'Paid', value: data.svcByStatus?.paid, color: 'text-green-600' },
                    ].map(s => (
                      <div key={s.label} className="bg-white rounded-xl border border-gray-100 p-3 text-center shadow-sm">
                        <p className="text-[11px] text-gray-500 mb-1">{s.label}</p>
                        <p className={`text-2xl font-bold ${s.color}`}>{s.value || 0}</p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Users + Venues + Services + Payments */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                    <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2"><Users className="w-4 h-4 text-purple-500" /> Users</h2>
                    {[
                      { label: 'Total Users', value: data.users?.total, color: 'text-purple-600' },
                      { label: 'Customers', value: data.users?.customers, color: 'text-green-600' },
                      { label: 'Venue Owners', value: data.users?.owners, color: 'text-orange-600' },
                      { label: 'Vendors', value: data.users?.vendors, color: 'text-blue-600' },
                      { label: 'New in Period', value: data.users?.newInPeriod, color: 'text-teal-600' },
                    ].map(r => (
                      <div key={r.label} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0">
                        <span className="text-sm text-gray-500">{r.label}</span>
                        <span className={`text-sm font-bold ${r.color}`}>{r.value || 0}</span>
                      </div>
                    ))}
                  </div>

                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                    <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2"><Building2 className="w-4 h-4 text-orange-500" /> Venues</h2>
                    {[
                      { label: 'Total', value: data.venues?.total, color: 'text-orange-600' },
                      { label: 'Approved', value: data.venues?.approved, color: 'text-green-600' },
                      { label: 'Pending', value: data.venues?.pending, color: 'text-yellow-600' },
                      { label: 'Rejected', value: data.venues?.rejected, color: 'text-red-500' },
                      { label: 'Avg Bookings/Venue', value: data.venues?.avgBookings, color: 'text-blue-600' },
                    ].map(r => (
                      <div key={r.label} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0">
                        <span className="text-sm text-gray-500">{r.label}</span>
                        <span className={`text-sm font-bold ${r.color}`}>{r.value || 0}</span>
                      </div>
                    ))}
                    <h2 className="text-sm font-bold text-gray-700 mt-4 mb-2 flex items-center gap-2"><Package className="w-4 h-4 text-blue-500" /> Services</h2>
                    {[
                      { label: 'Total Services', value: data.services?.total, color: 'text-blue-600' },
                      { label: 'Approved', value: data.services?.approved, color: 'text-green-600' },
                    ].map(r => (
                      <div key={r.label} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0">
                        <span className="text-sm text-gray-500">{r.label}</span>
                        <span className={`text-sm font-bold ${r.color}`}>{r.value || 0}</span>
                      </div>
                    ))}
                  </div>

                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                    <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2"><PieChart className="w-4 h-4 text-indigo-500" /> Venue Payments</h2>
                    {[
                      { label: 'Paid', count: data.payments?.paid, amt: data.payments?.paidAmount, color: 'text-green-600' },
                      { label: 'Pending', count: data.payments?.pending, amt: data.payments?.pendingAmount, color: 'text-yellow-600' },
                      { label: 'Failed', count: data.payments?.failed, amt: data.payments?.failedAmount, color: 'text-red-500' },
                      { label: 'Refunded', count: data.payments?.refunded, amt: data.payments?.refundedAmount, color: 'text-gray-500' },
                    ].map(r => (
                      <div key={r.label} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0">
                        <span className="text-sm text-gray-500">{r.label} <span className="text-gray-400">({r.count || 0})</span></span>
                        <span className={`text-sm font-bold ${r.color}`}>{fmtRs(r.amt)}</span>
                      </div>
                    ))}
                    <h2 className="text-sm font-bold text-gray-700 mt-4 mb-2 flex items-center gap-2"><PieChart className="w-4 h-4 text-purple-500" /> Service Payments</h2>
                    {[
                      { label: 'Paid', count: data.svcPayments?.paid, amt: data.svcPayments?.paidAmount, color: 'text-green-600' },
                      { label: 'Pending', count: data.svcPayments?.pending, amt: data.svcPayments?.pendingAmount, color: 'text-yellow-600' },
                      { label: 'Failed', count: data.svcPayments?.failed, amt: data.svcPayments?.failedAmount, color: 'text-red-500' },
                    ].map(r => (
                      <div key={r.label} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0">
                        <span className="text-sm text-gray-500">{r.label} <span className="text-gray-400">({r.count || 0})</span></span>
                        <span className={`text-sm font-bold ${r.color}`}>{fmtRs(r.amt)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: PAYOUT SETTLEMENTS */}
            {activeTab === 'settlements' && (
              <div className="space-y-6">
                {/* Platform Settlements Overview */}
                <section className="bg-gray-50/50 p-5 rounded-2xl border border-gray-100">
                  <h3 className="text-xs font-bold text-gray-500 mb-4 flex items-center gap-2 uppercase tracking-widest">
                    <Coins className="w-4 h-4 text-purple-600" /> Settlements Overview
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <StatCard label="Total Settled (Released)" value={fmtRs(data.settlements?.totalSettled)} color="text-green-600" bg="bg-green-50" icon={CheckCircle} sub="Amount disbursed to venue owners & vendors" />
                    <StatCard label="Pending Settlements" value={fmtRs(data.settlements?.totalPending)} color="text-yellow-600" bg="bg-yellow-50" icon={Clock} sub="Completed bookings amount held on platform" />
                    <StatCard label="Failed Settlements" value={`${data.settlements?.venueFailedCount + data.settlements?.serviceFailedCount}`} color="text-red-600" bg="bg-red-50" icon={AlertCircle} sub="Payouts failed due to bank details or API issues" />
                  </div>
                </section>

                {/* Pending Payout Aging + Ambassador Summary */}
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                  <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-4">
                    <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wide">Aging: 0–7 Days</p>
                    <p className="text-xl font-black text-emerald-900 mt-1">{fmtRs(data.settlements?.aging?.d0_7Amount)}</p>
                    <p className="text-xs text-emerald-700 mt-0.5">{data.settlements?.aging?.d0_7Count || 0} pending payouts</p>
                  </div>
                  <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4">
                    <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wide">Aging: 8–30 Days</p>
                    <p className="text-xl font-black text-amber-900 mt-1">{fmtRs(data.settlements?.aging?.d8_30Amount)}</p>
                    <p className="text-xs text-amber-700 mt-0.5">{data.settlements?.aging?.d8_30Count || 0} pending payouts</p>
                  </div>
                  <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4">
                    <p className="text-[11px] font-bold text-rose-800 uppercase tracking-wide">Aging: 30+ Days Overdue</p>
                    <p className="text-xl font-black text-rose-900 mt-1">{fmtRs(data.settlements?.aging?.d30PlusAmount)}</p>
                    <p className="text-xs text-rose-700 mt-0.5">{data.settlements?.aging?.d30PlusCount || 0} pending payouts</p>
                  </div>
                  <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-4">
                    <p className="text-[11px] font-bold text-purple-800 uppercase tracking-wide">Ambassador Payouts</p>
                    <p className="text-xl font-black text-purple-900 mt-1">{fmtRs(data.settlements?.ambassadorPaid)} <span className="text-xs font-semibold text-purple-700">Paid</span></p>
                    <p className="text-xs text-amber-700 font-semibold mt-0.5">Pending: {fmtRs(data.settlements?.ambassadorPending)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Venue Owner Payouts */}
                  <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-4">
                    <h4 className="text-sm font-bold text-gray-800 flex items-center gap-2 border-b border-gray-100 pb-2">
                      <Building2 className="w-4 h-4 text-teal-600" /> Venue Owner Settlements
                    </h4>
                    <div className="space-y-3">
                      <div className="flex justify-between py-1.5 border-b border-gray-50">
                        <span className="text-sm text-gray-500">Venue Settled Amount</span>
                        <span className="text-sm font-bold text-green-600">{fmtRs(data.settlements?.venueSettled)}</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-gray-50">
                        <span className="text-sm text-gray-500">Venue Pending Settlement</span>
                        <span className="text-sm font-bold text-yellow-600">{fmtRs(data.settlements?.venuePending)}</span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-sm text-gray-500">Failed Settlements Count</span>
                        <span className={`text-sm font-bold ${data.settlements?.venueFailedCount > 0 ? 'text-red-600 font-extrabold' : 'text-gray-500'}`}>
                          {data.settlements?.venueFailedCount || 0} failed
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Vendor Service Payouts */}
                  <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-4">
                    <h4 className="text-sm font-bold text-gray-800 flex items-center gap-2 border-b border-gray-100 pb-2">
                      <Briefcase className="w-4 h-4 text-blue-600" /> Vendor Service Settlements
                    </h4>
                    <div className="space-y-3">
                      <div className="flex justify-between py-1.5 border-b border-gray-50">
                        <span className="text-sm text-gray-500">Vendor Settled Amount</span>
                        <span className="text-sm font-bold text-green-600">{fmtRs(data.settlements?.serviceSettled)}</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-gray-50">
                        <span className="text-sm text-gray-500">Vendor Pending Settlement</span>
                        <span className="text-sm font-bold text-yellow-600">{fmtRs(data.settlements?.servicePending)}</span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-sm text-gray-500">Failed Settlements Count</span>
                        <span className={`text-sm font-bold ${data.settlements?.serviceFailedCount > 0 ? 'text-red-600 font-extrabold' : 'text-gray-500'}`}>
                          {data.settlements?.serviceFailedCount || 0} failed
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Detailed Payout Records */}
                <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-4">
                  <h4 className="text-sm font-bold text-gray-800 flex items-center gap-2 border-b border-gray-100 pb-2">
                    <Receipt className="w-4 h-4 text-purple-600" /> Individual Settlement Payout Records
                  </h4>
                  {!(data.settlements?.records?.length) ? (
                    <p className="text-xs text-gray-400 py-4 text-center">No completed payout records found in this period.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100">
                            <th className="text-left py-2 pr-3 text-xs font-semibold text-gray-500">Sr. No.</th>
                            <th className="text-left py-2 text-xs font-semibold text-gray-500">Booking #</th>
                            <th className="text-left py-2 text-xs font-semibold text-gray-500">Partner (Beneficiary)</th>
                            <th className="text-left py-2 text-xs font-semibold text-gray-500">Type</th>
                            <th className="text-right py-2 text-xs font-semibold text-gray-500">Booking Amount</th>
                            <th className="text-right py-2 text-xs font-semibold text-gray-500">Payout Amount</th>
                            <th className="text-center py-2 text-xs font-semibold text-gray-500">Settlement Status</th>
                            <th className="text-left py-2 text-xs font-semibold text-gray-500 pl-4">Transaction ID / Details</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.settlements.records.map((r, idx) => (
                            <tr 
                              key={r.id || idx} 
                              onClick={() => setSelectedRecord(r)}
                              className="border-b border-gray-50 last:border-0 hover:bg-primary-50/40 cursor-pointer transition-colors"
                              title="Click to view full settlement details"
                            >
                              <td className="py-3 pr-3 text-xs font-semibold text-gray-500">{idx + 1}</td>
                              <td className="py-3 font-semibold text-gray-800">
                                <code className="text-xs font-mono text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded">
                                  {r.bookingNumber}
                                </code>
                              </td>
                              <td className="py-3">
                                <p className="font-semibold text-gray-800 text-xs">{r.businessName}</p>
                                <p className="text-[10px] text-gray-400">{r.partnerName} ({r.partnerEmail})</p>
                              </td>
                              <td className="py-3">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                                  r.type === 'venue' ? 'bg-teal-50 text-teal-700 border border-teal-100' : 'bg-blue-50 text-blue-700 border border-blue-100'
                                }`}>
                                  {r.type}
                                </span>
                              </td>
                              <td className="py-3 text-right text-gray-500 text-xs">{fmtRs(r.totalAmount)}</td>
                              <td className="py-3 text-right font-bold text-green-600">{fmtRs(r.payoutAmount)}</td>
                              <td className="py-3 text-center">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                                  r.settlementStatus === 'settled' ? 'bg-green-100 text-green-700' :
                                  r.settlementStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                                }`}>
                                  {r.settlementStatus || 'unsettled'}
                                </span>
                              </td>
                              <td className="py-3 pl-4">
                                {r.settlementDetails?.transactionId ? (
                                  <div>
                                    <code className="text-[10px] font-mono text-gray-600 bg-gray-50 px-1 py-0.5 rounded select-all block max-w-[150px] truncate" title={r.settlementDetails.transactionId}>
                                      {r.settlementDetails.transactionId}
                                    </code>
                                    {r.settlementDetails?.settledAt && (
                                      <span className="text-[9px] text-gray-400 block mt-0.5">
                                        {new Date(r.settlementDetails.settledAt).toLocaleDateString('en-IN')}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-xs text-gray-400 italic">
                                    {r.settlementDetails?.remarks || 'Pending settlement trigger'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Info Tip */}
                <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-sm text-blue-800 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold mb-1">About Payout Settlements</p>
                    <p className="text-xs text-blue-700 leading-relaxed">
                      Settle amount of bookings is processed automatically once bookings are marked as <strong>Completed</strong>. Platform commissions/fees are retained, and beneficiary shares are settled based on their registered bank account details. If any payout fails, details can be checked and manually settled inside the <strong>Payments Management</strong> and <strong>Vendor Payments</strong> panels.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: P&L & TAX (CA VIEW) */}
            {activeTab === 'pnl' && (
              <div className="space-y-6">
                <section>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-sm font-bold text-gray-700 flex items-center gap-2 uppercase tracking-wide">
                        <Receipt className="w-4 h-4 text-purple-600" /> Profit & Loss + CA Tax Summary
                      </h2>
                      <p className="text-xs text-gray-400">Clear income, operating expenses, GST output vs input credit (ITC), and net profit snapshot</p>
                    </div>
                    <button
                      onClick={handleExport}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors self-start"
                    >
                      <Download className="w-3.5 h-3.5" /> Export Full CA CSV
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard label="Total Platform Income" value={fmtRs(data.profitLoss?.totalPlatformIncome)} color="text-purple-700" bg="bg-purple-50" icon={Coins} sub="Booking fees + Subscription revenue" />
                    <StatCard label="Operating Expenses" value={fmtRs(data.profitLoss?.totalExpenses)} color="text-rose-600" bg="bg-rose-50" icon={Wallet} sub={`Direct liabilities: ${fmtRs(data.profitLoss?.directLiabilities)}`} />
                    <StatCard label="Net Profit / (Loss)" value={fmtRs(data.profitLoss?.netProfit)} color={(data.profitLoss?.netProfit || 0) >= 0 ? 'text-emerald-700' : 'text-red-600'} bg={(data.profitLoss?.netProfit || 0) >= 0 ? 'bg-emerald-50' : 'bg-red-50'} icon={TrendingUp} sub={`Net Margin: ${data.profitLoss?.profitMarginPct || 0}%`} />
                    <StatCard label="Est. Net GST Payable" value={fmtRs(data.taxSummary?.netGstPayableEstimate)} color="text-blue-700" bg="bg-blue-50" icon={Percent} sub={`Output: ${fmtRs(data.taxSummary?.totalOutputGST)} − ITC: ${fmtRs(data.taxSummary?.expenseGSTInput)}`} />
                  </div>
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Platform P&L Statement */}
                  <div className="bg-white rounded-2xl border p-5 shadow-sm">
                    <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2 text-sm uppercase tracking-wide border-b pb-3">
                      <TrendingUp className="w-4 h-4 text-emerald-600" /> Platform Profit & Loss Statement
                    </h3>
                    <div className="space-y-3 text-sm">
                      <div className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-gray-600">Booking Platform Fees (Venues + Services)</span>
                        <span className="font-semibold text-gray-900">{fmtRs(data.profitLoss?.bookingFeeIncome)}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-gray-600">Partner & Vendor Subscription Plans</span>
                        <span className="font-semibold text-gray-900">{fmtRs(data.profitLoss?.subscriptionIncome)}</span>
                      </div>
                      <div className="flex justify-between py-2.5 px-3 rounded-xl bg-purple-50 text-purple-900 font-bold">
                        <span>Total Platform Income (A)</span>
                        <span>{fmtRs(data.profitLoss?.totalPlatformIncome)}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-gray-50 pt-3">
                        <span className="text-gray-600">Operating Expenses (Salary, Marketing, Cloud, Rent...)</span>
                        <span className="font-semibold text-rose-600">- {fmtRs(data.profitLoss?.totalExpenses)}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-gray-500 text-xs">Direct Liabilities Recorded (Reference Only)</span>
                        <span className="font-medium text-gray-600 text-xs">{fmtRs(data.profitLoss?.directLiabilities)}</span>
                      </div>
                      <div className={`flex justify-between py-3 px-4 rounded-xl font-black text-base ${(data.profitLoss?.netProfit || 0) >= 0 ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                        <span>Net Operating Profit (A − Expenses)</span>
                        <span>{fmtRs(data.profitLoss?.netProfit)} ({data.profitLoss?.profitMarginPct || 0}%)</span>
                      </div>
                    </div>
                  </div>

                  {/* GST Tax Summary (CA View) */}
                  <div className="bg-white rounded-2xl border p-5 shadow-sm">
                    <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2 text-sm uppercase tracking-wide border-b pb-3">
                      <Percent className="w-4 h-4 text-blue-600" /> GST Breakdown (Output vs Input Tax Credit)
                    </h3>
                    <div className="space-y-3 text-sm">
                      <div className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-gray-600">Platform Fee GST (Collected on Fees)</span>
                        <span className="font-semibold text-gray-900">{fmtRs(data.taxSummary?.platformFeeGST)}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-gray-600">Subscription Plan GST (18% Output)</span>
                        <span className="font-semibold text-gray-900">{fmtRs(data.taxSummary?.subscriptionGST)}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-gray-600">Venue Booking GST Collected</span>
                        <span className="font-semibold text-gray-900">{fmtRs(data.taxSummary?.venueBookingGST)}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-gray-600">Service Booking GST Collected</span>
                        <span className="font-semibold text-gray-900">{fmtRs(data.taxSummary?.serviceBookingGST)}</span>
                      </div>
                      <div className="flex justify-between py-2.5 px-3 rounded-xl bg-blue-50 text-blue-900 font-bold">
                        <span>Total Output GST</span>
                        <span>{fmtRs(data.taxSummary?.totalOutputGST)}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-gray-600">Less: Expense GST Input Credit (ITC Paid on Bills)</span>
                        <span className="font-semibold text-emerald-700">- {fmtRs(data.taxSummary?.expenseGSTInput)}</span>
                      </div>
                      <div className="flex justify-between py-3 px-4 rounded-xl bg-slate-900 text-white font-black text-base">
                        <span>Estimated Net GST Liability</span>
                        <span>{fmtRs(data.taxSummary?.netGstPayableEstimate)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}

        {/* Payout Details Modal */}
        {selectedRecord && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl relative border border-gray-100 animate-in fade-in zoom-in duration-200">
              {/* Close Button */}
              <button 
                onClick={() => setSelectedRecord(null)}
                className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors p-1.5 rounded-full hover:bg-gray-50"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              {/* Header */}
              <div className="space-y-1 pb-4 border-b border-gray-100">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  selectedRecord.type === 'venue' ? 'bg-teal-50 text-teal-700 border border-teal-100' : 'bg-blue-50 text-blue-700 border border-blue-100'
                }`}>
                  {selectedRecord.type} Settlement
                </span>
                <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2 mt-1">
                  <Receipt className="w-5 h-5 text-purple-600" /> Booking #{selectedRecord.bookingNumber}
                </h3>
                <p className="text-xs text-gray-400">Completed on {new Date(selectedRecord.completedAt).toLocaleString('en-IN')}</p>
              </div>

              {/* Content */}
              <div className="py-4 space-y-4 max-h-[60vh] overflow-y-auto pr-1">
                {/* Business and Beneficiary Information */}
                <div className="bg-gray-50 p-4 rounded-xl space-y-2 border border-gray-100">
                  <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Beneficiary Partner</h4>
                  <div>
                    <p className="text-sm font-bold text-gray-800">{selectedRecord.businessName}</p>
                    <p className="text-xs text-gray-500 mt-0.5">Name: {selectedRecord.partnerName}</p>
                    <p className="text-xs text-gray-500">Email: {selectedRecord.partnerEmail}</p>
                  </div>
                </div>

                {/* Payment & Payout breakdown */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 space-y-1">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Total Paid by Customer</span>
                    <p className="text-base font-bold text-gray-800">{fmtRs(selectedRecord.totalAmount)}</p>
                  </div>
                  <div className="bg-green-50/50 p-4 rounded-xl border border-green-100/50 space-y-1">
                    <span className="text-[10px] font-bold text-green-700 uppercase tracking-wider">Beneficiary Share</span>
                    <p className="text-base font-bold text-green-600">{fmtRs(selectedRecord.payoutAmount)}</p>
                  </div>
                </div>

                {/* Bank Account Details */}
                <div className="border border-gray-100 rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-gray-50 pb-1.5">
                    <Building2 className="w-4 h-4 text-gray-400" /> Receiving Bank Account
                  </h4>
                  {selectedRecord.bankDetails ? (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                      <div>
                        <p className="text-gray-400 font-normal">Holder Name</p>
                        <p className="text-gray-800 font-semibold mt-0.5">{selectedRecord.bankDetails.accountHolderName || 'N/A'}</p>
                      </div>
                      <div>
                        <p className="text-gray-400 font-normal">Account Number</p>
                        <p className="text-gray-800 font-mono font-semibold mt-0.5 select-all">{selectedRecord.bankDetails.accountNumber || 'N/A'}</p>
                      </div>
                      <div>
                        <p className="text-gray-400 font-normal">Bank Name</p>
                        <p className="text-gray-800 font-semibold mt-0.5">
                          {selectedRecord.bankDetails.bankName || 'N/A'} {selectedRecord.bankDetails.branchName ? `(${selectedRecord.bankDetails.branchName})` : ''}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-400 font-normal">IFSC Code</p>
                        <p className="text-gray-800 font-mono font-semibold mt-0.5 select-all">{selectedRecord.bankDetails.ifscCode || 'N/A'}</p>
                      </div>
                      {selectedRecord.bankDetails.accountType && (
                        <div className="col-span-2 border-t border-gray-50 pt-2 flex justify-between items-center">
                          <span className="text-gray-400 font-normal">Account Type</span>
                          <span className="text-gray-800 font-semibold uppercase">{selectedRecord.bankDetails.accountType}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-red-500 font-semibold italic">Bank account details not linked or unavailable.</p>
                  )}
                </div>

                {/* Settlement Transaction Status */}
                <div className="border border-gray-100 rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-gray-50 pb-1.5">
                    <Coins className="w-4 h-4 text-gray-400" /> Payout Status & Details
                  </h4>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between items-center pb-2 border-b border-gray-50">
                      <span className="text-gray-500">Settlement Status</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                        selectedRecord.settlementStatus === 'settled' ? 'bg-green-100 text-green-700' :
                        selectedRecord.settlementStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                      }`}>
                        {selectedRecord.settlementStatus || 'unsettled'}
                      </span>
                    </div>

                    {selectedRecord.settlementDetails?.transactionId && (
                      <div className="flex justify-between items-center py-1 border-b border-gray-50">
                        <span className="text-gray-500">Transaction Reference</span>
                        <code className="font-mono text-gray-800 bg-gray-50 px-1.5 py-0.5 rounded select-all font-semibold">
                          {selectedRecord.settlementDetails.transactionId}
                        </code>
                      </div>
                    )}

                    {selectedRecord.settlementDetails?.settledAt && (
                      <div className="flex justify-between items-center py-1 border-b border-gray-50">
                        <span className="text-gray-500">Disbursed Date</span>
                        <span className="text-gray-800 font-semibold">
                          {new Date(selectedRecord.settlementDetails.settledAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between items-center py-1 border-b border-gray-50">
                      <span className="text-gray-500">Settlement Method</span>
                      <span className="text-gray-800 font-semibold uppercase">
                        {selectedRecord.settlementDetails?.settlementMethod || 'automatic'}
                      </span>
                    </div>

                    {selectedRecord.settlementDetails?.remarks && (
                      <div className="space-y-1 pt-1.5">
                        <p className="text-gray-500">Remarks / Transaction Log:</p>
                        <div className="p-3 bg-gray-50 rounded-lg text-[11px] font-medium text-gray-700 border border-gray-100 leading-relaxed font-sans select-text">
                          {selectedRecord.settlementDetails.remarks}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer / Done Button */}
              <div className="pt-4 border-t border-gray-100 flex justify-end gap-2">
                {selectedRecord.settlementStatus === 'failed' && (
                  <button
                    onClick={handleRetrySettlement}
                    disabled={retryingSettlement}
                    className="mr-auto px-4 py-2 rounded-xl text-sm font-semibold text-white bg-green-600 hover:bg-green-700 transition-colors shadow-sm disabled:opacity-60 flex items-center gap-2"
                  >
                    <RefreshCw className={'w-4 h-4' + (retryingSettlement ? ' animate-spin' : '')} />
                    {retryingSettlement ? 'Retrying...' : 'Retry Auto-Payout'}
                  </button>
                )}
                <button
                  onClick={() => setSelectedRecord(null)}
                  className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-700 transition-colors shadow-sm"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Subscriber Full Owner + All Venues Modal */}
        {selectedSubscriber && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
            <div className="bg-white rounded-3xl max-w-5xl w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[92vh]">
              {/* Header */}
              <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-amber-900 text-white flex items-start justify-between gap-4 shrink-0">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-black uppercase">
                      <Crown className="w-3.5 h-3.5" /> {selectedSubscriber.subscription?.planName}
                    </span>
                    <span className="font-mono text-xs text-slate-300">
                      {selectedSubscriber.owner?.userId} • {selectedSubscriber.subscription?.subscriptionId}
                    </span>
                  </div>
                  <h3 className="text-xl font-black mt-1.5">{selectedSubscriber.owner?.name}</h3>
                  {(selectedSubscriber.owner?.companyName || selectedSubscriber.owner?.city) && (
                    <p className="text-xs text-slate-300 mt-0.5">
                      {[selectedSubscriber.owner?.companyName, selectedSubscriber.owner?.city, selectedSubscriber.owner?.state].filter(Boolean).join(' • ')}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedSubscriber(null)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
                {/* Owner Contact + Plan Details Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Direct Contact Card */}
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Owner Direct Contact (Call / Email)</p>
                    <div className="space-y-2 text-sm">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-gray-600 text-xs">Mobile Number:</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-gray-900">{selectedSubscriber.owner?.phone || 'N/A'}</span>
                          {selectedSubscriber.owner?.phone && (
                            <>
                              <a
                                href={`tel:${selectedSubscriber.owner.phone}`}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                              >
                                <Phone className="w-3.5 h-3.5" /> Call Now
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(selectedSubscriber.owner.phone);
                                  toast.success('Phone number copied!');
                                }}
                                className="p-1.5 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-700"
                                title="Copy phone"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-gray-600 text-xs">Email Address:</span>
                        {selectedSubscriber.owner?.email ? (
                          <a
                            href={`mailto:${selectedSubscriber.owner.email}`}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:underline"
                          >
                            <Mail className="w-3.5 h-3.5" /> {selectedSubscriber.owner.email}
                          </a>
                        ) : (
                          <span className="text-xs text-gray-400">N/A</span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1 border-t border-emerald-200/70">
                        <span className="text-gray-600">Account Status:</span>
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${
                          selectedSubscriber.owner?.isActive !== false ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                        }`}>
                          {selectedSubscriber.owner?.isActive !== false ? 'Active Owner' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Subscription Details Card */}
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-2.5 text-xs">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-900">Active Subscription Details</p>
                    <div className="grid grid-cols-2 gap-y-2 gap-x-4">
                      <div>
                        <p className="text-gray-500">Plan Tier</p>
                        <p className="font-black text-gray-900 uppercase">{selectedSubscriber.subscription?.planName}</p>
                      </div>
                      <div>
                        <p className="text-gray-500">Billing / Amount</p>
                        <p className="font-bold text-gray-900 capitalize">
                          {selectedSubscriber.subscription?.billingCycle} • {selectedSubscriber.subscription?.totalAmount > 0 ? fmtRs(selectedSubscriber.subscription.totalAmount) : 'Free'}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-500">Start Date</p>
                        <p className="font-semibold text-gray-800">
                          {selectedSubscriber.subscription?.startDate ? new Date(selectedSubscriber.subscription.startDate).toLocaleDateString('en-IN') : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-500">Expiry Date</p>
                        <p className="font-semibold text-gray-800">
                          {selectedSubscriber.subscription?.expiryDate ? new Date(selectedSubscriber.subscription.expiryDate).toLocaleDateString('en-IN') : 'No Expiry / Lifetime'}
                        </p>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-amber-200/70 flex flex-wrap gap-3 text-[11px] font-bold text-amber-900">
                      <span>Total Bookings: {selectedSubscriber.stats?.totalBookings || 0}</span>
                      <span>•</span>
                      <span>Gross GMV: {fmtRs(selectedSubscriber.stats?.paidRevenue || 0)}</span>
                      <span>•</span>
                      <span>Owner Earnings: {fmtRs(selectedSubscriber.stats?.ownerEarnings || 0)}</span>
                    </div>
                  </div>
                </div>

                {/* Owner's Complete Venues List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-gray-900 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-primary-600" />
                      All Listed Venues ({(selectedSubscriber.venues || []).length})
                    </h4>
                  </div>

                  {(selectedSubscriber.venues || []).length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
                      This owner has an active subscription but has not listed any venues yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(selectedSubscriber.venues || []).map((v) => (
                        <div key={v._id} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm hover:shadow-md transition-shadow space-y-3">
                          <div className="flex items-start gap-3">
                            <div className="w-16 h-16 rounded-xl bg-gray-100 overflow-hidden shrink-0 border border-gray-200 flex items-center justify-center">
                              {v.thumbnail ? (
                                <img src={v.thumbnail} alt={v.businessName} loading="lazy" className="w-full h-full object-cover" />
                              ) : (
                                <Building2 className="w-6 h-6 text-gray-400" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <h5 className="font-bold text-gray-900 text-sm truncate">{v.businessName}</h5>
                                <a
                                  href={`/venues/${v.sku || v._id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-600 hover:underline shrink-0"
                                >
                                  Open <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                              <p className="text-[11px] font-mono text-gray-500">{v.venueId}</p>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  v.status === 'approved' ? 'bg-green-100 text-green-700' :
                                  v.status === 'pending' || v.status === 'resubmitted' ? 'bg-yellow-100 text-yellow-800' :
                                  'bg-red-100 text-red-700'
                                }`}>
                                  {v.status}
                                </span>
                                {v.isVerified ? (
                                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                                    <ShieldCheck className="w-2.5 h-2.5" /> Verified
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">
                                    Info Only
                                  </span>
                                )}
                                {v.isBookingStopped && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                                    Bookings Paused
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-xs text-gray-600 space-y-1">
                            <p className="flex items-center gap-1.5 truncate">
                              <MapPin className="w-3.5 h-3.5 text-primary-500 shrink-0" />
                              {[v.location?.area, v.location?.city, v.location?.state].filter(Boolean).join(', ') || 'Location N/A'}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                              <span>{(v.venueType || []).join(', ') || 'Venue'}</span>
                              {v.capacity && <span>• {v.capacity} Pax</span>}
                              {v.startingPrice > 0 && <span className="font-bold text-gray-800">• From {fmtRs(v.startingPrice)}</span>}
                            </div>
                          </div>

                          {/* Venue Bookings & Rating Metrics */}
                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-gray-100 text-center">
                            <div className="rounded-xl bg-blue-50/70 p-2">
                              <p className="text-[10px] text-blue-700 font-semibold">Bookings</p>
                              <p className="text-sm font-black text-blue-900">{v.totalBookings || 0}</p>
                              <p className="text-[9px] text-blue-600">On:{v.onlineBookings} • Off:{v.offlineBookings}</p>
                            </div>
                            <div className="rounded-xl bg-amber-50/70 p-2">
                              <p className="text-[10px] text-amber-700 font-semibold">Rating</p>
                              {v.avgRating > 0 ? (
                                <>
                                  <p className="text-sm font-black text-amber-900 inline-flex items-center gap-0.5">
                                    {v.avgRating} <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                                  </p>
                                  <p className="text-[9px] text-amber-700">{v.reviewCount} review(s)</p>
                                </>
                              ) : (
                                <>
                                  <p className="text-xs font-bold text-gray-500 mt-0.5">New</p>
                                  <p className="text-[9px] text-gray-400">0 reviews</p>
                                </>
                              )}
                            </div>
                            <div className="rounded-xl bg-emerald-50/70 p-2">
                              <p className="text-[10px] text-emerald-700 font-semibold">Earnings</p>
                              <p className="text-sm font-black text-emerald-900 truncate">{fmtRs(v.ownerEarnings || 0)}</p>
                              <p className="text-[9px] text-emerald-600">GMV: {fmtRs(v.paidRevenue || 0)}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="px-6 py-3.5 bg-gray-50 border-t border-gray-200 flex justify-end gap-2 shrink-0">
                {selectedSubscriber.owner?.phone && (
                  <a
                    href={`tel:${selectedSubscriber.owner.phone}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                  >
                    <Phone className="w-3.5 h-3.5" /> Call {selectedSubscriber.owner.name}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedSubscriber(null)}
                  className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </PermissionGuard>
    </AdminLayout>
  );
}
