'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import { Building2, Users, Calendar, IndianRupee, TrendingUp, Target, Award, ArrowRight } from 'lucide-react';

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
  const { token } = useAuthStore();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    fetch(`${API}/cvp/dashboard`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { if (d.success) setData(d); })
      .finally(() => setLoading(false));
  }, [token]);

  const k = data?.kpis || {};
  const t = data?.targetProgress || {};
  const e = data?.earningsSummary || {};

  return (
    <CvpLayout partnerInfo={data?.partner}>
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 rounded-2xl bg-slate-200" />)}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Top 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl p-5 bg-sky-50/80 border border-sky-200 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-sky-600 text-white flex items-center justify-center shrink-0"><Building2 className="w-6 h-6" /></div>
              <div>
                <p className="text-xs font-bold text-slate-600">Total Venues</p>
                <p className="text-2xl font-black text-slate-900">{k.totalVenues ?? 0}</p>
                <p className="text-[11px] text-slate-500">Target: {t.venues?.target ?? 250} / Month</p>
              </div>
            </div>
            <div className="rounded-2xl p-5 bg-purple-50/80 border border-purple-200 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center shrink-0"><Users className="w-6 h-6" /></div>
              <div>
                <p className="text-xs font-bold text-slate-600">Total Vendors</p>
                <p className="text-2xl font-black text-slate-900">{k.totalVendors ?? 0}</p>
                <p className="text-[11px] text-slate-500">Target: {t.vendors?.target ?? 250} / Month</p>
              </div>
            </div>
            <div className="rounded-2xl p-5 bg-emerald-50/80 border border-emerald-200 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><Calendar className="w-6 h-6" /></div>
              <div>
                <p className="text-xs font-bold text-slate-600">Total Bookings</p>
                <p className="text-2xl font-black text-slate-900">{k.totalBookings ?? 0}</p>
                <p className="text-[11px] text-slate-500">This Month: {k.monthlyBookings ?? 0}</p>
              </div>
            </div>
            <div className="rounded-2xl p-5 bg-amber-50/80 border border-amber-200 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0"><IndianRupee className="w-6 h-6" /></div>
              <div>
                <p className="text-xs font-bold text-slate-600">Partner Earnings</p>
                <p className="text-2xl font-black text-slate-900">₹{(k.monthlyEarnings ?? 0).toLocaleString('en-IN')}</p>
                <p className="text-[11px] text-slate-500">Total: ₹{(k.totalEarnings ?? 0).toLocaleString('en-IN')}</p>
              </div>
            </div>
          </div>

          {/* Performance Trend + Monthly Target Progress */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-sky-600" /> Performance Overview (6 Months)</h2>
              </div>
              <div className="grid grid-cols-6 gap-2 items-end h-44 pt-4">
                {(data?.performanceSeries || []).map((m) => {
                  const maxVal = Math.max(1, ...(data?.performanceSeries || []).map((x) => Math.max(x.venues, x.vendors, x.bookings)));
                  return (
                    <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <div className="flex items-end gap-1 h-28 w-full justify-center">
                        <div className="w-2.5 bg-sky-500 rounded-t" style={{ height: `${Math.max(6, (m.venues / maxVal) * 100)}%` }} title={`Venues: ${m.venues}`} />
                        <div className="w-2.5 bg-purple-500 rounded-t" style={{ height: `${Math.max(6, (m.vendors / maxVal) * 100)}%` }} title={`Vendors: ${m.vendors}`} />
                        <div className="w-2.5 bg-emerald-500 rounded-t" style={{ height: `${Math.max(6, (m.bookings / maxVal) * 100)}%` }} title={`Bookings: ${m.bookings}`} />
                      </div>
                      <span className="text-[11px] font-bold text-slate-500">{m.month}</span>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-center gap-4 text-[11px] font-bold text-slate-600">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Venues</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-purple-500" /> Vendors</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Bookings</span>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2"><Target className="w-4 h-4 text-rose-600" /> Monthly Target Progress</h2>
                <Link href="/cvp/venues" className="text-xs font-bold text-sky-600 hover:underline">Manage →</Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-4 pt-1">
                <ProgressRing label="Venues" pct={t.venues?.pct || 0} current={t.venues?.current || 0} target={t.venues?.target || 250} stroke="#2563eb" />
                <ProgressRing label="Vendors" pct={t.vendors?.pct || 0} current={t.vendors?.current || 0} target={t.vendors?.target || 250} stroke="#7c3aed" />
                <ProgressRing label="Venue Subs" pct={t.venueSubs?.pct || 0} current={t.venueSubs?.current || 0} target={t.venueSubs?.target || 90} stroke="#10b981" />
                <ProgressRing label="Vendor Subs" pct={t.vendorSubs?.pct || 0} current={t.vendorSubs?.current || 0} target={t.vendorSubs?.target || 90} stroke="#f59e0b" />
              </div>
            </div>
          </div>

          {/* Earnings Summary + Categories + Recent Activities */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-sm font-black text-slate-900">Earnings Summary</h2>
                <Link href="/cvp/earnings" className="text-xs font-bold text-sky-600 hover:underline">Details →</Link>
              </div>
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center">
                <p className="text-xs font-bold text-emerald-700">This Month ({e.monthKey})</p>
                <p className="text-3xl font-black text-slate-900 mt-1">₹{(e.monthlyTotal || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between p-2.5 rounded-xl bg-slate-50"><span>Booking Share ({e.bookingSharePercent || 30}%)</span><strong>₹{(e.bookingShare || 0).toLocaleString('en-IN')}</strong></div>
                <div className="flex justify-between p-2.5 rounded-xl bg-slate-50"><span>Subscription Share ({e.subscriptionSharePercent || 20}%)</span><strong>₹{(e.subscriptionShare || 0).toLocaleString('en-IN')}</strong></div>
                <div className="flex justify-between p-2.5 rounded-xl bg-amber-50 border border-amber-200 font-bold"><span>Available Payout Balance</span><strong className="text-emerald-700">₹{(k.availableBalance || 0).toLocaleString('en-IN')}</strong></div>
              </div>
            </div>

            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
              <div className="flex justify-between items-center">
                <h2 className="text-sm font-black text-slate-900">Top Categories</h2>
                <Link href="/cvp/venues" className="text-xs font-bold text-sky-600 hover:underline">View All →</Link>
              </div>
              {(data?.topCategories || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">Onboard venues to see category breakdown</p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {data.topCategories.map((c) => (
                    <div key={c.name} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
                      <p className="text-lg font-black text-rose-600 mt-0.5">{c.count}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
              <h2 className="text-sm font-black text-slate-900">Recent Activities</h2>
              {(data?.recentActivities || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">No recent activity yet</p>
              ) : (
                <div className="space-y-2.5">
                  {data.recentActivities.slice(0, 5).map((act, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                      <p className="font-bold text-slate-900">{act.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">{act.subtitle}</p>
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
