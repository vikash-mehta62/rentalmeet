'use client';

import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import {
  LayoutDashboard, Building2, Briefcase, Users, BarChart3,
  Wallet, Award, LogOut, Menu, X, MapPin, Home, Map as MapIcon
} from 'lucide-react';

const PRINCIPAL_NAV = [
  { href: '/cvp/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/cvp/venues', label: 'Venue Management', icon: Building2 },
  { href: '/cvp/vendors', label: 'Vendor Management', icon: Briefcase },
  { href: '/cvp/team', label: 'My Team', icon: Users },
  { href: '/cvp/map', label: 'Nearby Map', icon: MapIcon },
  { href: '/cvp/bookings', label: 'Booking Analytics', icon: BarChart3 },
  { href: '/cvp/earnings', label: 'Earnings & Payouts', icon: Wallet },
  { href: '/cvp/targets', label: 'Targets & Leaderboard', icon: Award },
];

const EXECUTIVE_NAV = [
  { href: '/cvp/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/cvp/venues', label: 'Venue Management', icon: Building2 },
  { href: '/cvp/vendors', label: 'Vendor Management', icon: Briefcase },
  { href: '/cvp/map', label: 'Nearby Map', icon: MapIcon },
];

const PRINCIPAL_ONLY_PATHS = ['/cvp/team', '/cvp/bookings', '/cvp/earnings', '/cvp/targets'];

export default function CvpLayout({ children, partnerInfo = null }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, logout } = useAuthStore();
  const [hydrated, setHydrated] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => { setHydrated(true); }, []);

  const allowed = user?.role === 'city_partner' || user?.role === 'cvp_executive';
  const isPrincipal = user?.role === 'city_partner';

  useEffect(() => {
    if (!hydrated) return;
    if (!token || !allowed) {
      router.push('/login?role=city_partner');
      return;
    }
    if (!isPrincipal && PRINCIPAL_ONLY_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'))) {
      router.replace('/cvp/dashboard');
    }
  }, [hydrated, token, allowed, isPrincipal, pathname, router]);

  if (!hydrated || !token || !allowed) return null;

  const visibleNav = isPrincipal ? PRINCIPAL_NAV : EXECUTIVE_NAV;
  const roleLabel = isPrincipal
    ? 'CVP Partner'
    : (user?.cvpTeamRole || 'Field Executive').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const handleLogout = () => {
    logout();
    router.push('/login?role=city_partner');
  };

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* RentalMeet Light Brand Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-gray-200 flex flex-col transition-transform duration-300 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`}>
        <div className="px-4 py-4 border-b border-gray-100 flex items-center justify-between">
          <Link href="/cvp/dashboard" className="flex flex-col">
            <img
              src="/logo.png"
              alt="RentalMeet"
              className="h-7 w-auto object-contain"
              onError={(e) => { e.target.style.display = 'none'; }}
            />
            <span className="text-[10px] text-primary-600 font-bold uppercase tracking-wider mt-1">
              {isPrincipal ? 'City Venue Partner' : 'CVP-Team Portal'}
            </span>
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden p-1.5 rounded-lg text-gray-400 hover:bg-gray-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                  active
                    ? 'bg-primary-500 text-white shadow-sm'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-gray-100 space-y-2.5">
          {isPrincipal && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 space-y-1.5">
              <p className="text-xs font-black text-gray-900">Grow Your City with RentalMeet</p>
              <p className="text-[11px] text-amber-800 font-semibold">30% Booking Share + 20% Sub Share</p>
              <Link href="/city-partner" className="inline-block w-full text-center py-1.5 rounded-lg bg-primary-500 hover:bg-primary-600 text-white font-bold text-[11px] transition-colors">
                Partner Programme Info
              </Link>
            </div>
          )}

          <div className="flex items-center justify-between pt-1 px-1">
            <Link href="/" className="text-xs font-semibold text-gray-500 hover:text-gray-900 inline-flex items-center gap-1">
              <Home className="w-3.5 h-3.5" /> Home
            </Link>
            <button onClick={handleLogout} className="text-xs font-bold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1">
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white border-b border-gray-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden p-2 rounded-xl bg-gray-100 text-gray-700">
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black text-gray-900 truncate">
                {isPrincipal ? 'City Venue Partner Portal' : 'CVP-Team Portal'}
              </h1>
              <p className="text-xs text-gray-500 flex items-center gap-1.5 truncate">
                <MapPin className="w-3.5 h-3.5 text-primary-500 shrink-0" />
                <span>{partnerInfo?.city || user?.city || 'City'} • {isPrincipal ? (partnerInfo?.tierName || 'CVP Principal') : roleLabel}</span>
                {isPrincipal && partnerInfo?.partnerId ? ` • ${partnerInfo.partnerId}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-bold text-gray-900">{user?.name}</p>
              <p className="text-[11px] text-gray-500 capitalize">{roleLabel}</p>
            </div>
            <div className="w-9 h-9 rounded-full bg-primary-100 border border-primary-300 text-primary-800 font-black text-sm flex items-center justify-center">
              {(user?.name || 'C').slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
