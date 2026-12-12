'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/store';
import VendorLayout from '@/components/vendor/VendorLayout';
import Link from 'next/link';
import {
  Plus, TrendingUp, Briefcase, CheckCircle2, Clock,
  XCircle, AlertCircle, Edit, IndianRupee, MapPin, Users, UserCheck, BookOpen,
  Crown, ArrowUpRight, ShieldCheck
} from 'lucide-react';
import CrmAnalyticsCharts from '@/components/dashboard/CrmAnalyticsCharts';
import DashboardCustomizer, {
  useDashboardPreferences,
  DraggableDashboardSection
} from '@/components/dashboard/DashboardCustomizer';

const VENDOR_DASHBOARD_SECTIONS = [
  { id: 'service_overview', label: 'Services Overview', description: 'Total, Approved, Pending, Draft services & enquiries' },
  { id: 'booking_statuses', label: 'Booking Statuses Breakdown', description: 'Enquiry, Pending, Confirmed, Completed, Cancelled & Revenue cards' },
  { id: 'customers', label: 'Customer Insights', description: 'Total Customers, Repeat Customers (>1 booking) & New Customers' },
  { id: 'crm_charts', label: 'CRM Analytics Charts', description: '6-month bookings/revenue chart & top services' },
  { id: 'my_services', label: 'My Services', description: 'Latest service listings & status' },
  { id: 'recent_enquiries', label: 'Recent Bookings & Enquiries', description: 'Latest client enquiries & bookings' },
];

export default function VendorDashboard() {
  const { token } = useAuthStore();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [draggedId, setDraggedId] = useState(null);
  const [stats, setStats] = useState({
    total: 0, approved: 0, pending: 0, draft: 0, rejected: 0,
    totalCustomers: 0, repeatCustomers: 0, newCustomers: 0,
    serviceBookingStats: { total: 0, enquiry: 0, pending: 0, confirmed: 0, completed: 0, cancelled: 0, totalRevenue: 0 },
    crmCharts: { monthlyTrend: [], topServices: [] }
  });
  const [services, setServices] = useState([]);
  const [recentBookings, setRecentBookings] = useState([]);
  const [bookingStats, setBookingStats] = useState({ total: 0, enquiry: 0 });
  const [subStatus, setSubStatus] = useState(null);

  const {
    prefs,
    isVisible,
    toggleVisibility,
    moveSection,
    reorderSections,
    resetPreferences,
    saving,
    savedNotice
  } = useDashboardPreferences('vendor', VENDOR_DASHBOARD_SECTIONS);

  useEffect(() => {
    if (token) fetchDashboard();
  }, [token]);

  const fetchDashboard = async () => {
    try {
      const [svcRes, statsRes, bookRes, subRes] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/services`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/stats`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/service-bookings`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/my-status`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const [svcData, statsData, bookData, subData] = await Promise.all([
        svcRes.json(),
        statsRes.json(),
        bookRes.json(),
        subRes.json().catch(() => ({ success: false })),
      ]);
      if (svcData.success) setServices((svcData.services || []).slice(0, 5));
      if (statsData.success) setStats((prev) => ({ ...prev, ...statsData.stats }));
      if (bookData.success) {
        setRecentBookings((bookData.bookings || []).slice(0, 5));
        setBookingStats(bookData.stats || { total: 0, enquiry: 0 });
      }
      if (subData?.success) setSubStatus(subData);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const getStatusBadge = (status) => {
    const map = {
      approved:  { bg: 'bg-green-100',  text: 'text-green-700',  icon: CheckCircle2, label: 'Approved' },
      pending:   { bg: 'bg-yellow-100', text: 'text-yellow-700', icon: Clock,        label: 'Pending Review' },
      rejected:  { bg: 'bg-red-100',    text: 'text-red-700',    icon: XCircle,      label: 'Rejected' },
      draft:     { bg: 'bg-gray-100',   text: 'text-gray-600',   icon: AlertCircle,  label: 'Draft' },
    };
    const b = map[status] || map.draft;
    const Icon = b.icon;
    return (
      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${b.bg} ${b.text}`}>
        <Icon className="w-3.5 h-3.5" />{b.label}
      </span>
    );
  };

  if (loading) {
    return (
      <VendorLayout title="Dashboard" subtitle="Loading...">
        <div className="flex items-center justify-center py-16">
          <div className="w-12 h-12 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </VendorLayout>
    );
  }

  const sb = stats.serviceBookingStats || {};

  const sectionRenderers = {
    service_overview: () => (
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: 'Total Services', value: stats.total || 0, href: '/vendor/services', color: 'bg-white border-gray-100', text: 'text-gray-800' },
          { label: 'Approved', value: stats.approved || 0, href: '/vendor/services', color: 'bg-green-50 border-green-200', text: 'text-green-700' },
          { label: 'Pending Review', value: stats.pending || 0, href: '/vendor/services', color: 'bg-yellow-50 border-yellow-200', text: 'text-yellow-700' },
          { label: 'Draft / Rejected', value: (stats.draft || 0) + (stats.rejected || 0), href: '/vendor/services', color: 'bg-red-50 border-red-200', text: 'text-red-700' },
          { label: 'Enquiries', value: sb.enquiry ?? bookingStats.enquiry ?? 0, href: '/vendor/bookings?status=enquiry', color: 'bg-blue-50 border-blue-200', text: 'text-blue-700' },
        ].map(({ label, value, href, color, text }) => (
          <button
            key={label}
            type="button"
            onClick={() => router.push(href)}
            className={`text-left rounded-xl border shadow-sm p-4 hover:shadow-md transition-all cursor-pointer ${color}`}
          >
            <p className="text-xs text-gray-500 mb-1">{label}</p>
            <p className={`text-2xl font-bold ${text}`}>{value}</p>
          </button>
        ))}
      </div>
    ),

    booking_statuses: () => (
      <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-gray-800 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary-600" /> Service Booking Statuses
          </h3>
          <Link href="/vendor/bookings" className="text-xs font-semibold text-primary-600 hover:underline">
            View All Bookings →
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'All Bookings', val: sb.total || 0, href: '/vendor/bookings', cls: 'bg-slate-50 border-slate-200 text-slate-800' },
            { label: 'Confirmed', val: sb.confirmed || 0, href: '/vendor/bookings?status=confirmed', cls: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Pending', val: sb.pending || 0, href: '/vendor/bookings?status=pending', cls: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Completed', val: sb.completed || 0, href: '/vendor/bookings?status=completed', cls: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Cancelled', val: sb.cancelled || 0, href: '/vendor/bookings?status=cancelled', cls: 'bg-red-50 border-red-200 text-red-700' },
            { label: 'Total Revenue', val: `₹${(sb.totalRevenue || 0).toLocaleString('en-IN')}`, href: '/vendor/payments', cls: 'bg-purple-50 border-purple-200 text-purple-700' },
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
          <h3 className="text-base font-bold text-gray-800 flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" /> Customer CRM Overview
          </h3>
          <Link href="/vendor/customers" className="text-xs font-semibold text-primary-600 hover:underline">
            View Customers →
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => router.push('/vendor/customers')}
            className="text-left rounded-xl border border-sky-200 bg-sky-50 p-4 hover:shadow-md transition-all cursor-pointer flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-bold text-sky-700 uppercase">Total Customers</p>
              <p className="text-3xl font-black text-sky-900 mt-1">{stats.totalCustomers || 0}</p>
              <p className="text-[11px] text-sky-600 mt-0.5">Unique booked clients</p>
            </div>
            <Users className="w-8 h-8 text-sky-500" />
          </button>

          <button
            type="button"
            onClick={() => router.push('/vendor/customers?filter=repeat')}
            className="text-left rounded-xl border border-emerald-200 bg-emerald-50 p-4 hover:shadow-md transition-all cursor-pointer flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-bold text-emerald-700 uppercase">Repeat Customers (&gt;1 Booking)</p>
              <p className="text-3xl font-black text-emerald-900 mt-1">{stats.repeatCustomers || 0}</p>
              <p className="text-[11px] text-emerald-600 mt-0.5">Click to view repeat buyers</p>
            </div>
            <UserCheck className="w-8 h-8 text-emerald-500" />
          </button>

          <button
            type="button"
            onClick={() => router.push('/vendor/customers')}
            className="text-left rounded-xl border border-violet-200 bg-violet-50 p-4 hover:shadow-md transition-all cursor-pointer flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-bold text-violet-700 uppercase">First-Time Clients</p>
              <p className="text-3xl font-black text-violet-900 mt-1">{stats.newCustomers || 0}</p>
              <p className="text-[11px] text-violet-600 mt-0.5">Potential repeat opportunities</p>
            </div>
            <TrendingUp className="w-8 h-8 text-violet-500" />
          </button>
        </div>
      </div>
    ),

    crm_charts: () => (
      <CrmAnalyticsCharts
        monthlyTrend={stats.crmCharts?.monthlyTrend || []}
        channelSplit={[
          { name: 'Confirmed', value: sb.confirmed || 0 },
          { name: 'Completed', value: sb.completed || 0 },
          { name: 'Pending/Enquiry', value: (sb.pending || 0) + (sb.enquiry || 0) },
          { name: 'Cancelled', value: sb.cancelled || 0 }
        ]}
        topEntities={stats.crmCharts?.topServices || []}
        topEntityLabel="Top Performing Services"
        subtitle="6-Month Service Booking & Revenue Performance"
      />
    ),

    my_services: () => (
      <div className="bg-white rounded-2xl shadow-soft border border-gray-100 p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-gray-800">My Services</h2>
          <Link href="/vendor/services" className="text-primary-500 hover:text-primary-600 font-semibold flex items-center gap-1 text-sm">
            View All <TrendingUp className="w-4 h-4" />
          </Link>
        </div>

        {services.length === 0 ? (
          <div className="text-center py-10">
            <Briefcase className="w-14 h-14 text-gray-300 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-gray-600 mb-2">No services yet</h3>
            <p className="text-gray-400 text-sm mb-5">Start by adding your first service listing</p>
            <Link href="/vendor/services/new"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-xl font-bold text-sm transition-colors">
              <Plus className="w-4 h-4" /> Add Your First Service
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {services.map(svc => (
              <div key={svc._id} className="border border-gray-200 rounded-xl p-4 hover:shadow-sm transition-shadow">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex gap-3 flex-1 min-w-0">
                    {svc.featuredImage ? (
                      <img src={svc.featuredImage} alt={svc.title} className="w-14 h-14 rounded-xl object-cover flex-shrink-0" />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0">
                        <Briefcase className="w-6 h-6 text-gray-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-semibold text-gray-800 truncate">{svc.title}</h3>
                      <p className="text-xs text-gray-500 mt-0.5">{svc.category}</p>
                      <div className="flex items-center gap-3 mt-1 text-xs text-gray-400">
                        {svc.city && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{svc.city}</span>}
                        {svc.startingPrice && <span className="flex items-center gap-1"><IndianRupee className="w-3 h-3" />₹{svc.startingPrice.toLocaleString()}+</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2 flex-shrink-0">
                    {getStatusBadge(svc.status)}
                    <Link href={`/vendor/services/${svc._id}`}
                      className="p-1.5 text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                      <Edit className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
                {svc.status === 'rejected' && svc.rejectionReason && (
                  <div className="mt-2 px-3 py-2 bg-red-50 border border-red-100 rounded-lg text-xs text-red-600">
                    <strong>Rejected:</strong> {svc.rejectionReason}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    ),

    recent_enquiries: () => (
      <div className="bg-white rounded-2xl shadow-soft border border-gray-100 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-800">Recent Bookings &amp; Enquiries</h2>
          <Link href="/vendor/bookings" className="text-primary-500 hover:text-primary-600 font-semibold text-sm">View All</Link>
        </div>
        {recentBookings.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-6">No bookings received yet</p>
        ) : (
          <div className="space-y-3">
            {recentBookings.map(b => (
              <div key={b._id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                <div>
                  <div className="flex items-center gap-2">
                    <code className="text-xs font-mono text-primary-600">{b.bookingNumber || '—'}</code>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${b.status === 'enquiry' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'}`}>{b.status}</span>
                  </div>
                  <p className="text-sm font-semibold text-gray-800 mt-0.5">{b.customerInfo?.name}</p>
                  <p className="text-xs text-gray-400">{b.serviceSnapshot?.title}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-primary-600">₹{b.pricing?.total?.toLocaleString()}</p>
                  <p className="text-xs text-gray-400">{b.eventDate ? new Date(b.eventDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    ),
  };

  const sectionLabelMap = Object.fromEntries(VENDOR_DASHBOARD_SECTIONS.map((s) => [s.id, s.label]));
  const visibleOrder = prefs.order.filter((id) => isVisible(id) && sectionRenderers[id]);

  return (
    <VendorLayout title="Dashboard" subtitle="Manage your services • Drag sections or customize settings below">
      <div className="space-y-6 pb-8">
        {/* Service Subscription Summary Card */}
        {(() => {
          const activeSub = subStatus?.subscription || {};
          const usage = subStatus?.usage || {};
          const subLimits = subStatus?.limits || {};
          const planName = activeSub?.details?.name || (subStatus?.planId === 'free' || !subStatus?.planId ? 'Free Plan' : subStatus.planId);
          const isPaid = Boolean(activeSub && activeSub.plan && activeSub.plan !== 'free' && !activeSub.isFree);
          return (
            <div className="bg-gradient-to-r from-amber-50/90 via-rose-50/70 to-white rounded-2xl border border-amber-200/80 p-5 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                    <Crown className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-black text-slate-900">Service Subscription: {planName}</h2>
                      {subLimits?.trustedBadge ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          <ShieldCheck className="w-3 h-3" /> Trusted ★
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Verified ✓
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {isPaid && activeSub.expiryDate
                        ? `Valid until ${new Date(activeSub.expiryDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })} • Photos ${usage.photosUsed ?? 0}/${usage.photosPerVenueLimit ?? 3} • Online Bookings ${usage.monthlyOnlineBookingsUsed ?? 0}/${(usage.monthlyOnlineBookingsLimit ?? 3) >= 99999 ? 'Unlimited' : (usage.monthlyOnlineBookingsLimit ?? 3)}`
                        : `1st Service Free forever • Photos ${usage.photosUsed ?? 0}/${usage.photosPerVenueLimit ?? 3} • Bookings ${usage.monthlyOnlineBookingsUsed ?? 0}/${(usage.monthlyOnlineBookingsLimit ?? 3) >= 99999 ? 'Unlimited' : (usage.monthlyOnlineBookingsLimit ?? 3)}/Mo. Upgrade any service to unlock Trusted Badge & Unlimited Bookings.`}
                    </p>
                  </div>
                </div>
                <Link
                  href="/vendor/subscription"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition shrink-0"
                >
                  {isPaid ? 'Manage Service Plan' : 'View / Upgrade Plans'}
                  <ArrowUpRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          );
        })()}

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

        {/* Add Service CTA */}
        {services.length === 0 && (
          <div>
            <Link href="/vendor/services/new"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-xl font-bold text-sm transition-colors">
              <Plus className="w-4 h-4" /> Add New Service
            </Link>
          </div>
        )}

        {/* Bottom Customization Settings */}
        <DashboardCustomizer
          sections={VENDOR_DASHBOARD_SECTIONS}
          prefs={prefs}
          onToggleVisibility={toggleVisibility}
          onMoveSection={moveSection}
          onReorderSections={reorderSections}
          onReset={resetPreferences}
          saving={saving}
          savedNotice={savedNotice}
        />
      </div>
    </VendorLayout>
  );
}
