'use client';

import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Download, RefreshCw, Plus, X, Printer } from 'lucide-react';
import { downloadCsv } from '@/lib/csvExport';

const fmtRs = (n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

export function FinanceLedgerTab({ data, loading }) {
  const [expanded, setExpanded] = useState({});
  const [sideFilter, setSideFilter] = useState('all');
  const [search, setSearch] = useState('');

  if (loading || !data) return <div className="p-8 text-center text-sm text-slate-400">Loading Ledger...</div>;
  const rows = (data.rows || []).filter((r) => {
    if (sideFilter !== 'all' && r.side !== sideFilter) return false;
    if (search) {
      return `${r.referenceNumber} ${r.title} ${r.customerName} ${r.partnerName} ${r.city} ${r.paymentId}`.toLowerCase().includes(search.toLowerCase());
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-4 rounded-2xl border border-slate-200">
        <div className="flex gap-2">
          {['all', 'venue', 'vendor'].map((s) => (
            <button key={s} type="button" onClick={() => setSideFilter(s)} className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize ${sideFilter === s ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
              {s === 'all' ? 'All Sides' : `${s} Side`}
            </button>
          ))}
        </div>
        <input placeholder="Search booking / ref / payment ID / city..." value={search} onChange={(e) => setSearch(e.target.value)} className="px-3 py-1.5 border rounded-xl text-xs w-64" />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600 uppercase border-b">
            <tr>
              <th className="text-left px-3 py-2.5">Ref / Date</th>
              <th className="text-left px-3 py-2.5">Title &amp; Side</th>
              <th className="text-left px-3 py-2.5">Onboarded By</th>
              <th className="text-left px-3 py-2.5">Customer Paid</th>
              <th className="text-left px-3 py-2.5">Platform Fee</th>
              <th className="text-left px-3 py-2.5">Slab Comm.</th>
              <th className="text-left px-3 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.slice(0, 100).map((r) => {
              const isOpen = Boolean(expanded[r._id]);
              return (
                <Fragment key={r._id}>
                  <tr onClick={() => setExpanded((p) => ({ ...p, [r._id]: !p[r._id] }))} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-900 flex items-center gap-1">
                      {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      {r.referenceNumber}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-bold text-slate-900">{r.title}</p>
                      <p className="text-[10px] text-slate-500 uppercase">{r.recordType.replace('_', ' ')} • {r.city || '—'}</p>
                    </td>
                    <td className="px-3 py-2.5 font-bold uppercase text-amber-700">{r.onboardedBy}</td>
                    <td className="px-3 py-2.5 font-black">{fmtRs(r.customerPaid)}</td>
                    <td className="px-3 py-2.5 font-bold text-emerald-700">{fmtRs(r.platformFee)}</td>
                    <td className="px-3 py-2.5 font-bold">{fmtRs(r.commissionAmount)}</td>
                    <td className="px-3 py-2.5 uppercase font-bold text-[10px]">{r.paymentStatus}</td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-amber-50/40">
                      <td colSpan={7} className="px-6 py-3 text-[11px] space-y-1">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div><span className="text-slate-500 block">Customer Paid (Paise)</span><strong>{fmtRs(r.customerPaid)} ({r.customerPaidPaise} p)</strong></div>
                          <div><span className="text-slate-500 block">Platform Fee + GST</span><strong>{fmtRs(r.platformFee)} + {fmtRs(r.platformFeeGst)}</strong></div>
                          <div><span className="text-slate-500 block">Slab Deduction + Net Partner Payout</span><strong>{fmtRs(r.commissionAmount)} / Net {fmtRs(r.netPartnerPayout)}</strong></div>
                          <div><span className="text-slate-500 block">Platform Fee Allocation Ledger</span><strong>Retained {fmtRs(r.platformRetainedShare)} • CVP {fmtRs(r.cvpAllocation)} • Amb {fmtRs(r.ambassadorAllocation)}</strong></div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FinanceReconciliationTab({ data, loading, token, onRefresh }) {
  const [running, setRunning] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [showCsv, setShowCsv] = useState(false);

  if (loading || !data) return <div className="p-8 text-center text-sm text-slate-400">Loading Reconciliation...</div>;
  const { summary = {}, records = [] } = data;

  const runAutoReconcile = async () => {
    setRunning(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/reconciliation/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rows: [] })
      });
      const json = await res.json();
      if (!json.success) alert(json.message || 'Reconciliation failed');
      else onRefresh?.();
    } finally {
      setRunning(false);
    }
  };

  const runCsvImport = async (e) => {
    e.preventDefault();
    const lines = csvText.trim().split('\n').filter(Boolean);
    const parsed = lines.map((line) => {
      const [paymentId, orderId, amountRupees, settlementId] = line.split(',').map((s) => s.trim());
      return { paymentId, orderId, amount: Number(amountRupees || 0), settlementId };
    }).filter((r) => r.paymentId || r.orderId);
    setRunning(true);
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/reconciliation/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rows: parsed, source: 'manual_csv' })
      });
      setShowCsv(false);
      setCsvText('');
      onRefresh?.();
    } finally {
      setRunning(false);
    }
  };

  const markStatus = async (id, status) => {
    const note = window.prompt('Review note:');
    if (note === null) return;
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/reconciliation/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status, note })
    });
    onRefresh?.();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-4 rounded-2xl border border-slate-200">
        <div className="flex gap-3 text-xs font-bold">
          <span>Matched: <strong className="text-emerald-700">{summary.matched || 0}</strong></span>
          <span>Unmatched: <strong className="text-rose-700">{summary.unmatched || 0}</strong></span>
          <span>Under Review: <strong className="text-amber-700">{summary.underReview || 0}</strong></span>
          <span>Resolved: <strong className="text-slate-700">{summary.resolved || 0}</strong></span>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowCsv(true)} className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold">Import Settlement CSV</button>
          <button type="button" disabled={running} onClick={runAutoReconcile} className="px-3.5 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold flex items-center gap-1">
            <RefreshCw className={`w-3.5 h-3.5 ${running ? 'animate-spin' : ''}`} /> Reconcile Razorpay Payments
          </button>
          <button
            type="button"
            onClick={() => downloadCsv('reconciliation-report', ['Batch', 'Payment ID', 'Order ID', 'Booking Ref', 'RZP (INR)', 'Ledger (INR)', 'Variance (INR)', 'Discrepancy', 'Status'], records.map((r) => [r.batchId, r.razorpayPaymentId, r.razorpayOrderId, r.bookingNumber, r.razorpayAmountPaise / 100, r.ledgerAmountPaise / 100, r.variancePaise / 100, r.discrepancyType, r.status]))}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1"
          >
            <Printer className="w-3.5 h-3.5" /> PDF / Print
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600 uppercase border-b">
            <tr>
              <th className="text-left px-3 py-2">Payment / Order ID</th>
              <th className="text-left px-3 py-2">Ledger Ref</th>
              <th className="text-left px-3 py-2">Razorpay Amt</th>
              <th className="text-left px-3 py-2">Ledger Amt</th>
              <th className="text-left px-3 py-2">Discrepancy</th>
              <th className="text-right px-3 py-2">Review</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {records.length === 0 ? <tr><td colSpan={6} className="py-8 text-center text-slate-400">Run reconciliation above to match Razorpay settlements against ledger.</td></tr> : records.map((r) => (
              <tr key={r._id}>
                <td className="px-3 py-2 font-mono text-[11px]">{r.razorpayPaymentId || '—'}<span className="block text-slate-400">{r.razorpayOrderId}</span></td>
                <td className="px-3 py-2 font-bold">{r.bookingNumber || 'Unlinked'}</td>
                <td className="px-3 py-2 font-bold">{fmtRs(r.razorpayAmountPaise / 100)}</td>
                <td className="px-3 py-2 font-bold">{fmtRs(r.ledgerAmountPaise / 100)}</td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${r.status === 'matched' || r.status === 'resolved' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                    {r.status} ({r.discrepancyType})
                  </span>
                </td>
                <td className="px-3 py-2 text-right space-x-1">
                  {r.status !== 'resolved' && r.status !== 'matched' && (
                    <button type="button" onClick={() => markStatus(r._id, 'resolved')} className="px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-bold">Mark Resolved</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showCsv && (
        <div className="fixed inset-0 z-[130] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={runCsvImport} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <h4 className="text-sm font-black">Paste CSV Rows (`paymentId, orderId, amountInRupees, settlementId`)</h4>
            <textarea rows={5} className="w-full border rounded-xl p-2 font-mono" placeholder="pay_ABC123, order_XYZ789, 5000, setl_001" value={csvText} onChange={(e) => setCsvText(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCsv(false)} className="px-3 py-1.5 font-bold text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-amber-600 text-white font-bold">Match Rows</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FinanceDisputesTab({ data, loading, token, onRefresh }) {
  const [showNew, setShowNew] = useState(false);
  const [newForm, setNewForm] = useState({ bookingType: 'venue', bookingNumber: '', reason: '', claimedAmount: '' });
  const [resolveTarget, setResolveTarget] = useState(null);
  const [resForm, setResForm] = useState({ status: 'resolved', resolutionAction: 'partial_refund', resolvedRefundAmount: 0, resolvedReleaseAmount: 0, partnerPayoutOffset: 0, adminNote: '' });

  if (loading || !data) return <div className="p-8 text-center text-sm text-slate-400">Loading Disputes...</div>;
  const disputes = data.disputes || [];

  const createDispute = async (e) => {
    e.preventDefault();
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/disputes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(newForm)
    });
    const j = await res.json();
    if (j.success) { setShowNew(false); onRefresh?.(); } else alert(j.message);
  };

  const resolveDispute = async (e) => {
    e.preventDefault();
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/disputes/${resolveTarget._id}/resolve`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(resForm)
    });
    const j = await res.json();
    if (j.success) { setResolveTarget(null); onRefresh?.(); } else alert(j.message);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center bg-white p-4 rounded-2xl border border-slate-200">
        <div>
          <h3 className="text-sm font-black text-slate-900">9. Disputes &amp; Refunds (Open → Under Review → Resolved → Closed)</h3>
          <p className="text-xs text-slate-500">Every resolution requires a mandatory admin note and records payout offset/reversal.</p>
        </div>
        <button type="button" onClick={() => setShowNew(true)} className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold flex items-center gap-1"><Plus className="w-4 h-4" /> Log Dispute</button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600 uppercase border-b">
            <tr>
              <th className="text-left px-3 py-2">Dispute # / Booking</th>
              <th className="text-left px-3 py-2">Reason</th>
              <th className="text-left px-3 py-2">Claimed</th>
              <th className="text-left px-3 py-2">Resolution / Offset</th>
              <th className="text-left px-3 py-2">Status</th>
              <th className="text-right px-3 py-2">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {disputes.length === 0 ? <tr><td colSpan={6} className="py-8 text-center text-slate-400">No disputes logged.</td></tr> : disputes.map((d) => (
              <tr key={d._id}>
                <td className="px-3 py-2.5 font-mono font-bold">{d.disputeNumber}<span className="block text-[10px] text-slate-500">{d.bookingType} • {d.bookingNumber}</span></td>
                <td className="px-3 py-2.5">{d.reason}<span className="block text-[10px] text-slate-500">{d.mandatoryNote}</span></td>
                <td className="px-3 py-2.5 font-bold">{fmtRs(d.claimedAmount)}</td>
                <td className="px-3 py-2.5">{d.resolutionAction} • Refund {fmtRs(d.resolvedRefundAmount)} • Offset {fmtRs(d.partnerPayoutOffset)}</td>
                <td className="px-3 py-2.5"><span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold uppercase">{d.status}</span></td>
                <td className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => { setResolveTarget(d); setResForm({ status: 'resolved', resolutionAction: 'partial_refund', resolvedRefundAmount: d.claimedAmount, resolvedReleaseAmount: 0, partnerPayoutOffset: 0, adminNote: '' }); }} className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[10px]">
                    Resolve
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showNew && (
        <div className="fixed inset-0 z-[130] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={createDispute} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <h4 className="text-sm font-black">Log New Dispute</h4>
            <select className="w-full border rounded-xl px-2.5 py-2" value={newForm.bookingType} onChange={(e) => setNewForm((p) => ({ ...p, bookingType: e.target.value }))}>
              <option value="venue">Venue Booking</option>
              <option value="service">Vendor Service Booking</option>
            </select>
            <input required placeholder="Booking Number (e.g. RM-2026-...)" className="w-full border rounded-xl px-2.5 py-2" value={newForm.bookingNumber} onChange={(e) => setNewForm((p) => ({ ...p, bookingNumber: e.target.value }))} />
            <input required placeholder="Dispute Reason" className="w-full border rounded-xl px-2.5 py-2" value={newForm.reason} onChange={(e) => setNewForm((p) => ({ ...p, reason: e.target.value }))} />
            <input type="number" placeholder="Claimed Amount (₹)" className="w-full border rounded-xl px-2.5 py-2" value={newForm.claimedAmount} onChange={(e) => setNewForm((p) => ({ ...p, claimedAmount: Number(e.target.value) }))} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowNew(false)} className="px-3 py-1.5 font-bold text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-amber-600 text-white font-bold">Open Dispute</button>
            </div>
          </form>
        </div>
      )}

      {resolveTarget && (
        <div className="fixed inset-0 z-[130] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={resolveDispute} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <h4 className="text-sm font-black">Resolve Dispute — {resolveTarget.disputeNumber}</h4>
            <div className="grid grid-cols-2 gap-2">
              <select className="border rounded-xl px-2.5 py-2" value={resForm.status} onChange={(e) => setResForm((p) => ({ ...p, status: e.target.value }))}>
                <option value="under_review">Under Review</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
              <select className="border rounded-xl px-2.5 py-2" value={resForm.resolutionAction} onChange={(e) => setResForm((p) => ({ ...p, resolutionAction: e.target.value }))}>
                <option value="full_refund">Full Refund</option>
                <option value="partial_refund">Partial Refund</option>
                <option value="release_to_venue">Release to Venue/Vendor</option>
                <option value="split">Split Resolution</option>
              </select>
              <div>
                <label className="font-bold block mb-1">Refund Amount (₹)</label>
                <input type="number" className="w-full border rounded-xl px-2.5 py-2" value={resForm.resolvedRefundAmount} onChange={(e) => setResForm((p) => ({ ...p, resolvedRefundAmount: Number(e.target.value) }))} />
              </div>
              <div>
                <label className="font-bold block mb-1">Partner Payout Offset (₹)</label>
                <input type="number" className="w-full border rounded-xl px-2.5 py-2" value={resForm.partnerPayoutOffset} onChange={(e) => setResForm((p) => ({ ...p, partnerPayoutOffset: Number(e.target.value) }))} />
              </div>
            </div>
            <textarea required rows={2} placeholder="Mandatory Admin Resolution Note *" className="w-full border rounded-xl p-2" value={resForm.adminNote} onChange={(e) => setResForm((p) => ({ ...p, adminNote: e.target.value }))} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResolveTarget(null)} className="px-3 py-1.5 font-bold text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-amber-600 text-white font-bold">Save Resolution</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FinanceReportsTab({ data, loading }) {
  if (loading || !data) return <div className="p-8 text-center text-sm text-slate-400">Loading Reports...</div>;
  const r = data.reports || {};
  const reportList = [
    { id: 'stream', name: '1. Revenue by Stream', summary: `${(r.revenueByStream || []).length} monthly buckets`, exportFn: () => downloadCsv('revenue-by-stream', ['Month', 'Venue Plat Fee', 'Venue Slab Comm', 'Venue Sub', 'Vendor Plat Fee', 'Vendor Slab Comm', 'Vendor Sub', 'CVP Partner Fee', 'Gross Rev'], (r.revenueByStream || []).map((m) => [m.monthKey, m.venueBookingPlatformFee, m.venueBookingCommission, m.venueSubscription, m.vendorBookingPlatformFee, m.vendorBookingCommission, m.vendorSubscription, m.cvpPartnerFees, m.grossRevenue])) },
    { id: 'side', name: '2. Revenue by Side', summary: `Venue ${fmtRs(r.revenueBySide?.venue)} • Vendor ${fmtRs(r.revenueBySide?.vendor)}`, exportFn: () => downloadCsv('revenue-by-side', ['Side', 'Amount'], [['Venue', r.revenueBySide?.venue], ['Vendor', r.revenueBySide?.vendor], ['CVP Partner Fee', r.revenueBySide?.cvpPartnerFees]]) },
    { id: 'partner', name: '3. Partner Payout Report', summary: `CVP ${fmtRs(r.partnerPayoutSummary?.cvpTotal)} • Amb ${fmtRs(r.partnerPayoutSummary?.ambassadorTotal)}`, exportFn: () => downloadCsv('partner-payouts', ['Metric', 'Amount'], [['CVP Booking 30%', r.partnerPayoutSummary?.cvpBookingShare], ['CVP Sub 20%', r.partnerPayoutSummary?.cvpSubShare], ['Amb Listing Fees', r.partnerPayoutSummary?.ambassadorListingFees], ['Amb 25% Rewards', r.partnerPayoutSummary?.ambassadorRewards]]) },
    { id: 'expense', name: '4. Expense Report', summary: `${Object.keys(r.expenseByCategory || {}).length} categories`, exportFn: () => downloadCsv('expense-report', ['Category', 'Amount'], Object.entries(r.expenseByCategory || {})) },
    { id: 'liability', name: '5. Liability Aging', summary: `Deposits ${fmtRs(r.liabilityBuckets?.cvpRefundableDeposits)} • Pending ${fmtRs(r.liabilityBuckets?.pendingVenuePayouts)}`, exportFn: () => downloadCsv('liability-buckets', ['Bucket', 'Amount'], Object.entries(r.liabilityBuckets || {})) },
    { id: 'pnl', name: '6. P&L Report', summary: `Net Rev ${fmtRs(r.pnlSummary?.netRevenue)} • EBITDA ${fmtRs(r.pnlSummary?.ebitda)}`, exportFn: () => downloadCsv('pnl-report', ['Line Item', 'Amount'], Object.entries(r.pnlSummary || {})) },
    { id: 'sub', name: '7. Subscription Report', summary: `MRR ${fmtRs(r.subscriptionSummary?.estimatedMrr)} • Grants Excl: ${r.subscriptionSummary?.nonRevenueAdminGrants || 0}`, exportFn: () => downloadCsv('subscription-report', ['Metric', 'Value'], Object.entries(r.subscriptionSummary || {})) },
    { id: 'unit', name: '8. Unit Economics', summary: `Take Rate ${r.unitEconomics?.effectiveTakeRate || 0}% • Avg Net ${fmtRs(r.unitEconomics?.avgNetPerTx)}`, exportFn: () => downloadCsv('unit-economics', ['Metric', 'Value'], Object.entries(r.unitEconomics || {})) },
    { id: 'tax', name: '9. Tax Report (GST & TDS)', summary: `GST ${fmtRs(r.taxSummary?.gstCollected)} • TDS ${fmtRs(r.taxSummary?.tdsDeducted)}`, exportFn: () => downloadCsv('tax-report', ['Tax Metric', 'Amount'], Object.entries(r.taxSummary || {})) }
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {reportList.map((rep) => (
        <div key={rep.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-3">
          <div>
            <h4 className="text-sm font-black text-slate-900">{rep.name}</h4>
            <p className="text-xs text-slate-500 mt-1">{rep.summary}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={rep.exportFn} className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button type="button" onClick={() => window.print()} className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
              PDF / Print
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function FinanceSettingsTab({ data, loading, token, onRefresh }) {
  const [cfg, setCfg] = useState(data?.ruleConfig || {});
  const [saving, setSaving] = useState(false);
  const [editingSlabs, setEditingSlabs] = useState(false);
  const [psDraft, setPsDraft] = useState(null);
  const [slabNote, setSlabNote] = useState('');

  useEffect(() => {
    if (data?.ruleConfig) setCfg(data.ruleConfig);
    if (data?.platformSettings && !editingSlabs) {
      setPsDraft(JSON.parse(JSON.stringify(data.platformSettings)));
    }
  }, [data?.ruleConfig, data?.platformSettings, editingSlabs]);

  if (loading || !data) return <div className="p-8 text-center text-sm text-slate-400">Loading Finance Settings...</div>;
  const { auditLogs = [], staffUsers = [], subscriptionPlans = {}, platformSettings = {} } = data;

  const saveRules = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(cfg)
      });
      const json = await res.json();
      if (json.success) onRefresh?.();
      else alert(json.message);
    } finally {
      setSaving(false);
    }
  };

  const changeStaffRole = async (userId, financeRole) => {
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/staff/${userId}/role`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ financeRole })
    });
    onRefresh?.();
  };

  const saveCommissionSlabs = async (e) => {
    e.preventDefault();
    if (!psDraft) return;
    setSaving(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          platformSettingsUpdate: {
            venueCostSlabsEnabled: psDraft.venueCostSlabsEnabled !== false,
            venueCostSlabs: psDraft.venueCostSlabs,
            venueOwnerCostSlabsEnabled: psDraft.venueOwnerCostSlabsEnabled !== false,
            venueOwnerCostSlabs: psDraft.venueOwnerCostSlabs,
            serviceCostSlabsEnabled: psDraft.serviceCostSlabsEnabled !== false,
            serviceCostSlabs: psDraft.serviceCostSlabs,
            serviceVendorCostSlabsEnabled: psDraft.serviceVendorCostSlabsEnabled !== false,
            serviceVendorCostSlabs: psDraft.serviceVendorCostSlabs
          },
          auditNote: slabNote.trim() || 'Updated Commission & Platform Fee Slabs via Finance Settings'
        })
      });
      const json = await res.json();
      if (json.success) {
        setEditingSlabs(false);
        setSlabNote('');
        onRefresh?.();
      } else {
        alert(json.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const updatePsSlab = (field, idx, key, val) => {
    setPsDraft((prev) => {
      const next = { ...(prev || {}) };
      const arr = [...(next[field] || [])];
      arr[idx] = { ...arr[idx], [key]: val };
      next[field] = arr;
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <form onSubmit={saveRules} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 text-xs">
        <div className="flex justify-between items-center">
          <h3 className="text-sm font-black text-slate-900">11. Partner Payout, Approval Threshold &amp; Projection Rules</h3>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold">{saving ? 'Saving...' : 'Save Rules & Audit'}</button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['secondaryApprovalThreshold', '2nd Approval Threshold (₹)'],
            ['largeExpenseApprovalThreshold', 'Large Expense Limit (₹)'],
            ['cvpBondYears', 'CVP Bond Years'],
            ['cvpBookingSharePct', 'CVP Booking Share (%)'],
            ['ambassadorListingFee', 'Ambassador Listing Fee (₹)'],
            ['ambassadorReelBonus', 'Ambassador Reel Bonus (₹)'],
            ['ambassadorMonthlyTarget', 'Ambassador Monthly Target'],
            ['ambassadorRoyaltyPct', 'Ambassador Royalty (%)'],
            ['projectedMonthlyRevenue', 'Projected Revenue (₹)'],
            ['projectedMonthlyExpenses', 'Projected Expenses (₹)']
          ].map(([k, lbl]) => (
            <div key={k}>
              <label className="font-bold text-slate-600 block mb-1">{lbl}</label>
              <input type="number" className="w-full border rounded-xl px-2.5 py-2" value={cfg[k] ?? data.ruleConfig?.[k] ?? 0} onChange={(e) => setCfg((p) => ({ ...p, [k]: Number(e.target.value) }))} />
            </div>
          ))}
        </div>
      </form>

      {/* 11.1 Commission & Fee Rule Configuration */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-slate-900">11.1 Commission &amp; Platform Fee Slab Configuration (Venue &amp; Vendor Sides)</h4>
            <p className="text-[11px] text-slate-500">Changes apply to new bookings &amp; record before/after diffs in Audit Log.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!editingSlabs) setPsDraft(JSON.parse(JSON.stringify(platformSettings)));
              setEditingSlabs((v) => !v);
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold"
          >
            {editingSlabs ? 'Cancel Edit' : 'Edit Commission Slabs'}
          </button>
        </div>

        {editingSlabs && psDraft ? (
          <form onSubmit={saveCommissionSlabs} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                { label: 'Venue Owner Settlement Commission Slabs', field: 'venueOwnerCostSlabs', flag: 'venueOwnerCostSlabsEnabled' },
                { label: 'Vendor Settlement Commission Slabs', field: 'serviceVendorCostSlabs', flag: 'serviceVendorCostSlabsEnabled' },
                { label: 'Venue Customer Platform Fee Slabs', field: 'venueCostSlabs', flag: 'venueCostSlabsEnabled' },
                { label: 'Vendor Customer Platform Fee Slabs', field: 'serviceCostSlabs', flag: 'serviceCostSlabsEnabled' }
              ].map((blk) => (
                <div key={blk.field} className="p-3 rounded-xl bg-amber-50/40 border border-amber-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-900">{blk.label}</span>
                    <label className="inline-flex items-center gap-1 font-bold text-[10px]">
                      <input type="checkbox" checked={psDraft[blk.flag] !== false} onChange={(e) => setPsDraft((p) => ({ ...p, [blk.flag]: e.target.checked }))} /> Enabled
                    </label>
                  </div>
                  {(psDraft[blk.field] || []).map((r, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1 items-center bg-white p-1 rounded border border-slate-200">
                      <span className="col-span-6 truncate text-[11px]">{r.label}</span>
                      <select className="col-span-3 border rounded px-1 py-0.5 text-[11px]" value={r.feeType || 'percentage'} onChange={(e) => updatePsSlab(blk.field, idx, 'feeType', e.target.value)}>
                        <option value="percentage">%</option>
                        <option value="fixed">₹</option>
                      </select>
                      <input type="number" step="0.1" min={0} className="col-span-3 border rounded px-1 py-0.5 text-[11px] font-bold" value={r.feeValue ?? 0} onChange={(e) => updatePsSlab(blk.field, idx, 'feeValue', Number(e.target.value))} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input type="text" placeholder="Audit note (mandatory for governance)" value={slabNote} onChange={(e) => setSlabNote(e.target.value)} className="flex-1 border rounded-xl px-3 py-1.5" />
              <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-bold">{saving ? 'Saving...' : 'Save Slabs'}</button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { title: 'Venue Owner Comm.', rows: platformSettings.venueOwnerCostSlabs || [] },
              { title: 'Vendor Comm.', rows: platformSettings.serviceVendorCostSlabs || [] },
              { title: 'Venue Plat. Fee', rows: platformSettings.venueCostSlabs || [] },
              { title: 'Vendor Plat. Fee', rows: platformSettings.serviceCostSlabs || [] }
            ].map((blk) => (
              <div key={blk.title} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="font-black text-slate-800 mb-1">{blk.title}</p>
                {blk.rows.slice(0, 4).map((r, i) => (
                  <div key={i} className="flex justify-between text-[10px] text-slate-600">
                    <span className="truncate max-w-[110px]">{r.label}</span>
                    <strong className="text-slate-900">{r.feeType === 'fixed' ? `₹${r.feeValue}` : `${r.feeValue}%`}</strong>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Subscription Plan Catalog */}
      {(subscriptionPlans.venue?.length > 0 || subscriptionPlans.vendor?.length > 0) && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
          <h4 className="text-sm font-black text-slate-900">11.2 Subscription Plan Catalog (Venue Owners &amp; Service Vendors)</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { label: 'Venue Owner Plans', rows: subscriptionPlans.venue || [] },
              { label: 'Service Vendor Plans', rows: subscriptionPlans.vendor || [] }
            ].map((grp) => (
              <div key={grp.label} className="border rounded-xl overflow-hidden">
                <p className="bg-slate-50 px-3 py-2 font-black text-slate-800 border-b">{grp.label}</p>
                <table className="w-full">
                  <thead className="bg-slate-50/50 text-slate-500 uppercase border-b text-[10px]">
                    <tr>
                      <th className="text-left px-3 py-1.5">Plan</th>
                      <th className="text-left px-3 py-1.5">Base (₹)</th>
                      <th className="text-left px-3 py-1.5">Duration</th>
                      <th className="text-left px-3 py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {grp.rows.map((pl) => (
                      <tr key={pl.planId}>
                        <td className="px-3 py-1.5 font-bold">{pl.name}</td>
                        <td className="px-3 py-1.5 font-semibold">{fmtRs(pl.offerPrice ?? pl.price)}</td>
                        <td className="px-3 py-1.5">{pl.durationDays || 0} days</td>
                        <td className="px-3 py-1.5 uppercase text-[10px] font-bold">{pl.isActive === false ? 'Inactive' : 'Active'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Role Permissions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h4 className="text-sm font-black text-slate-900 mb-3">Finance Role Permissions (Super Admin / Finance &amp; Compliance / Operations &amp; Support)</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b">
              <tr>
                <th className="text-left px-3 py-2">Staff User</th>
                <th className="text-left px-3 py-2">System Role</th>
                <th className="text-left px-3 py-2">Finance Role Preset</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staffUsers.map((u) => (
                <tr key={u._id}>
                  <td className="px-3 py-2 font-bold">{u.name} <span className="text-slate-400 font-normal">({u.email})</span></td>
                  <td className="px-3 py-2 uppercase">{u.role}</td>
                  <td className="px-3 py-2">
                    <select className="border rounded-lg px-2 py-1" value={u.financeRole || ''} onChange={(e) => changeStaffRole(u._id, e.target.value)}>
                      <option value="">Default Admin/SubAdmin</option>
                      <option value="super_admin">Super Admin (Full + Overrides)</option>
                      <option value="finance_compliance">Finance / Compliance (Payouts, Holds, Disputes)</option>
                      <option value="operations_support">Operations / Support (Read-Only)</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Log */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h4 className="text-sm font-black text-slate-900 mb-3">Finance &amp; Governance Audit Log (Latest 100)</h4>
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
          {auditLogs.map((l) => (
            <div key={l._id} className="py-2 flex justify-between gap-2">
              <div>
                <span className="font-bold text-slate-900">{l.action}</span> <span className="text-slate-500">({l.targetName || l.targetType})</span>
                {l.reason ? <p className="text-[11px] text-amber-800">Note: {l.reason}</p> : null}
              </div>
              <div className="text-right text-[10px] text-slate-500">
                <p>{l.performedBy?.name || 'Admin'}</p>
                <p>{new Date(l.createdAt).toLocaleString('en-IN')}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
