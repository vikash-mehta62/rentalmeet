'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import {
  Building2, Users, TrendingUp, ShieldCheck, MapPin, Award,
  CheckCircle2, ArrowRight, Search, Sparkles, Briefcase, FileText, IndianRupee
} from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

const TIER_CARDS = [
  {
    key: 'tier_1',
    badge: 'Level 1 • Category A',
    title: 'Metro City Venue Partner (Tier-1)',
    markets: 'Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune, Ahmedabad',
    deposit: '₹2,50,000',
    fee: '₹50,000',
    total: '₹3,00,000',
    team: '5–15 Members',
    potential: '5,000+ Venues',
    targets: { venues: 500, vendors: 500, vSubs: 150, sSubs: 150 },
    accent: 'border-indigo-200 bg-gradient-to-b from-indigo-50/70 to-white'
  },
  {
    key: 'tier_2',
    badge: 'Level 2 • Category B (Popular)',
    title: 'Urban City Venue Partner (Tier-2)',
    markets: 'Bhopal, Indore, Jaipur, Lucknow, Kochi & 100+ State Capitals / Smart Cities',
    deposit: '₹1,00,000',
    fee: '₹25,000',
    total: '₹1,25,000',
    team: '5–10 Members',
    potential: '2,500+ Venues',
    targets: { venues: 250, vendors: 250, vSubs: 90, sSubs: 90 },
    accent: 'border-2 border-amber-400 bg-gradient-to-b from-amber-50/80 via-white to-rose-50/40 shadow-lg'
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
    potential: '750+ Venues',
    targets: { venues: 100, vendors: 100, vSubs: 30, sSubs: 30 },
    accent: 'border-emerald-200 bg-gradient-to-b from-emerald-50/60 to-white'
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
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="bg-gradient-to-br from-rose-50 via-amber-50/70 to-white border-b border-rose-200/70 py-14 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-black uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                Franchise &amp; Business Partnership Programme
              </div>
              <h1 className="text-3xl sm:text-5xl font-black text-slate-900 leading-tight">
                Become a RentalMeet <span className="text-rose-600">City Venue Partner</span>
              </h1>
              <p className="text-base sm:text-lg text-slate-600 max-w-2xl">
                Represent RentalMeet exclusively in your city. Build your local venue &amp; service-vendor network, lead your own field team, and earn <strong>30% of Booking Platform Fees + 20% of Paid Subscriptions</strong>.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/city-partner/apply"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow-md transition"
                >
                  Apply Now (Online Form)
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/login?role=city_partner"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold text-sm transition"
                >
                  Partner Login
                </Link>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 text-xs text-slate-600 font-semibold">
                {['Company / LLP / Firm', 'Entrepreneurs', 'Marketing Agencies', 'Hospitality Professionals', 'Freelancers'].map((tag) => (
                  <span key={tag} className="px-3 py-1 rounded-full bg-white border border-slate-200">{tag}</span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              {/* Revenue Share Box */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-black text-slate-900">Revenue Sharing Model</h2>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">All 3 Tiers</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200">
                    <p className="text-xs font-bold text-sky-800">Booking Platform Fee</p>
                    <p className="text-3xl font-black text-sky-900 mt-1">30%</p>
                    <p className="text-[11px] text-sky-700 mt-1">e.g. ₹2,000 fee → <strong>₹600</strong> Partner Share</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-purple-50 border border-purple-200">
                    <p className="text-xs font-bold text-purple-800">Paid Subscription Share</p>
                    <p className="text-3xl font-black text-purple-900 mt-1">20%</p>
                    <p className="text-[11px] text-purple-700 mt-1">e.g. ₹1,000 sub → <strong>₹200</strong> Partner Share</p>
                  </div>
                </div>

                {/* Track Application Status */}
                <form onSubmit={handleTrack} className="pt-3 border-t border-slate-100 space-y-2">
                  <label className="text-xs font-bold text-slate-700 block">Track Your Application Status</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={trackId}
                      onChange={(e) => setTrackId(e.target.value)}
                      placeholder="Enter ID (e.g. RM-CVP-2026-0001)"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:ring-2 focus:ring-rose-500"
                    />
                    <button
                      type="submit"
                      disabled={tracking}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Search className="w-3.5 h-3.5" /> Track
                    </button>
                  </div>
                  {trackErr && <p className="text-xs text-rose-600 font-semibold">{trackErr}</p>}
                  {trackResult && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                      <div className="flex justify-between font-bold">
                        <span>{trackResult.applicationId}</span>
                        <span className="uppercase px-2 py-0.5 rounded bg-white border border-emerald-300 text-emerald-700">{trackResult.status?.replace('_', ' ')}</span>
                      </div>
                      <p>{trackResult.fullName} • {trackResult.preferredCity}, {trackResult.preferredState}</p>
                    </div>
                  )}
                </form>
              </div>
            </div>
          </div>
        </section>

        {/* Three-Level Partnership Tiers */}
        <section className="max-w-7xl mx-auto py-12 px-4 sm:px-6 space-y-6">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900">Three-Level Partnership Structure</h2>
            <p className="text-sm text-slate-600 mt-1">Refundable Franchise Security Deposit + One-Time Non-Refundable Activation Fee</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {TIER_CARDS.map((t) => (
              <div key={t.key} className={`rounded-3xl p-6 border flex flex-col justify-between ${t.accent}`}>
                <div className="space-y-4">
                  <span className="inline-block text-[11px] font-black uppercase px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-700">
                    {t.badge}
                  </span>
                  <div>
                    <h3 className="text-lg font-black text-slate-900">{t.title}</h3>
                    <p className="text-xs text-slate-500 mt-1">{t.markets}</p>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-1.5 text-xs">
                    <div className="flex justify-between"><span className="text-slate-500">Refundable Franchise Fee:</span><strong>{t.deposit}</strong></div>
                    <div className="flex justify-between"><span className="text-slate-500">One-Time Partner Fee:</span><strong>{t.fee}</strong></div>
                    <div className="flex justify-between pt-1.5 border-t border-slate-100 text-sm"><span className="font-bold text-slate-900">Total Initial Investment:</span><strong className="text-rose-600">{t.total}</strong></div>
                  </div>

                  <div className="text-xs space-y-1.5 text-slate-700">
                    <p className="font-bold text-slate-900">Monthly Targets &amp; Team ({t.team}):</p>
                    <p className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> {t.targets.venues} Verified Venues + {t.targets.vendors} Vendors / Mo</p>
                    <p className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> {t.targets.vSubs} Venue Subs + {t.targets.sSubs} Vendor Subs / Mo</p>
                    <p className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Dedicated CVP Dashboard &amp; Executive Team</p>
                  </div>
                </div>

                <Link
                  href={`/city-partner/apply?tier=${t.key}`}
                  className="mt-6 w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  Apply for {t.title.split('(')[0].trim()} <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Appointment Steps */}
        <section className="bg-white border-t border-slate-200 py-12 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto">
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 text-center mb-8">City Venue Partner Appointment Process</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {PROCESS_STEPS.map((step, i) => (
                <div key={step} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-rose-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <p className="text-xs font-bold text-slate-800 leading-snug">{step}</p>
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
