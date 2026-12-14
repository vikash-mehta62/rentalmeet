'use client';

import { useState, useEffect, useCallback } from 'react';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import toast from 'react-hot-toast';
import {
  Trophy, Building2, Briefcase, CalendarCheck2, IndianRupee,
  BarChart3, Gift, Target, Medal, Award, Star, CheckCircle2,
  Calendar, ArrowRight, X, Users, Crown
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

function MultiLinePerformanceChart({ series = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const points = series.length > 0
    ? series
    : [
        { label: 'Week 1', venues: 0, vendors: 0, subscriptions: 0 },
        { label: 'Week 2', venues: 0, vendors: 0, subscriptions: 0 },
        { label: 'Week 3', venues: 0, vendors: 0, subscriptions: 0 },
        { label: 'Week 4', venues: 0, vendors: 0, subscriptions: 0 }
      ];

  const rawMax = Math.max(10, ...points.flatMap((p) => [p.venues || 0, p.vendors || 0, p.subscriptions || 0]));
  const step = rawMax <= 10 ? 2 : rawMax <= 50 ? 10 : rawMax <= 100 ? 20 : Math.ceil(rawMax / 5 / 10) * 10;
  const maxVal = step * 5;
  const yTicks = [0, step, step * 2, step * 3, step * 4, maxVal];

  const W = 520;
  const H = 220;
  const padL = 42;
  const padR = 24;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xPos = (i) => (points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW);
  const yPos = (v) => padT + plotH - (Math.min(maxVal, Math.max(0, v)) / maxVal) * plotH;

  const buildPolyline = (key) => points.map((p, i) => `${xPos(i)},${yPos(p[key] || 0)}`).join(' ');

  return (
    <div className="relative">
      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[340px] h-56 select-none">
          {/* Horizontal grid lines */}
          {yTicks.map((tick) => {
            const y = yPos(tick);
            return (
              <g key={tick}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b" fontWeight="600">
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Axes */}
          <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="#cbd5e1" strokeWidth="1.2" />
          <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="#cbd5e1" strokeWidth="1.2" />

          {/* Series Polylines */}
          <polyline fill="none" stroke="#F59F0A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={buildPolyline('venues')} />
          <polyline fill="none" stroke="#7c3aed" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={buildPolyline('vendors')} />
          <polyline fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={buildPolyline('subscriptions')} />

          {/* Data Nodes + X labels */}
          {points.map((p, i) => {
            const x = xPos(i);
            const active = hoveredIdx === i;
            return (
              <g
                key={p.label}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {active && (
                  <line x1={x} y1={padT} x2={x} y2={H - padB} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
                )}
                <circle cx={x} cy={yPos(p.venues || 0)} r={active ? 5 : 3.5} fill="#F59F0A" stroke="#ffffff" strokeWidth="1.5" />
                <circle cx={x} cy={yPos(p.vendors || 0)} r={active ? 5 : 3.5} fill="#7c3aed" stroke="#ffffff" strokeWidth="1.5" />
                <circle cx={x} cy={yPos(p.subscriptions || 0)} r={active ? 5 : 3.5} fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />
                <text x={x} y={H - 10} textAnchor="middle" fontSize="11" fill="#475569" fontWeight="700">
                  {p.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {hoveredIdx !== null && points[hoveredIdx] && (
        <div className="mt-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] inline-flex flex-wrap items-center gap-3 shadow-sm">
          <span className="font-bold text-amber-300">{points[hoveredIdx].label}:</span>
          <span>Venues: <strong>{points[hoveredIdx].venues}</strong></span>
          <span>Vendors: <strong>{points[hoveredIdx].vendors}</strong></span>
          <span>Subscriptions: <strong>{points[hoveredIdx].subscriptions}</strong></span>
        </div>
      )}
    </div>
  );
}

export default function CvpTargetsPage() {
  const { token } = useAuthStore();
  const [period, setPeriod] = useState('this_month');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);

  const loadTargets = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/cvp/targets?period=${encodeURIComponent(period)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success) {
        setData(json);
      } else {
        toast.error(json.message || 'Failed to load targets & rewards');
      }
    } catch {
      toast.error('Network error loading targets & rewards');
    } finally {
      setLoading(false);
    }
  }, [token, period]);

  useEffect(() => { loadTargets(); }, [loadTargets]);

  const s = data?.summary || {
    venues: { achieved: 0, target: 250, pct: 0 },
    vendors: { achieved: 0, target: 250, pct: 0 },
    subscriptions: { achieved: 0, target: 180, pct: 0 },
    rewardsEarned: 0
  };

  const rewardsProgram = data?.rewardsProgram || [
    { key: 'target_achievement', title: 'Target Achievement Bonus', subtitle: 'Complete monthly targets', rewardLabel: '₹5,000', unlocked: false, tone: 'gold' },
    { key: 'top_performer', title: 'Top Performer Bonus', subtitle: 'Get highest bookings in your region', rewardLabel: '₹7,500', unlocked: false, tone: 'silver' },
    { key: 'growth_champion', title: 'Growth Champion Award', subtitle: 'Grow 50% more than last month', rewardLabel: '₹10,000', unlocked: false, tone: 'bronze' },
    { key: 'special_recognition', title: 'Special Recognition', subtitle: 'For outstanding contribution', rewardLabel: 'Certificate + Reward', unlocked: false, tone: 'star' }
  ];

  const targetsStatus = data?.targetsStatus || [
    { key: 'venues', label: 'Venue Listing', target: 250, achieved: 0, pct: 0, status: 'In Progress' },
    { key: 'vendors', label: 'Vendor Listing', target: 250, achieved: 0, pct: 0, status: 'In Progress' },
    { key: 'subscriptions', label: 'Subscription', target: 180, achieved: 0, pct: 0, status: 'In Progress' }
  ];

  const leaderboard = data?.leaderboard || [];

  const barColors = {
    venues: 'bg-primary-500',
    vendors: 'bg-purple-600',
    subscriptions: 'bg-emerald-500'
  };

  const targetRowIcons = {
    venues: { icon: Building2, cls: 'text-primary-600 bg-primary-50' },
    vendors: { icon: Users, cls: 'text-purple-600 bg-purple-50' },
    subscriptions: { icon: Crown, cls: 'text-emerald-600 bg-emerald-50' }
  };

  return (
    <CvpLayout partnerInfo={data?.partner}>
      <div className="space-y-5">
        {/* Top Title + Period Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-primary-50 border border-primary-200 text-primary-600 flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Target &amp; Rewards</h2>
              <p className="text-xs sm:text-sm text-slate-500">Achieve your targets and earn exciting rewards</p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 shadow-2xs self-start sm:self-auto">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="text-xs sm:text-sm font-bold text-slate-800 bg-transparent outline-none cursor-pointer pr-1"
            >
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="this_quarter">This Quarter</option>
              <option value="this_year">This Year</option>
            </select>
          </div>
        </div>

        {/* 4 Pastel Progress KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Venue Target */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-amber-50 to-orange-50/80 border border-amber-200/80 flex items-center gap-3.5 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-primary-500 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-700">Venue Target</p>
              <p className="mt-0.5 flex items-baseline gap-1">
                <span className="text-2xl font-black text-slate-900">{s.venues.achieved}</span>
                <span className="text-xs font-bold text-slate-500">/ {s.venues.target}</span>
              </p>
              <div className="flex items-center gap-2 mt-2">
                <div className="flex-1 h-2 rounded-full bg-amber-200/70 overflow-hidden">
                  <div className="h-full bg-primary-500 rounded-full transition-all duration-500" style={{ width: `${s.venues.pct}%` }} />
                </div>
                <span className="text-xs font-black text-slate-800">{s.venues.pct}%</span>
              </div>
            </div>
          </div>

          {/* Vendor Target */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-purple-50 to-fuchsia-50/70 border border-purple-200/80 flex items-center gap-3.5 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center shrink-0">
              <Briefcase className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-700">Vendor Target</p>
              <p className="mt-0.5 flex items-baseline gap-1">
                <span className="text-2xl font-black text-slate-900">{s.vendors.achieved}</span>
                <span className="text-xs font-bold text-slate-500">/ {s.vendors.target}</span>
              </p>
              <div className="flex items-center gap-2 mt-2">
                <div className="flex-1 h-2 rounded-full bg-purple-200/70 overflow-hidden">
                  <div className="h-full bg-purple-600 rounded-full transition-all duration-500" style={{ width: `${s.vendors.pct}%` }} />
                </div>
                <span className="text-xs font-black text-slate-800">{s.vendors.pct}%</span>
              </div>
            </div>
          </div>

          {/* Subscription Target */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-emerald-50 to-teal-50/70 border border-emerald-200/80 flex items-center gap-3.5 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-700">Subscription Target</p>
              <p className="mt-0.5 flex items-baseline gap-1">
                <span className="text-2xl font-black text-slate-900">{s.subscriptions.achieved}</span>
                <span className="text-xs font-bold text-slate-500">/ {s.subscriptions.target}</span>
              </p>
              <div className="flex items-center gap-2 mt-2">
                <div className="flex-1 h-2 rounded-full bg-emerald-200/70 overflow-hidden">
                  <div className="h-full bg-emerald-600 rounded-full transition-all duration-500" style={{ width: `${s.subscriptions.pct}%` }} />
                </div>
                <span className="text-xs font-black text-slate-800">{s.subscriptions.pct}%</span>
              </div>
            </div>
          </div>

          {/* Rewards Earned */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-amber-50 to-orange-50/80 border border-amber-200/80 flex items-center gap-3.5 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <IndianRupee className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-700">Rewards Earned</p>
              <p className="text-2xl font-black text-slate-900 mt-0.5">
                ₹{Number(s.rewardsEarned || 0).toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] font-semibold text-slate-500 mt-1">{data?.periodLabel || 'This Month'}</p>
            </div>
          </div>
        </div>

        {/* Middle Section: Performance Overview Chart + Rewards Program */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Performance Overview */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-primary-600" />
                <span>Performance Overview</span>
              </h3>
              <div className="flex items-center gap-3 text-[11px] font-bold text-slate-600">
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-primary-500" /> Venues</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-purple-600" /> Vendors</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Subscriptions</span>
              </div>
            </div>
            {loading ? (
              <div className="h-56 rounded-xl bg-slate-50 animate-pulse" />
            ) : (
              <MultiLinePerformanceChart series={data?.performanceSeries || []} />
            )}
          </div>

          {/* Rewards Program */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3.5">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <Gift className="w-4 h-4 text-purple-600" />
                <span>Rewards Program</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Your achievements unlock bigger rewards!</p>
            </div>

            <div className="divide-y divide-slate-100">
              {rewardsProgram.map((r) => {
                const isStar = r.tone === 'star';
                const iconWrap =
                  r.tone === 'gold' ? 'bg-amber-100 text-amber-600 border-amber-200' :
                  r.tone === 'silver' ? 'bg-slate-100 text-slate-600 border-slate-200' :
                  r.tone === 'bronze' ? 'bg-orange-100 text-orange-600 border-orange-200' :
                  'bg-yellow-100 text-amber-500 border-amber-200';
                const pillCls = isStar
                  ? 'bg-purple-50 text-purple-700 border border-purple-200'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200';
                return (
                  <div key={r.key} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 ${iconWrap}`}>
                        {isStar ? <Star className="w-4 h-4 fill-current" /> : <Medal className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{r.title}</span>
                          {r.unlocked && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{r.subtitle}</p>
                      </div>
                    </div>
                    <span className={`px-3 py-1 rounded-xl text-xs font-black whitespace-nowrap shrink-0 ${pillCls}`}>
                      {r.rewardLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom Section: My Targets Status + Leaderboard */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* My Targets Status */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
            <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
              <Target className="w-4 h-4 text-primary-600" />
              <span>My Targets Status</span>
            </h3>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-2.5">Target Type</th>
                    <th className="px-3.5 py-2.5 text-center">Monthly Target</th>
                    <th className="px-3.5 py-2.5 text-center">Achieved</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {targetsStatus.map((row) => {
                    const meta = targetRowIcons[row.key] || { icon: Target, cls: 'text-slate-600 bg-slate-100' };
                    const Icon = meta.icon;
                    return (
                      <tr key={row.key} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-3">
                          <div className="flex items-center gap-2 font-bold text-slate-900">
                            <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${meta.cls}`}>
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <span>{row.label}</span>
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-center font-bold text-slate-700">{row.target}</td>
                        <td className="px-3.5 py-3 text-center font-black text-slate-900">{row.achieved}</td>
                        <td className="px-3.5 py-3">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            row.status === 'Achieved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : row.status === 'On Track'
                                ? 'bg-green-100 text-green-700'
                                : 'bg-amber-100 text-amber-700'
                          }`}>
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{row.status}</span>
                          </span>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="flex items-center gap-2 min-w-[110px]">
                            <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div className={`h-full rounded-full ${barColors[row.key] || 'bg-primary-500'}`} style={{ width: `${row.pct}%` }} />
                            </div>
                            <span className="font-bold text-slate-800 w-9 text-right">{row.pct}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="sm:hidden space-y-2.5">
              {targetsStatus.map((row) => (
                <div key={row.key} className="p-3 rounded-xl border border-slate-100 bg-slate-50/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{row.label}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      row.status === 'Achieved' || row.status === 'On Track' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                      {row.status}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Achieved: <strong>{row.achieved}</strong> / {row.target}</span>
                    <strong>{row.pct}%</strong>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div className={`h-full rounded-full ${barColors[row.key] || 'bg-primary-500'}`} style={{ width: `${row.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Leaderboard */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-primary-600" />
                <span>Leaderboard</span>
              </h3>
              {leaderboard.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowLeaderboardModal(true)}
                  className="text-xs font-bold text-primary-600 hover:underline inline-flex items-center gap-1"
                >
                  <span>View Full Leaderboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {leaderboard.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No leaderboard entries yet. Add team members or onboard venues &amp; vendors to build rankings.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Rank</th>
                      <th className="px-3 py-2">Partner Name</th>
                      <th className="px-3 py-2">City / Territory</th>
                      <th className="px-3 py-2 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {leaderboard.slice(0, 4).map((entry) => {
                      const rankBadge =
                        entry.rank === 1 ? 'bg-amber-400 text-white' :
                        entry.rank === 2 ? 'bg-slate-300 text-slate-800' :
                        entry.rank === 3 ? 'bg-amber-600 text-white' :
                        'bg-slate-100 text-slate-600';
                      return (
                        <tr key={entry._id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">
                            <span className={`w-6 h-6 rounded-full inline-flex items-center justify-center font-black text-[11px] ${rankBadge}`}>
                              {entry.rank}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              {entry.profilePicture ? (
                                <img src={entry.profilePicture} alt={entry.name} className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0" />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-800 font-black text-[10px] flex items-center justify-center shrink-0">
                                  {(entry.name || 'P').slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <span className="font-bold text-slate-900 truncate max-w-[115px]">{entry.name}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{entry.city || '—'}</td>
                          <td className="px-3 py-2.5 text-right">
                            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-black">
                              {entry.score}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Full Leaderboard Modal */}
        {showLeaderboardModal && (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[85vh] flex flex-col">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-500" /> Full Partner &amp; Team Leaderboard
                </h3>
                <button type="button" onClick={() => setShowLeaderboardModal(false)} className="p-1.5 rounded-lg bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="overflow-y-auto flex-1">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5">Rank</th>
                      <th className="px-3 py-2.5">Name</th>
                      <th className="px-3 py-2.5">City</th>
                      <th className="px-3 py-2.5 text-center">Venues / Vendors</th>
                      <th className="px-3 py-2.5 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {leaderboard.map((entry) => (
                      <tr key={entry._id}>
                        <td className="px-3 py-2.5 font-black text-slate-800">#{entry.rank}</td>
                        <td className="px-3 py-2.5 font-bold text-slate-900">
                          {entry.name}
                          <p className="text-[10px] font-normal text-slate-400 capitalize">{entry.role}</p>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{entry.city || '—'}</td>
                        <td className="px-3 py-2.5 text-center font-semibold text-slate-700">
                          {entry.venuesCount || 0} / {entry.vendorsCount || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-800 font-black">{entry.score}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </CvpLayout>
  );
}
