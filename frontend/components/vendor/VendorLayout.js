'use client';

import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import NotificationBell from '@/components/NotificationBell';
import {
  LayoutDashboard, Briefcase, LogOut, Menu, X, ChevronLeft, ChevronRight,
  Bell, BookOpen, Tag, FileText, IndianRupee, Home, User, Users,
  Crown, MessageSquare, Film, ShieldCheck, Lock
} from 'lucide-react';

const NAV = [
  { href: '/vendor/dashboard',           label: 'Dashboard',           icon: LayoutDashboard, perm: 'dashboard' },
  { href: '/vendor/services',            label: 'My Services',         icon: Briefcase,       perm: 'services' },
  { href: '/vendor/media-profile',       label: 'Media Profile',       icon: Film,            perm: 'mediaProfile' },
  { href: '/vendor/subscription',        label: 'Subscription',        icon: Crown,           perm: 'subscription' },
  { href: '/vendor/bookings',            label: 'Online Bookings',     icon: BookOpen,        perm: 'bookings' },
  { href: '/vendor/enquiries',           label: 'Enquiries',           icon: MessageSquare,   perm: 'enquiries' },
  { href: '/vendor/customers',           label: 'Customers',           icon: Users,           perm: 'customers' },
  { href: '/vendor/push-notifications',  label: 'Push Notifications',  icon: Bell,            perm: 'notifications' },
  { href: '/vendor/payments',            label: 'Payments',            icon: IndianRupee,     perm: 'payments' },
  { href: '/vendor/quotation-downloads', label: 'Quotation Downloads', icon: FileText,        perm: 'quotations' },
  { href: '/vendor/coupons',             label: 'Service Coupons',     icon: Tag,             perm: 'coupons' },
  { href: '/vendor/staff',               label: 'Staff & Rights',      icon: ShieldCheck,     vendorOnly: true },
  { href: '/vendor/profile',             label: 'My Profile',          icon: User,            perm: 'profile' },
];

export default function VendorLayout({ children, title, subtitle }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, logout } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [subStatus, setSubStatus] = useState(null);

  useEffect(() => { setHydrated(true); }, []);

  const isVendorOrStaff = user?.role === 'vendor' || user?.role === 'vendor_staff';

  useEffect(() => {
    if (hydrated && (!token || !isVendorOrStaff)) {
      router.push('/login');
      return;
    }
    if (hydrated && token && isVendorOrStaff) {
      fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/subscription/my-status`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then((r) => r.json())
        .then((d) => {
          if (d?.success) setSubStatus(d);
        })
        .catch(() => {});
    }
  }, [hydrated, token, isVendorOrStaff]);

  if (!hydrated || !token || !isVendorOrStaff) return null;

  const isStaff = user?.role === 'vendor_staff';
  const visibleNav = NAV.filter((item) => {
    if (!isStaff) return true;
    if (item.vendorOnly) return false;
    return item.perm ? Boolean(user?.permissions?.[item.perm]) : true;
  });

  const handleLogout = () => { logout(); router.push('/'); };

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 bg-white border-r border-gray-200 flex flex-col transition-all duration-300
        ${open ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0
        ${collapsed ? 'lg:w-16' : 'lg:w-56'}`}>

        {/* Logo */}
        <div className={`flex items-center border-b border-gray-100 px-4 py-4 ${collapsed ? 'justify-center' : 'justify-between'}`}>
          {!collapsed && (
            <div>
              <img src="/logo.png" alt="RentalMeet" className="h-8 w-auto object-contain"
                onError={e => e.target.style.display='none'} />
              <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mt-0.5">
                {isStaff ? `Vendor Staff${user?.staffDesignation ? ` • ${user.staffDesignation}` : ''}` : 'Vendor Portal'}
              </p>
            </div>
          )}
          <div className="flex items-center gap-1">
            <button onClick={() => setCollapsed(p => !p)} className="hidden lg:flex p-1.5 text-gray-400 hover:bg-gray-100 rounded-lg">
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
            <button onClick={() => setOpen(false)} className="lg:hidden p-1.5 text-gray-400">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-2 py-4 space-y-1 overflow-y-auto">
          {visibleNav.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(href + '/');
            return (
              <Link key={href} href={href} onClick={() => setOpen(false)}
                title={collapsed ? label : undefined}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active ? 'bg-primary-500 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                } ${collapsed ? 'justify-center' : ''}`}>
                <Icon className="w-4 h-4 flex-shrink-0" />
                {!collapsed && (
                  <span className="flex-1 flex items-center justify-between gap-2 truncate">
                    <span className="truncate">{label}</span>
                    {subStatus && (
                      (href === '/vendor/push-notifications' && !subStatus.limits?.pushNotifications) ||
                      (href === '/vendor/enquiries' && !subStatus.limits?.allowEnquiries) ||
                      (href === '/vendor/coupons' && !subStatus.limits?.allowCoupons) ||
                      (href === '/vendor/staff' && !subStatus.limits?.allowMultiStaff)
                    ) && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-amber-100 text-amber-800 uppercase shrink-0">
                        <Lock className="w-2.5 h-2.5" /> Paid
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
          <Link href="/" onClick={() => setOpen(false)}
            title={collapsed ? 'Back to Home' : undefined}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all text-purple-600 hover:bg-purple-50 hover:text-purple-700 ${
              collapsed ? 'justify-center' : ''
            }`}>
            <Home className="w-4 h-4 flex-shrink-0" />
            {!collapsed && 'Back to Home'}
          </Link>
        </div>

      </aside>

      {/* Overlay */}
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}

      {/* Main */}
      <div className={`flex-1 flex flex-col min-h-screen min-w-0 transition-all duration-300 ${collapsed ? 'lg:ml-16' : 'lg:ml-56'}`}>
        {/* Top bar */}
        <header className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-20">
          <button onClick={() => setOpen(true)} className="lg:hidden p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg">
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
              <span className="text-sm font-bold text-gray-800 max-w-[180px] truncate">{user?.name || 'Vendor'}</span>
              <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">{user?.companyName || user?.vendorCategory || (isStaff ? 'Vendor Staff' : 'Vendor')}</span>
            </div>
            <div className="w-10 h-10 rounded-full border-2 border-white shadow-md overflow-hidden bg-slate-100">
              <img src={user?.profilePicture || `https://ui-avatars.com/api/?name=${user?.name || 'Vendor'}&background=random`} alt="user" />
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

        <main className="flex-1 p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
