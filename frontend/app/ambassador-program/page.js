'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { State, City } from 'country-state-city';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import {
  Award,
  TrendingUp,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  Calendar,
  Zap,
  LogIn
} from 'lucide-react';

const KEY_ADVANTAGES = [
  {
    icon: Calendar,
    title: '1-Month · 100 Venues Cycle',
    desc: 'Target cycle resets automatically on the 1st of every calendar month. Achieve 100 verified venues in a month to unlock long-term royalty.'
  },
  {
    icon: TrendingUp,
    title: 'Option 1: Listing + Royalty',
    desc: 'Earn per-venue verified listing payouts plus 25% platform fee commission for 12 months on reaching 100 venues/month.'
  },
  {
    icon: Zap,
    title: 'Option 2: Listing + Reel + Royalty',
    desc: 'Earn per-venue verified listing payouts along with an additional reward when you submit a verified venue onboarding reel.'
  },
  {
    icon: ShieldCheck,
    title: 'Zero Investment · Full Tools',
    desc: 'Get access to the Nearby Unlisted Venue Radar Map, live onboarding tracking, and transparent KYC-verified payouts.'
  }
];

export default function AmbassadorProgramPage() {
  const router = useRouter();
  const indiaStates = useMemo(() => State.getStatesOfCountry('IN') || [], []);

  const [lead, setLead] = useState({
    fullName: '',
    mobile: '',
    email: '',
    state: '',
    city: ''
  });
  const [customCityMode, setCustomCityMode] = useState(false);
  const [leadError, setLeadError] = useState('');

  const stateCities = useMemo(() => {
    if (!lead.state) return [];
    const st = indiaStates.find((s) => s.name === lead.state);
    return st ? City.getCitiesOfState('IN', st.isoCode) : [];
  }, [indiaStates, lead.state]);

  const buildQueryString = () => {
    const params = new URLSearchParams();
    if (lead.fullName.trim()) params.set('name', lead.fullName.trim());
    if (lead.mobile.trim()) params.set('phone', lead.mobile.trim());
    if (lead.email.trim()) params.set('email', lead.email.trim());
    if (lead.state.trim()) params.set('state', lead.state.trim());
    if (lead.city.trim()) params.set('city', lead.city.trim());
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  };

  const handleApplyNow = () => {
    setLeadError('');
    const fullName = lead.fullName.trim();
    const mobile = lead.mobile.trim();
    const email = lead.email.trim();
    const state = lead.state.trim();
    const city = lead.city.trim();

    if (!fullName || !mobile || !email || !state || !city) {
      setLeadError('Please fill Name, Contact Number, Email Id, State Name and City Name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setLeadError('Please enter a valid Email Id.');
      return;
    }
    if (mobile.replace(/\D/g, '').length < 10) {
      setLeadError('Please enter a valid 10-digit Contact Number.');
      return;
    }

    router.push(`/register-ambassador${buildQueryString()}`);
  };

  const handleGetDetails = () => {
    setLeadError('');
    router.push(`/ambassador-program/details${buildQueryString()}`);
  };

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 pb-14">
        {/* Hero Section (Matched to City Partner layout) */}
        <section className="relative isolate overflow-hidden pt-28 pb-16 lg:pt-32 lg:pb-20 bg-slate-950 text-white">
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(125deg,#0f172a_0%,#1e1b18_55%,#2b1d08_100%)]" />
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_80%_20%,rgba(245,158,11,0.22),transparent_45%)]" />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Left Copy */}
            <div className="lg:col-span-7 space-y-5 lg:pt-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400/15 border border-amber-300/40 text-amber-200 text-xs font-bold uppercase tracking-wider backdrop-blur-sm">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Venue Acquisition &amp; Royalty Programme</span>
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black font-serif leading-[1.1] tracking-tight">
                Become a RentalMeet{' '}
                <span className="text-amber-300">Venue Ambassador</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-200 font-semibold">
                Onboard Verified Venues in Your City! Simple 1-Month Target. Two Transparent Royalty Options.
              </p>

              <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
                Join India&apos;s growing venue network with zero investment. Work on a{' '}
                <strong className="text-white">1-Month · 100 Verified Venues</strong> cycle and choose between{' '}
                <strong className="text-white">Option 1 (Listing + Royalty)</strong> or{' '}
                <strong className="text-white">Option 2 (Listing + Reel + Royalty)</strong> right inside your portal.
              </p>

              <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-300 font-semibold">
                {[
                  '1 Month · 100 Venues Cycle',
                  'Option 1: Listing + Royalty',
                  'Option 2: Listing + Reel + Royalty',
                  '25% Platform Fee Royalty (12 Mo)',
                  'No Investment Needed',
                  'Verified Monthly Payouts'
                ].map((tag) => (
                  <span key={tag} className="px-3 py-1 rounded-full bg-white/10 border border-white/15">
                    {tag}
                  </span>
                ))}
              </div>

              <div className="pt-2">
                <Link
                  href="/login?role=ambassador"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 border border-amber-300/35 text-xs font-bold transition"
                >
                  <LogIn className="w-3.5 h-3.5 text-amber-300" />
                  Already a Venue Ambassador? Ambassador Login
                </Link>
              </div>
            </div>

            {/* Right Column: 5-Field Enquiry / Apply Card */}
            <div className="lg:col-span-5">
              <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 text-slate-900 space-y-3.5">
                <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                  <div>
                    <h2 className="text-base font-black text-slate-900">Quick Ambassador Registration</h2>
                    <p className="text-[11px] text-slate-500">Fill your details to begin KYC onboarding or view programme terms</p>
                  </div>
                  <Award className="w-5 h-5 text-amber-500 shrink-0" />
                </div>

                {leadError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                    {leadError}
                  </div>
                )}

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Name *</label>
                  <input
                    type="text"
                    value={lead.fullName}
                    onChange={(e) => setLead((p) => ({ ...p, fullName: e.target.value }))}
                    placeholder="Enter your full name"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Contact Number *</label>
                  <input
                    type="tel"
                    value={lead.mobile}
                    onChange={(e) => setLead((p) => ({ ...p, mobile: e.target.value }))}
                    placeholder="10-digit mobile number"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Email Id *</label>
                  <input
                    type="email"
                    value={lead.email}
                    onChange={(e) => setLead((p) => ({ ...p, email: e.target.value }))}
                    placeholder="Enter your email address"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">State Name *</label>
                  <select
                    value={lead.state}
                    onChange={(e) => {
                      const nextState = e.target.value;
                      setCustomCityMode(false);
                      setLead((p) => ({ ...p, state: nextState, city: '' }));
                    }}
                    className={inputCls}
                  >
                    <option value="">Select State</option>
                    {indiaStates.map((st) => (
                      <option key={st.isoCode} value={st.name}>{st.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">City Name *</label>
                  {!customCityMode ? (
                    <select
                      value={lead.city}
                      disabled={!lead.state}
                      onChange={(e) => {
                        if (e.target.value === '__OTHER__') {
                          setCustomCityMode(true);
                          setLead((p) => ({ ...p, city: '' }));
                        } else {
                          setLead((p) => ({ ...p, city: e.target.value }));
                        }
                      }}
                      className={inputCls}
                    >
                      <option value="">{lead.state ? 'Select City' : 'Select State First'}</option>
                      {stateCities.map((c) => (
                        <option key={c.name} value={c.name}>{c.name}</option>
                      ))}
                      {lead.state && <option value="__OTHER__">+ Other City / Town (Type Name)</option>}
                    </select>
                  ) : (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={lead.city}
                        onChange={(e) => setLead((p) => ({ ...p, city: e.target.value }))}
                        placeholder="Type your city / town name"
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setCustomCityMode(false);
                          setLead((p) => ({ ...p, city: '' }));
                        }}
                        className="text-[11px] font-bold text-amber-700 hover:underline"
                      >
                        Choose from state cities list
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleApplyNow}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-amber-500/20 transition"
                  >
                    Apply Now (Online Form)
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={handleGetDetails}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs sm:text-sm border border-slate-700 transition"
                  >
                    Get Details
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Advantages Strip (4 Cards Only, no direct rupee amounts) */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 relative z-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {KEY_ADVANTAGES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-md flex items-start gap-3.5"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">{item.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
