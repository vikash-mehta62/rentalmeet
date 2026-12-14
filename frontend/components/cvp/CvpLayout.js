'use client';

import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import {
  LayoutDashboard, Building2, Briefcase, Users, BarChart3,
  Wallet, Award, LogOut, Menu, X, MapPin, Home
} from 'lucide-react';

const NAV = [
  { href: '/cvp/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/cvp/venues', label: 'Venue Management', icon: Building2 },
  { href: '/cvp/vendors', label: 'Vendor Management', icon: Briefcase },
  { href: '/cvp/team', label: 'My Team', icon: Users, principalOnly: true },
  { href: '/cvp/bookings', label: 'Booking Analytics', icon: BarChart3 },
  { href: '/cvp/earnings', label: 'Earnings & Payouts', icon: Wallet },
  { href: '/cvp/targets', label: 'Target & Rewards', icon: Award },
];

export default function CvpLayout({ children, partnerInfo = null }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, logout } = useAuthStore();
  const [hydrated, setHydrated] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => { setHydrated(true); }, []);

  const allowed = user?.role === 'city_partner' || user?.role === 'cvp_executive';

  useEffect(() => {
    if (hydrated && (!token || !allowed)) {
      router.push('/login?role=city_partner');
    }
  }, [hydrated, token, allowed, router]);

  if (!hydrated || !token || !allowed) return null;

  const isPrincipal = user?.role === 'city_partner';
  const visibleNav = NAV.filter((n) => (n.principalOnly ? isPrincipal : true));

  const handleLogout = () => {
    logout();
    router.push('/login?role=city_partner');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-[1px] lg:hidden"
        />
      )}
      {/* Navy CVP Sidebar matching design */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0f2952] text-white flex flex-col transition-transform duration-300 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`}>
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <Link href="/cvp/dashboard" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center justify-center">RM</div>
            <div>
              <span className="font-black text-base tracking-tight block leading-none">RentalMeet™</span>
              <span className="text-[10px] text-amber-300 font-bold uppercase tracking-wider">City Venue Partner</span>
            </div>
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden p-1 text-white/70 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition ${
                  active
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <div className="p-3 rounded-2xl bg-white/10 border border-white/10 space-y-1.5">
            <p className="text-xs font-black text-white">Grow Your City with RentalMeet</p>
            <p className="text-[11px] text-slate-300">30% Booking Share + 20% Sub Share</p>
            <Link href="/city-partner" className="inline-block w-full text-center py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px]">
              Partner Programme Info
            </Link>
          </div>

          <div className="flex items-center justify-between pt-1">
            <Link href="/" className="text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1">
              <Home className="w-3.5 h-3.5" /> Home
            </Link>
            <button onClick={handleLogout} className="text-xs font-bold text-rose-300 hover:text-rose-200 inline-flex items-center gap-1">
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden p-2 rounded-xl bg-slate-100 text-slate-700">
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900">City Venue Partner Dashboard</h1>
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-500" />
                {partnerInfo?.city || user?.city || 'City'} • {partnerInfo?.tierName || (isPrincipal ? 'CVP Principal' : 'City Field Executive')}
                {partnerInfo?.partnerId ? ` • ${partnerInfo.partnerId}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-bold text-slate-900">{user?.name}</p>
              <p className="text-[11px] text-slate-500">{isPrincipal ? 'CVP Partner' : (user?.cvpTeamRole?.replace('_', ' ') || 'Team Member')}</p>
            </div>
            <div className="w-9 h-9 rounded-full bg-amber-100 border border-amber-300 text-amber-800 font-black text-sm flex items-center justify-center">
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
