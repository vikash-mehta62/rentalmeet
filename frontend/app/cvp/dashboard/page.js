'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import {
  Building2, Users, Calendar, IndianRupee, TrendingUp, Target,
  Briefcase, CheckCircle2, Clock, MapPin, PlusCircle, ArrowRight
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

function ProgressRing({ label, pct, current, target, stroke }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const dash = c - (c * Math.min(100, Math.max(0, pct))) / 100;
  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative w-20 h-20">
        <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
          <circle cx="40" cy="40" r={r} fill="none" stroke="#f1f5f9" strokeWidth="7" />
          <circle cx="40" cy="40" r={r} fill="none" stroke={stroke} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={dash} />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-sm font-black text-slate-900">
          {pct}%
        </div>
      </div>
      <p className="text-xs font-bold text-slate-800 mt-1">{label}</p>
      <p className="text-[11px] text-slate-500">({current} / {target})</p>
    </div>
  );
}

export default function CvpDashboardPage() {
  const { token, user } = useAuthStore();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    fetch(`${API}/cvp/dashboard`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { if (d.success) setData(d); })
      .finally(() => setLoading(false));
  }, [token]);

  const isExecutive = user?.role === 'cvp_executive' || data?.isPrincipal === false;
  const k = data?.kpis || {};
  const t = data?.targetProgress || {};
  const e = data?.earningsSummary || {};
  const recentVenues = data?.recentVenues || [];
  const recentVendors = data?.recentVendors || [];
  const roleLabel = (user?.cvpTeamRole || 'Venue Executive').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <CvpLayout partnerInfo={data?.partner}>
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 rounded-2xl bg-slate-200" />)}
        </div>
      ) : isExecutive ? (
        /* ── EXECUTIVE DASHBOARD (Ambassador-Style: Own Venues, Vendors & Nearby Map only; No Payouts/Challenges) ── */
        <div className="space-y-6">
          {/* Top Overview Strip */}
          <div className="bg-white p-5 sm:p-6 rounded-3xl border border-gray-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-xs font-black tracking-wider uppercase">
                  {roleLabel}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-700 text-xs font-bold inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-primary-500" />
                  {data?.partner?.city || user?.city || 'Assigned Territory'}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-gray-900">
                Welcome, {user?.name || 'Executive'}!
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Track venues and vendors onboarded by you, check verification status, and discover unlisted venues nearby.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/cvp/map"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs transition-colors"
              >
                <MapPin className="w-4 h-4 text-primary-600" /> Nearby Map
              </Link>
              <Link
                href="/cvp/venues/add"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-bold text-xs shadow-sm transition-colors"
              >
                <PlusCircle className="w-4 h-4" /> List Venue
              </Link>
              <Link
                href="/cvp/vendors/add"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-colors"
              >
                <PlusCircle className="w-4 h-4" /> Add Vendor
              </Link>
            </div>
          </div>

          {/* 4 KPI Cards — Own Venues & Vendors Only */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl p-5 bg-white border border-gray-200 shadow-2xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-primary-600 flex items-center justify-center shrink-0">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-gray-500">My Listed Venues</p>
                <p className="text-2xl font-black text-gray-900">{k.totalVenues ?? 0}</p>
                <p className="text-[11px] text-gray-500">{k.verifiedVenues ?? 0} verified • {k.pendingVenues ?? 0} pending</p>
              </div>
            </div>

            <div className="rounded-2xl p-5 bg-white border border-gray-200 shadow-2xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-gray-500">Verified Listings</p>
                <p className="text-2xl font-black text-gray-900">{(k.verifiedVenues ?? 0) + (k.verifiedVendors ?? 0)}</p>
                <p className="text-[11px] text-emerald-700 font-semibold">Live on RentalMeet</p>
              </div>
            </div>

            <div className="rounded-2xl p-5 bg-white border border-gray-200 shadow-2xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-purple-50 border border-purple-200 text-purple-600 flex items-center justify-center shrink-0">
                <Briefcase className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-gray-500">My Listed Vendors</p>
                <p className="text-2xl font-black text-gray-900">{k.totalVendors ?? 0}</p>
                <p className="text-[11px] text-gray-500">{k.verifiedVendors ?? 0} verified • {k.pendingVendors ?? 0} pending</p>
              </div>
            </div>

            <div className="rounded-2xl p-5 bg-white border border-gray-200 shadow-2xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center shrink-0">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-gray-500">Pending Review</p>
                <p className="text-2xl font-black text-gray-900">{(k.pendingVenues ?? 0) + (k.pendingVendors ?? 0)}</p>
                <p className="text-[11px] text-gray-500">Awaiting Admin verification</p>
              </div>
            </div>
          </div>

          {/* My Listed Venues & My Listed Vendors */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Recent Venues by This Executive */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-gray-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-primary-600" /> My Recent Venues
                </h3>
                <Link href="/cvp/venues" className="text-xs font-bold text-primary-600 hover:underline inline-flex items-center gap-1">
                  View All <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              {recentVenues.length === 0 ? (
                <div className="py-10 text-center text-xs text-gray-400">
                  No venues listed by you yet. Click &quot;List Venue&quot; or open Nearby Map to pitch venues.
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {recentVenues.map((v) => {
                    const isVerified = v.status === 'approved' || v.isVerified;
                    return (
                      <div key={v._id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 truncate">{v.businessName}</p>
                          <p className="text-[11px] text-gray-500">
                            {(Array.isArray(v.venueType) ? v.venueType[0] : v.venueType) || 'Venue'} • {v.location?.city || '—'}
                          </p>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                          isVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {v.status || (isVerified ? 'approved' : 'pending')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent Vendors by This Executive */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-gray-900 flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-primary-600" /> My Recent Vendors
                </h3>
                <Link href="/cvp/vendors" className="text-xs font-bold text-primary-600 hover:underline inline-flex items-center gap-1">
                  View All <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              {recentVendors.length === 0 ? (
                <div className="py-10 text-center text-xs text-gray-400">
                  No vendors listed by you yet. Go to Vendor Management to onboard service vendors.
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {recentVendors.map((s) => {
                    const isVerified = s.status === 'approved' || s.isVerified;
                    return (
                      <div key={s._id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 truncate">{s.title}</p>
                          <p className="text-[11px] text-gray-500">
                            {s.category || 'Vendor'} • {s.city || '—'}
                          </p>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                          isVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {s.status || (isVerified ? 'approved' : 'pending')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Nearby Field Map Promo Banner */}
          <div className="bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-primary-500 text-white flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-gray-900">Find Unlisted Commercial Venues Near You</h3>
                <p className="text-xs text-gray-600 mt-0.5">
                  Use the Nearby Radar Map around your live GPS location to spot venues not yet on RentalMeet and onboard them directly.
                </p>
              </div>
            </div>
            <Link
              href="/cvp/map"
              className="px-4 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
            >
              Open Nearby Map <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      ) : (
        /* ── CVP PRINCIPAL DASHBOARD (RentalMeet Brand Theme) ── */
        <div className="space-y-6">
          {/* Top 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl p-5 bg-amber-50/80 border border-amber-200 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary-500 text-white flex items-center justify-center shrink-0"><Building2 className="w-6 h-6" /></div>
              <div>
                <p className="text-xs font-bold text-gray-600">Total Venues</p>
                <p className="text-2xl font-black text-gray-900">{k.totalVenues ?? 0}</p>
                <p className="text-[11px] text-gray-500">Target: {t.venues?.target ?? 250} / Month</p>
              </div>
            </div>
            <div className="rounded-2xl p-5 bg-purple-50/80 border border-purple-200 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center shrink-0"><Users className="w-6 h-6" /></div>
              <div>
                <p className="text-xs font-bold text-gray-600">Total Vendors</p>
                <p className="text-2xl font-black text-gray-900">{k.totalVendors ?? 0}</p>
                <p className="text-[11px] text-gray-500">Target: {t.vendors?.target ?? 250} / Month</p>
              </div>
            </div>
            <div className="rounded-2xl p-5 bg-emerald-50/80 border border-emerald-200 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><Calendar className="w-6 h-6" /></div>
              <div>
                <p className="text-xs font-bold text-gray-600">Total Bookings</p>
                <p className="text-2xl font-black text-gray-900">{k.totalBookings ?? 0}</p>
                <p className="text-[11px] text-gray-500">This Month: {k.monthlyBookings ?? 0}</p>
              </div>
            </div>
            <div className="rounded-2xl p-5 bg-orange-50/80 border border-orange-200 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-900 text-primary-400 flex items-center justify-center shrink-0"><IndianRupee className="w-6 h-6" /></div>
              <div>
                <p className="text-xs font-bold text-gray-600">Partner Earnings</p>
                <p className="text-2xl font-black text-gray-900">₹{(k.monthlyEarnings ?? 0).toLocaleString('en-IN')}</p>
                <p className="text-[11px] text-gray-500">Total: ₹{(k.totalEarnings ?? 0).toLocaleString('en-IN')}</p>
              </div>
            </div>
          </div>

          {/* Performance Trend + Monthly Target Progress */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-200 p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-gray-900 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-primary-600" /> Performance Overview (6 Months)</h2>
              </div>
              <div className="grid grid-cols-6 gap-2 items-end h-44 pt-4">
                {(data?.performanceSeries || []).map((m) => {
                  const maxVal = Math.max(1, ...(data?.performanceSeries || []).map((x) => Math.max(x.venues, x.vendors, x.bookings)));
                  return (
                    <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <div className="flex items-end gap-1 h-28 w-full justify-center">
                        <div className="w-2.5 bg-primary-500 rounded-t" style={{ height: `${Math.max(6, (m.venues / maxVal) * 100)}%` }} title={`Venues: ${m.venues}`} />
                        <div className="w-2.5 bg-purple-500 rounded-t" style={{ height: `${Math.max(6, (m.vendors / maxVal) * 100)}%` }} title={`Vendors: ${m.vendors}`} />
                        <div className="w-2.5 bg-emerald-500 rounded-t" style={{ height: `${Math.max(6, (m.bookings / maxVal) * 100)}%` }} title={`Bookings: ${m.bookings}`} />
                      </div>
                      <span className="text-[11px] font-bold text-gray-500">{m.month}</span>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-center gap-4 text-[11px] font-bold text-gray-600">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-primary-500" /> Venues</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-purple-500" /> Vendors</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Bookings</span>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-200 p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-gray-900 flex items-center gap-2"><Target className="w-4 h-4 text-primary-600" /> Monthly Target Progress</h2>
                <Link href="/cvp/targets" className="text-xs font-bold text-primary-600 hover:underline">View All →</Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-4 pt-1">
                <ProgressRing label="Venues" pct={t.venues?.pct || 0} current={t.venues?.current || 0} target={t.venues?.target || 250} stroke="#f59f0a" />
                <ProgressRing label="Vendors" pct={t.vendors?.pct || 0} current={t.vendors?.current || 0} target={t.vendors?.target || 250} stroke="#7c3aed" />
                <ProgressRing label="Venue Subs" pct={t.venueSubs?.pct || 0} current={t.venueSubs?.current || 0} target={t.venueSubs?.target || 90} stroke="#10b981" />
                <ProgressRing label="Vendor Subs" pct={t.vendorSubs?.pct || 0} current={t.vendorSubs?.current || 0} target={t.vendorSubs?.target || 90} stroke="#ea580c" />
              </div>
            </div>
          </div>

          {/* Earnings Summary + Categories + Recent Activities */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 bg-white rounded-2xl border border-gray-200 p-5 shadow-2xs space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-sm font-black text-gray-900">Earnings Summary</h2>
                <Link href="/cvp/earnings" className="text-xs font-bold text-primary-600 hover:underline">Details →</Link>
              </div>
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center">
                <p className="text-xs font-bold text-emerald-700">This Month ({e.monthKey})</p>
                <p className="text-3xl font-black text-gray-900 mt-1">₹{(e.monthlyTotal || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between p-2.5 rounded-xl bg-gray-50"><span>Booking Share ({e.bookingSharePercent || 30}%)</span><strong>₹{(e.bookingShare || 0).toLocaleString('en-IN')}</strong></div>
                <div className="flex justify-between p-2.5 rounded-xl bg-gray-50"><span>Subscription Share ({e.subscriptionSharePercent || 20}%)</span><strong>₹{(e.subscriptionShare || 0).toLocaleString('en-IN')}</strong></div>
                <div className="flex justify-between p-2.5 rounded-xl bg-amber-50 border border-amber-200 font-bold"><span>Available Payout Balance</span><strong className="text-emerald-700">₹{(k.availableBalance || 0).toLocaleString('en-IN')}</strong></div>
              </div>
            </div>

            <div className="lg:col-span-4 bg-white rounded-2xl border border-gray-200 p-5 shadow-2xs space-y-3">
              <div className="flex justify-between items-center">
                <h2 className="text-sm font-black text-gray-900">Top Categories</h2>
                <Link href="/cvp/venues" className="text-xs font-bold text-primary-600 hover:underline">View All →</Link>
              </div>
              {(data?.topCategories || []).length === 0 ? (
                <p className="text-xs text-gray-400 py-8 text-center">Onboard venues to see category breakdown</p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {data.topCategories.map((c) => (
                    <div key={c.name} className="p-3 rounded-xl bg-gray-50 border border-gray-200">
                      <p className="text-xs font-bold text-gray-900 truncate">{c.name}</p>
                      <p className="text-lg font-black text-primary-600 mt-0.5">{c.count}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-4 bg-white rounded-2xl border border-gray-200 p-5 shadow-2xs space-y-3">
              <h2 className="text-sm font-black text-gray-900">Recent Activities</h2>
              {(data?.recentActivities || []).length === 0 ? (
                <p className="text-xs text-gray-400 py-8 text-center">No recent activity yet</p>
              ) : (
                <div className="space-y-2.5">
                  {data.recentActivities.slice(0, 5).map((act, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-xs">
                      <p className="font-bold text-gray-900">{act.title}</p>
                      <p className="text-[11px] text-gray-500 truncate">{act.subtitle}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </CvpLayout>
  );
}
