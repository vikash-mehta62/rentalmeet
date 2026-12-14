'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { State, City } from 'country-state-city';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import {
  Users, TrendingUp, ShieldCheck, ArrowRight, Search, Sparkles, Lock, LogIn
} from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

const KEY_ADVANTAGES = [
  { icon: Lock, title: 'Exclusive City Territory', desc: 'One authorised partner holds officially allocated territory rights per approved city or district.' },
  { icon: Users, title: 'Field Team & Ambassadors', desc: 'Recruit & manage local acquisition executives with isolated member-level tracking.' },
  { icon: TrendingUp, title: 'Dual Revenue Share', desc: 'Earn 30% on Booking Platform Fees plus 20% on every Paid Subscription.' },
  { icon: ShieldCheck, title: 'Refundable Security Deposit', desc: 'Franchise security deposit remains refundable under the executed partner agreement.' }
];

export default function CityPartnerProgrammePage() {
  const router = useRouter();
  const indiaStates = useMemo(() => State.getStatesOfCountry('IN') || [], []);

  // Application tracker state
  const [trackId, setTrackId] = useState('');
  const [trackResult, setTrackResult] = useState(null);
  const [tracking, setTracking] = useState(false);
  const [trackErr, setTrackErr] = useState('');

  // 5-Field Lead Enquiry Form state
  const [lead, setLead] = useState({
    fullName: '',
    mobile: '',
    email: '',
    state: '',
    city: ''
  });
  const [customCityMode, setCustomCityMode] = useState(false);
  const [submittingAction, setSubmittingAction] = useState(''); // 'apply_now' | 'get_details' | ''
  const [leadError, setLeadError] = useState('');

  const stateCities = useMemo(() => {
    if (!lead.state) return [];
    const st = indiaStates.find((s) => s.name === lead.state);
    return st ? City.getCitiesOfState('IN', st.isoCode) : [];
  }, [indiaStates, lead.state]);

  const handleTrack = async (e) => {
    e.preventDefault();
    if (!trackId.trim()) return;
    setTracking(true);
    setTrackErr('');
    setTrackResult(null);
    try {
      const res = await fetch(`${API_BASE}/cvp/application-status/${encodeURIComponent(trackId.trim())}`);
      const data = await res.json();
      if (data.success) setTrackResult(data.application);
      else setTrackErr(data.message || 'Application / CVP ID not found');
    } catch {
      setTrackErr('Unable to check status right now');
    } finally {
      setTracking(false);
    }
  };

  const handleLeadAction = async (action) => {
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

    setSubmittingAction(action);
    try {
      const res = await fetch(`${API_BASE}/cvp/enquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          mobile,
          email,
          state,
          city,
          sourceAction: action
        })
      });
      const data = await res.json();
      if (!data.success) {
        setLeadError(data.message || 'Could not submit details. Please try again.');
        setSubmittingAction('');
        return;
      }

      const params = new URLSearchParams({
        name: fullName,
        mobile,
        email,
        state,
        city,
        enquiryId: data.enquiry?.enquiryId || ''
      });

      router.push(
        action === 'get_details'
          ? `/city-partner/details?${params.toString()}`
          : `/city-partner/apply?${params.toString()}`
      );
    } catch {
      setLeadError('Network error while saving your enquiry. Please try again.');
      setSubmittingAction('');
    }
  };

  const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 pb-14">
        {/* Hero Section */}
        <section className="relative isolate overflow-hidden pt-28 pb-16 lg:pt-32 lg:pb-20 bg-slate-950 text-white">
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(125deg,#0f172a_0%,#1e1b18_55%,#2b1d08_100%)]" />
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_80%_20%,rgba(245,158,11,0.22),transparent_45%)]" />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Left Copy */}
            <div className="lg:col-span-7 space-y-5 lg:pt-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400/15 border border-amber-300/40 text-amber-200 text-xs font-bold uppercase tracking-wider backdrop-blur-sm">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Franchise &amp; Business Partnership Programme</span>
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black font-serif leading-[1.1] tracking-tight">
                Become a RentalMeet{' '}
                <span className="text-amber-300">City Venue Partner</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-200 font-semibold">
                Start Your Own City-Level Business with RentalMeet! One City. One Partner. A Growing Venue Network.
              </p>

              <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
                Represent RentalMeet exclusively in your city. Build your own team, expand the local venue &amp; service-vendor network, and earn{' '}
                <strong className="text-white">30% of Booking Platform Fees + 20% of Paid Subscriptions</strong>.
              </p>

              <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-300 font-semibold">
                {[
                  'Company / Firm / Any Organization',
                  'Entrepreneurs',
                  'Business Professionals',
                  'Marketing Agencies',
                  'Hospitality Professionals',
                  'Freelancers'
                ].map((tag) => (
                  <span key={tag} className="px-3 py-1 rounded-full bg-white/10 border border-white/15">
                    {tag}
                  </span>
                ))}
              </div>

              <div className="pt-2">
                <Link
                  href="/login?role=city_partner"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 border border-amber-300/35 text-xs font-bold transition"
                >
                  <LogIn className="w-3.5 h-3.5 text-amber-300" />
                  Already a City Venue Partner? Partner Login
                </Link>
              </div>
            </div>

            {/* Right Column: Tracker Box + 5-Field Enquiry / Apply Card */}
            <div className="lg:col-span-5 space-y-4">
              {/* Compact Tracker Box */}
              <form
                onSubmit={handleTrack}
                className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/15 shadow-lg space-y-2"
              >
                <label className="text-xs font-bold text-slate-200 block">
                  Track Your Application Status
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={trackId}
                    onChange={(e) => setTrackId(e.target.value)}
                    placeholder="Enter ID (e.g. RM-CVP-TMP-00001 or RM-CVP-00001)"
                    className="flex-1 px-3.5 py-2 rounded-xl border border-white/20 bg-slate-900/80 text-white placeholder:text-slate-400 text-xs outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <button
                    type="submit"
                    disabled={tracking}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shrink-0 transition"
                  >
                    <Search className="w-3.5 h-3.5" /> {tracking ? '...' : 'Track'}
                  </button>
                </div>
                {trackErr && <p className="text-xs text-rose-300 font-semibold">{trackErr}</p>}
                {trackResult && (
                  <div className="p-3 rounded-xl bg-emerald-950/80 border border-emerald-400/40 text-xs text-emerald-100 space-y-1">
                    <div className="flex justify-between items-center gap-2 font-bold">
                      <span className="font-mono">
                        {trackResult.activatedPartner?.partnerId
                          ? `${trackResult.activatedPartner.partnerId} (Final CVP ID)`
                          : `${trackResult.applicationId} (Temp ID)`}
                      </span>
                      <span className="uppercase px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-300/40 text-emerald-200 text-[10px]">
                        {trackResult.status?.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-emerald-200">
                      {trackResult.fullName} • {trackResult.preferredCity}, {trackResult.preferredState}
                    </p>
                    {trackResult.activatedPartner?.partnerId && trackResult.applicationId !== trackResult.activatedPartner.partnerId && (
                      <p className="text-[11px] text-amber-200 font-mono">
                        Tracking Ref: {trackResult.applicationId}
                      </p>
                    )}
                  </div>
                )}
              </form>

              {/* White 5-Field Lead Card */}
              <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 text-slate-900 space-y-3.5">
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
                        onClick={() => { setCustomCityMode(false); setLead((p) => ({ ...p, city: '' })); }}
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
                    disabled={Boolean(submittingAction)}
                    onClick={() => handleLeadAction('apply_now')}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-amber-500/20 transition disabled:opacity-60"
                  >
                    {submittingAction === 'apply_now' ? 'Please wait...' : 'Apply Now (Online Form)'}
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(submittingAction)}
                    onClick={() => handleLeadAction('get_details')}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs sm:text-sm border border-slate-700 transition disabled:opacity-60"
                  >
                    {submittingAction === 'get_details' ? 'Loading...' : 'Get Details'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Advantages Strip (4 Cards Only on First Page) */}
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
