'use client';

import { useState } from 'react';
import { TrendingUp, PieChart as PieIcon, Award } from 'lucide-react';

export default function CrmAnalyticsCharts({
  monthlyTrend = [],
  channelSplit = [],
  topEntities = [],
  topEntityLabel = 'Top Performers',
  subtitle = '6-Month Booking & Revenue CRM Insights'
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const safeTrend = Array.isArray(monthlyTrend) ? monthlyTrend : [];
  const maxBookings = Math.max(
    1,
    ...safeTrend.map((m) => (m.onlineBookings || 0) + (m.offlineBookings || 0) + (m.serviceBookings || 0) + (m.bookings || 0))
  );
  const maxRevenue = Math.max(1, ...safeTrend.map((m) => m.revenue || 0));

  const safeSplit = (Array.isArray(channelSplit) ? channelSplit : []).filter((s) => (s.value || 0) > 0 || (s.revenue || 0) > 0);
  const totalSplitValue = safeSplit.reduce((sum, s) => sum + (s.value || 0), 0) || 1;
  const splitColors = ['#f97316', '#0ea5e9', '#8b5cf6', '#10b981'];

  // Build SVG donut arcs
  let cumulativePct = 0;
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Monthly Trend Bar + Revenue Line Card */}
      <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-gray-100 dark:border-slate-800 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-bold text-dark-800 dark:text-slate-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary-600" />
              Booking &amp; Revenue Analytics
            </h3>
            <p className="text-xs text-gray-500 dark:text-slate-400">{subtitle}</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="flex items-center gap-1.5 text-gray-600 dark:text-slate-300">
              <span className="w-2.5 h-2.5 rounded-sm bg-primary-500 inline-block" />
              Bookings
            </span>
            <span className="flex items-center gap-1.5 text-gray-600 dark:text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
              Revenue (₹)
            </span>
          </div>
        </div>

        {safeTrend.length === 0 ? (
          <div className="h-52 flex items-center justify-center text-sm text-gray-400">
            No trend data available yet
          </div>
        ) : (
          <div className="relative pt-4">
            <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-52 border-b border-gray-100 dark:border-slate-800 pb-2">
              {safeTrend.map((m, idx) => {
                const count = (m.onlineBookings || 0) + (m.offlineBookings || 0) + (m.serviceBookings || 0) + (m.bookings || 0);
                const barHeightPct = Math.max(4, Math.round((count / maxBookings) * 100));
                const revHeightPct = Math.max(4, Math.round(((m.revenue || 0) / maxRevenue) * 100));
                const isHovered = hoveredIdx === idx;
                return (
                  <div
                    key={m.key || m.label || idx}
                    className="relative h-full flex flex-col justify-end items-center group cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    {isHovered && (
                      <div className="absolute -top-2 z-20 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[10px] font-semibold shadow-lg whitespace-nowrap pointer-events-none">
                        <p className="font-bold text-primary-300">{m.label}</p>
                        <p>Bookings: {count}</p>
                        <p>Revenue: ₹{(m.revenue || 0).toLocaleString('en-IN')}</p>
                      </div>
                    )}
                    <div className="w-full flex items-end justify-center gap-1 sm:gap-1.5 h-full pt-4">
                      <div
                        className="w-3 sm:w-4 rounded-t-md bg-gradient-to-t from-primary-600 to-orange-400 transition-all duration-300 group-hover:brightness-110"
                        style={{ height: `${barHeightPct}%` }}
                        title={`${m.label}: ${count} bookings`}
                      />
                      <div
                        className="w-3 sm:w-4 rounded-t-md bg-gradient-to-t from-emerald-600 to-teal-400 transition-all duration-300 group-hover:brightness-110"
                        style={{ height: `${revHeightPct}%` }}
                        title={`${m.label}: ₹${(m.revenue || 0).toLocaleString('en-IN')}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-6 gap-2 sm:gap-4 mt-2 text-center">
              {safeTrend.map((m, idx) => (
                <div key={m.key || idx} className="text-[11px] font-semibold text-gray-500 dark:text-slate-400 truncate">
                  {m.label}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Split Donut + Top Performers */}
      <div className="lg:col-span-5 grid grid-cols-1 gap-5">
        {/* Donut Card */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-100 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-dark-800 dark:text-slate-100 flex items-center gap-2 mb-3">
            <PieIcon className="w-4 h-4 text-sky-500" />
            Channel Distribution
          </h3>
          {safeSplit.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">No channel activity recorded yet</p>
          ) : (
            <div className="flex items-center gap-5">
              <div className="relative w-28 h-28 shrink-0">
                <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
                  {safeSplit.map((seg, idx) => {
                    const pct = (seg.value || 0) / totalSplitValue;
                    const dashLen = pct * circumference;
                    const dashOffset = -cumulativePct * circumference;
                    cumulativePct += pct;
                    return (
                      <circle
                        key={seg.name}
                        cx="55"
                        cy="55"
                        r={radius}
                        fill="transparent"
                        stroke={splitColors[idx % splitColors.length]}
                        strokeWidth="14"
                        strokeDasharray={`${dashLen} ${circumference}`}
                        strokeDashoffset={dashOffset}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-base font-extrabold text-dark-800 dark:text-white">{totalSplitValue}</span>
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Total</span>
                </div>
              </div>
              <div className="flex-1 space-y-2 min-w-0">
                {safeSplit.map((seg, idx) => {
                  const pct = Math.round(((seg.value || 0) / totalSplitValue) * 100);
                  return (
                    <div key={seg.name} className="flex items-center justify-between text-xs gap-2">
                      <span className="flex items-center gap-2 text-gray-700 dark:text-slate-200 font-medium truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: splitColors[idx % splitColors.length] }}
                        />
                        {seg.name}
                      </span>
                      <span className="font-bold text-gray-900 dark:text-white shrink-0">
                        {seg.value} <span className="text-gray-400 font-normal">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Top Entities Leaderboard */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-100 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-dark-800 dark:text-slate-100 flex items-center gap-2 mb-3">
            <Award className="w-4 h-4 text-amber-500" />
            {topEntityLabel}
          </h3>
          {!topEntities || topEntities.length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">No bookings ranked yet</p>
          ) : (
            <div className="space-y-2.5">
              {topEntities.slice(0, 4).map((item, idx) => {
                const maxVal = Math.max(1, topEntities[0]?.revenue || topEntities[0]?.bookings || 1);
                const val = item.revenue || item.bookings || 0;
                const widthPct = Math.max(8, Math.round((val / maxVal) * 100));
                return (
                  <div key={`${item.name}-${idx}`} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-gray-700 dark:text-slate-200 truncate pr-2">
                        #{idx + 1} {item.name}
                      </span>
                      <span className="font-bold text-gray-900 dark:text-white shrink-0">
                        {item.bookings} bookings • ₹{(item.revenue || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-gray-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-primary-500 to-amber-500"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
