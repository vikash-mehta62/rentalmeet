'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Building2, Plus, TrendingUp, Calendar, IndianRupee, Eye,
  Edit, Trash2, Crown, Sparkles, CheckCircle2, Clock, XCircle, AlertCircle, History, ChevronDown, ChevronUp,
  Users, UserCheck, ClipboardList, ArrowRight
} from 'lucide-react';
import OwnerLayout from '@/components/owner/OwnerLayout';
import CrmAnalyticsCharts from '@/components/dashboard/CrmAnalyticsCharts';
import DashboardCustomizer, {
  useDashboardPreferences,
  DraggableDashboardSection
} from '@/components/dashboard/DashboardCustomizer';

const OWNER_DASHBOARD_SECTIONS = [
  { id: 'overview', label: 'Overview Summary', description: 'Total venues, approved, total bookings & total earnings' },
  { id: 'owner_fee_slabs', label: 'Venue Fee Slabs (Payout Deduction)', description: 'Booking amount slabs deducted from owner wallet payout' },
  { id: 'online_bookings', label: 'Online Bookings Status', description: 'Confirmed, Pending, Completed & Cancelled online booking cards' },
  { id: 'offline_bookings', label: 'Offline Bookings Status', description: 'Confirmed, Tentative, Completed & Cancelled offline booking cards' },
  { id: 'customers', label: 'Customer Insights', description: 'Total customers, Repeat customers (>1 booking) & New customers' },
  { id: 'crm_charts', label: 'CRM Analytics Charts', description: '6-month trend, channel split & top venues' },
  { id: 'recent_venues', label: 'My Venues', description: 'Latest venue listings & status history' },
  { id: 'recent_bookings', label: 'Recent Bookings', description: 'Latest customer bookings' },
];

export default function OwnerDashboard() {
  const { token } = useAuthStore();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [subStatus, setSubStatus] = useState(null);
  const [venues, setVenues] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [venueOwnerCostSlabs, setVenueOwnerCostSlabs] = useState([]);
  const [deletingVenueId, setDeletingVenueId] = useState(null);
  const [expandedHistory, setExpandedHistory] = useState({});
  const [draggedId, setDraggedId] = useState(null);

  const {
    prefs,
    isVisible,
    toggleVisibility,
    moveSection,
    reorderSections,
    resetPreferences,
    saving,
    savedNotice
  } = useDashboardPreferences('owner', OWNER_DASHBOARD_SECTIONS);

  useEffect(() => {
    if (token) {
      fetchDashboardData();
    }
  }, [token]);

  const fetchDashboardData = async () => {
    try {
      const [dashRes, subRes] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/dashboard`, {
          headers: { 'Authorization': `Bearer ${token}` }
        }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/my-status`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
      ]);
      const [data, subData] = await Promise.all([
        dashRes.json(),
        subRes.json().catch(() => ({}))
      ]);

      if (data.success) {
        setStats(data.stats);
        setVenues(data.recentVenues || []);
        setBookings(data.recentBookings || []);
        if (Array.isArray(data.venueOwnerCostSlabs)) {
          setVenueOwnerCostSlabs(data.venueOwnerCostSlabs);
        }
      }
      if (subData?.success) {
        setSubStatus(subData);
      }
    } catch (error) {
      console.error('Error fetching dashboard:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteVenue = async (venue) => {
    if (!confirm(`Are you sure you want to delete "${venue.businessName}"? This action cannot be undone.`)) {
      return;
    }
    try {
      setDeletingVenueId(venue._id);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues/${venue._id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setVenues((prev) => prev.filter((v) => v._id !== venue._id));
        fetchDashboardData();
      } else {
        alert(data.message || 'Failed to delete venue');
      }
    } catch (err) {
      console.error('Delete venue error:', err);
      alert('Error deleting venue');
    } finally {
      setDeletingVenueId(null);
    }
  };

  const getStatusBadge = (status) => {
    const badges = {
      approved:    { bg: 'bg-green-100', text: 'text-green-700',  icon: CheckCircle2, label: 'Approved' },
      pending:     { bg: 'bg-yellow-100', text: 'text-yellow-700', icon: Clock,        label: 'Pending Review' },
      rejected:    { bg: 'bg-red-100',   text: 'text-red-700',    icon: XCircle,      label: 'Rejected' },
      resubmitted: { bg: 'bg-blue-100',  text: 'text-blue-700',   icon: Clock,        label: 'Resubmitted' },
      suspended:   { bg: 'bg-gray-100',  text: 'text-gray-700',   icon: AlertCircle,  label: 'Suspended' }
    };
    const badge = badges[status] || badges.pending;
    const Icon = badge.icon;

    return (
      <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium ${badge.bg} ${badge.text}`}>
        <Icon className="w-4 h-4" />
        {badge.label}
      </span>
    );
  };

  if (loading) {
    return (
      <OwnerLayout title="Dashboard" subtitle="Loading...">
        <div className="flex items-center justify-center py-12">
          <div className="text-center">
            <div className="w-16 h-16 border-4 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-gray-600">Loading dashboard...</p>
          </div>
        </div>
      </OwnerLayout>
    );
  }

  const online = stats?.onlineBookings || {};
  const offline = stats?.offlineBookings || {};

  const sectionRenderers = {
    overview: () => (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <button
          type="button"
          onClick={() => router.push('/owner/venues')}
          className="text-left bg-white rounded-2xl p-6 shadow-soft border border-gray-100 hover:border-primary-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-primary-100 rounded-xl flex items-center justify-center">
              <Building2 className="w-6 h-6 text-primary-500" />
            </div>
            <span className="text-3xl font-bold text-dark-800">{stats?.totalVenues || 0}</span>
          </div>
          <div className="flex items-center justify-between">
            <h3 className="text-gray-600 font-medium">Total Venues</h3>
            <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-primary-600" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => router.push('/owner/venues')}
          className="text-left bg-white rounded-2xl p-6 shadow-soft border border-gray-100 hover:border-green-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6 text-green-600" />
            </div>
            <span className="text-3xl font-bold text-dark-800">{stats?.approvedVenues || 0}</span>
          </div>
          <div className="flex items-center justify-between">
            <h3 className="text-gray-600 font-medium">Approved Venues</h3>
            <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-green-600" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => router.push('/owner/bookings')}
          className="text-left bg-white rounded-2xl p-6 shadow-soft border border-gray-100 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
              <Calendar className="w-6 h-6 text-blue-600" />
            </div>
            <span className="text-3xl font-bold text-dark-800">{stats?.totalBookings || 0}</span>
          </div>
          <div className="flex items-center justify-between">
            <h3 className="text-gray-600 font-medium">Total Bookings</h3>
            <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-blue-600" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => router.push('/owner/payments')}
          className="text-left bg-white rounded-2xl p-6 shadow-soft border border-gray-100 hover:border-purple-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-3 mb-4 min-w-0">
            <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center shrink-0">
              <IndianRupee className="w-6 h-6 text-purple-600" />
            </div>
            <span className="text-xl xl:text-2xl font-bold text-dark-800 truncate">₹{stats?.totalEarnings?.toLocaleString('en-IN') || 0}</span>
          </div>
          <div className="flex items-center justify-between">
            <h3 className="text-gray-600 font-medium">Total Earnings</h3>
            <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-purple-600" />
          </div>
        </button>
      </div>
    ),

    owner_fee_slabs: () => (
      <div className="bg-white rounded-2xl border border-amber-200/80 p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 pb-3 border-b border-amber-100">
          <div>
            <h3 className="text-base font-bold text-dark-800 flex items-center gap-2">
              <IndianRupee className="w-4 h-4 text-amber-600" />
              Venue Platform Fee Slabs (Wallet Payout Deduction)
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Booking subtotal ke hisaab se ye platform fee aapke payout / wallet me credit hone se pehle deduct hoti hai — apni venue pricing isi slab ke according set karein.
            </p>
          </div>
          <Link
            href="/owner/venues"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold whitespace-nowrap transition-colors self-start"
          >
            <span>Update Venue Pricing</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {venueOwnerCostSlabs.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center">Abhi koi venue platform fee slab active nahi hai (0% deduction).</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-amber-50/70 text-amber-950 font-bold uppercase text-[11px] border-b border-amber-100">
                  <th className="py-2.5 px-3">Booking Amount Slab</th>
                  <th className="py-2.5 px-3">Range</th>
                  <th className="py-2.5 px-3 text-right">Venue Platform Fee</th>
                  <th className="py-2.5 px-3 text-right">GST on Fee</th>
                  <th className="py-2.5 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {[...venueOwnerCostSlabs]
                  .sort((a, b) => Number(a.minCost || 0) - Number(b.minCost || 0))
                  .map((slab, idx) => {
                    const feeVal = Number(slab.feeValue || 0);
                    const gstTotalPct = Number(slab.cgst || 0) + Number(slab.sgst || 0);
                    const rangeText = slab.maxCost
                      ? `₹${Number(slab.minCost || 0).toLocaleString('en-IN')} – ₹${Number(slab.maxCost).toLocaleString('en-IN')}`
                      : `₹${Number(slab.minCost || 0).toLocaleString('en-IN')}+`;
                    return (
                      <tr key={idx} className="hover:bg-amber-50/30">
                        <td className="py-2.5 px-3 font-semibold text-gray-900">{slab.label || rangeText}</td>
                        <td className="py-2.5 px-3 text-gray-500">{rangeText}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-amber-700">
                          {feeVal <= 0
                            ? '0% (No Deduction)'
                            : slab.feeType === 'fixed'
                            ? `₹${feeVal.toLocaleString('en-IN')} Fixed`
                            : `${feeVal}%`}
                        </td>
                        <td className="py-2.5 px-3 text-right text-gray-600">
                          {feeVal <= 0 ? '—' : `${gstTotalPct}% (${slab.cgst || 0}% + ${slab.sgst || 0}%)`}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${feeVal > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
                            {feeVal > 0 ? 'Active Deduction' : '0% Free'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    ),

    online_bookings: () => (
      <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-dark-800 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" /> Online Bookings Status
          </h3>
          <Link href="/owner/bookings" className="text-xs font-semibold text-primary-600 hover:underline">
            View All Online Bookings →
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: 'All Online', val: online.total ?? stats?.totalBookings ?? 0, href: '/owner/bookings', cls: 'bg-slate-50 border-slate-200 text-slate-800' },
            { label: 'Confirmed', val: online.confirmed ?? stats?.confirmedBookings ?? 0, href: '/owner/bookings?status=confirmed', cls: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Pending', val: online.pending ?? stats?.pendingBookings ?? 0, href: '/owner/bookings?status=pending', cls: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Completed', val: online.completed ?? stats?.completedBookings ?? 0, href: '/owner/bookings?status=completed', cls: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Cancelled', val: online.cancelled ?? stats?.cancelledBookings ?? 0, href: '/owner/bookings?status=cancelled', cls: 'bg-red-50 border-red-200 text-red-700' },
          ].map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => router.push(c.href)}
              className={`text-left rounded-xl border p-4 hover:shadow-md transition-all cursor-pointer ${c.cls}`}
            >
              <p className="text-2xl font-extrabold">{c.val}</p>
              <p className="text-xs font-bold mt-1">{c.label}</p>
            </button>
          ))}
        </div>
      </div>
    ),

    offline_bookings: () => (
      <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-dark-800 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-orange-600" /> Offline Bookings Status
          </h3>
          <Link href="/owner/offline-bookings" className="text-xs font-semibold text-primary-600 hover:underline">
            Manage Offline Bookings →
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'All Offline', val: offline.total || 0, href: '/owner/offline-bookings', cls: 'bg-slate-50 border-slate-200 text-slate-800' },
            { label: 'Confirmed', val: offline.confirmed || 0, href: '/owner/offline-bookings?status=Confirmed', cls: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Tentative', val: offline.tentative || 0, href: '/owner/offline-bookings?status=Tentative', cls: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Completed', val: offline.completed || 0, href: '/owner/offline-bookings?status=Completed', cls: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Cancelled', val: offline.cancelled || 0, href: '/owner/offline-bookings?status=Cancelled', cls: 'bg-red-50 border-red-200 text-red-700' },
            { label: 'Offline Revenue', val: `₹${(offline.revenue || 0).toLocaleString('en-IN')}`, href: '/owner/offline-bookings', cls: 'bg-purple-50 border-purple-200 text-purple-700' },
          ].map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => router.push(c.href)}
              className={`text-left rounded-xl border p-4 hover:shadow-md transition-all cursor-pointer ${c.cls}`}
            >
              <p className="text-xl font-extrabold truncate">{c.val}</p>
              <p className="text-xs font-bold mt-1">{c.label}</p>
            </button>
          ))}
        </div>
      </div>
    ),

    customers: () => (
      <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-dark-800 flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" /> Customer CRM Overview
          </h3>
          <Link href="/owner/customers" className="text-xs font-semibold text-primary-600 hover:underline">
            View Customer Directory →
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => router.push('/owner/customers')}
            className="text-left rounded-xl border border-sky-200 bg-sky-50 p-4 hover:shadow-md transition-all cursor-pointer flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-bold text-sky-700 uppercase">Total Customers</p>
              <p className="text-3xl font-black text-sky-900 mt-1">{stats?.totalCustomers || 0}</p>
              <p className="text-[11px] text-sky-600 mt-0.5">Unique online + offline clients</p>
            </div>
            <Users className="w-8 h-8 text-sky-500" />
          </button>

          <button
            type="button"
            onClick={() => router.push('/owner/customers?filter=repeat')}
            className="text-left rounded-xl border border-emerald-200 bg-emerald-50 p-4 hover:shadow-md transition-all cursor-pointer flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-bold text-emerald-700 uppercase">Repeat Customers (&gt;1 Booking)</p>
              <p className="text-3xl font-black text-emerald-900 mt-1">{stats?.repeatCustomers || 0}</p>
              <p className="text-[11px] text-emerald-600 mt-0.5">Click to view loyal repeat clients</p>
            </div>
            <UserCheck className="w-8 h-8 text-emerald-500" />
          </button>

          <button
            type="button"
            onClick={() => router.push('/owner/customers')}
            className="text-left rounded-xl border border-violet-200 bg-violet-50 p-4 hover:shadow-md transition-all cursor-pointer flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-bold text-violet-700 uppercase">Single-Time Customers</p>
              <p className="text-3xl font-black text-violet-900 mt-1">{stats?.newCustomers || 0}</p>
              <p className="text-[11px] text-violet-600 mt-0.5">Great candidates for repeat offers</p>
            </div>
            <TrendingUp className="w-8 h-8 text-violet-500" />
          </button>
        </div>
      </div>
    ),

    crm_charts: () => (
      <CrmAnalyticsCharts
        monthlyTrend={stats?.crmCharts?.monthlyTrend || []}
        channelSplit={stats?.crmCharts?.onlineVsOffline || []}
        topEntities={stats?.crmCharts?.topVenues || []}
        topEntityLabel="Top Performing Venues"
        subtitle="Online + Offline Booking Volume & Earnings"
      />
    ),

    recent_venues: () => (
      <div className="bg-white rounded-2xl shadow-soft border border-gray-100 p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-dark-800">My Venues</h2>
          <Link href="/owner/venues" className="text-primary-500 hover:text-primary-600 font-semibold flex items-center gap-1">
            View All
            <TrendingUp className="w-4 h-4" />
          </Link>
        </div>

        {venues.length === 0 ? (
          <div className="text-center py-12">
            <Building2 className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-gray-700 mb-2">No venues yet</h3>
            <p className="text-gray-500 mb-6">Start by adding your first venue</p>
            <Link href="/register-venue" className="btn-primary inline-flex items-center gap-2">
              <Plus className="w-5 h-5" />
              Add Your First Venue
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {venues.map((venue) => (
              <div key={venue._id} className="border border-gray-200 rounded-xl p-4 hover:shadow-md transition-shadow">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <div className="w-24 h-20 rounded-xl overflow-hidden bg-gray-100 border border-gray-200 flex-shrink-0">
                      {venue.images?.[0]?.url ? (
                        <img
                          src={venue.images[0].url}
                          alt={venue.businessName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-400">
                          <Building2 className="w-7 h-7" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1.5 flex-wrap">
                        <h3 className="text-lg font-semibold text-dark-800 truncate">{venue.businessName}</h3>
                        {getStatusBadge(venue.status)}
                      </div>
                      <p className="text-gray-600 text-sm mb-2">{venue.location?.city}, {venue.location?.area}</p>
                      <div className="flex items-center gap-4 text-sm text-gray-500">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-4 h-4" />
                          {venue.totalBookings || 0} bookings
                        </span>
                        <span className="flex items-center gap-1">
                          <IndianRupee className="w-4 h-4" />
                          ₹{venue.totalEarnings?.toLocaleString() || 0}
                        </span>
                      </div>

                    {(venue.status === 'rejected' || venue.status === 'resubmitted') && venue.rejectionReason && (
                      <div className={`mt-2 px-3 py-2 rounded-lg text-xs border ${
                        venue.status === 'resubmitted'
                          ? 'bg-blue-50 border-blue-200 text-blue-800'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}>
                        <span className="font-bold">
                          {venue.status === 'resubmitted' ? '↩ Previous rejection:' : '✗ Rejected:'}
                        </span>{' '}{venue.rejectionReason}
                      </div>
                    )}

                    {venue.rejectionHistory?.length > 0 && (
                      <div className="mt-2">
                        <button
                          onClick={() => setExpandedHistory(p => ({ ...p, [venue._id]: !p[venue._id] }))}
                          className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 font-medium"
                        >
                          <History className="w-3.5 h-3.5" />
                          {venue.rejectionHistory.length} rejection{venue.rejectionHistory.length > 1 ? 's' : ''} history
                          {expandedHistory[venue._id] ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                        {expandedHistory[venue._id] && (
                          <div className="mt-2 space-y-1.5">
                            {[...venue.rejectionHistory].reverse().map((h, i) => (
                              <div key={i} className="flex items-start gap-2 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                                <XCircle className="w-3.5 h-3.5 text-red-400 flex-shrink-0 mt-0.5" />
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs text-red-700">{h.reason}</p>
                                  <p className="text-[10px] text-gray-400 mt-0.5">
                                    {new Date(h.rejectedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                    <Link
                      href={`/venues/${venue.sku}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View</span>
                    </Link>
                    <Link
                      href={`/owner/venues/${venue._id}/edit`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-lg border border-primary-200 transition-colors"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDeleteVenue(venue)}
                      disabled={deletingVenueId === venue._id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg border border-red-200 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{deletingVenueId === venue._id ? 'Deleting...' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    ),

    recent_bookings: () => (
      <div className="bg-white rounded-2xl shadow-soft border border-gray-100 p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-dark-800">Recent Bookings</h2>
          <Link href="/owner/bookings" className="text-primary-500 hover:text-primary-600 font-semibold flex items-center gap-1">
            View All
            <TrendingUp className="w-4 h-4" />
          </Link>
        </div>

        {bookings.length === 0 ? (
          <div className="text-center py-12">
            <Calendar className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-gray-700 mb-2">No bookings yet</h3>
            <p className="text-gray-500">Bookings will appear here once customers book your venues</p>
          </div>
        ) : (
          <div className="space-y-4">
            {bookings.slice(0, 5).map((booking) => (
              <div key={booking._id} className="border border-gray-200 rounded-xl p-4 hover:shadow-md transition-shadow">
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="w-full lg:w-24 h-20 rounded-lg overflow-hidden flex-shrink-0">
                    {booking.venue?.images?.[0]?.url ? (
                      <img
                        src={booking.venue.images[0].url}
                        alt={booking.venue.businessName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gray-200 flex items-center justify-center">
                        <Building2 className="w-6 h-6 text-gray-400" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1">
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <div>
                        <h3 className="font-semibold text-dark-800">{booking.venue?.businessName}</h3>
                        <p className="text-sm text-gray-600">{booking.customer?.name}</p>
                      </div>
                      <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                        booking.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                        booking.status === 'confirmed' ? 'bg-green-100 text-green-700' :
                        booking.status === 'completed' ? 'bg-blue-100 text-blue-700' :
                        'bg-red-100 text-red-700'
                      }`}>
                        {booking.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-3 text-sm text-gray-600">
                      <span>{new Date(booking.bookingDate).toLocaleDateString('en-IN')}</span>
                      <span>•</span>
                      <span>{booking.startTime} - {booking.endTime}</span>
                      <span>•</span>
                      <span className="text-green-600 font-semibold">₹{booking.ownerEarnings?.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    ),
  };

  const sectionLabelMap = Object.fromEntries(OWNER_DASHBOARD_SECTIONS.map((s) => [s.id, s.label]));
  const baseOrder = prefs.order.includes('owner_fee_slabs')
    ? prefs.order
    : [prefs.order[0] || 'overview', 'owner_fee_slabs', ...prefs.order.slice(1)];
  const visibleOrder = baseOrder.filter((id) => (id === 'owner_fee_slabs' ? !prefs.hidden?.includes?.('owner_fee_slabs') : isVisible(id)) && sectionRenderers[id]);

  const activePlanName = subStatus?.subscription?.details?.name || subStatus?.planName || 'Free Forever Starter Plan';
  const activePlanStatus = subStatus?.subscription?.status || subStatus?.status || 'active';
  const activeDaysLeft = subStatus?.subscription?.daysRemaining ?? subStatus?.daysRemaining;
  const maxVenuesLimit = subStatus?.limits?.maxVenues ?? subStatus?.subscription?.details?.limits?.maxVenues ?? 1;
  const usedVenues = subStatus?.usage?.venuesCount ?? stats?.totalVenues ?? 0;
  const maxBookingsLimit = subStatus?.limits?.monthlyOnlineBookings ?? subStatus?.subscription?.details?.limits?.monthlyOnlineBookings ?? 3;
  const usedBookings = subStatus?.usage?.monthlyOnlineBookingsUsed ?? 0;

  return (
    <OwnerLayout title="Dashboard" subtitle="Welcome back! Drag sections or customize settings below">
      <div className="space-y-6 pb-8">
        {/* Top Active Subscription Plan Banner */}
        <div className="rounded-2xl p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white shadow-lg border border-indigo-900/50 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-primary-500/20 text-primary-300 border border-primary-500/40 inline-flex items-center gap-1.5">
                <Crown className="w-3.5 h-3.5 text-primary-400" />
                Active Plan
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                {activePlanStatus}
              </span>
              {subStatus?.subscription?.autoRenew && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-500/25 text-indigo-200 border border-indigo-400/40">
                  AutoPay Active
                </span>
              )}
              {activeDaysLeft !== null && activeDaysLeft !== undefined && (
                <span className="text-xs text-slate-300 font-medium">
                  • {activeDaysLeft} days remaining
                </span>
              )}
            </div>
            <h2 className="text-xl font-black tracking-tight">{activePlanName}</h2>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/10 text-center">
              <span className="block text-[10px] text-slate-300 uppercase font-bold">Venues</span>
              <span className="text-sm font-black">
                {usedVenues} / {maxVenuesLimit === null || maxVenuesLimit === Infinity || maxVenuesLimit >= 99999 ? 'Unlimited' : maxVenuesLimit}
              </span>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/10 text-center">
              <span className="block text-[10px] text-slate-300 uppercase font-bold">Monthly Bookings</span>
              <span className="text-sm font-black">
                {usedBookings} / {maxBookingsLimit === null || maxBookingsLimit === Infinity || maxBookingsLimit >= 99999 ? 'Unlimited' : maxBookingsLimit}
              </span>
            </div>
            <Link
              href="/owner/subscription"
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary-500 to-amber-500 hover:from-primary-600 hover:to-amber-600 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-md transition-all"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Manage / Upgrade Plan</span>
            </Link>
          </div>
        </div>

        {visibleOrder.map((secId, idx) => (
          <DraggableDashboardSection
            key={secId}
            id={secId}
            title={sectionLabelMap[secId] || secId}
            draggedId={draggedId}
            setDraggedId={setDraggedId}
            onDropReorder={reorderSections}
            onMoveUp={(id) => moveSection(id, 'up')}
            onMoveDown={(id) => moveSection(id, 'down')}
            isFirst={idx === 0}
            isLast={idx === visibleOrder.length - 1}
          >
            {sectionRenderers[secId]()}
          </DraggableDashboardSection>
        ))}

        {/* Bottom Customization Settings */}
        <DashboardCustomizer
          sections={OWNER_DASHBOARD_SECTIONS}
          prefs={prefs}
          onToggleVisibility={toggleVisibility}
          onMoveSection={moveSection}
          onReorderSections={reorderSections}
          onReset={resetPreferences}
          saving={saving}
          savedNotice={savedNotice}
        />
      </div>
    </OwnerLayout>
  );
}
