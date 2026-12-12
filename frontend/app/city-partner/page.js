'use client';

import { useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import {
  Building2, Users, TrendingUp, ShieldCheck, CheckCircle2, ArrowRight,
  Search, Sparkles, LogIn, Lock, Layers, Award
} from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

const TIER_CARDS = [
  {
    key: 'tier_1',
    badge: 'Level 1 • Category A',
    title: 'Metro City Venue Partner (Tier-1)',
    markets: 'Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune & Ahmedabad',
    deposit: '₹2,50,000',
    fee: '₹50,000',
    total: '₹3,00,000',
    team: '5–15 Members',
    targets: { venues: 500, vendors: 500, vSubs: 150, sSubs: 150 },
    popular: false,
    accent: 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm'
  },
  {
    key: 'tier_2',
    badge: 'Level 2 • Category B',
    title: 'Urban City Venue Partner (Tier-2)',
    markets: 'Bhopal, Indore, Jaipur, Lucknow, Kochi & 100+ State Capitals / Smart Cities',
    deposit: '₹1,00,000',
    fee: '₹25,000',
    total: '₹1,25,000',
    team: '5–10 Members',
    targets: { venues: 250, vendors: 250, vSubs: 90, sSubs: 90 },
    popular: true,
    accent: 'border-2 border-amber-400 bg-gradient-to-b from-amber-50/70 via-white to-white dark:from-amber-950/25 dark:via-slate-900 dark:to-slate-900 shadow-xl shadow-amber-500/10'
  },
  {
    key: 'tier_3',
    badge: 'Level 3 • Category C',
    title: 'Town & Rural City Partner (Tier-3)',
    markets: 'District Headquarters, Municipalities, Smaller Towns & Semi-Urban Markets',
    deposit: '₹50,000',
    fee: '₹10,000',
    total: '₹60,000',
    team: '2–5 Members',
    targets: { venues: 100, vendors: 100, vSubs: 30, sSubs: 30 },
    popular: false,
    accent: 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm'
  }
];

const KEY_ADVANTAGES = [
  {
    icon: Lock,
    title: 'Exclusive City Territory',
    desc: 'One activated partner holds exclusive rights for their approved city or district.'
  },
  {
    icon: Users,
    title: 'Isolated Field Team Tracking',
    desc: 'Executives see only their own listings while you track & earn on 100% of team output.'
  },
  {
    icon: TrendingUp,
    title: 'Dual Recurring Income',
    desc: 'Earn 30% on every booking platform fee plus 20% on every paid plan subscription.'
  },
  {
    icon: ShieldCheck,
    title: 'Refundable Security Deposit',
    desc: 'Franchise security deposit remains refundable under signed partner terms.'
  }
];

const PROCESS_STEPS = [
  'Online Application Submission (RM-CVP ID)',
  'Document & KYC Verification',
  'Business & Market Evaluation',
  'Interview & Territory Allocation',
  'Agreement Execution & LOI',
  'Franchise Deposit & Partner Fee Payment',
  'Training & Dashboard Activation',
  'Team Formation, Launch & Monthly Revenue Share'
];

export default function CityPartnerProgrammePage() {
  const [trackId, setTrackId] = useState('');
  const [trackResult, setTrackResult] = useState(null);
  const [tracking, setTracking] = useState(false);
  const [trackErr, setTrackErr] = useState('');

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
      else setTrackErr(data.message || 'Application ID not found');
    } catch {
      setTrackErr('Unable to check status right now');
    } finally {
      setTracking(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section (pt-28 lg:pt-36 clears the fixed topbar + navbar cleanly) */}
        <section className="relative isolate overflow-hidden pt-28 pb-16 lg:pt-36 lg:pb-24 bg-slate-950 text-white">
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(125deg,#0f172a_0%,#1e1b18_55%,#2b1d08_100%)]" />
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_80%_20%,rgba(245,158,11,0.22),transparent_45%)]" />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400/15 border border-amber-300/40 text-amber-200 text-xs font-bold uppercase tracking-wider backdrop-blur-sm">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Franchise &amp; Business Partnership Programme</span>
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black font-serif leading-[1.1] tracking-tight">
                Become a RentalMeet{' '}
                <span className="text-amber-300">City Venue Partner</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
                Represent RentalMeet exclusively in your city. Build your local venue &amp; service-vendor network, lead your own field team, and earn{' '}
                <strong className="text-white">30% of Booking Platform Fees + 20% of Paid Subscriptions</strong>.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/city-partner/apply"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 transition"
                >
                  Apply Now (Online Form)
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/login?role=city_partner"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-amber-300/40 font-bold text-sm backdrop-blur-sm transition"
                >
                  <LogIn className="w-4 h-4 text-amber-300" />
                  Partner Login
                </Link>
              </div>

              <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-300 font-semibold">
                {['Company / LLP / Firm', 'Entrepreneurs', 'Marketing Agencies', 'Hospitality Professionals', 'Freelancers'].map((tag) => (
                  <span key={tag} className="px-3 py-1 rounded-full bg-white/10 border border-white/15 backdrop-blur-xs">
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5">
              {/* Revenue Share & Tracker Glass Card */}
              <div className="bg-white/10 backdrop-blur-md rounded-3xl p-6 border border-white/15 shadow-2xl space-y-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-400/20 border border-amber-300/30 flex items-center justify-center">
                      <Award className="w-4 h-4 text-amber-300" />
                    </div>
                    <h2 className="text-base font-black text-white">Revenue Sharing Model</h2>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-emerald-200">
                    All 3 Tiers
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl bg-slate-900/70 border border-sky-400/25">
                    <p className="text-xs font-bold text-sky-300">Booking Platform Fee</p>
                    <p className="text-3xl font-black text-white mt-1">30%</p>
                    <p className="text-[11px] text-slate-300 mt-1.5 leading-snug">
                      ₹2,000 fee → <strong className="text-sky-300">₹600 Share</strong>
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-900/70 border border-amber-400/25">
                    <p className="text-xs font-bold text-amber-300">Paid Subscription Share</p>
                    <p className="text-3xl font-black text-white mt-1">20%</p>
                    <p className="text-[11px] text-slate-300 mt-1.5 leading-snug">
                      ₹1,000 sub → <strong className="text-amber-300">₹200 Share</strong>
                    </p>
                  </div>
                </div>

                {/* Track Application Status */}
                <form onSubmit={handleTrack} className="pt-4 border-t border-white/15 space-y-2.5">
                  <label className="text-xs font-bold text-slate-200 block">Track Your Application Status</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={trackId}
                      onChange={(e) => setTrackId(e.target.value)}
                      placeholder="Enter ID (e.g. RM-CVP-2026-0001)"
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-white/20 bg-slate-900/80 text-white placeholder:text-slate-400 text-xs outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    <button
                      type="submit"
                      disabled={tracking}
                      className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shrink-0 transition"
                    >
                      <Search className="w-3.5 h-3.5" /> {tracking ? '...' : 'Track'}
                    </button>
                  </div>
                  {trackErr && <p className="text-xs text-rose-300 font-semibold">{trackErr}</p>}
                  {trackResult && (
                    <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-400/40 text-xs text-emerald-100 space-y-1">
                      <div className="flex justify-between items-center font-bold">
                        <span>{trackResult.applicationId}</span>
                        <span className="uppercase px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-300/40 text-emerald-200 text-[10px]">
                          {trackResult.status?.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-emerald-200">{trackResult.fullName} • {trackResult.preferredCity}, {trackResult.preferredState}</p>
                    </div>
                  )}
                </form>
              </div>
            </div>
          </div>
        </section>

        {/* Advantages Strip */}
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

        {/* Three-Level Partnership Tiers */}
        <section className="max-w-7xl mx-auto py-14 px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
              <Layers className="w-3.5 h-3.5" /> Territory Investment &amp; Targets
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white">Three-Level Partnership Structure</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Refundable Franchise Security Deposit + One-Time Non-Refundable Activation Fee
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {TIER_CARDS.map((t) => (
              <div key={t.key} className={`rounded-3xl p-6 border flex flex-col justify-between relative ${t.accent}`}>
                {t.popular && (
                  <span className="absolute -top-3 right-6 px-3 py-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black uppercase tracking-wider shadow-sm">
                    Most Popular
                  </span>
                )}
                <div className="space-y-4">
                  <span className="inline-block text-[11px] font-black uppercase px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                    {t.badge}
                  </span>
                  <div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">{t.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 min-h-[34px] leading-relaxed">{t.markets}</p>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/70 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Refundable Franchise Fee:</span>
                      <strong className="text-slate-900 dark:text-white">{t.deposit}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">One-Time Partner Fee:</span>
                      <strong className="text-slate-900 dark:text-white">{t.fee}</strong>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm">
                      <span className="font-bold text-slate-900 dark:text-white">Total Initial Investment:</span>
                      <strong className="text-amber-600 dark:text-amber-400">{t.total}</strong>
                    </div>
                  </div>

                  <div className="text-xs space-y-2 text-slate-700 dark:text-slate-300">
                    <p className="font-bold text-slate-900 dark:text-white">Monthly Targets &amp; Team ({t.team}):</p>
                    <p className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      {t.targets.venues} Verified Venues + {t.targets.vendors} Vendors / Mo
                    </p>
                    <p className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      {t.targets.vSubs} Venue Subs + {t.targets.sSubs} Vendor Subs / Mo
                    </p>
                    <p className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      Dedicated CVP Dashboard &amp; Executive Team
                    </p>
                  </div>
                </div>

                <Link
                  href={`/city-partner/apply?tier=${t.key}`}
                  className={`mt-6 w-full py-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition ${
                    t.popular
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white'
                  }`}
                >
                  Apply for {t.title.split('(')[0].trim()} <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Appointment Steps */}
        <section className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-14 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-10">
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                City Venue Partner Appointment Process
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                From online territory application to launching your city field operations
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {PROCESS_STEPS.map((step, i) => (
                <div
                  key={step}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-start gap-3"
                >
                  <span className="w-7 h-7 rounded-full bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-snug pt-0.5">{step}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
