'use client';

import { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { State, City } from 'country-state-city';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { getStatesForTier, getCitiesForTierAndState } from '@/lib/cvpTierCities';
import { CheckCircle2, AlertCircle, MapPin, Upload, ArrowLeft, Sparkles, ShieldCheck } from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

const TIER_INFO = {
  tier_1: { label: 'Tier-1 – Metro Cities', deposit: '₹2,50,000', fee: '₹50,000', total: '₹3,00,000', team: '5–15 members', v: 500, s: 500, vs: 150, ss: 150 },
  tier_2: { label: 'Tier-2 – Major Cities', deposit: '₹1,00,000', fee: '₹25,000', total: '₹1,25,000', team: '5–10 members', v: 250, s: 250, vs: 90, ss: 90 },
  tier_3: { label: 'Tier-3 – Small Cities & Rural', deposit: '₹50,000', fee: '₹10,000', total: '₹60,000', team: '2–5 members', v: 100, s: 100, vs: 30, ss: 30 }
};

function CvpApplyFormInner() {
  const searchParams = useSearchParams();
  const initialTier = searchParams.get('tier');
  const qName = (searchParams.get('name') || '').trim();
  const qMobile = (searchParams.get('mobile') || '').trim();
  const qEmail = (searchParams.get('email') || '').trim();
  const qState = (searchParams.get('state') || '').trim();
  const qCity = (searchParams.get('city') || '').trim();
  const qEnquiryId = (searchParams.get('enquiryId') || '').trim();

  const indiaStates = useMemo(() => State.getStatesOfCountry('IN') || [], []);

  const resolveCityAndTierFromQuery = () => {
    const hasExplicitTier = ['tier_1', 'tier_2', 'tier_3'].includes(initialTier);
    const normStr = (v = '') => String(v).trim().toLowerCase();

    let resolvedTier = hasExplicitTier ? initialTier : 'tier_2';
    let resolvedState = qState;
    let resolvedCity = qCity;
    let isCustomTier3 = false;

    if (qState && qCity) {
      const t1Cities = getCitiesForTierAndState('tier_1', qState, []);
      const t2Cities = getCitiesForTierAndState('tier_2', qState, []);
      const t1Hit = t1Cities.find((c) => normStr(c) === normStr(qCity) || (qState === 'Delhi' && ['delhi', 'new delhi'].includes(normStr(qCity))));
      const t2Hit = t2Cities.find((c) => normStr(c) === normStr(qCity));

      if (!hasExplicitTier) {
        if (t1Hit) {
          resolvedTier = 'tier_1';
          resolvedCity = t1Hit;
        } else if (t2Hit) {
          resolvedTier = 'tier_2';
          resolvedCity = t2Hit;
        } else {
          const t3ValidStates = getStatesForTier('tier_3', indiaStates);
          if (t3ValidStates.some((s) => s.name === qState)) {
            resolvedTier = 'tier_3';
            const stObj = indiaStates.find((s) => s.name === qState);
            const rawC = stObj ? City.getCitiesOfState('IN', stObj.isoCode) : [];
            const t3Cities = getCitiesForTierAndState('tier_3', qState, rawC);
            const t3Hit = t3Cities.find((c) => normStr(c) === normStr(qCity));
            if (t3Hit) {
              resolvedCity = t3Hit;
            } else {
              resolvedCity = qCity;
              isCustomTier3 = true;
            }
          }
        }
      } else {
        const validStates = getStatesForTier(resolvedTier, indiaStates);
        if (validStates.some((s) => s.name === qState)) {
          const stObj = indiaStates.find((s) => s.name === qState);
          const rawC = stObj ? City.getCitiesOfState('IN', stObj.isoCode) : [];
          const list = getCitiesForTierAndState(resolvedTier, qState, rawC);
          const hit = list.find((c) => normStr(c) === normStr(qCity) || (resolvedTier === 'tier_1' && qState === 'Delhi' && ['delhi', 'new delhi'].includes(normStr(qCity))));
          if (hit) resolvedCity = hit;
          else if (resolvedTier === 'tier_3') isCustomTier3 = true;
          else resolvedCity = list[0] || '';
        } else {
          resolvedState = '';
          resolvedCity = '';
        }
      }
    }

    return { resolvedTier, resolvedState, resolvedCity, isCustomTier3 };
  };

  const initMatch = resolveCityAndTierFromQuery();
  const defaultTerritoryForTier = (tKey) => {
    if (tKey === 'tier_1') return { preferredState: 'Delhi', preferredCity: 'Delhi (NCT)' };
    if (tKey === 'tier_2') return { preferredState: 'Madhya Pradesh', preferredCity: 'Bhopal' };
    return { preferredState: 'Madhya Pradesh', preferredCity: '' };
  };
  const fallbackTer = defaultTerritoryForTier(initMatch.resolvedTier);
  const initialPreferredState = initMatch.resolvedState || fallbackTer.preferredState;
  const initialPreferredCity = initMatch.resolvedState ? initMatch.resolvedCity : fallbackTer.preferredCity;

  const [form, setForm] = useState({
    enquiryId: qEnquiryId,
    tier: initMatch.resolvedTier,
    applicantType: initMatch.resolvedTier === 'tier_1' ? 'Private Limited Company' : 'Individual',
    fullName: qName,
    organizationName: '',
    mobile: qMobile,
    whatsapp: qMobile,
    email: qEmail,
    address: '',
    state: qState || 'Madhya Pradesh',
    city: qCity || 'Bhopal',
    pincode: '',
    currentOccupation: '',
    experienceYears: '1-2 years',
    sectors: ['Sales & Marketing'],
    motivation: '',
    preferredState: initialPreferredState,
    preferredCity: initialPreferredCity,
    operatingAreas: '',
    estimatedVenues: '500-1,000',
    hasLocalContacts: true,
    investmentTimeline: 'Yes, within 15 days',
    investmentSource: 'Business funds',
    officeSpace: 'Owned',
    proposedTeamSize: '3-5 members',
    startTimeline: 'Immediately',
    declarationAccepted: false
  });

  const [customCityMode, setCustomCityMode] = useState(initMatch.isCustomTier3);
  const [customCityText, setCustomCityText] = useState(initMatch.isCustomTier3 ? qCity : '');
  const [files, setFiles] = useState({});
  const [territoryStatus, setTerritoryStatus] = useState(null);
  const [checkingTerritory, setCheckingTerritory] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedApp, setSubmittedApp] = useState(null);

  const applicantCities = useMemo(() => {
    const st = indiaStates.find((s) => s.name === form.state);
    return st ? City.getCitiesOfState('IN', st.isoCode) : [];
  }, [indiaStates, form.state]);

  const proposedStates = useMemo(
    () => getStatesForTier(form.tier, indiaStates),
    [form.tier, indiaStates]
  );

  const preferredCities = useMemo(() => {
    const st = indiaStates.find((s) => s.name === form.preferredState);
    const rawCities = st ? City.getCitiesOfState('IN', st.isoCode) : [];
    return getCitiesForTierAndState(form.tier, form.preferredState, rawCities);
  }, [form.tier, form.preferredState, indiaStates]);

  const handleTierChange = (nextTier) => {
    setCustomCityMode(false);
    setCustomCityText('');
    const validStates = getStatesForTier(nextTier, indiaStates);
    const def = defaultTerritoryForTier(nextTier);
    const nextState = validStates.some((s) => s.name === def.preferredState)
      ? def.preferredState
      : (validStates[0]?.name || '');
    const stObj = indiaStates.find((s) => s.name === nextState);
    const rawC = stObj ? City.getCitiesOfState('IN', stObj.isoCode) : [];
    const nextCities = getCitiesForTierAndState(nextTier, nextState, rawC);
    const nextCity = nextCities.includes(def.preferredCity) ? def.preferredCity : (nextCities[0] || '');
    setForm((p) => ({
      ...p,
      tier: nextTier,
      applicantType: nextTier === 'tier_1' && p.applicantType === 'Individual' ? 'Private Limited Company' : p.applicantType,
      preferredState: nextState,
      preferredCity: nextCity
    }));
  };

  useEffect(() => {
    if (!form.preferredCity) return;
    let active = true;
    const check = async () => {
      setCheckingTerritory(true);
      try {
        const res = await fetch(
          `${API_BASE}/cvp/check-territory?state=${encodeURIComponent(form.preferredState)}&city=${encodeURIComponent(form.preferredCity)}`
        );
        const data = await res.json();
        if (active && data.success) setTerritoryStatus(data);
      } catch {
        if (active) setTerritoryStatus(null);
      } finally {
        if (active) setCheckingTerritory(false);
      }
    };
    const t = setTimeout(check, 250);
    return () => { active = false; clearTimeout(t); };
  }, [form.preferredState, form.preferredCity]);

  const toggleSector = (sec) => {
    setForm((p) => ({
      ...p,
      sectors: p.sectors.includes(sec) ? p.sectors.filter((x) => x !== sec) : [...p.sectors, sec]
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.declarationAccepted) {
      setError('Please confirm the declaration checkboxes before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (k === 'sectors') fd.append(k, JSON.stringify(v));
        else fd.append(k, String(v));
      });
      Object.entries(files).forEach(([k, f]) => {
        if (f) fd.append(k, f);
      });

      const res = await fetch(`${API_BASE}/cvp/apply`, {
        method: 'POST',
        body: fd
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.message || 'Failed to submit application');
        return;
      }
      setSubmittedApp(data.application);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('Network error while submitting application. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const tierDetails = TIER_INFO[form.tier] || TIER_INFO.tier_2;

  if (submittedApp) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar />
        <main className="flex-1 max-w-2xl mx-auto w-full px-4 pt-28 pb-14 lg:pt-32">
          <div className="bg-white rounded-3xl border border-emerald-200 shadow-lg p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h1 className="text-2xl font-black text-slate-900">City Venue Partner Application Submitted!</h1>
            <p className="text-sm text-slate-600">
              Our Partnership Review Team will verify your KYC documents and contact you for territory evaluation &amp; LOI.
            </p>
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1.5">
              <p className="text-xs font-bold text-emerald-700 uppercase">Your Temporary Tracking ID</p>
              <p className="text-2xl font-black font-mono text-emerald-900">{submittedApp.applicationId}</p>
              <p className="text-xs text-emerald-700">
                Territory: {submittedApp.preferredCity}, {submittedApp.preferredState} • {TIER_INFO[submittedApp.tier]?.label}
              </p>
              <p className="text-[11px] text-emerald-800 pt-1">
                Use this Temporary ID to track your application status. After KYC verification &amp; final approval, your permanent CVP ID (<strong>RM-CVP-XXXXX</strong>) will be issued.
              </p>
            </div>
            <div className="flex justify-center gap-3 pt-2">
              <Link href="/city-partner" className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold">
                Track Application Status
              </Link>
              <Link href="/" className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold">
                Back to Home
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 pt-28 pb-12 lg:pt-32 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <Link href="/city-partner" className="text-xs font-bold text-rose-600 inline-flex items-center gap-1 hover:underline mb-2">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Programme Details
            </Link>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900">City Venue Partner Online Application</h1>
            <p className="text-xs sm:text-sm text-slate-600">Complete all 8 sections to apply for your city territory.</p>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Section 1 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-black text-slate-900 border-b border-slate-100 pb-2">Section 1 – Partnership Selection</h2>
            <p className="text-xs text-slate-500">Select the partnership level for which you wish to apply.</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {Object.entries(TIER_INFO).map(([k, info]) => (
                <label
                  key={k}
                  className={`p-4 rounded-2xl border cursor-pointer transition ${
                    form.tier === k ? 'border-2 border-rose-500 bg-rose-50/50' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                    <input type="radio" name="tier" checked={form.tier === k} onChange={() => handleTierChange(k)} />
                    {info.label}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Initial Amount: <strong className="text-slate-900">{info.total}</strong></p>
                </label>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-amber-50/60 border border-amber-200 rounded-xl p-4 text-xs">
              <div><span className="text-slate-500 block">Refundable Deposit</span><strong className="text-slate-900">{tierDetails.deposit}</strong></div>
              <div><span className="text-slate-500 block">Non-Refundable Fee</span><strong className="text-slate-900">{tierDetails.fee}</strong></div>
              <div><span className="text-slate-500 block">Minimum Field Team</span><strong className="text-slate-900">{tierDetails.team}</strong></div>
              <div><span className="text-slate-500 block">Monthly Business Targets</span><strong className="text-slate-900">{tierDetails.v} Venues / {tierDetails.s} Vendors • {tierDetails.vs}+{tierDetails.ss} Subs</strong></div>
            </div>
          </div>

          {/* Section 2 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h2 className="text-base font-black text-slate-900">Section 2 – Applicant Details</h2>
              <span className="text-[11px] font-semibold text-slate-500">Minimum 21 years of age for individual applicants</span>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-2">Applicant Type *</label>
              <div className="flex flex-wrap gap-2">
                {['Company / Firm / Organization', 'Individual', 'Proprietorship', 'Partnership Firm', 'Private Limited Company', 'LLP', 'Society / NGO / Trust'].map((tp) => {
                  const isIneligible = form.tier === 'tier_1' && tp === 'Individual';
                  const isSubjectToApproval = form.tier === 'tier_1' && (tp === 'Proprietorship' || tp === 'Society / NGO / Trust');
                  return (
                    <button
                      type="button"
                      key={tp}
                      disabled={isIneligible}
                      onClick={() => !isIneligible && setForm((p) => ({ ...p, applicantType: tp }))}
                      title={isIneligible ? 'Individual applicants are not eligible for Tier-1 Metro Partnership' : undefined}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                        isIneligible
                          ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed opacity-70'
                          : form.applicantType === tp
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {tp}
                      {isIneligible && <span className="ml-1.5 text-[10px] font-semibold no-underline inline-block">(Tier-1 Ineligible)</span>}
                      {isSubjectToApproval && <span className="ml-1.5 text-[10px] font-semibold opacity-80">(Subject to approval)</span>}
                    </button>
                  );
                })}
              </div>
              {form.tier === 'tier_1' && (
                <p className="text-[11px] text-amber-700 mt-2 font-medium">
                  Note: For Level 1 (A-Category Tier-1), Company / LLP / Partnership Firm are directly eligible; Individuals are not eligible (select Tier-2 or Tier-3 for individual applications).
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Applicant / Authorized Person Name *</label><input required className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Enter full name" /></div>
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Organization / Firm Name</label><input className={inputCls} value={form.organizationName} onChange={(e) => setForm({ ...form, organizationName: e.target.value })} placeholder="Organization name (if applicable)" /></div>
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Mobile Number *</label><input required className={inputCls} value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="10-digit mobile number" /></div>
              <div><label className="text-xs font-bold text-slate-700 block mb-1">WhatsApp Number</label><input className={inputCls} value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="WhatsApp number" /></div>
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Email Address *</label><input required type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email address" /></div>
              <div><label className="text-xs font-bold text-slate-700 block mb-1">PIN Code *</label><input required className={inputCls} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} placeholder="PIN Code" /></div>
            </div>
            <div><label className="text-xs font-bold text-slate-700 block mb-1">Complete Communication Address *</label><input required className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="House/Office No., Street, Locality, Area Name" /></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">State *</label>
                <select required className={inputCls} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value, city: '' })}>
                  <option value="">Select State</option>
                  {indiaStates.map((s) => <option key={s.isoCode} value={s.name}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">City *</label>
                <select required className={inputCls} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })}>
                  <option value="">Select City</option>
                  {applicantCities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                  {form.city && !applicantCities.some((c) => c.name === form.city) && (
                    <option value={form.city}>{form.city}</option>
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Section 3 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-black text-slate-900 border-b border-slate-100 pb-2">Section 3 – Business &amp; Professional Background</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Current Occupation / Business *</label><input required className={inputCls} value={form.currentOccupation} onChange={(e) => setForm({ ...form, currentOccupation: e.target.value })} placeholder="Current business or profession" /></div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Business / Management Experience *</label>
                <select className={inputCls} value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })}>
                  {['No experience', '1-2 years', '3-5 years', '5-10 years', 'More than 10 years'].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-2">Experience in Which Sectors?</label>
              <div className="flex flex-wrap gap-2">
                {['Real estate', 'Sales & Marketing', 'Hospitality', 'Event Management', 'Business Development'].map((sec) => (
                  <button
                    type="button"
                    key={sec}
                    onClick={() => toggleSector(sec)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                      form.sectors.includes(sec) ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {sec}
                  </button>
                ))}
              </div>
            </div>
            <div><label className="text-xs font-bold text-slate-700 block mb-1">Why do you want to become a RentalMeet City Venue Partner? *</label><textarea required rows={3} className={inputCls} value={form.motivation} onChange={(e) => setForm({ ...form, motivation: e.target.value })} placeholder="Describe your interest, local market knowledge and business plan." /></div>
          </div>

          {/* Section 4 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h2 className="text-base font-black text-slate-900">Section 4 – Proposed Territory</h2>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                {form.tier === 'tier_1'
                  ? 'Showing Tier-1 Metro Cities Only (8 Priority Hubs)'
                  : form.tier === 'tier_2'
                    ? 'Showing Tier-2 Cities Only (100 Markets)'
                    : 'Showing Tier-3 Remaining District Headquarters & Towns (34 States/UTs)'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Preferred State *</label>
                <select
                  required
                  className={inputCls}
                  value={form.preferredState}
                  onChange={(e) => {
                    const nextState = e.target.value;
                    setCustomCityMode(false);
                    setCustomCityText('');
                    const stObj = indiaStates.find((s) => s.name === nextState);
                    const rawC = stObj ? City.getCitiesOfState('IN', stObj.isoCode) : [];
                    const list = getCitiesForTierAndState(form.tier, nextState, rawC);
                    setForm({ ...form, preferredState: nextState, preferredCity: list[0] || '' });
                  }}
                >
                  <option value="">Select State</option>
                  {proposedStates.map((s) => <option key={s.isoCode} value={s.name}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Preferred City / District * ({form.tier === 'tier_1' ? 'Tier-1' : form.tier === 'tier_2' ? 'Tier-2' : 'Tier-3'})
                </label>
                <div className="flex gap-2 items-center">
                  <select
                    required={!customCityMode}
                    className={inputCls}
                    value={customCityMode ? '__OTHER__' : form.preferredCity}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__OTHER__') {
                        setCustomCityMode(true);
                        setForm({ ...form, preferredCity: customCityText });
                      } else {
                        setCustomCityMode(false);
                        setCustomCityText('');
                        setForm({ ...form, preferredCity: val });
                      }
                    }}
                  >
                    <option value="">Select {form.tier === 'tier_1' ? 'Tier-1 Metro' : form.tier === 'tier_2' ? 'Tier-2 City' : 'Tier-3 Town'}</option>
                    {preferredCities.map((cName) => <option key={cName} value={cName}>{cName}</option>)}
                    {form.tier === 'tier_3' && <option value="__OTHER__">+ Other Town / Rural Market</option>}
                  </select>
                  {territoryStatus && !checkingTerritory && form.preferredCity && (
                    <span className={`px-3 py-2 rounded-xl text-xs font-black whitespace-nowrap ${
                      territoryStatus.available ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                    }`}>
                      {territoryStatus.available ? 'Available ✓' : 'Occupied'}
                    </span>
                  )}
                </div>
                {customCityMode && form.tier === 'tier_3' && (
                  <input
                    required
                    className={`${inputCls} mt-2`}
                    value={customCityText}
                    onChange={(e) => {
                      setCustomCityText(e.target.value);
                      setForm({ ...form, preferredCity: e.target.value });
                    }}
                    placeholder="Enter Tier-3 Town / Tehsil / Rural District name *"
                  />
                )}
              </div>
            </div>
            {territoryStatus && !territoryStatus.available && (
              <p className="text-xs font-semibold text-rose-600">{territoryStatus.message}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Preferred Operating Areas / PINs</label><input className={inputCls} value={form.operatingAreas} onChange={(e) => setForm({ ...form, operatingAreas: e.target.value })} placeholder="e.g. 462001, 462011" /></div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Estimated Venues in Area</label>
                <select className={inputCls} value={form.estimatedVenues} onChange={(e) => setForm({ ...form, estimatedVenues: e.target.value })}>
                  {['Below 500', '500-1,000', '1,000-2,500', '2,500-5,000', 'More than 5,000'].map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Local Venue Owner Contacts?</label>
                <select className={inputCls} value={form.hasLocalContacts ? 'yes' : 'no'} onChange={(e) => setForm({ ...form, hasLocalContacts: e.target.value === 'yes' })}>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 5 & 6 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-black text-slate-900 border-b border-slate-100 pb-2">Section 5 &amp; 6 – Financial &amp; Operational Capacity</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Initial Amount Readiness *</label>
                <select className={inputCls} value={form.investmentTimeline} onChange={(e) => setForm({ ...form, investmentTimeline: e.target.value })}>
                  {['Yes, immediately', 'Yes, within 15 days', 'Yes, within 30 days', 'Need discussion'].map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Source of Investment *</label>
                <select className={inputCls} value={form.investmentSource} onChange={(e) => setForm({ ...form, investmentSource: e.target.value })}>
                  {['Self-funded', 'Business funds', 'Partner / Investor', 'Bank finance'].map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Office / Commercial Space</label>
                <select className={inputCls} value={form.officeSpace} onChange={(e) => setForm({ ...form, officeSpace: e.target.value })}>
                  {['Owned', 'Rented', 'No'].map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Proposed Field Team Size *</label>
                <select className={inputCls} value={form.proposedTeamSize} onChange={(e) => setForm({ ...form, proposedTeamSize: e.target.value })}>
                  {['1-2 members', '3-5 members', '6-10 members', '11-15 members', 'Will recruit after approval'].map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Start Operations Timeline</label>
                <select className={inputCls} value={form.startTimeline} onChange={(e) => setForm({ ...form, startTimeline: e.target.value })}>
                  {['Immediately', 'Within 15 days', 'Within 30 days', 'Within 45 days'].map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Section 7 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-black text-slate-900 border-b border-slate-100 pb-2">Section 7 – Documents Required (PDF / JPG / PNG)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {[
                ['applicantPhoto', 'Applicant Photograph'],
                ['panCard', 'PAN Card of Applicant / Organization'],
                ['identityProof', 'Aadhaar / Identity Proof'],
                ['businessRegistration', 'Business Registration Certificate (if applicable)'],
                ['gstCertificate', 'GST Registration Certificate (if applicable)'],
                ['addressProof', 'Address Proof of Applicant / Office'],
                ['companyProfile', 'Brief Company Profile or Individual Resume'],
                ['officePhoto', 'Office Photograph (if available)']
              ].map(([key, label]) => (
                <div key={key} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-800">{label}</p>
                    <p className="text-[11px] text-slate-500">{files[key] ? files[key].name : 'Optional / PDF, JPG, PNG'}</p>
                  </div>
                  <label className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-700 cursor-pointer hover:bg-slate-100 shrink-0 inline-flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" /> Upload
                    <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setFiles((p) => ({ ...p, [key]: e.target.files?.[0] || null }))} />
                  </label>
                </div>
              ))}
            </div>
          </div>

          {/* Section 8 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-black text-slate-900 border-b border-slate-100 pb-2">Section 8 – Declaration &amp; Submission</h2>
            <div className="space-y-2 text-xs text-slate-600">
              <p>• I confirm that the information provided in this application is true and correct to the best of my knowledge.</p>
              <p>• I understand that submission of this application does not guarantee appointment as a City Venue Partner. Appointment is subject to verification, approval and execution of the formal agreement.</p>
              <p>• I agree to comply with RentalMeet&apos;s partnership policies, commercial terms, brand guidelines and final agreement.</p>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
              <input type="checkbox" checked={form.declarationAccepted} onChange={(e) => setForm({ ...form, declarationAccepted: e.target.checked })} />
              I confirm and accept all terms of the declaration above. *
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-sm shadow-md transition disabled:opacity-50"
            >
              {submitting ? 'Submitting Application...' : 'Submit City Partner Application'}
            </button>
          </div>
        </form>
      </main>
      <Footer />
    </div>
  );
}

export default function CvpApplyPage() {
  return (
    <Suspense fallback={null}>
      <CvpApplyFormInner />
    </Suspense>
  );
}
