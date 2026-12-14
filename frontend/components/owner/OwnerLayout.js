'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import NotificationBell from '@/components/NotificationBell';
import VenueLimitUpgradeModal from '@/components/owner/VenueLimitUpgradeModal';
import OwnerPermissionGuard from '@/components/owner/OwnerPermissionGuard';
import {
  Building2, Calendar, User, LogOut, Menu, X, 
  Home, Plus, ChevronLeft, ChevronRight, Bell, Tag, FileText, IndianRupee, MessageSquare, ClipboardList,
  Sparkles, Camera, Users, Lock, Shield
} from 'lucide-react';

export default function OwnerLayout({ children, title, subtitle }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, logout } = useAuthStore();
  
  const [hydrated, setHydrated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [ownerPlan, setOwnerPlan] = useState('pro');
  const [subStatus, setSubStatus] = useState(null);
  const [venueLimitModalOpen, setVenueLimitModalOpen] = useState(false);

  const loadOwnerSubStatus = () => {
    const isOwnerOrStaff = user?.role === 'owner' || user?.role === 'owner_staff';
    if (!token || !isOwnerOrStaff) return;
    if (
      user?.role === 'owner_staff' &&
      !user?.permissions?.subscription &&
      !user?.permissions?.addVenue &&
      !user?.permissions?.venues
    ) return;
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/subscription/my-status`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success) {
          setSubStatus(d);
          if (d?.subscription?.plan) {
            setOwnerPlan(d.subscription.plan);
          }
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (!token || (user?.role !== 'owner' && user?.role !== 'owner_staff')) {
      router.push('/login');
      return;
    }
    loadOwnerSubStatus();
  }, [token, user, hydrated, router]);

  const venueLimitReached = Boolean(
    subStatus &&
      (subStatus.limitReached ||
        ((subStatus.limits?.maxVenues ?? 1) < 99999 &&
          (subStatus.usage?.venuesCount ?? subStatus.venuesCount ?? 0) >=
            (subStatus.limits?.maxVenues ?? 1)))
  );

  const handleLogout = () => {
    logout();
    router.push('/');
  };

  const navItems = [
    { href: '/owner/dashboard', icon: Home, label: 'Dashboard', permission: 'dashboard' },
    { href: '/owner/venues', icon: Building2, label: 'My Venues', permission: 'venues' },
    { href: '/owner/media-profile', icon: Camera, label: 'Media Profile', permission: 'mediaProfile' },
    { href: '/owner/subscription', icon: Sparkles, label: 'Subscription Plans', permission: 'subscription' },
    { href: '/owner/bookings', icon: Calendar, label: 'Online Bookings', permission: 'bookings' },
    { href: '/owner/offline-bookings', icon: ClipboardList, label: 'Offline Bookings', permission: 'offlineBookings' },
    { href: '/owner/customers', icon: Users, label: 'Customers', permission: 'customers' },
    { href: '/owner/push-notifications', icon: Bell, label: 'Push Notifications', permission: 'notifications' },
    { href: '/owner/enquiries', icon: MessageSquare, label: 'Enquiries', permission: 'enquiries' },
    { href: '/owner/payments', icon: IndianRupee, label: 'Payments', permission: 'payments' },
    { href: '/owner/quotation-downloads', icon: FileText, label: 'Quotations', permission: 'quotations' },
    { href: '/owner/coupons', icon: Tag, label: 'Coupons', permission: 'coupons' },
    { href: '/register-venue', icon: Plus, label: 'Add New Venue', permission: 'addVenue' },
    { href: '/owner/staff', icon: Shield, label: 'Staff & Rights', ownerOnly: true },
    { href: '/owner/profile', icon: User, label: 'Profile', permission: 'profile' },
  ];

  const isStaff = user?.role === 'owner_staff';
  const visibleNavItems = navItems.filter((item) => {
    if (item.ownerOnly && isStaff) return false;
    if (!isStaff) return true;
    return Boolean(user?.permissions?.[item.permission]);
  });

  if (!hydrated) return null;

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 bg-white border-r border-gray-200 flex flex-col transition-all duration-300
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0
        ${isCollapsed ? 'lg:w-16' : 'lg:w-56'}`}>

        {/* Logo */}
        <div className={`flex items-center border-b border-gray-100 px-4 py-4 ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
          {!isCollapsed && (
            <div>
              <img src="/logo.png" alt="RentalMeet" className="h-8 w-auto object-contain"
                onError={e => e.target.style.display='none'} />
              <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mt-0.5">Owner Portal</p>
            </div>
          )}
          <div className="flex items-center gap-1">
            <button onClick={() => setIsCollapsed(p => !p)} className="hidden lg:flex p-1.5 text-gray-400 hover:bg-gray-100 rounded-lg">
              {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
            <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1.5 text-gray-400">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-2 py-4 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link key={item.href} href={item.href}
                onClick={(e) => {
                  setSidebarOpen(false);
                  if (item.href === '/register-venue' && venueLimitReached) {
                    e.preventDefault();
                    setVenueLimitModalOpen(true);
                  }
                }}
                title={isCollapsed ? item.label : undefined}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active ? 'bg-primary-500 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                } ${isCollapsed ? 'justify-center' : ''}`}>
                <Icon className="w-4 h-4 flex-shrink-0" />
                {!isCollapsed && (
                  <span className="flex-1 flex items-center justify-between gap-2 truncate">
                    <span className="truncate">{item.label}</span>
                    {subStatus && (
                      (item.href === '/owner/push-notifications' && !subStatus.limits?.pushNotifications) ||
                      (item.href === '/owner/enquiries' && !subStatus.limits?.allowEnquiries) ||
                      (item.href === '/owner/coupons' && !subStatus.limits?.allowCoupons) ||
                      (item.href === '/owner/staff' && !subStatus.limits?.allowMultiStaff)
                    ) && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-amber-100 text-amber-800 uppercase shrink-0">
                        <Lock className="w-2.5 h-2.5" /> Paid
                      </span>
                    )}
                    {item.href === '/register-venue' && venueLimitReached && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-rose-100 text-rose-700 uppercase shrink-0">
                        <Lock className="w-2.5 h-2.5" /> Upgrade
                      </span>
                    )}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Back to Home */}
        <div className="p-2 border-t border-gray-100">
          <Link href="/" onClick={() => setSidebarOpen(false)}
            title={isCollapsed ? 'Back to Home' : undefined}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all text-purple-600 hover:bg-purple-50 hover:text-purple-700 ${
              isCollapsed ? 'justify-center' : ''
            }`}>
            <Home className="w-4 h-4 flex-shrink-0" />
            {!isCollapsed && 'Back to Home'}
          </Link>
        </div>

      </aside>

      {/* Overlay */}
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* Main */}
      <div className={`flex-1 flex flex-col min-h-screen min-w-0 transition-all duration-300 ${isCollapsed ? 'lg:ml-16' : 'lg:ml-56'}`}>
        {/* Top bar */}
        <header className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-20">
          <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg">
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            {title && <h1 className="text-base font-bold text-gray-900 truncate">{title}</h1>}
            {subtitle && <p className="text-xs text-gray-400 truncate">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell token={token} />
            <div className="h-8 w-px bg-gray-200 hidden sm:block"></div>
            <div className="hidden sm:flex flex-col text-right leading-tight">
              <span className="text-sm font-bold text-gray-800 max-w-[180px] truncate">{user?.name || 'Owner'}</span>
              <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                {user?.role === 'owner_staff'
                  ? (user?.staffDesignation ? `Staff • ${user.staffDesignation}` : 'Staff Access')
                  : 'Owner Partner'}
              </span>
            </div>
            <div className="w-10 h-10 rounded-full border-2 border-white shadow-md overflow-hidden bg-slate-100">
              <img src={user?.profilePicture || `https://ui-avatars.com/api/?name=${user?.name || 'Owner'}&background=random`} alt="user" />
            </div>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-bold uppercase tracking-wider text-rose-600 border border-rose-200 rounded-lg hover:bg-rose-50 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 w-full min-w-0 max-w-full overflow-x-hidden">
          <div className="min-w-0 max-w-full animate-in fade-in slide-in-from-bottom-6 duration-700 ease-out">
            <OwnerPermissionGuard
              permission={navItems.find((item) => pathname === item.href || pathname.startsWith(item.href + '/'))?.permission}
              ownerOnly={Boolean(navItems.find((item) => pathname === item.href || pathname.startsWith(item.href + '/'))?.ownerOnly)}
            >
              {children}
            </OwnerPermissionGuard>
          </div>
        </main>
      </div>
      <VenueLimitUpgradeModal
        isOpen={venueLimitModalOpen}
        onClose={() => setVenueLimitModalOpen(false)}
        initialSubStatus={subStatus}
        onUpgraded={() => {
          loadOwnerSubStatus();
          setVenueLimitModalOpen(false);
          router.push('/register-venue');
        }}
      />
    </div>
  );
}
