'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useVenueTypes } from '@/lib/venueCategories';
import {
  Award,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  FileCheck,
  HelpCircle,
  LogIn,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Zap
} from 'lucide-react';

const PROGRAMS = [
  {
    key: 'option_1',
    badge: 'Royalty Program • Option 1',
    title: 'Option 1 — Listing + Royalty',
    subtitle: 'Ideal for consistent monthly venue acquisition & long-term recurring royalty',
    highlights: [
      'Verified listing reward credited once each onboarded venue is approved by Admin',
      'Monthly milestone: List 100 approved venues within 1 calendar month',
      'Unlocks 25% of RentalMeet booking platform fee share for 12 months (365 days from each venue listing date)',
      'Selected plan locks for the active calendar month and resets every 1st of the month'
    ],
    accent: 'border-amber-400 bg-gradient-to-b from-amber-50/70 via-white to-white dark:from-amber-950/25 dark:via-slate-900 dark:to-slate-900 shadow-lg'
  },
  {
    key: 'option_2',
    badge: 'Royalty Program • Option 2',
    title: 'Option 2 — Listing + Reel + Royalty',
    subtitle: 'Ideal for ambassadors submitting promotional venue reels alongside venue onboarding',
    highlights: [
      'Verified listing reward credited upon Admin approval of the onboarded venue',
      'Additional verified reel reward unlocked when a venue onboarding reel is submitted and approved',
      'Same 1-Month · 100 Venues cycle tracking with 25% royalty option eligibility structure inside the portal',
      'Switch between Option 1 and Option 2 smoothly — any switch request applies from the 1st of next month'
    ],
    accent: 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm'
  }
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Complete KYC Registration',
    desc: 'Register as a Venue Ambassador, verify your mobile & email OTP, and upload bank & ID proof documents.'
  },
  {
    step: '02',
    title: 'Choose Option 1 or Option 2',
    desc: 'Lock your preferred Royalty Program inside the Ambassador Portal for the active calendar month.'
  },
  {
    step: '03',
    title: 'Onboard Genuine Venues',
    desc: 'Use the Nearby Venue Radar Map to find unlisted properties, collect complete details, photos & reels.'
  },
  {
    step: '04',
    title: 'Reach 100 Venues / Month',
    desc: 'Track monthly progress toward the 100-venue target and withdraw verified earnings once 70%+ KYC is approved.'
  }
];

const FAQS = [
  {
    q: 'Is there any joining fee or security deposit to become a Venue Ambassador?',
    a: 'No. Becoming a RentalMeet Venue Ambassador requires zero joining fee or upfront investment. You only complete your free KYC onboarding.'
  },
  {
    q: 'How does the 1-Month · 100 Venues cycle work?',
    a: 'Each programme cycle runs by calendar month (resetting on the 1st of every month). Your monthly approved venue counter resets on the 1st while previously earned listings and active 12-month royalty tracking remain intact.'
  },
  {
    q: 'Can I switch between Option 1 and Option 2 later?',
    a: 'Yes. Because the selected option locks for the current calendar month (confirmed twice upon selection), you can schedule a switch to the other option and it activates automatically on the 1st of the following month.'
  },
  {
    q: 'When are payouts unlocked and transferred?',
    a: 'Payout withdrawals unlock once your Ambassador profile reaches 70%+ completion and Admin KYC verification is approved. Exact payout rates and ledger credits are visible transparently inside your Ambassador Wallet.'
  }
];

function AmbassadorDetailsInner() {
  const searchParams = useSearchParams();
  const [openFaq, setOpenFaq] = useState(0);
  const { names: dynamicCategories, loading: categoriesLoading } = useVenueTypes();

  const forwardQuery = () => {
    const params = new URLSearchParams();
    ['name', 'phone', 'email', 'state', 'city'].forEach((k) => {
      const val = searchParams.get(k);
      if (val) params.set(k, val);
    });
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 pt-24 pb-16">
        {/* Top Banner */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <div className="rounded-3xl bg-slate-950 text-white p-6 sm:p-10 relative overflow-hidden border border-slate-800 shadow-2xl">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(245,158,11,0.22),transparent_45%)]" />
            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-3xl">
                <Link
                  href="/ambassador-program"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 hover:underline"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Ambassador Programme
                </Link>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Sparkles className="w-4 h-4" /> Complete Programme Guide
                </div>
                <h1 className="text-2xl sm:text-4xl font-black font-serif leading-tight">
                  RentalMeet Venue Ambassador Programme Details
                </h1>
                <p className="text-sm sm:text-base text-slate-300">
                  Streamlined monthly model: <strong className="text-white">1 Calendar Month • 100 Verified Venues Target</strong> with{' '}
                  <strong className="text-white">2 Royalty Options</strong>. Transparent rate cards and ledger payouts are displayed directly inside your authenticated Ambassador dashboard.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 shrink-0">
                <Link
                  href={`/register-ambassador${forwardQuery()}`}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm shadow-lg transition"
                >
                  Apply Now (Online Form)
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/login?role=ambassador"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-sm transition"
                >
                  <LogIn className="w-4 h-4 text-amber-300" /> Ambassador Login
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Key Programme Metrics (No Rupee Figures) */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-12">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Monthly Target Cycle', value: '1 Month', sub: 'Resets on 1st of every month', icon: Calendar },
              { label: 'Royalty Threshold', value: '100 Venues', sub: 'Verified venues in active month', icon: Target },
              { label: 'Platform Fee Royalty', value: '25% Share', sub: '12 months from listing date', icon: TrendingUp },
              { label: 'Withdrawal Unlock', value: '70%+ KYC', sub: 'Verified profile & bank account', icon: ShieldCheck }
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between text-slate-500 mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider">{stat.label}</span>
                    <Icon className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">{stat.value}</div>
                  <div className="text-xs text-slate-500 mt-1">{stat.sub}</div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Two Program Options Comparison */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-12">
          <div className="mb-6">
            <h2 className="text-xl sm:text-2xl font-black font-serif text-slate-900 dark:text-white">
              Two Royalty Programme Options
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Select the programme option that suits your workflow. Exact reward slabs are visible inside your Ambassador Portal after KYC login.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {PROGRAMS.map((p) => (
              <div key={p.key} className={`rounded-3xl border p-6 sm:p-8 space-y-5 ${p.accent}`}>
                <div>
                  <span className="inline-block px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-extrabold uppercase tracking-wider mb-3">
                    {p.badge}
                  </span>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white">{p.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">{p.subtitle}</p>
                </div>

                <ul className="space-y-3">
                  {p.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* 4-Step Workflow */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-12">
          <div className="mb-6">
            <h2 className="text-xl sm:text-2xl font-black font-serif text-slate-900 dark:text-white">
              How It Works
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {WORKFLOW_STEPS.map((w) => (
              <div
                key={w.step}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-2"
              >
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-400 text-slate-950 font-black text-xs">
                  {w.step}
                </span>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">{w.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{w.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Eligible Venues + Rules */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-12 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" /> Eligible Venue Categories
            </h3>
            <p className="text-xs text-slate-500">
              Ambassadors can discover and onboard verified properties across any of RentalMeet&apos;s venue categories (not limited to hotels):
            </p>
            <div className="flex flex-wrap gap-2">
              {categoriesLoading && dynamicCategories.length === 0 ? (
                Array.from({ length: 12 }).map((_, idx) => (
                  <span
                    key={idx}
                    className="h-7 w-24 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse"
                  />
                ))
              ) : (
                dynamicCategories.map((c) => (
                  <span
                    key={c}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    {c}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-3">
            <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-emerald-600" /> Programme Rules
            </h3>
            <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Duplicate or unverified listings are automatically rejected during Admin QC.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Selected programme option locks for the active calendar month after double confirmation.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Royalty shares are computed strictly on realized platform fees.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Minimum 70% profile completion &amp; verified KYC required before requesting payout withdrawal.</span>
              </li>
            </ul>
          </div>
        </section>

        {/* FAQs */}
        <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-12">
          <h2 className="text-xl sm:text-2xl font-black font-serif text-slate-900 dark:text-white mb-5 flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-amber-500" /> Frequently Asked Questions
          </h2>
          <div className="space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-bold text-slate-900 dark:text-white"
                  >
                    <span>{item.q}</span>
                    <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-300 p-6 sm:p-8 text-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-5 shadow-xl">
            <div>
              <h3 className="text-xl font-black font-serif">Ready to start as a Venue Ambassador?</h3>
              <p className="text-xs sm:text-sm font-semibold text-slate-800 mt-1">
                Complete your online registration &amp; KYC verification in minutes.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link
                href={`/register-ambassador${forwardQuery()}`}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-950 hover:bg-slate-900 text-white font-black text-xs sm:text-sm shadow transition"
              >
                Apply Now (Online Form)
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/login?role=ambassador"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/80 hover:bg-white text-slate-950 font-bold text-xs sm:text-sm border border-slate-900/15 transition"
              >
                Ambassador Login
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

export default function AmbassadorProgramDetailsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <AmbassadorDetailsInner />
    </Suspense>
  );
}
