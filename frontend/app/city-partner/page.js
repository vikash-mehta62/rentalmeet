'use client';

import { useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import {
  Building2, Users, TrendingUp, ShieldCheck, CheckCircle2, ArrowRight,
  Search, Sparkles, LogIn, Lock, Layers, Award, FileText, Briefcase,
  MapPin, Phone, Mail, Megaphone, LayoutDashboard
} from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

const TIER_CARDS = [
  {
    key: 'tier_1',
    badge: 'Level 1 • Category A',
    title: 'Metro City Venue Partner (Tier-1)',
    potential: '5,000+ Estimated Venues',
    markets: '8 Priority Metro Hubs: Delhi (NCT), Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune & Ahmedabad',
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
    potential: '2,500+ Estimated Venues',
    markets: '100 Developing Urban Cities & Capitals: Bhopal, Indore, Jaipur, Lucknow, Kochi, Surat, Nagpur & more',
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
    title: 'Town City Venue Partner (Tier-3)',
    potential: '750+ Estimated Venues',
    markets: 'Remaining District Headquarters, Municipalities, Smaller Towns & Rural Markets across 34 States/UTs',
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
  { icon: Lock, title: 'Exclusive City Territory', desc: 'One authorised partner holds officially allocated territory rights per approved city or district.' },
  { icon: Users, title: 'Field Team & Ambassadors', desc: 'Recruit & manage local acquisition executives with isolated member-level tracking.' },
  { icon: TrendingUp, title: 'Dual Revenue Share', desc: 'Earn 30% on Booking Platform Fees plus 20% on every Paid Subscription.' },
  { icon: ShieldCheck, title: 'Refundable Security Deposit', desc: 'Franchise security deposit remains refundable under the executed partner agreement.' }
];

const BUSINESS_MODEL_DUTIES = [
  'Identifying and acquiring venues across categories',
  'Acquiring event-related service vendors',
  'Recruiting and managing local field executives',
  'Appointing and coordinating Venue Ambassadors',
  'Ensuring quality & completeness of venue listings',
  'Converting free listings into paid subscriptions',
  'Promoting RentalMeet among local businesses',
  'Supporting venue owners & service vendors',
  'Generating eligible bookings through the platform',
  'Achieving prescribed monthly business targets'
];

const ALLOCATION_POLICY = [
  'Each partner will receive an officially defined territory recorded in RentalMeet’s central territory register.',
  'Territory allocation depends on market potential, actual venue availability, business activity, and partner capability.',
  'Overlapping territories require prior written approval from RentalMeet.',
  'Exclusivity remains conditional upon monthly target performance and agreement compliance.'
];

const ELIGIBILITY_ROWS = [
  { type: 'Company', t1: 'Eligible', t2: 'Eligible', t3: 'Eligible' },
  { type: 'Partnership Firm', t1: 'Eligible', t2: 'Eligible', t3: 'Eligible' },
  { type: 'LLP', t1: 'Eligible', t2: 'Eligible', t3: 'Eligible' },
  { type: 'Proprietorship', t1: 'Subject to approval', t2: 'Eligible', t3: 'Eligible' },
  { type: 'Individual (21+ yrs)', t1: 'Not eligible', t2: 'Eligible', t3: 'Eligible' },
  { type: 'NGO / Other Organisation', t1: 'Subject to approval', t2: 'Eligible', t3: 'Eligible' }
];

const TEAM_STRUCTURE_ROWS = [
  { role: 'City Venue Partner / Principal', t1: '1', t2: '1', t3: '1' },
  { role: 'Venue Acquisition Executives', t1: '2–6', t2: '2–4', t3: '1–2' },
  { role: 'Vendor Acquisition Executives', t1: '2–6', t2: '2–4', t3: '0–2' },
  { role: 'Team Coordinator / Operations', t1: '0–2', t2: '0–1', t3: 'Optional' },
  { role: 'Total Field Team', t1: '5–15', t2: '5–10', t3: '2–5' }
];

const PARTNER_RESPONSIBILITIES = [
  { code: 'A', title: 'Business Development', items: ['Develop local RentalMeet network', 'Meet prospective venue & service owners', 'Conduct business presentations', 'Generate registrations & subscriptions'] },
  { code: 'B', title: 'Venue Acquisition', items: ['Onboard hotels, banquets, gardens & halls', 'Explain platform & subscription benefits', 'Ensure profile completeness & accuracy', 'Maintain listing quality standards'] },
  { code: 'C', title: 'Vendor Acquisition', items: ['Onboard caterers, photographers & decorators', 'Pitch service vendor subscription plans', 'Assist with profile activation', 'Support promotional growth'] },
  { code: 'D', title: 'Team Management', items: ['Recruit field executives & Ambassadors', 'Allocate daily city zones & tasks', 'Monitor acquisition & subscription KPIs', 'Run regular team reviews'] },
  { code: 'E', title: 'Local Marketing', items: ['Direct visits to hotels & banquet owners', 'Organise local owner awareness meets', 'Corporate & association outreach', 'Approved local digital & WhatsApp promos'] },
  { code: 'F', title: 'Reporting', items: ['Submit daily & monthly performance reports', 'Monitor listing verification quality', 'Track subscription renewals & payments', 'Track bookings & revenue settlements'] }
];

const RENTALMEET_SUPPORT = [
  ['Brand Authorisation', 'Permission to use approved RentalMeet branding'],
  ['Partner Identification', 'Unique City Venue Partner ID (RM-CVP)'],
  ['Digital Platform', 'Dedicated CVP portal, CRM tools & tracking dashboards'],
  ['Training & Guidance', 'Business model, onboarding & sales training'],
  ['Marketing Creatives', 'Approved digital brochures, videos & social assets'],
  ['Operational & Reports', 'City performance, product updates & query support']
];

const DASHBOARD_MODULES = [
  ['Dashboard Overview', 'Acquisitions, subscriptions, bookings & earnings'],
  ['Venue Management', 'City venue listings & verification status'],
  ['Vendor Management', 'Service vendor records & verification'],
  ['Team Management', 'Field executives & isolated member tracking'],
  ['Lead Management', 'Venue owner & vendor onboarding enquiries'],
  ['Subscription Management', 'Free & paid plan conversion tracking'],
  ['Booking Management', 'Live booking records & settlement status'],
  ['Earnings Dashboard', '30% platform fee & 20% subscription shares'],
  ['Target Management', 'Monthly targets & live progress tracker'],
  ['Reports & Support', 'City performance reports & partner assistance']
];

const VENUE_CATEGORIES = [
  ['Meeting Rooms', 'Corporate Meeting Room, Board Room, Interview Room, Client Space'],
  ['Conference Halls', 'Corporate Conference Hall, Seminar Hall, Convention Centre, Summit Venue'],
  ['Auditoriums', 'College, School, Corporate, Cultural & Performance Auditoriums'],
  ['Banquet Halls', 'Wedding Banquet, Birthday Hall, Reception, Engagement & Community Hall'],
  ['Farmhouses', 'Private Farmhouse, Pool Farmhouse, Weekend & Celebration Farmhouses'],
  ['Hotels', 'Business, Boutique, Luxury, Budget & Resort Hotels with Conference/Banquet'],
  ['Restaurants', 'Family, Rooftop, Private Dining & Theme Celebration Restaurants'],
  ['Co-working Spaces', 'Shared Office, Private Cabin, Hot Desk, Business Centre'],
  ['Guest Houses', 'Corporate, Government, Private Guest Houses & Service Apartments'],
  ['Training Centres', 'Skill Development, Computer Training, Coaching & Seminar Classrooms'],
  ['Wedding Venues', 'Marriage Garden, Wedding Lawn, Destination & Open-Air Reception Venues'],
  ['Turf & Clubs', 'Sports Grounds, Stadiums, Indoor Kids Play Zone, Gaming & Adventure Parks']
];

const VENDOR_CATEGORIES = [
  ['Catering', 'Veg, non-veg, snacks & buffet services'],
  ['Makeup & Beauty', 'Bridal makeup, party makeup & grooming'],
  ['Photography', 'Wedding, corporate & event photography'],
  ['Entertainment', 'DJs, singers, performers & live artists'],
  ['Security & Bouncer', 'Event security personnel & crowd management'],
  ['Decor & Floral', 'Stage decoration, flowers & event themes'],
  ['Celebrity', 'Celebrity & influencer event appearances'],
  ['Logistic & Support', 'Event equipment, transport & setup support']
];

const PROCESS_STEPS = [
  { title: 'Application Submission', desc: 'Submit online form with preferred city, tier & experience (generates RM-CVP ID).' },
  { title: 'Document Verification', desc: 'RentalMeet verifies identity, address, business registration & financial capacity.' },
  { title: 'Business Evaluation', desc: 'Assessment of local market knowledge, venue potential & field team capability.' },
  { title: 'Interview & Selection', desc: 'Discussion on investment, commercial terms, targets & territory allocation.' },
  { title: 'Agreement Execution', desc: 'Issuance of Letter of Intent (LOI) & execution of the CVP Partnership Agreement.' },
  { title: 'Fee & Deposit Payment', desc: 'Payment of refundable franchise deposit & one-time non-refundable partner fee.' },
  { title: 'Training & Activation', desc: 'Partner training, unique Partner ID, territory lock & live CVP dashboard access.' },
  { title: 'Team Formation', desc: 'Recruit prescribed Venue & Vendor Acquisition Executives for your territory.' },
  { title: 'Business Commencement', desc: 'Start venue/vendor onboarding, paid subscriptions & local marketing campaigns.' },
  { title: 'Performance Monitoring', desc: 'Monthly target tracking & 30% booking + 20% subscription share settlements.' }
];

const DOC_REQUIREMENTS = [
  {
    title: 'Companies & Organisations',
    items: ['Certificate of Incorporation / Registration', 'Company PAN Card & GST Registration (if applicable)', 'Authorised Signatory Details & Board Resolution', 'Office Address Proof & Bank Account Details', 'Financial capability documents as requested']
  },
  {
    title: 'Partnership Firms & LLPs',
    items: ['Partnership Deed or LLP Agreement', 'Firm / LLP PAN Card & Registration Certificate', 'GST Registration (where applicable)', 'Authorised Partner Details & KYC', 'Address Proof & Bank Account Details']
  },
  {
    title: 'Individual Applicants',
    items: ['PAN Card & Passport-Size Photograph', 'Aadhaar / Accepted Identity & Address Proof', 'Bank Account Details', 'Brief Business Experience / Resume', 'Other KYC documents required by RentalMeet']
  }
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
        {/* Hero Section */}
        <section className="relative isolate overflow-hidden pt-28 pb-16 lg:pt-36 lg:pb-24 bg-slate-950 text-white">
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(125deg,#0f172a_0%,#1e1b18_55%,#2b1d08_100%)]" />
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_80%_20%,rgba(245,158,11,0.22),transparent_45%)]" />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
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

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/city-partner/apply"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 transition"
                >
                  Apply Now (Online Form)
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <a
                  href="#details"
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-sm transition"
                >
                  Get Details
                </a>
                <Link
                  href="/login?role=city_partner"
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-amber-300/40 font-bold text-sm backdrop-blur-sm transition"
                >
                  <LogIn className="w-4 h-4 text-amber-300" />
                  Partner Login
                </Link>
              </div>

              <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-300 font-semibold">
                {['Company / Firm / Any Organization', 'Entrepreneurs', 'Business Professionals', 'Marketing Agencies', 'Hospitality Professionals', 'Freelancers'].map((tag) => (
                  <span key={tag} className="px-3 py-1 rounded-full bg-white/10 border border-white/15">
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
                    <h2 className="text-base font-black text-white">Partner Revenue-Sharing Model</h2>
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
                      ₹20,000 booking (₹2,000 fee) → <strong className="text-sky-300">₹600 Partner</strong>
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-900/70 border border-amber-400/25">
                    <p className="text-xs font-bold text-amber-300">Paid Subscription Share</p>
                    <p className="text-3xl font-black text-white mt-1">20%</p>
                    <p className="text-[11px] text-slate-300 mt-1.5 leading-snug">
                      ₹1,000 subscription → <strong className="text-amber-300">₹200 Partner</strong>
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

        {/* Introduction & Business Model */}
        <section id="details" className="max-w-7xl mx-auto pt-14 pb-6 px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-4">
              <span className="inline-block text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                Programme Introduction
              </span>
              <h2 className="text-2xl font-black text-slate-900 dark:text-white">
                Build Your City Business with India&apos;s Smart Venue Booking Platform
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                RentalMeet connects customers searching for meeting rooms, conference halls, banquet halls, farmhouses, hotels, and event spaces with verified venue owners and event service vendors across India.
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Under the City Venue Partner (CVP) Programme, authorised city partners receive an assigned territory, business development rights, digital CRM &amp; tracking dashboards, training, promotional support, and dual performance-based revenue sharing.
              </p>
            </div>

            <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-4">
              <span className="inline-block text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300">
                City Venue Partner Business Model
              </span>
              <h3 className="text-xl font-black text-slate-900 dark:text-white">What a City Venue Partner Manages</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                {BUSINESS_MODEL_DUTIES.map((duty) => (
                  <div key={duty} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{duty}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Three-Level Partnership Tiers + Geographical Policy */}
        <section className="max-w-7xl mx-auto py-10 px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
              <Layers className="w-3.5 h-3.5" /> Territory Investment, Potential &amp; Targets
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block text-[11px] font-black uppercase px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                      {t.badge}
                    </span>
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">{t.potential}</span>
                  </div>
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
                      {t.targets.venues} Verified Venues + {t.targets.vendors} Vendors / Mo ({t.targets.venues + t.targets.vendors} Total)
                    </p>
                    <p className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      {t.targets.vSubs} Venue Subs + {t.targets.sSubs} Vendor Subs / Mo ({t.targets.vSubs + t.targets.sSubs} Total)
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

          {/* Investment Explanation & Allocation Policy */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-2">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">A. Refundable Franchise Fee</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Collected as a refundable security deposit covering contractual obligations, brand protection, settlement of dues, return of company assets (if any), and refund upon termination per agreement terms.
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-2">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">B. One-Time Partner Activation Fee</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Non-refundable fee covering partner registration &amp; KYC, initial training &amp; orientation, territory activation, Partner ID, digital CRM setup, branding starter kits, and launch support.
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-2">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Geographical Allocation Policy</h3>
              <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 list-disc pl-4">
                {ALLOCATION_POLICY.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Eligibility & Field Team Structure */}
        <section className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-amber-500" />
              <h2 className="text-lg font-black text-slate-900 dark:text-white">Partner Eligibility Matrix</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-bold">Entity Type</th>
                    <th className="py-2 px-2 font-bold">Tier-1 (A)</th>
                    <th className="py-2 px-2 font-bold">Tier-2 (B)</th>
                    <th className="py-2 pl-2 font-bold">Tier-3 (C)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ELIGIBILITY_ROWS.map((row) => (
                    <tr key={row.type}>
                      <td className="py-2.5 pr-3 font-bold text-slate-800 dark:text-slate-200">{row.type}</td>
                      <td className={`py-2.5 px-2 font-semibold ${row.t1 === 'Not eligible' ? 'text-rose-600' : row.t1 === 'Eligible' ? 'text-emerald-600' : 'text-amber-600'}`}>{row.t1}</td>
                      <td className="py-2.5 px-2 font-semibold text-emerald-600">{row.t2}</td>
                      <td className="py-2.5 pl-2 font-semibold text-emerald-600">{row.t3}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              General conditions: Minimum 21 years of age (individual), sound business background, local market knowledge, capacity for prescribed investment &amp; field team, and digital management skills.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-sky-500" />
              <h2 className="text-lg font-black text-slate-900 dark:text-white">Minimum Field Team Requirement</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-bold">Position</th>
                    <th className="py-2 px-2 font-bold">Tier-1 (A)</th>
                    <th className="py-2 px-2 font-bold">Tier-2 (B)</th>
                    <th className="py-2 pl-2 font-bold">Tier-3 (C)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {TEAM_STRUCTURE_ROWS.map((row, idx) => (
                    <tr key={row.role} className={idx === TEAM_STRUCTURE_ROWS.length - 1 ? 'font-black bg-slate-50 dark:bg-slate-800/50' : ''}>
                      <td className="py-2.5 pr-3 text-slate-800 dark:text-slate-200">{row.role}</td>
                      <td className="py-2.5 px-2">{row.t1}</td>
                      <td className="py-2.5 px-2">{row.t2}</td>
                      <td className="py-2.5 pl-2">{row.t3}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Partner Responsibilities (A-F) */}
        <section className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6">
          <div>
            <h2 className="text-2xl font-black text-slate-900 dark:text-white">Responsibilities of City Venue Partner</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">Operating locally under approved RentalMeet brand &amp; business guidelines</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PARTNER_RESPONSIBILITIES.map((grp) => (
              <div key={grp.code} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 font-black text-xs flex items-center justify-center">
                    {grp.code}
                  </span>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">{grp.title}</h3>
                </div>
                <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 list-disc pl-4">
                  {grp.items.map((it) => <li key={it}>{it}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* RentalMeet Support & Dashboard Modules */}
        <section className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-rose-500" />
              <h2 className="text-lg font-black text-slate-900 dark:text-white">RentalMeet Support &amp; Marketing</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {RENTALMEET_SUPPORT.map(([title, desc]) => (
                <div key={title} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <p className="font-bold text-slate-900 dark:text-white">{title}</p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">{desc}</p>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              All public advertisements must use approved RentalMeet branding and must not contain unapproved claims about guaranteed income or bookings.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <LayoutDashboard className="w-5 h-5 text-emerald-500" />
              <h2 className="text-lg font-black text-slate-900 dark:text-white">Dedicated CVP CRM Dashboard Modules</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {DASHBOARD_MODULES.map(([title, desc]) => (
                <div key={title} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <p className="font-bold text-slate-900 dark:text-white">{title}</p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Venue & Service Vendor Categories Covered */}
        <section className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-6">
            <div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">12 Venue Categories Covered</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4 text-xs">
                {VENUE_CATEGORIES.map(([cat, ex]) => (
                  <div key={cat} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                    <p className="font-bold text-slate-900 dark:text-white">{cat}</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">{ex}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h2 className="text-xl font-black text-slate-900 dark:text-white">8 Service Vendor Categories Covered</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 text-xs">
                {VENDOR_CATEGORIES.map(([cat, ex]) => (
                  <div key={cat} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                    <p className="font-bold text-slate-900 dark:text-white">{cat}</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">{ex}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Required Documents */}
        <section className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
          <div className="mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-amber-500" />
            <h2 className="text-2xl font-black text-slate-900 dark:text-white">Required KYC &amp; Registration Documents</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {DOC_REQUIREMENTS.map((docGrp) => (
              <div key={docGrp.title} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
                <h3 className="text-sm font-black text-slate-900 dark:text-white">{docGrp.title}</h3>
                <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 list-disc pl-4">
                  {docGrp.items.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Appointment Steps (10 Steps) */}
        <section className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-14 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto space-y-10">
            <div className="text-center">
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                City Venue Partner 10-Step Appointment Process
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                From online RM-CVP application submission to territory launch &amp; monthly settlements
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {PROCESS_STEPS.map((step, i) => (
                <div
                  key={step.title}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <p className="text-xs font-black text-slate-900 dark:text-white">{step.title}</p>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">{step.desc}</p>
                </div>
              ))}
            </div>

            {/* Official Contact Strip */}
            <div className="rounded-3xl bg-slate-950 text-white p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-8 space-y-3">
                <h3 className="text-lg font-black text-amber-300">RentalMeet Official Partnership Desk</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
                  <p className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span><strong className="text-white">Corporate Office:</strong> CV-8, 403 Supertech Capetown, Sector-74, Noida – 201304</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span><strong className="text-white">Regional Office:</strong> G-137, Gautam Nagar, Near Chetak Bridge, Bhopal, MP – 462023</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>+91 98930 72872, +91 94257 96767</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>rentalmeet@gmail.com, support@rentalmeet.com</span>
                  </p>
                </div>
              </div>
              <div className="lg:col-span-4 flex lg:justify-end">
                <Link
                  href="/city-partner/apply"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm shadow-lg transition"
                >
                  Apply Now <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
