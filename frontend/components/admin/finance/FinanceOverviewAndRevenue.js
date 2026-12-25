'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  IndianRupee, TrendingUp, Wallet, ArrowUpRight, ShieldCheck,
  CheckCircle2, Sliders, Crown, AlertCircle, X
} from 'lucide-react';

const fmtRs = (n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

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
    </div>
  );
}

export function FinanceRevenueTab({ data, loading, token, onRefresh }) {
  const [overrideSub, setOverrideSub] = useState(null);
  const [overrideForm, setOverrideForm] = useState({ action: 'extend', extendDays: 30, includeInRevenue: true, adminNote: '' });
  const [saving, setSaving] = useState(false);

  if (loading || !data) {
    return <div className="p-8 text-center text-sm text-slate-400">Loading Revenue &amp; Subscriptions...</div>;
  }

  const { streams = {}, activeSubscriptions = [], subscriptionCoupons = [], slabRules = {} } = data;
  const streamCards = [
    { name: 'Venue Booking Platform Fee', payer: 'Customer', basis: 'Slab-based per booking', amount: streams.venueBookingPlatformFee },
    { name: 'Venue Booking Commission (Slab)', payer: 'Venue Owner', basis: 'Slab deduction at settlement', amount: streams.venueBookingCommission },
    { name: 'Venue Subscription', payer: 'Venue Owner', basis: 'Monthly / Yearly (net of coupons)', amount: streams.venueSubscription },
    { name: 'Vendor Booking Platform Fee', payer: 'Customer', basis: 'Slab-based per booking', amount: streams.vendorBookingPlatformFee },
    { name: 'Vendor Booking Commission (Slab)', payer: 'Vendor', basis: 'Slab deduction at settlement', amount: streams.vendorBookingCommission },
    { name: 'Vendor Subscription', payer: 'Vendor', basis: 'Monthly / Yearly (net of coupons)', amount: streams.vendorSubscription }
  ];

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

  return (
    <div className="space-y-6">
      {/* 2.1 6 Income Streams */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-black text-slate-900">2.1 Six Standardized Income Streams + Non-Refundable Partner Fees</h3>
          <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            CVP Non-Refundable Partner Fees: {fmtRs(streams.cvpPartnerFees)}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {streamCards.map((s) => (
            <div key={s.name} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">{s.payer} • {s.basis}</p>
              <p className="text-sm font-black text-slate-900 mt-1">{s.name}</p>
              <p className="text-2xl font-black text-slate-900 mt-2">{fmtRs(s.amount)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 2.2 Subscription Management + Coupons */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900">2.2 Subscription Management &amp; Admin Revenue Controls</h3>
            <p className="text-xs text-slate-500">Complimentary / Non-Revenue Admin grants (`includeInRevenue: false`) are excluded from Revenue &amp; P&amp;L.</p>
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

      {/* 2.3 Revenue Rule Configuration (Slab-Based) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-black text-slate-900">2.3 Slab-Based Commission &amp; Platform Fee Configuration</h3>
            <p className="text-xs text-slate-500">Customer Platform Fees and Venue/Vendor deductions both follow configured cost slabs.</p>
          </div>
          <Link href="/admin/platform-settings" className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700">
            Configure Slabs
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {[
            { title: 'Venue Customer Platform Fee Slabs', rows: slabRules.venueCostSlabs || [] },
            { title: 'Venue Owner Settlement Slabs', rows: slabRules.venueOwnerCostSlabs || [] },
            { title: 'Vendor Customer Platform Fee Slabs', rows: slabRules.serviceCostSlabs || [] },
            { title: 'Vendor Settlement Slabs', rows: slabRules.serviceVendorCostSlabs || [] }
          ].map((blk) => (
            <div key={blk.title} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="font-black text-slate-800 mb-2">{blk.title}</p>
              <div className="space-y-1">
                {blk.rows.slice(0, 6).map((r, idx) => (
                  <div key={idx} className="flex justify-between text-[11px] text-slate-600">
                    <span>{r.label}</span>
                    <strong className="text-slate-900">{r.feeType === 'fixed' ? fmtRs(r.feeValue) : `${r.feeValue}%`} (+{Number(r.cgst || 0) + Number(r.sgst || 0)}% GST)</strong>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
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
