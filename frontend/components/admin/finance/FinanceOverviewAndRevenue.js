'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  IndianRupee, TrendingUp, Wallet, ArrowUpRight, ShieldCheck,
  CheckCircle2, Sliders, Crown, AlertCircle, X, Save, ChevronRight
} from 'lucide-react';

const fmtRs = (n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

const STREAM_LINES = [
  { key: 'venueBookingPlatformFee', label: 'Venue Plat. Fee', color: '#f59e0b' },
  { key: 'venueBookingCommission', label: 'Venue Commission', color: '#dc2626' },
  { key: 'venueSubscription', label: 'Venue Sub.', color: '#10b981' },
  { key: 'vendorBookingPlatformFee', label: 'Vendor Plat. Fee', color: '#6366f1' },
  { key: 'vendorBookingCommission', label: 'Vendor Commission', color: '#ec4899' },
  { key: 'vendorSubscription', label: 'Vendor Sub.', color: '#0ea5e9' }
];

function SixStreamLineChart({ monthlySeries = [] }) {
  const months = monthlySeries.slice(-6);
  if (months.length === 0) {
    return <p className="text-xs text-slate-400 py-8 text-center">No monthly stream data in selected period.</p>;
  }
  const w = 640;
  const h = 180;
  const padX = 36;
  const padY = 18;
  const allVals = months.flatMap((m) => STREAM_LINES.map((s) => Number(m[s.key] || 0)));
  const maxVal = Math.max(100, ...allVals);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 text-[11px] font-bold">
        {STREAM_LINES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-slate-700">
            <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full min-w-[460px] h-44 bg-slate-50/70 rounded-xl border border-slate-100">
          {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
            const y = h - padY - tick * (h - padY * 2);
            return (
              <g key={tick}>
                <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                <text x={4} y={y + 3} fontSize="9" fill="#64748b">
                  {Math.round(maxVal * tick).toLocaleString('en-IN')}
                </text>
              </g>
            );
          })}
          {months.map((m, idx) => {
            const x = months.length === 1 ? w / 2 : padX + (idx / (months.length - 1)) * (w - padX * 2);
            return (
              <text key={m.monthKey} x={x} y={h - 4} textAnchor="middle" fontSize="9" fill="#475569" fontWeight="700">
                {m.monthKey}
              </text>
            );
          })}
          {STREAM_LINES.map((line) => {
            const pts = months.map((m, idx) => {
              const x = months.length === 1 ? w / 2 : padX + (idx / (months.length - 1)) * (w - padX * 2);
              const val = Number(m[line.key] || 0);
              const y = h - padY - (val / maxVal) * (h - padY * 2);
              return { x, y, val, mk: m.monthKey };
            });
            const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
            return (
              <g key={line.key}>
                <path d={d} fill="none" stroke={line.color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                {pts.map((p) => (
                  <circle key={`${line.key}-${p.mk}`} cx={p.x} cy={p.y} r="3.2" fill={line.color}>
                    <title>{`${line.label} (${p.mk}): ${fmtRs(p.val)}`}</title>
                  </circle>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function KpiCard({ label, value, sub, tone = 'bg-white border-slate-200 text-slate-900' }) {
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${tone}`}>
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1.5 text-2xl font-black tracking-tight">{value}</p>
      {sub ? <p className="mt-1 text-[11px] text-slate-500">{sub}</p> : null}
    </div>
  );
}

export function FinanceOverviewTab({ data, loading }) {
  if (loading || !data) {
    return <div className="p-8 text-center text-sm text-slate-400">Loading Finance Overview...</div>;
  }
  const { kpis, streams, sideSplit, monthlySeries = [], slabStatus } = data;
  const maxBar = Math.max(1, ...monthlySeries.map((m) => Math.max(m.netRevenue || 0, m.expenses || 0, Math.abs(m.ebitda || 0), m.grossRevenue || 0)));

  return (
    <div className="space-y-6">
      {slabStatus?.anyPartnerSlabZero && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Note: Partner commission slabs are currently set to 0%</strong>{' '}
              ({slabStatus.venueOwnerSlabsAllZero ? 'Venue Owner slabs: 0%' : 'Venue Owner slabs active'}
              {' • '}
              {slabStatus.serviceVendorSlabsAllZero ? 'Service Vendor slabs: 0%' : 'Service Vendor slabs active'}), so partner booking commission shows ₹0 by design until rates are increased.
            </span>
          </div>
          <Link href="/admin/platform-settings" className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] shrink-0">
            Configure Slabs
          </Link>
        </div>
      )}

      {/* Top Row: 8 Standardized KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="GMV" value={fmtRs(kpis.gmv)} sub={`Venue ${fmtRs(kpis.venueGmv)} • Vendor ${fmtRs(kpis.vendorGmv)}`} />
        <KpiCard label="Gross Revenue" value={fmtRs(kpis.grossRevenue)} sub="Sum of 6 streams + CVP non-refundable fees" tone="bg-amber-50/60 border-amber-200 text-amber-950" />
        <KpiCard label="Partner Payouts" value={fmtRs(kpis.partnerPayouts)} sub="CVP 30%/20% + Amb listing & rewards" tone="bg-rose-50/50 border-rose-200 text-rose-950" />
        <KpiCard label="Net Revenue" value={fmtRs(kpis.netRevenue)} sub="Gross Revenue − Partner Payouts" tone="bg-emerald-50/60 border-emerald-200 text-emerald-950" />
        <KpiCard label="Operating Expenses" value={fmtRs(kpis.operatingExpenses)} sub="Approved period expenses" />
        <KpiCard label="EBITDA" value={fmtRs(kpis.ebitda)} sub="Net Revenue − Operating Expenses" tone={kpis.ebitda >= 0 ? 'bg-emerald-50/40 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'} />
        <KpiCard label="Effective Take Rate" value={`${kpis.effectiveTakeRate || 0}%`} sub="Net Revenue ÷ GMV" />
        <KpiCard label="Pending Liabilities" value={fmtRs(kpis.pendingLiabilities)} sub="Includes refundable CVP deposits & GST" tone="bg-slate-50 border-slate-300 text-slate-900" />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Net Revenue vs Expenses vs EBITDA Combo */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-black text-slate-900">Net Revenue vs Operating Expenses vs EBITDA</h3>
              <p className="text-xs text-slate-500">Monthly comparison across selected period</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-bold">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500 inline-block" /> Net Rev</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-rose-400 inline-block" /> Expenses</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-500 inline-block" /> EBITDA</span>
            </div>
          </div>
          {monthlySeries.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No monthly transactions in selected date range.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3 items-end pt-2">
              {monthlySeries.slice(-6).map((m) => (
                <div key={m.monthKey} className="space-y-1.5">
                  <div className="h-36 flex items-end justify-center gap-1.5 bg-slate-50 rounded-xl p-2 border border-slate-100">
                    <div title={`Net Rev: ${fmtRs(m.netRevenue)}`} className="w-3 bg-emerald-500 rounded-t" style={{ height: `${Math.max(4, Math.round((Math.max(0, m.netRevenue) / maxBar) * 100))}%` }} />
                    <div title={`Expenses: ${fmtRs(m.expenses)}`} className="w-3 bg-rose-400 rounded-t" style={{ height: `${Math.max(4, Math.round((Math.max(0, m.expenses) / maxBar) * 100))}%` }} />
                    <div title={`EBITDA: ${fmtRs(m.ebitda)}`} className={`w-3 rounded-t ${m.ebitda >= 0 ? 'bg-amber-500' : 'bg-slate-400'}`} style={{ height: `${Math.max(4, Math.round((Math.abs(m.ebitda) / maxBar) * 100))}%` }} />
                  </div>
                  <p className="text-[11px] font-bold text-center text-slate-700">{m.monthKey}</p>
                  <p className="text-[10px] text-center text-slate-500">{fmtRs(m.ebitda)}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Revenue Split: Venue vs Vendor vs CVP */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div>
            <h3 className="text-sm font-black text-slate-900">Revenue Split by Side</h3>
            <p className="text-xs text-slate-500">Venue vs Vendor vs CVP Fees</p>
          </div>
          {[
            { label: 'Venue Side (3 Streams)', val: sideSplit?.venueSideRevenue || 0, color: 'bg-amber-500' },
            { label: 'Vendor Side (3 Streams)', val: sideSplit?.vendorSideRevenue || 0, color: 'bg-indigo-500' },
            { label: 'CVP Non-Refundable Partner Fees', val: sideSplit?.cvpPartnerFeeRevenue || 0, color: 'bg-emerald-500' }
          ].map((row) => {
            const pct = kpis.grossRevenue > 0 ? Math.round((row.val / kpis.grossRevenue) * 100) : 0;
            return (
              <div key={row.label} className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-slate-700">{row.label}</span>
                  <span className="text-slate-900">{fmtRs(row.val)} ({pct}%)</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full ${row.color}`} style={{ width: `${Math.min(100, pct)}%` }} />
                </div>
              </div>
            );
          })}
          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
            <div className="flex justify-between"><span>Venue Booking Platform Fee:</span><strong className="text-slate-800">{fmtRs(streams.venueBookingPlatformFee)}</strong></div>
            <div className="flex justify-between" title={slabStatus?.venueOwnerSlabsAllZero ? 'Partner commission slabs are currently set to 0%' : ''}>
              <span>Venue Slab Commission {slabStatus?.venueOwnerSlabsAllZero ? '(0% slab)' : ''}:</span>
              <strong className="text-slate-800">{fmtRs(streams.venueBookingCommission)}</strong>
            </div>
            <div className="flex justify-between"><span>Venue Subscriptions:</span><strong className="text-slate-800">{fmtRs(streams.venueSubscription)}</strong></div>
            <div className="flex justify-between"><span>Vendor Booking Platform Fee:</span><strong className="text-slate-800">{fmtRs(streams.vendorBookingPlatformFee)}</strong></div>
            <div className="flex justify-between" title={slabStatus?.serviceVendorSlabsAllZero ? 'Partner commission slabs are currently set to 0%' : ''}>
              <span>Vendor Slab Commission {slabStatus?.serviceVendorSlabsAllZero ? '(0% slab)' : ''}:</span>
              <strong className="text-slate-800">{fmtRs(streams.vendorBookingCommission)}</strong>
            </div>
            <div className="flex justify-between"><span>Vendor Subscriptions:</span><strong className="text-slate-800">{fmtRs(streams.vendorSubscription)}</strong></div>
          </div>
        </div>
      </div>

      {/* 6-Line Income Stream Trend */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="mb-3">
          <h3 className="text-sm font-black text-slate-900">Revenue Trend by Income Stream (6 Lines)</h3>
          <p className="text-xs text-slate-500">Monthly comparison across Venue &amp; Vendor Platform Fees, Slab Commissions, and Subscriptions</p>
        </div>
        <SixStreamLineChart monthlySeries={monthlySeries} />
      </div>
    </div>
  );
}

export function FinanceRevenueTab({ data, loading, token, onRefresh }) {
  const [overrideSub, setOverrideSub] = useState(null);
  const [overrideForm, setOverrideForm] = useState({ action: 'extend', extendDays: 30, includeInRevenue: true, adminNote: '' });
  const [saving, setSaving] = useState(false);
  const [selectedStreamKey, setSelectedStreamKey] = useState('venueBookingPlatformFee');
  const [editingSlabs, setEditingSlabs] = useState(false);
  const [slabDraft, setSlabDraft] = useState(null);
  const [slabAuditNote, setSlabAuditNote] = useState('');
  const [savingSlabs, setSavingSlabs] = useState(false);

  useEffect(() => {
    if (data?.slabRules && !editingSlabs) {
      setSlabDraft(JSON.parse(JSON.stringify(data.slabRules)));
    }
  }, [data?.slabRules, editingSlabs]);

  if (loading || !data) {
    return <div className="p-8 text-center text-sm text-slate-400">Loading Revenue &amp; Subscriptions...</div>;
  }

  const {
    streams = {},
    monthlySeries = [],
    ledgerRows = [],
    activeSubscriptions = [],
    subscriptionCoupons = [],
    subscriptionPlans = {},
    slabRules = {}
  } = data;

  const streamCards = [
    { key: 'venueBookingPlatformFee', name: 'Venue Booking Platform Fee', payer: 'Customer', basis: 'Slab-based per booking', amount: streams.venueBookingPlatformFee, matchFn: (r) => r.recordType === 'venue_booking' && Number(r.platformFee || 0) > 0, amountFn: (r) => r.platformFee },
    { key: 'venueBookingCommission', name: 'Venue Booking Commission (Slab)', payer: 'Venue Owner', basis: 'Slab deduction at settlement', amount: streams.venueBookingCommission, matchFn: (r) => r.recordType === 'venue_booking' && Number(r.commissionAmount || 0) > 0, amountFn: (r) => r.commissionAmount },
    { key: 'venueSubscription', name: 'Venue Subscription', payer: 'Venue Owner', basis: 'Monthly / Yearly (net of coupons)', amount: streams.venueSubscription, matchFn: (r) => r.recordType === 'venue_subscription', amountFn: (r) => r.platformFee },
    { key: 'vendorBookingPlatformFee', name: 'Vendor Booking Platform Fee', payer: 'Customer', basis: 'Slab-based per booking', amount: streams.vendorBookingPlatformFee, matchFn: (r) => r.recordType === 'service_booking' && Number(r.platformFee || 0) > 0, amountFn: (r) => r.platformFee },
    { key: 'vendorBookingCommission', name: 'Vendor Booking Commission (Slab)', payer: 'Vendor', basis: 'Slab deduction at settlement', amount: streams.vendorBookingCommission, matchFn: (r) => r.recordType === 'service_booking' && Number(r.commissionAmount || 0) > 0, amountFn: (r) => r.commissionAmount },
    { key: 'vendorSubscription', name: 'Vendor Subscription', payer: 'Vendor', basis: 'Monthly / Yearly (net of coupons)', amount: streams.vendorSubscription, matchFn: (r) => r.recordType === 'vendor_subscription', amountFn: (r) => r.platformFee }
  ];

  const activeStream = streamCards.find((s) => s.key === selectedStreamKey) || streamCards[0];
  const drillRows = ledgerRows.filter(activeStream.matchFn);
  const recentMonths = monthlySeries.slice(-6);
  const maxStreamMonth = Math.max(1, ...recentMonths.map((m) => Number(m[activeStream.key] || 0)));

  const handleOverrideSubmit = async (e) => {
    e.preventDefault();
    if (!overrideSub || !overrideForm.adminNote.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/subscriptions/${overrideSub._id}/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(overrideForm)
      });
      const json = await res.json();
      if (json.success) {
        setOverrideSub(null);
        onRefresh?.();
      } else {
        alert(json.message || 'Override failed');
      }
    } finally {
      setSaving(false);
    }
  };

  const updateSlabRow = (field, idx, key, val) => {
    setSlabDraft((prev) => {
      const next = { ...(prev || {}) };
      const arr = [...(next[field] || [])];
      arr[idx] = { ...arr[idx], [key]: val };
      next[field] = arr;
      return next;
    });
  };

  const saveCommissionSlabs = async (e) => {
    e.preventDefault();
    if (!slabDraft) return;
    setSavingSlabs(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          platformSettingsUpdate: {
            venueCostSlabsEnabled: slabDraft.venueCostSlabsEnabled !== false,
            venueCostSlabs: slabDraft.venueCostSlabs,
            venueOwnerCostSlabsEnabled: slabDraft.venueOwnerCostSlabsEnabled !== false,
            venueOwnerCostSlabs: slabDraft.venueOwnerCostSlabs,
            serviceCostSlabsEnabled: slabDraft.serviceCostSlabsEnabled !== false,
            serviceCostSlabs: slabDraft.serviceCostSlabs,
            serviceVendorCostSlabsEnabled: slabDraft.serviceVendorCostSlabsEnabled !== false,
            serviceVendorCostSlabs: slabDraft.serviceVendorCostSlabs
          },
          auditNote: slabAuditNote.trim() || 'Updated Commission & Platform Fee Slabs from Revenue Rule Config'
        })
      });
      const json = await res.json();
      if (json.success) {
        setEditingSlabs(false);
        setSlabAuditNote('');
        onRefresh?.();
      } else {
        alert(json.message || 'Failed to update slab rules');
      }
    } finally {
      setSavingSlabs(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 2.1 6 Income Streams (Cards + Per-Stream Trend + Drill-Down List) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900">2.1 Six Standardized Income Streams + Non-Refundable Partner Fees</h3>
            <p className="text-[11px] text-slate-500">Click any stream card below to view its monthly trend and drill-down transaction list.</p>
          </div>
          <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            CVP Non-Refundable Partner Fees: {fmtRs(streams.cvpPartnerFees)}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {streamCards.map((s) => {
            const isSel = s.key === activeStream.key;
            const sparkMax = Math.max(1, ...recentMonths.map((m) => Number(m[s.key] || 0)));
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setSelectedStreamKey(s.key)}
                className={`text-left rounded-2xl border p-4 shadow-sm transition-all ${
                  isSel ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-200' : 'bg-white border-slate-200 hover:border-amber-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">{s.payer} • {s.basis}</p>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${isSel ? 'text-amber-700' : 'text-slate-300'}`} />
                </div>
                <p className="text-sm font-black text-slate-900 mt-1">{s.name}</p>
                <div className="flex items-end justify-between gap-2 mt-2">
                  <p className="text-2xl font-black text-slate-900">{fmtRs(s.amount)}</p>
                  {recentMonths.length > 0 && (
                    <div className="flex items-end gap-1 h-7">
                      {recentMonths.map((m) => {
                        const v = Number(m[s.key] || 0);
                        return (
                          <span
                            key={m.monthKey}
                            title={`${m.monthKey}: ${fmtRs(v)}`}
                            className={`w-2 rounded-t ${isSel ? 'bg-amber-600' : 'bg-slate-300'}`}
                            style={{ height: `${Math.max(12, Math.round((v / sparkMax) * 100))}%` }}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Stream Trend + Drill-down Transaction List */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black text-slate-900">{activeStream.name} — Monthly Trend &amp; Drill-Down ({drillRows.length} transactions)</h4>
              <p className="text-[11px] text-slate-500">Total in period: <strong>{fmtRs(activeStream.amount)}</strong></p>
            </div>
            {recentMonths.length > 0 && (
              <div className="flex items-end gap-2">
                {recentMonths.map((m) => {
                  const val = Number(m[activeStream.key] || 0);
                  const pct = Math.max(8, Math.round((val / maxStreamMonth) * 100));
                  return (
                    <div key={m.monthKey} className="text-center">
                      <div className="h-12 w-7 bg-slate-50 border border-slate-100 rounded flex items-end justify-center p-0.5">
                        <div className="w-4 bg-amber-500 rounded-t" style={{ height: `${pct}%` }} title={`${m.monthKey}: ${fmtRs(val)}`} />
                      </div>
                      <span className="text-[9px] font-bold text-slate-500">{m.monthKey.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b">
                <tr>
                  <th className="text-left px-3 py-2">Ref / Date</th>
                  <th className="text-left px-3 py-2">Venue / Service</th>
                  <th className="text-left px-3 py-2">Source</th>
                  <th className="text-left px-3 py-2">Customer Paid</th>
                  <th className="text-right px-3 py-2">Stream Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drillRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">No non-zero transactions for this income stream in the selected filter range.</td>
                  </tr>
                ) : drillRows.slice(0, 50).map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-bold">
                      {r.referenceNumber}
                      <span className="block font-sans font-normal text-[10px] text-slate-400">{new Date(r.createdAt).toLocaleDateString('en-IN')}</span>
                    </td>
                    <td className="px-3 py-2">
                      <p className="font-bold text-slate-900">{r.title}</p>
                      <p className="text-[10px] text-slate-500">{r.customerName} • {r.city || '—'}</p>
                    </td>
                    <td className="px-3 py-2 uppercase font-bold text-[10px] text-amber-700">{r.onboardedBy}</td>
                    <td className="px-3 py-2 font-semibold">{fmtRs(r.customerPaid)}</td>
                    <td className="px-3 py-2 text-right font-black text-emerald-700">{fmtRs(activeStream.amountFn(r))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 2.2 Subscription Management + Coupons */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900">2.2 Subscription Management &amp; Admin Revenue Controls</h3>
            <p className="text-xs text-slate-500">Complimentary / Non-Revenue Admin grants (Include in Finance Revenue = No) are excluded from Revenue &amp; P&amp;L.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/admin/coupons" className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold hover:bg-amber-100">
              Subscription Coupons ({subscriptionCoupons.length})
            </Link>
            <Link href="/admin/subscriptions" className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
              Assign / Manage Plans
            </Link>
          </div>
        </div>

        {(subscriptionPlans.venue?.length > 0 || subscriptionPlans.vendor?.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>
              <p className="font-black text-slate-800 mb-1">Venue Owner Plans Catalog</p>
              <div className="flex flex-wrap gap-1.5">
                {(subscriptionPlans.venue || []).map((pl) => (
                  <span key={pl.planId} className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-semibold">
                    {pl.name}: {fmtRs(pl.offerPrice ?? pl.price)} ({pl.durationDays}d)
                  </span>
                ))}
              </div>
            </div>
            <div>
              <p className="font-black text-slate-800 mb-1">Service Vendor Plans Catalog</p>
              <div className="flex flex-wrap gap-1.5">
                {(subscriptionPlans.vendor || []).map((pl) => (
                  <span key={pl.planId} className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-semibold">
                    {pl.name}: {fmtRs(pl.offerPrice ?? pl.price)} ({pl.durationDays}d)
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
              <tr>
                <th className="text-left px-3 py-2.5">Partner / Target</th>
                <th className="text-left px-3 py-2.5">Plan</th>
                <th className="text-left px-3 py-2.5">Amount / Coupon</th>
                <th className="text-left px-3 py-2.5">Revenue Flag</th>
                <th className="text-left px-3 py-2.5">Status / Expiry</th>
                <th className="text-right px-3 py-2.5">Override</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeSubscriptions.slice(0, 25).map((sub) => (
                <tr key={sub._id} className="hover:bg-slate-50/80">
                  <td className="px-3 py-2.5">
                    <p className="font-bold text-slate-900">{sub.owner?.name || 'Partner'}</p>
                    <p className="text-[11px] text-slate-500">{sub.subscriberRole === 'vendor' ? sub.service?.title : sub.venue?.businessName} ({sub.subscriptionId})</p>
                  </td>
                  <td className="px-3 py-2.5 font-bold uppercase text-amber-700">{sub.plan}</td>
                  <td className="px-3 py-2.5">
                    <p className="font-bold text-slate-900">{fmtRs(sub.totalAmount ?? sub.amount)}</p>
                    {sub.coupon?.code ? <p className="text-[10px] text-emerald-700">Coupon {sub.coupon.code} (-{fmtRs(sub.coupon.discountAmount)})</p> : null}
                  </td>
                  <td className="px-3 py-2.5">
                    {sub.includeInRevenue === false ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">Excluded (Grant)</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">In Revenue</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="font-bold capitalize">{sub.status}</span>
                    <span className="block text-[10px] text-slate-500">{sub.expiryDate ? new Date(sub.expiryDate).toLocaleDateString('en-IN') : 'Forever'}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setOverrideSub(sub);
                        setOverrideForm({ action: 'extend', extendDays: 30, includeInRevenue: sub.includeInRevenue !== false, adminNote: '' });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700"
                    >
                      Manual Override
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2.3 Revenue Rule Configuration (Slab-Based, Inline Editable + Audited) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900">2.3 Slab-Based Commission &amp; Platform Fee Configuration</h3>
            <p className="text-xs text-slate-500">Edit Customer Platform Fees or Venue/Vendor Settlement Commissions directly below (changes apply to new bookings &amp; log in Audit Trail).</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (!editingSlabs) setSlabDraft(JSON.parse(JSON.stringify(slabRules)));
                setEditingSlabs((v) => !v);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
            >
              {editingSlabs ? 'Cancel Edit' : 'Edit Commission & Fee Slabs'}
            </button>
            <Link href="/admin/platform-settings" className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700">
              Full Platform Settings
            </Link>
          </div>
        </div>

        {editingSlabs && slabDraft ? (
          <form onSubmit={saveCommissionSlabs} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {[
                { title: 'Venue Customer Platform Fee Slabs', field: 'venueCostSlabs', flag: 'venueCostSlabsEnabled' },
                { title: 'Venue Owner Commission (Settlement) Slabs', field: 'venueOwnerCostSlabs', flag: 'venueOwnerCostSlabsEnabled' },
                { title: 'Vendor Customer Platform Fee Slabs', field: 'serviceCostSlabs', flag: 'serviceCostSlabsEnabled' },
                { title: 'Vendor Commission (Settlement) Slabs', field: 'serviceVendorCostSlabs', flag: 'serviceVendorCostSlabsEnabled' }
              ].map((blk) => (
                <div key={blk.field} className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="font-black text-slate-900">{blk.title}</p>
                    <label className="inline-flex items-center gap-1.5 font-bold text-[11px]">
                      <input
                        type="checkbox"
                        checked={slabDraft[blk.flag] !== false}
                        onChange={(e) => setSlabDraft((p) => ({ ...p, [blk.flag]: e.target.checked }))}
                      />
                      Enabled
                    </label>
                  </div>
                  <div className="space-y-1.5">
                    {(slabDraft[blk.field] || []).map((r, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded-lg border border-slate-200">
                        <span className="col-span-5 text-[11px] font-semibold text-slate-700 truncate" title={r.label}>{r.label}</span>
                        <select
                          className="col-span-3 border rounded px-1.5 py-1 text-[11px]"
                          value={r.feeType || 'percentage'}
                          onChange={(e) => updateSlabRow(blk.field, idx, 'feeType', e.target.value)}
                        >
                          <option value="percentage">%</option>
                          <option value="fixed">₹</option>
                        </select>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          className="col-span-2 border rounded px-1.5 py-1 text-[11px] font-bold"
                          value={r.feeValue ?? 0}
                          onChange={(e) => updateSlabRow(blk.field, idx, 'feeValue', Number(e.target.value))}
                        />
                        <label className="col-span-2 flex items-center justify-end gap-1 text-[10px]">
                          <input
                            type="checkbox"
                            checked={r.isActive !== false}
                            onChange={(e) => updateSlabRow(blk.field, idx, 'isActive', e.target.checked)}
                          />
                          On
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                placeholder="Audit note (e.g. Updated Vendor commission to 5% promo)"
                value={slabAuditNote}
                onChange={(e) => setSlabAuditNote(e.target.value)}
                className="flex-1 min-w-[240px] border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
              <button type="submit" disabled={savingSlabs} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> {savingSlabs ? 'Saving...' : 'Save Slabs & Write Audit Log'}
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {[
              { title: 'Venue Customer Platform Fee Slabs', enabled: slabRules.venueCostSlabsEnabled !== false, rows: slabRules.venueCostSlabs || [] },
              { title: 'Venue Owner Settlement Slabs', enabled: slabRules.venueOwnerCostSlabsEnabled !== false, rows: slabRules.venueOwnerCostSlabs || [] },
              { title: 'Vendor Customer Platform Fee Slabs', enabled: slabRules.serviceCostSlabsEnabled !== false, rows: slabRules.serviceCostSlabs || [] },
              { title: 'Vendor Settlement Slabs', enabled: slabRules.serviceVendorCostSlabsEnabled !== false, rows: slabRules.serviceVendorCostSlabs || [] }
            ].map((blk) => (
              <div key={blk.title} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <p className="font-black text-slate-800">{blk.title}</p>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${blk.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                    {blk.enabled ? 'Active' : 'Disabled'}
                  </span>
                </div>
                <div className="space-y-1">
                  {blk.rows.slice(0, 8).map((r, idx) => (
                    <div key={idx} className="flex justify-between text-[11px] text-slate-600">
                      <span>{r.label}</span>
                      <strong className="text-slate-900">{r.feeType === 'fixed' ? fmtRs(r.feeValue) : `${r.feeValue}%`} (+{Number(r.cgst || 0) + Number(r.sgst || 0)}% GST)</strong>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {overrideSub && (
        <div className="fixed inset-0 z-[130] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleOverrideSubmit} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h4 className="text-sm font-black">Subscription Manual Override — {overrideSub.subscriptionId}</h4>
              <button type="button" onClick={() => setOverrideSub(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="font-bold block mb-1">Action</label>
                <select className="w-full border rounded-xl px-2.5 py-2" value={overrideForm.action} onChange={(e) => setOverrideForm((p) => ({ ...p, action: e.target.value }))}>
                  <option value="extend">Extend Validity</option>
                  <option value="waive">Waive Charges (₹0)</option>
                  <option value="suspend">Suspend Subscription</option>
                  <option value="reactivate">Reactivate</option>
                </select>
              </div>
              {overrideForm.action === 'extend' && (
                <div>
                  <label className="font-bold block mb-1">Extend Days</label>
                  <input type="number" min={1} className="w-full border rounded-xl px-2.5 py-2" value={overrideForm.extendDays} onChange={(e) => setOverrideForm((p) => ({ ...p, extendDays: Number(e.target.value) }))} />
                </div>
              )}
            </div>
            <label className="flex items-center gap-2 text-xs font-bold bg-amber-50 p-2.5 rounded-xl border border-amber-200">
              <input type="checkbox" checked={overrideForm.includeInRevenue} onChange={(e) => setOverrideForm((p) => ({ ...p, includeInRevenue: e.target.checked }))} />
              Include in Finance Revenue (Yes / No)
            </label>
            <div>
              <label className="text-xs font-bold block mb-1">Mandatory Admin Note *</label>
              <textarea required rows={2} className="w-full border rounded-xl p-2.5 text-xs" placeholder="Reason for manual subscription override..." value={overrideForm.adminNote} onChange={(e) => setOverrideForm((p) => ({ ...p, adminNote: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOverrideSub(null)} className="px-4 py-2 text-xs font-bold text-slate-500">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold">{saving ? 'Saving...' : 'Apply & Audit'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FinancePnLTab({ data, loading }) {
  if (loading || !data) {
    return <div className="p-8 text-center text-sm text-slate-400">Loading P&amp;L Statement...</div>;
  }
  const { waterfall: w, expensesByCategory = {}, projectedVsActual = {}, unitEconomics = {} } = data;
  const rows = [
    { label: 'GMV (Gross Merchandise Value)', value: w.gmv, bold: true },
    { label: '− Customer Discounts & Refunds', value: -w.discountsAndRefunds },
    { label: '= Net GMV', value: w.netGmv, bold: true, highlight: 'bg-slate-50' },
    { label: '+ Booking Platform Fees (Venue + Vendor)', value: w.platformFeesTotal },
    { label: '+ Booking Slab Commissions (Venue + Vendor)', value: w.commissionsSlabTotal },
    { label: '+ Subscriptions (Venue + Vendor, net of coupons & grants)', value: w.subscriptionsTotal },
    { label: '+ CVP Non-Refundable Partner Fees', value: w.cvpPartnerFeesTotal },
    { label: '= Gross Revenue', value: w.grossRevenue, bold: true, highlight: 'bg-amber-50' },
    { label: '− Partner Payouts (CVP 30%/20% + Ambassador ₹200/₹300 + 25%)', value: -w.partnerPayouts },
    { label: '= Net Revenue', value: w.netRevenue, bold: true, highlight: 'bg-emerald-50' },
    { label: '− Operating Expenses (Approved)', value: -w.operatingExpenses },
    { label: '= EBITDA', value: w.ebitda, bold: true, highlight: w.ebitda >= 0 ? 'bg-emerald-100/70' : 'bg-rose-100/70' }
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-black text-slate-900 mb-3">6. Auto-Generated P&amp;L Statement</h3>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
            {rows.map((r) => (
              <div key={r.label} className={`flex justify-between px-4 py-2.5 ${r.highlight || ''} ${r.bold ? 'font-black text-slate-900' : 'text-slate-700'}`}>
                <span>{r.label}</span>
                <span>{r.value < 0 ? `− ${fmtRs(Math.abs(r.value))}` : fmtRs(r.value)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-2 text-xs">
            <h4 className="text-sm font-black text-slate-900">Actual vs. Projected</h4>
            <div className="flex justify-between"><span>Projected Revenue:</span><strong>{fmtRs(projectedVsActual.projectedRevenue)}</strong></div>
            <div className="flex justify-between"><span>Actual Gross Revenue:</span><strong className="text-emerald-700">{fmtRs(projectedVsActual.actualRevenue)}</strong></div>
            <div className="flex justify-between"><span>Projected Expenses:</span><strong>{fmtRs(projectedVsActual.projectedExpenses)}</strong></div>
            <div className="flex justify-between"><span>Actual Expenses:</span><strong className="text-rose-700">{fmtRs(projectedVsActual.actualExpenses)}</strong></div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-2 text-xs">
            <h4 className="text-sm font-black text-slate-900">Unit Economics</h4>
            <div className="flex justify-between"><span>Total Booking Txns:</span><strong>{unitEconomics.totalTransactions}</strong></div>
            <div className="flex justify-between"><span>Avg Booking Value:</span><strong>{fmtRs(unitEconomics.avgBookingValue)}</strong></div>
            <div className="flex justify-between"><span>Avg Gross Rev / Txn:</span><strong>{fmtRs(unitEconomics.avgGrossRevenuePerTx)}</strong></div>
            <div className="flex justify-between"><span>Contribution Margin / Txn:</span><strong className="text-emerald-700">{fmtRs(unitEconomics.avgNetContributionPerTx)}</strong></div>
            <div className="flex justify-between"><span>Effective Take Rate:</span><strong>{unitEconomics.effectiveTakeRate}%</strong></div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-1.5 text-xs">
            <h4 className="text-sm font-black text-slate-900 mb-1">Expenses by Category</h4>
            {Object.entries(expensesByCategory).map(([cat, amt]) => (
              <div key={cat} className="flex justify-between text-slate-600">
                <span>{cat}</span>
                <strong className="text-slate-900">{fmtRs(amt)}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
