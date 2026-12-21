'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, X, LogOut, Heart, LayoutDashboard, ChevronDown, User, Settings, Moon, Sun, Award, Building2 } from 'lucide-react';
import { useAuthStore, useThemeStore } from '@/lib/store';
import { useFavorites } from '@/lib/favorites';

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, logout } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();
  const { totalFavoritesCount } = useFavorites();

  const [hydrated, setHydrated] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [loginDropdownOpen, setLoginDropdownOpen] = useState(false);
  const [registerDropdownOpen, setRegisterDropdownOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const dropdownRef = useRef(null);
  const loginDropdownRef = useRef(null);
  const registerDropdownRef = useRef(null);

  useEffect(() => {
    setHydrated(true);
    const handleScroll = () => setScrolled(window.scrollY > 20);
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setDropdownOpen(false);
      if (loginDropdownRef.current && !loginDropdownRef.current.contains(e.target)) setLoginDropdownOpen(false);
      if (registerDropdownRef.current && !registerDropdownRef.current.contains(e.target)) setRegisterDropdownOpen(false);
    };
    window.addEventListener('scroll', handleScroll);
    window.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleLogout = () => {
    logout();
    router.push('/');
    setDropdownOpen(false);
    setMobileMenuOpen(false);
  };

  const getDashboardLink = () => {
    if (!user) return '/login';
    const roles = {
      owner: '/owner/dashboard',
      admin: '/admin/dashboard',
      customer: '/customer/dashboard',
      vendor: '/vendor/dashboard',
      employee: '/employee/dashboard',
      ambassador: '/ambassador/dashboard',
      city_partner: '/cvp/dashboard',
      cvp_executive: '/cvp/dashboard'
    };
    return roles[user.role] || '/';
  };

  const textColor = 'text-black dark:text-slate-200';
  const linkBase = 'text-[12px] font-bold uppercase tracking-[0.15em] transition-all duration-300';

  const navLinks = [
    { name: 'Home', href: '/' },
    { name: 'Venues', href: '/venues' },
    { name: 'Premium Services', href: '/other-services' },
    { name: 'Reels', href: '/reels' },
  ];

  return (
    <>
      {/* Topbar — email only, no mobile number */}
      <div className="fixed top-0 left-0 right-0 z-[101] bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-400 text-xs py-1.5 px-4 h-[30px] flex items-center">
        <div className="max-w-7xl mx-auto flex items-center justify-end gap-6 w-full">
          <a href="mailto:booking@rentalmeet.com" className="flex items-center gap-1.5 hover:text-primary-500 transition-colors">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            booking@rentalmeet.com
          </a>
          <span className="flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            24/7 Available
          </span>
        </div>
      </div>

      {/* Main Navbar */}
      <nav className="fixed top-[30px] left-0 right-0 z-[100] w-full bg-white dark:bg-slate-900 shadow-md py-3 transition-all duration-500 border-t-0">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex justify-between items-center">

            {/* Logo only */}
            <Link
              href="/"
              className="flex items-center group relative z-50"
              onClick={() => {
                localStorage.removeItem('bookingData');
                localStorage.removeItem('pendingBooking');
              }}
            >
              <img src="/logo.png" alt="RentalMeet Logo" className="h-10 sm:h-11 w-auto object-contain" />
            </Link>

            {/* Desktop Nav Links */}
            <div className="hidden md:flex items-center gap-10">
              {navLinks.map((link) => (
                <Link
                  key={link.name}
                  href={link.href}
                  onClick={() => {
                    if (link.href === '/') {
                      localStorage.removeItem('bookingData');
                      localStorage.removeItem('pendingBooking');
                    }
                  }}
                  className={`${linkBase} relative group ${
                    pathname === link.href ? 'text-primary-500' : `${textColor} hover:text-primary-500`
                  }`}
                >
                  {link.name}
                  <span className={`absolute -bottom-1 left-0 h-0.5 bg-primary-500 transition-all duration-300 ${pathname === link.href ? 'w-full' : 'w-0 group-hover:w-full'}`} />
                </Link>
              ))}
            </div>

            {/* Auth Actions */}
            <div className="hidden md:flex items-center gap-4">
              <Link
                href="/favorites"
                className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                aria-label="Favorites"
                title="Favorites"
              >
                <Heart className={`w-5 h-5 ${hydrated && totalFavoritesCount > 0 ? 'text-red-500 fill-current' : ''}`} />
                {hydrated && totalFavoritesCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 bg-red-500 text-white text-[10px] font-black rounded-full flex items-center justify-center shadow-md">
                    {totalFavoritesCount > 99 ? '99+' : totalFavoritesCount}
                  </span>
                )}
              </Link>

              <button
                onClick={toggleTheme}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                aria-label="Toggle Theme"
              >
                {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>

              {hydrated && token ? (
                <div className="relative" ref={dropdownRef}>
                  <button
                    onClick={() => setDropdownOpen(!dropdownOpen)}
                    className="flex items-center gap-3 px-2 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 transition-all duration-300"
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-primary-500 to-primary-400 flex items-center justify-center text-white text-xs font-bold shadow-inner">
                      {user?.name?.charAt(0).toUpperCase()}
                    </div>
                    <span className={`text-xs font-bold uppercase tracking-wider ${textColor}`}>
                      Hi, {user?.name?.split(' ')[0]}
                    </span>
                    <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${dropdownOpen ? 'rotate-180' : ''} ${textColor}`} />
                  </button>
                  {dropdownOpen && (
                    <div className="absolute right-0 mt-3 w-56 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl shadow-2xl py-2 overflow-hidden">
                      <Link href={getDashboardLink()} onClick={() => setDropdownOpen(false)} className="flex items-center gap-3 px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-primary-50 dark:hover:bg-slate-700 hover:text-primary-600 transition-colors">
                        <LayoutDashboard className="w-4 h-4" /> Dashboard
                      </Link>
                      <Link
                        href={user?.role === 'vendor' ? '/vendor/onboarding' : user?.role === 'owner' ? '/owner/profile' : user?.role === 'ambassador' ? '/ambassador/profile' : user?.role === 'employee' ? '/employee/profile' : (user?.role === 'city_partner' || user?.role === 'cvp_executive') ? '/cvp/dashboard' : '/customer/profile'}
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-primary-50 dark:hover:bg-slate-700 hover:text-primary-600 transition-colors">
                        <User className="w-4 h-4" /> My Profile
                      </Link>
                      <Link
                        href="/favorites"
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-primary-50 dark:hover:bg-slate-700 hover:text-primary-600 transition-colors">
                        <Heart className="w-4 h-4 text-red-500" /> Favorites
                        {hydrated && totalFavoritesCount > 0 && (
                          <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 font-bold">
                            {totalFavoritesCount}
                          </span>
                        )}
                      </Link>
                      <div className="h-px bg-slate-100 dark:bg-slate-700 my-1" />
                      <button onClick={handleLogout} className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-500 hover:bg-red-50 transition-colors">
                        <LogOut className="w-4 h-4" /> Logout
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  {/* Login Dropdown */}
                  <div className="relative" ref={loginDropdownRef}>
                    <button
                      onClick={() => { setLoginDropdownOpen(!loginDropdownOpen); setRegisterDropdownOpen(false); }}
                      className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg text-[11px] font-black uppercase tracking-[0.2em] text-slate-900 dark:text-slate-100 hover:text-primary-500 hover:border-primary-500 transition-all flex items-center gap-2"
                    >
                      Login
                      <ChevronDown className={`w-3 h-3 transition-transform duration-300 ${loginDropdownOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {loginDropdownOpen && (
                      <div className="absolute right-0 mt-3 w-56 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl shadow-2xl py-2 overflow-hidden">
                        <Link href="/login?role=customer" onClick={() => setLoginDropdownOpen(false)} className="flex items-center gap-3 px-4 py-3.5 text-base font-bold text-slate-900 dark:text-slate-100 bg-primary-50 dark:bg-slate-700/50 hover:bg-primary-100 dark:hover:bg-slate-700 border-l-4 border-primary-500 transition-colors">
                          <User className="w-5 h-5 text-primary-600" /> User
                        </Link>
                        <Link href="/login?role=owner" onClick={() => setLoginDropdownOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 transition-colors">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                          </svg>
                          Venue Login
                        </Link>
                        <Link href="/login?role=vendor" onClick={() => setLoginDropdownOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 transition-colors">
                          <Settings className="w-4 h-4" /> Service Login
                        </Link>
                        <Link href="/login?role=ambassador" onClick={() => setLoginDropdownOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-700 transition-colors">
                          <Award className="w-4 h-4 text-amber-500" /> Ambassador Login
                        </Link>
                        <Link href="/login?role=city_partner" onClick={() => setLoginDropdownOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-700 transition-colors">
                          <Building2 className="w-4 h-4 text-amber-500" /> City Partner Login
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* Register Dropdown */}
                  <div className="relative" ref={registerDropdownRef}>
                    <button
                      onClick={() => { setRegisterDropdownOpen(!registerDropdownOpen); setLoginDropdownOpen(false); }}
                      className="px-6 py-2.5 bg-primary-500 text-slate-900 border border-slate-800 rounded-lg text-[11px] font-black uppercase tracking-[0.2em] hover:bg-primary-600 hover:text-white hover:shadow-xl transition-all active:scale-95 flex items-center gap-2"
                    >
                      Register
                      <ChevronDown className={`w-3 h-3 transition-transform duration-300 ${registerDropdownOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {registerDropdownOpen && (
                      <div className="absolute right-0 mt-3 w-56 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl shadow-2xl py-2 overflow-hidden">
                        <Link href="/register-customer" onClick={() => setRegisterDropdownOpen(false)} className="flex items-center gap-3 px-4 py-3.5 text-base font-bold text-slate-900 dark:text-slate-100 bg-primary-50 dark:bg-slate-700/50 hover:bg-primary-100 dark:hover:bg-slate-700 border-l-4 border-primary-500 transition-colors">
                          <User className="w-5 h-5 text-primary-600" /> User
                        </Link>
                        <Link href="/register?role=owner" onClick={() => setRegisterDropdownOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 transition-colors">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                          </svg>
                          List Your Venues
                        </Link>
                        <Link href="/register?role=vendor" onClick={() => setRegisterDropdownOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 transition-colors">
                          <Settings className="w-4 h-4" /> List Your Service
                        </Link>
                        <Link href="/ambassador-program" onClick={() => setRegisterDropdownOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-700 transition-colors">
                          <Award className="w-4 h-4 text-amber-500" /> Venue Ambassador
                        </Link>
                        <Link href="/city-partner" onClick={() => setRegisterDropdownOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-700 transition-colors">
                          <Building2 className="w-4 h-4 text-amber-500" /> Become a City Venue Partner
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Toggle */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-xl text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 transition-colors"
            >
              <Menu className="w-6 h-6" />
            </button>
          </div>
        </div>

        {/* Mobile Sidebar */}
        <div className={`fixed inset-0 z-[110] transition-all duration-300 ${mobileMenuOpen ? 'visible' : 'invisible'}`}>
          <div
            className={`absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity duration-300 ${mobileMenuOpen ? 'opacity-100' : 'opacity-0'}`}
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className={`absolute right-0 inset-y-0 w-[80%] max-w-sm bg-white dark:bg-slate-900 shadow-2xl transition-transform duration-500 ease-out ${mobileMenuOpen ? 'translate-x-0' : 'translate-x-full'}`}>
            <div className="flex flex-col h-full">
              <div className="p-6 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <img src="/logo.png" alt="RentalMeet" className="h-8 w-auto object-contain" />
                  <span className="text-base font-black text-slate-900 dark:text-slate-100">RentalMeet</span>
                </div>
                <button onClick={() => setMobileMenuOpen(false)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 dark:text-slate-300">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6 space-y-2">
                <Link
                  href="/favorites"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-4 py-3.5 rounded-2xl text-base font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span className="flex items-center gap-3">
                    <Heart className="w-5 h-5 text-red-500" />
                    Saved Favorites
                  </span>
                  {hydrated && totalFavoritesCount > 0 && (
                    <span className="px-2 py-0.5 text-xs font-black bg-red-500 text-white rounded-full">
                      {totalFavoritesCount}
                    </span>
                  )}
                </Link>
                {navLinks.map((link) => (
                  <Link
                    key={link.name}
                    href={link.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`block px-4 py-4 rounded-2xl text-base font-bold transition-all ${
                      pathname === link.href
                        ? 'bg-primary-50 text-primary-600 dark:bg-slate-700/50 dark:text-slate-100'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {link.name}
                  </Link>
                ))}
              </div>
              <div className="p-6 border-t border-slate-100 dark:border-slate-800">
                {hydrated && token ? (
                  <div className="space-y-3">
                    <Link href={getDashboardLink()} onClick={() => setMobileMenuOpen(false)} className="flex items-center justify-center gap-3 w-full py-4 bg-slate-900 dark:bg-slate-700 text-white rounded-2xl font-bold uppercase text-xs tracking-widest">
                      <LayoutDashboard className="w-4 h-4" /> My Dashboard
                    </Link>
                    <button onClick={handleLogout} className="flex items-center justify-center gap-3 w-full py-4 border border-red-100 text-red-500 rounded-2xl font-bold uppercase text-xs tracking-widest">
                      <LogOut className="w-4 h-4" /> Sign Out
                    </button>
                  </div>
                ) : (
                  <Link href="/login" onClick={() => setMobileMenuOpen(false)} className="flex items-center justify-center w-full py-4 bg-primary-500 text-white rounded-2xl font-black uppercase text-xs tracking-widest shadow-lg shadow-primary-100">
                    Login / Register
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </nav>
    </>
  );
}
