'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import { Building2, Users, BookOpen, Briefcase, ArrowRight, ClipboardList, UserCheck } from 'lucide-react';
import CrmAnalyticsCharts from '@/components/dashboard/CrmAnalyticsCharts';
import DashboardCustomizer, {
  useDashboardPreferences,
  DraggableDashboardSection
} from '@/components/dashboard/DashboardCustomizer';

const ADMIN_DASHBOARD_SECTIONS = [
  { id: 'venues', label: 'Venues', description: 'Total venues, approved, pending, rejected & suspended listings' },
  { id: 'online_bookings', label: 'Online Bookings', description: 'Total online venue bookings, confirmed, pending, completed, cancelled & quotations' },
  { id: 'offline_bookings', label: 'Offline Bookings', description: 'Offline desk bookings: total, confirmed, tentative, completed, cancelled & revenue' },
  { id: 'customers', label: 'Customers & Repeat Booking Analytics', description: 'Total customers, active booked users & repeat customers (>1 booking)' },
  { id: 'vendors', label: 'Vendors & Services', description: 'Registered vendors, services & service bookings' },
  { id: 'users', label: 'Platform Users', description: 'Total users, owners, customers & vendors' },
  { id: 'crm_charts', label: 'CRM Analytics Charts', description: '6-month revenue & booking trends across channels + top venues' },
  { id: 'quick_actions', label: 'Quick Actions', description: 'Direct shortcuts to Manage Venues, Users & Bookings' }
];

const COLOR_MAP = {
  blue:    'bg-blue-50 border-blue-200 hover:border-blue-400 text-blue-600',
  green:   'bg-green-50 border-green-200 hover:border-green-400 text-green-600',
  yellow:  'bg-yellow-50 border-yellow-200 hover:border-yellow-400 text-yellow-600',
  emerald: 'bg-emerald-50 border-emerald-200 hover:border-emerald-400 text-emerald-600',
  sky:     'bg-sky-50 border-sky-200 hover:border-sky-400 text-sky-600',
  pink:    'bg-pink-50 border-pink-200 hover:border-pink-400 text-pink-600',
  violet:  'bg-violet-50 border-violet-200 hover:border-violet-400 text-violet-600',
  orange:  'bg-orange-50 border-orange-200 hover:border-orange-400 text-orange-600',
  teal:    'bg-teal-50 border-teal-200 hover:border-teal-400 text-teal-600',
  red:     'bg-red-50 border-red-200 hover:border-red-400 text-red-600',
  purple:  'bg-purple-50 border-purple-200 hover:border-purple-400 text-purple-600',
  indigo:  'bg-indigo-50 border-indigo-200 hover:border-indigo-400 text-indigo-600',
  rose:    'bg-rose-50 border-rose-200 hover:border-rose-400 text-rose-600',
  amber:   'bg-amber-50 border-amber-200 hover:border-amber-400 text-amber-600',
};

function StatCard({ label, value, sub, color, onClick }) {
  const cls = COLOR_MAP[color] || COLOR_MAP.blue;
  const [bg, border, hoverBorder, textColor] = cls.split(' ');
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group text-left rounded-xl border p-4 shadow-sm hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 cursor-pointer w-full ${bg} ${border} ${hoverBorder}`}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className={`text-2xl sm:text-3xl font-black mb-1 ${textColor}`}>{value}</p>
          <p className="text-sm font-bold text-gray-800">{label}</p>
          {sub && <p className="text-xs text-gray-500 mt-0.5">{sub}</p>}
        </div>
        <ArrowRight className={`w-4 h-4 mt-1 opacity-0 group-hover:opacity-100 transition-opacity ${textColor}`} />
      </div>
    </button>
  );
}

function Section({ icon: Icon, title, iconColor, children }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Icon className={`w-4 h-4 ${iconColor}`} />
        <h2 className="text-sm font-bold text-gray-700 uppercase tracking-wide">{title}</h2>
      </div>
      {children}
    </div>
  );
}

export default function AdminDashboard() {
  const { token } = useAuthStore();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [draggedId, setDraggedId] = useState(null);
  const [stats, setStats] = useState({
    totalVenues: 0, pendingVenues: 0, approvedVenues: 0, rejectedVenues: 0, suspendedVenues: 0,
    totalUsers: 0, totalOwners: 0, totalCustomers: 0, totalVendors: 0,
    uniqueBookedCustomers: 0, repeatCustomers: 0,
    totalBookings: 0, pendingBookings: 0, confirmedBookings: 0, completedBookings: 0, cancelledBookings: 0, cancelledServiceBookings: 0,
    totalRevenue: 0, totalQuotationDownloads: 0, totalServiceQuotationDownloads: 0,
    totalServiceBookings: 0, serviceBookingEnquiries: 0, confirmedServiceBookings: 0, pendingServiceBookings: 0, completedServiceBookings: 0,
    totalVendorServices: 0, pendingVendorServices: 0, approvedVendorServices: 0,
    offlineBookings: { total: 0, confirmed: 0, tentative: 0, completed: 0, cancelled: 0, revenue: 0 },
    crmCharts: { monthlyTrend: [], onlineVsOffline: [], topVenues: [], topCities: [] }
  });

  const {
    prefs,
    isVisible,
    toggleVisibility,
    moveSection,
    reorderSections,
    resetPreferences,
    saving,
    savedNotice
  } = useDashboardPreferences('admin', ADMIN_DASHBOARD_SECTIONS);

  useEffect(() => {
    if (token) fetchDashboardStats();
  }, [token]);

  const fetchDashboardStats = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) setStats(prev => ({ ...prev, ...data.stats }));
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const go = (href) => router.push(href);

  if (loading) {
    return (
      <AdminLayout title="Dashboard" subtitle="Loading statistics...">
        <div className="flex items-center justify-center py-12">
          <div className="w-16 h-16 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </AdminLayout>
    );
  }

  const offline = stats.offlineBookings || {};

  const sectionRenderers = {
    venues: () => (
      <Section icon={Building2} title="Venues" iconColor="text-blue-500">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <StatCard label="Total Venues" value={stats.totalVenues}           sub={`${stats.approvedVenues} approved`} color="blue"   onClick={() => go('/admin/venues')} />
          <StatCard label="Approved"     value={stats.approvedVenues}        sub="Live on platform"                   color="green"  onClick={() => go('/admin/venues?status=approved')} />
          <StatCard label="Pending"      value={stats.pendingVenues}         sub="Awaiting approval"                  color="yellow" onClick={() => go('/admin/venues?status=pending')} />
          <StatCard label="Rejected"     value={stats.rejectedVenues || 0}   sub="Needs correction"                   color="red"    onClick={() => go('/admin/venues?status=rejected')} />
          <StatCard label="Suspended"    value={stats.suspendedVenues || 0}  sub="Paused listings"                    color="amber"  onClick={() => go('/admin/venues?status=suspended')} />
        </div>
      </Section>
    ),

    online_bookings: () => (
      <Section icon={BookOpen} title="Online Bookings" iconColor="text-violet-600">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard label="Total Bookings"           value={stats.totalBookings || 0}           sub={`${stats.pendingBookings || 0} pending`} color="violet"  onClick={() => go('/admin/bookings')} />
          <StatCard label="Pending for Confirmation" value={stats.pendingBookings || 0}         sub="Needs action"                            color="amber"   onClick={() => go('/admin/bookings?status=pending')} />
          <StatCard label="Confirmed Booking"        value={stats.confirmedBookings || 0}       sub="Active online"                           color="emerald" onClick={() => go('/admin/bookings?status=confirmed')} />
          <StatCard label="Completed Booking"        value={stats.completedBookings || 0}       sub="Bookings done"                           color="teal"    onClick={() => go('/admin/bookings?status=completed')} />
          <StatCard label="Cancel Booking"           value={stats.cancelledBookings || 0}       sub="Cancelled online"                        color="red"     onClick={() => go('/admin/bookings?status=cancelled')} />
          <StatCard label="Quotation DLs"            value={stats.totalQuotationDownloads || 0} sub="Downloaded"                              color="indigo"  onClick={() => go('/admin/quotation-downloads')} />
        </div>
      </Section>
    ),

    offline_bookings: () => (
      <Section icon={ClipboardList} title="Offline Bookings" iconColor="text-orange-500">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <StatCard label="Total Bookings"    value={offline.total || 0}     sub={`₹${(offline.revenue || 0).toLocaleString('en-IN')}`} color="orange" onClick={() => go('/admin/offline-bookings')} />
          <StatCard label="Tentative"         value={offline.tentative || 0} sub="Pending confirmation" color="yellow" onClick={() => go('/admin/offline-bookings?status=Tentative')} />
          <StatCard label="Confirmed Booking" value={offline.confirmed || 0} sub="Confirmed offline"    color="green"  onClick={() => go('/admin/offline-bookings?status=Confirmed')} />
          <StatCard label="Completed Booking" value={offline.completed || 0} sub="Events completed"     color="sky"    onClick={() => go('/admin/offline-bookings?status=Completed')} />
          <StatCard label="Cancel Booking"    value={offline.cancelled || 0} sub="Cancelled offline"    color="rose"   onClick={() => go('/admin/offline-bookings?status=Cancelled')} />
        </div>
      </Section>
    ),

    customers: () => (
      <Section icon={UserCheck} title="Customer & Repeat Booking Insights" iconColor="text-emerald-600">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatCard
            label="Registered Customers"
            value={stats.totalCustomers || 0}
            sub="Click to view all customers"
            color="pink"
            onClick={() => go('/admin/users?role=customer')}
          />
          <StatCard
            label="Booked Customers"
            value={stats.uniqueBookedCustomers || 0}
            sub="Unique customers who booked"
            color="sky"
            onClick={() => go('/admin/bookings')}
          />
          <StatCard
            label="Repeat Customers (>1 Booking)"
            value={stats.repeatCustomers || 0}
            sub="Customers with multiple bookings"
            color="emerald"
            onClick={() => go('/admin/users?role=customer&filter=repeat')}
          />
        </div>
      </Section>
    ),

    vendors: () => (
      <Section icon={Briefcase} title="Vendors & Services" iconColor="text-purple-500">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <StatCard label="Total Vendors"      value={stats.totalVendors || 0}                   sub="Registered vendors"                           color="purple" onClick={() => go('/admin/vendors')} />
          <StatCard label="Approved Services"  value={stats.approvedVendorServices}              sub="Live on platform"                             color="green"  onClick={() => go('/admin/vendor-services')} />
          <StatCard label="Pending Services"   value={stats.pendingVendorServices}               sub="Awaiting approval"                            color="amber"  onClick={() => go('/admin/vendor-services')} />
          <StatCard label="Service Bookings"   value={stats.totalServiceBookings}                sub={`${stats.serviceBookingEnquiries} enquiries`} color="rose"   onClick={() => go('/admin/service-bookings')} />
          <StatCard label="Confirmed"          value={stats.confirmedServiceBookings || 0}       sub="Bookings done"                                color="teal"   onClick={() => go('/admin/service-bookings?status=confirmed')} />
          <StatCard label="Cancelled"          value={stats.cancelledServiceBookings || 0}       sub="Service bookings"                             color="red"    onClick={() => go('/admin/service-bookings?status=cancelled')} />
          <StatCard label="Service Quotations" value={stats.totalServiceQuotationDownloads || 0} sub="Downloaded"                                   color="indigo" onClick={() => go('/admin/service-quotation-downloads')} />
        </div>
      </Section>
    ),

    users: () => (
      <Section icon={Users} title="Users" iconColor="text-emerald-500">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Total Users" value={stats.totalUsers}          sub="All registered"       color="emerald" onClick={() => go('/admin/users')} />
          <StatCard label="Owners"      value={stats.totalOwners}         sub="Venue owners"         color="sky"     onClick={() => go('/admin/users?role=owner')} />
          <StatCard label="Customers"   value={stats.totalCustomers}      sub="Registered customers" color="pink"    onClick={() => go('/admin/users?role=customer')} />
          <StatCard label="Vendors"     value={stats.totalVendors || 0}   sub="Service vendors"      color="purple"  onClick={() => go('/admin/vendors')} />
        </div>
      </Section>
    ),

    crm_charts: () => (
      <CrmAnalyticsCharts
        monthlyTrend={stats.crmCharts?.monthlyTrend || []}
        channelSplit={stats.crmCharts?.onlineVsOffline || []}
        topEntities={stats.crmCharts?.topVenues || []}
        topEntityLabel="Top Performing Venues"
        subtitle="Platform-Wide Online, Offline & Service Bookings"
      />
    ),

    quick_actions: () => (
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4">Quick Actions</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <a href="/admin/venues" className="flex items-center gap-3 p-4 border-2 border-gray-200 rounded-lg hover:border-primary-500 hover:bg-primary-50 transition-all">
            <Building2 className="w-6 h-6 text-primary-500" />
            <div><p className="font-semibold text-dark-800">Manage Venues</p><p className="text-xs text-gray-600">Approve or reject venues</p></div>
          </a>
          <a href="/admin/users" className="flex items-center gap-3 p-4 border-2 border-gray-200 rounded-lg hover:border-primary-500 hover:bg-primary-50 transition-all">
            <Users className="w-6 h-6 text-primary-500" />
            <div><p className="font-semibold text-dark-800">Manage Users</p><p className="text-xs text-gray-600">View and manage all users</p></div>
          </a>
          <a href="/admin/bookings" className="flex items-center gap-3 p-4 border-2 border-gray-200 rounded-lg hover:border-primary-500 hover:bg-primary-50 transition-all">
            <BookOpen className="w-6 h-6 text-primary-500" />
            <div><p className="font-semibold text-dark-800">View Bookings</p><p className="text-xs text-gray-600">Monitor all bookings</p></div>
          </a>
        </div>
      </div>
    )
  };

  const sectionLabelMap = Object.fromEntries(ADMIN_DASHBOARD_SECTIONS.map((s) => [s.id, s.label]));
  const visibleOrder = prefs.order.filter((id) => isVisible(id) && sectionRenderers[id]);

  return (
    <AdminLayout title="Dashboard" subtitle="Overview of your platform • Drag sections or customize below">
      <PermissionGuard permission="dashboard">
        <div className="space-y-6 pb-8">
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
            sections={ADMIN_DASHBOARD_SECTIONS}
            prefs={prefs}
            onToggleVisibility={toggleVisibility}
            onMoveSection={moveSection}
            onReorderSections={reorderSections}
            onReset={resetPreferences}
            saving={saving}
            savedNotice={savedNotice}
          />
        </div>
      </PermissionGuard>
    </AdminLayout>
  );
}
