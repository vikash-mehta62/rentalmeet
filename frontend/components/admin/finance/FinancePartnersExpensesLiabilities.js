'use client';

import { useState } from 'react';
import { X, ShieldAlert, CheckCircle2, Upload, Plus } from 'lucide-react';

const fmtRs = (n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

export function FinancePartnerPayoutsTab({ data, loading, token, onRefresh }) {
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [form, setForm] = useState({ action: 'unlock_month', monthKey: new Date().toISOString().slice(0, 7), adjustmentAmount: 0, reasonCode: 'MANUAL_TARGET_MET', note: '' });
  const [saving, setSaving] = useState(false);

  if (loading || !data) return <div className="p-8 text-center text-sm text-slate-400">Loading Partner Payouts...</div>;
  const { summary = {}, cvpPartners = [], ambassadors = [], attributionAudit = [] } = data;

  const submitOverride = async (e) => {
    e.preventDefault();
    if (!overrideTarget || !form.note.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/partner-payouts/ambassador/${overrideTarget._id}/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(form)
      });
      const json = await res.json();
      if (json.success) {
        setOverrideTarget(null);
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">CVP Payouts (30% Booking)</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{fmtRs(summary.cvpBookingShare)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">+ {fmtRs(summary.cvpSubShare)} Sub Share • ₹0 Listing Fee</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Ambassador Listing Fees</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{fmtRs(summary.ambassadorListingFees)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">₹200 listing + ₹100 verified reel</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Ambassador 25% Rewards</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{fmtRs(summary.ambassadorRewards)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Target-met (100/mo, 12-mo window)</p>
        </div>
        <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4">
          <p className="text-[11px] font-bold uppercase text-amber-800">Total Partner Allocation</p>
          <p className="text-2xl font-black text-amber-950 mt-1">{fmtRs((summary.cvpTotal || 0) + (summary.ambassadorTotal || 0))}</p>
        </div>
      </div>

      {/* 3.2 CVP Management (3-Year Bond) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-black text-slate-900">3.2 City Venue Partners (3-Year Bond from Approval • ₹0 Listing Pay • 30% Booking + 20% Subscription)</h3>
            <p className="text-[11px] text-slate-500">CVP teams manage Venue/Vendor Executives only (cannot create Ambassadors). RentalMeet Ambassadors can operate freely in all cities including CVP cities.</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b">
              <tr>
                <th className="text-left px-3 py-2">Partner / City</th>
                <th className="text-left px-3 py-2">3-Year Bond Window</th>
                <th className="text-left px-3 py-2">Refundable Deposit</th>
                <th className="text-left px-3 py-2">Non-Refundable Partner Fee</th>
                <th className="text-left px-3 py-2">Earned / Paid (Period)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cvpPartners.map((cp) => (
                <tr key={cp._id}>
                  <td className="px-3 py-2.5">
                    <p className="font-bold text-slate-900">{cp.partnerId} — {cp.name}</p>
                    <p className="text-[11px] text-slate-500">{cp.city}, {cp.state} • {cp.bookingSharePercent}% Booking</p>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cp.bondActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                      {cp.bondActive ? `${cp.bondYears}Y Active` : 'Bond Expired'}
                    </span>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {cp.bondStartDate ? new Date(cp.bondStartDate).toLocaleDateString('en-IN') : '—'} → {cp.bondEndDate ? new Date(cp.bondEndDate).toLocaleDateString('en-IN') : '—'}
                    </p>
                  </td>
                  <td className="px-3 py-2.5">
                    <strong>{fmtRs(cp.depositAmount)}</strong> <span className="text-[10px] uppercase text-slate-500">({cp.depositStatus})</span>
                  </td>
                  <td className="px-3 py-2.5">
                    <strong>{fmtRs(cp.partnerFeeAmount)}</strong> <span className="text-[10px] uppercase text-slate-500">({cp.partnerFeeStatus} • {cp.partnerFeeIncludeInRevenue ? 'In Rev' : 'Excl'})</span>
                  </td>
                  <td className="px-3 py-2.5 font-bold">
                    {fmtRs(cp.periodEarnings)} <span className="text-slate-400 font-normal">/ Paid {fmtRs(cp.periodPaid)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3.3 Ambassador Management & Manual Overrides */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h3 className="text-sm font-black text-slate-900 mb-3">3.3 Venue Ambassadors &amp; 3.5 Manual Overrides</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b">
              <tr>
                <th className="text-left px-3 py-2">Ambassador</th>
                <th className="text-left px-3 py-2">Month Target ({ambassadors[0]?.monthlyTarget || 100})</th>
                <th className="text-left px-3 py-2">Listing Fees</th>
                <th className="text-left px-3 py-2">25% Rewards</th>
                <th className="text-left px-3 py-2">Wallet</th>
                <th className="text-right px-3 py-2">Override</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ambassadors.map((a) => (
                <tr key={a._id}>
                  <td className="px-3 py-2.5">
                    <p className="font-bold text-slate-900">{a.name} ({a.ambassadorId})</p>
                    <p className="text-[11px] text-slate-500">{a.city}, {a.state}</p>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${a.targetMetThisMonth ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      {a.monthlyApprovedCount}/{a.monthlyTarget} {a.targetMetThisMonth ? 'Target Met' : ''}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-bold">{fmtRs(a.listingFeesPeriod)}</td>
                  <td className="px-3 py-2.5 font-bold">{fmtRs(a.rewardSharePeriod)}</td>
                  <td className="px-3 py-2.5 font-black text-amber-700">{fmtRs(a.walletBalance)}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setOverrideTarget(a);
                        setForm({ action: 'unlock_month', monthKey: a.currentMonthKey, adjustmentAmount: 0, reasonCode: 'MANUAL_TARGET_MET', note: '' });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold"
                    >
                      Override
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3.4 Onboarding Attribution Audit */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h3 className="text-sm font-black text-slate-900 mb-3">3.4 Onboarding Attribution Audit (Latest 80 Listings)</h3>
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b sticky top-0">
              <tr>
                <th className="text-left px-3 py-2">Entity</th>
                <th className="text-left px-3 py-2">City</th>
                <th className="text-left px-3 py-2">Onboarded By</th>
                <th className="text-left px-3 py-2">Date</th>
                <th className="text-left px-3 py-2">Payout Eligibility</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attributionAudit.map((row) => (
                <tr key={row._id}>
                  <td className="px-3 py-2"><span className="font-bold">{row.name}</span> <span className="text-[10px] text-slate-400">({row.entityType})</span></td>
                  <td className="px-3 py-2 text-slate-600">{row.city}, {row.state}</td>
                  <td className="px-3 py-2 font-bold text-slate-800">{row.onboardedBy}</td>
                  <td className="px-3 py-2 text-slate-500">{new Date(row.onboardedAt).toLocaleDateString('en-IN')}</td>
                  <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${row.sourceKey === 'direct' ? 'bg-slate-100 text-slate-600' : 'bg-emerald-100 text-emerald-700'}`}>{row.payoutEligible}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {overrideTarget && (
        <div className="fixed inset-0 z-[130] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={submitOverride} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h4 className="text-sm font-black">Ambassador Override — {overrideTarget.name}</h4>
              <button type="button" onClick={() => setOverrideTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="font-bold block mb-1">Action</label>
                <select className="w-full border rounded-xl px-2.5 py-2" value={form.action} onChange={(e) => setForm((p) => ({ ...p, action: e.target.value }))}>
                  <option value="unlock_month">Manual Target-Met Override</option>
                  <option value="adjust_wallet">Manual Payout Adjustment</option>
                </select>
              </div>
              {form.action === 'unlock_month' ? (
                <div>
                  <label className="font-bold block mb-1">Month (YYYY-MM)</label>
                  <input className="w-full border rounded-xl px-2.5 py-2" value={form.monthKey} onChange={(e) => setForm((p) => ({ ...p, monthKey: e.target.value }))} />
                </div>
              ) : (
                <div>
                  <label className="font-bold block mb-1">Adjustment (₹ +/-)</label>
                  <input type="number" className="w-full border rounded-xl px-2.5 py-2" value={form.adjustmentAmount} onChange={(e) => setForm((p) => ({ ...p, adjustmentAmount: Number(e.target.value) }))} />
                </div>
              )}
            </div>
            <div className="text-xs">
              <label className="font-bold block mb-1">Reason Code</label>
              <input className="w-full border rounded-xl px-2.5 py-2" value={form.reasonCode} onChange={(e) => setForm((p) => ({ ...p, reasonCode: e.target.value }))} />
            </div>
            <div className="text-xs">
              <label className="font-bold block mb-1">Mandatory Note *</label>
              <textarea required rows={2} className="w-full border rounded-xl p-2.5" placeholder="Explain target override / adjustment..." value={form.note} onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOverrideTarget(null)} className="px-4 py-2 text-xs font-bold text-slate-500">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold">{saving ? 'Saving...' : 'Confirm & Audit'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FinanceExpensesTab({ data, loading, token, onRefresh }) {
  const [showAdd, setShowAdd] = useState(false);
  const [expForm, setExpForm] = useState({ head: 'Technology', subHead: '', vendorName: '', paymentMode: 'UPI', invoiceNo: '', amount: '', gstAmount: 0, tdsDeducted: 0, remark: '', expenseDate: new Date().toISOString().slice(0, 10), attachmentUrl: '', isRecurring: false, recurringFrequency: 'monthly' });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [budgetEdit, setBudgetEdit] = useState({});

  if (loading || !data) return <div className="p-8 text-center text-sm text-slate-400">Loading Expenses...</div>;
  const { standardCategories = [], expenses = [], budgetComparison = [], topVendors = [], monthKey, largeExpenseApprovalThreshold = 25000 } = data;

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
      const d = await res.json();
      if (d?.url || d?.fileUrl) setExpForm((p) => ({ ...p, attachmentUrl: d.url || d.fileUrl }));
    } finally {
      setUploading(false);
    }
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(expForm)
      });
      const json = await res.json();
      if (json.success) {
        setShowAdd(false);
        onRefresh?.();
      } else {
        alert(json.message || 'Failed');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (id, decision) => {
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/expenses/${id}/approve`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ decision })
    });
    onRefresh?.();
  };

  const handleSaveBudget = async (head) => {
    const val = budgetEdit[head];
    if (val === undefined) return;
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/expenses/budgets`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ monthKey, head, budgetAmount: Number(val) })
    });
    onRefresh?.();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-slate-900">4. Expenses, Attachments, Approvals (&gt; {fmtRs(largeExpenseApprovalThreshold)}) &amp; Budgets</h3>
          <p className="text-xs text-slate-500">Expenses above {fmtRs(largeExpenseApprovalThreshold)} require approval before entering EBITDA.</p>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5">
          <Plus className="w-4 h-4" /> Add Expense Entry
        </button>
      </div>

      {/* Budget vs Actual Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <h4 className="text-xs font-black uppercase text-slate-700 mb-3">Budget vs. Actual ({monthKey})</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b">
                <tr>
                  <th className="text-left px-3 py-2">Category</th>
                  <th className="text-left px-3 py-2">Budget (₹)</th>
                  <th className="text-left px-3 py-2">Actual</th>
                  <th className="text-left px-3 py-2">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {budgetComparison.map((b) => (
                  <tr key={b.head}>
                    <td className="px-3 py-2 font-bold text-slate-800">{b.head}</td>
                    <td className="px-3 py-2 flex items-center gap-1.5">
                      <input
                        type="number"
                        className="w-24 border rounded-lg px-2 py-1 text-xs"
                        defaultValue={b.budgetAmount}
                        onChange={(e) => setBudgetEdit((p) => ({ ...p, [b.head]: e.target.value }))}
                      />
                      {budgetEdit[b.head] !== undefined && (
                        <button type="button" onClick={() => handleSaveBudget(b.head)} className="px-2 py-1 bg-slate-900 text-white rounded text-[10px] font-bold">Save</button>
                      )}
                    </td>
                    <td className="px-3 py-2 font-bold">{fmtRs(b.actualAmount)}</td>
                    <td className={`px-3 py-2 font-bold ${b.variance >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{fmtRs(b.variance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <h4 className="text-xs font-black uppercase text-slate-700 mb-3">4.3 Top Expense Vendors</h4>
          <div className="space-y-2 text-xs">
            {topVendors.length === 0 ? <p className="text-slate-400">No vendor expenses yet.</p> : topVendors.map((v) => (
              <div key={v.vendorName} className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-700">{v.vendorName}</span>
                <strong className="text-slate-900">{fmtRs(v.total)}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Expense Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600 uppercase border-b">
            <tr>
              <th className="text-left px-3 py-2">Date / Category</th>
              <th className="text-left px-3 py-2">Vendor / Invoice</th>
              <th className="text-left px-3 py-2">Amount</th>
              <th className="text-left px-3 py-2">Status / Attachment</th>
              <th className="text-right px-3 py-2">Approval</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {expenses.map((ex) => (
              <tr key={ex._id}>
                <td className="px-3 py-2.5">
                  <p className="font-bold text-slate-900">{ex.head}{ex.subHead ? ` • ${ex.subHead}` : ''}</p>
                  <p className="text-[10px] text-slate-500">{new Date(ex.expenseDate || ex.createdAt).toLocaleDateString('en-IN')} {ex.isRecurring ? `• Recurring (${ex.recurringFrequency})` : ''}</p>
                </td>
                <td className="px-3 py-2.5">{ex.vendorName || '—'} {ex.invoiceNo ? `(#${ex.invoiceNo})` : ''}</td>
                <td className="px-3 py-2.5 font-black">{fmtRs(ex.amount)}</td>
                <td className="px-3 py-2.5">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${ex.approvalStatus === 'pending' ? 'bg-amber-100 text-amber-800' : ex.approvalStatus === 'rejected' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                    {ex.approvalStatus || 'approved'}
                  </span>
                  {ex.attachmentUrl ? <a href={ex.attachmentUrl} target="_blank" rel="noreferrer" className="ml-2 text-indigo-600 underline text-[10px]">Receipt</a> : null}
                </td>
                <td className="px-3 py-2.5 text-right space-x-1">
                  {ex.approvalStatus === 'pending' && (
                    <>
                      <button type="button" onClick={() => handleApprove(ex._id, 'approved')} className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold">Approve</button>
                      <button type="button" onClick={() => handleApprove(ex._id, 'rejected')} className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold">Reject</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-[130] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleAddExpense} className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 shadow-2xl text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h4 className="text-sm font-black">Add Finance Expense</h4>
              <button type="button" onClick={() => setShowAdd(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold block mb-1">Category *</label>
                <select className="w-full border rounded-xl px-2.5 py-2" value={expForm.head} onChange={(e) => setExpForm((p) => ({ ...p, head: e.target.value }))}>
                  {standardCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Amount (₹) *</label>
                <input required type="number" min={1} className="w-full border rounded-xl px-2.5 py-2" value={expForm.amount} onChange={(e) => setExpForm((p) => ({ ...p, amount: e.target.value }))} />
              </div>
              <input placeholder="Vendor / Payee" className="border rounded-xl px-2.5 py-2" value={expForm.vendorName} onChange={(e) => setExpForm((p) => ({ ...p, vendorName: e.target.value }))} />
              <input placeholder="Invoice No." className="border rounded-xl px-2.5 py-2" value={expForm.invoiceNo} onChange={(e) => setExpForm((p) => ({ ...p, invoiceNo: e.target.value }))} />
              <input type="date" className="border rounded-xl px-2.5 py-2" value={expForm.expenseDate} onChange={(e) => setExpForm((p) => ({ ...p, expenseDate: e.target.value }))} />
              <select className="border rounded-xl px-2.5 py-2" value={expForm.paymentMode} onChange={(e) => setExpForm((p) => ({ ...p, paymentMode: e.target.value }))}>
                {['UPI', 'Bank Transfer', 'Card', 'Cash', 'Cheque', 'Other'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div className="flex items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-xl border">
              <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> {uploading ? 'Uploading...' : (expForm.attachmentUrl ? 'Receipt Uploaded' : 'Upload Receipt / Invoice')}
                <input type="file" className="hidden" onChange={handleFileUpload} />
              </label>
              <label className="flex items-center gap-1.5 font-bold">
                <input type="checkbox" checked={expForm.isRecurring} onChange={(e) => setExpForm((p) => ({ ...p, isRecurring: e.target.checked }))} />
                Recurring
              </label>
              {expForm.isRecurring && (
                <select className="border rounded px-2 py-1" value={expForm.recurringFrequency} onChange={(e) => setExpForm((p) => ({ ...p, recurringFrequency: e.target.value }))}>
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="yearly">Yearly</option>
                </select>
              )}
            </div>
            <input placeholder="Remark / Description" className="w-full border rounded-xl px-2.5 py-2" value={expForm.remark} onChange={(e) => setExpForm((p) => ({ ...p, remark: e.target.value }))} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 font-bold text-slate-500">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold">{saving ? 'Saving...' : 'Save Expense'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FinanceLiabilitiesTab({ data, loading, token, onRefresh }) {
  if (loading || !data) return <div className="p-8 text-center text-sm text-slate-400">Loading Liabilities...</div>;
  const { buckets = {}, agingSummary = {}, secondaryApprovalThreshold = 50000, payoutQueue = [], refundableDeposits = [] } = data;

  const runAction = async (item, action) => {
    let payload = { kind: item.kind, id: item._id, action };
    if (action === 'hold') {
      const reason = window.prompt('Enter hold reason:');
      if (!reason) return;
      payload.holdReason = reason;
    } else if (action === 'disburse') {
      const ref = window.prompt('Enter Bank UTR / Transaction Reference:', `UTR-${Date.now()}`);
      if (!ref) return;
      payload.transactionRef = ref;
      payload.idempotencyKey = `IDEM-${item.kind}-${item._id}-${item.amount}`;
    }
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/liabilities/payout-action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (!json.success) alert(json.message || 'Action failed');
    else onRefresh?.();
  };

  return (
    <div className="space-y-6">
      {/* 5.1 7 Liability Buckets */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        {[
          { label: 'Pending Venue Payouts', val: buckets.pendingVenuePayouts },
          { label: 'Pending Vendor Payouts', val: buckets.pendingVendorPayouts },
          { label: 'Pending CVP Payouts', val: buckets.pendingCvpPayouts },
          { label: 'Pending Ambassador Payouts', val: buckets.pendingAmbassadorPayouts },
          { label: 'Refund Payables', val: buckets.refundPayables },
          { label: 'CVP Refundable Deposits', val: buckets.cvpRefundableDeposits },
          { label: 'Tax (GST/TDS) & Manual', val: buckets.taxAndManualPayables }
        ].map((b) => (
          <div key={b.label} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <p className="text-[11px] font-bold text-slate-500 uppercase">{b.label}</p>
            <p className="text-xl font-black text-slate-900 mt-1">{fmtRs(b.val)}</p>
          </div>
        ))}
      </div>

      {/* 5.2 Aging Buckets */}
      <div className="grid grid-cols-4 gap-3">
        {['0-7', '8-15', '16-30', '30+'].map((bucket) => (
          <div key={bucket} className="bg-slate-50 rounded-xl border border-slate-200 p-3 text-center">
            <p className="text-[11px] font-bold text-slate-500">Aging {bucket} Days</p>
            <p className="text-lg font-black text-slate-900 mt-0.5">{fmtRs(agingSummary[bucket] || 0)}</p>
          </div>
        ))}
      </div>

      {/* 5.3 Payout Queue */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm overflow-x-auto">
        <h3 className="text-sm font-black text-slate-900 mb-3">5.3 Due-for-Payout Queue (Secondary Approval &gt; {fmtRs(secondaryApprovalThreshold)} • Idempotent)</h3>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600 uppercase border-b">
            <tr>
              <th className="text-left px-3 py-2">Category / Ref</th>
              <th className="text-left px-3 py-2">Party</th>
              <th className="text-left px-3 py-2">Amount / Aging</th>
              <th className="text-left px-3 py-2">Controls</th>
              <th className="text-right px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payoutQueue.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-slate-400">No pending payout requests.</td></tr> : payoutQueue.map((item) => (
              <tr key={`${item.kind}-${item._id}`}>
                <td className="px-3 py-2.5">
                  <p className="font-bold text-slate-900">{item.category}</p>
                  <p className="text-[10px] font-mono text-slate-500">{item.reference}</p>
                </td>
                <td className="px-3 py-2.5 font-semibold">{item.partyName}</td>
                <td className="px-3 py-2.5">
                  <p className="font-black text-slate-900">{fmtRs(item.amount)}</p>
                  <p className="text-[10px] text-slate-500">{item.agingBucket} days</p>
                </td>
                <td className="px-3 py-2.5 space-x-1">
                  {item.requiresSecondaryApproval && !item.secondaryApproved && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">Needs 2nd Approval</span>
                  )}
                  {item.secondaryApproved && <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">2nd Approved</span>}
                  {item.isOnHold && <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">ON HOLD</span>}
                </td>
                <td className="px-3 py-2.5 text-right space-x-1">
                  {item.requiresSecondaryApproval && !item.secondaryApproved && (
                    <button type="button" onClick={() => runAction(item, 'secondary_approve')} className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold text-[10px]">2nd Approve</button>
                  )}
                  <button type="button" onClick={() => runAction(item, item.isOnHold ? 'release' : 'hold')} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[10px]">
                    {item.isOnHold ? 'Release' : 'Hold'}
                  </button>
                  <button type="button" onClick={() => runAction(item, 'disburse')} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10px]">
                    Disburse
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Refundable Deposits Held */}
      {refundableDeposits.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h4 className="text-sm font-black text-slate-900 mb-2">Held CVP Refundable Security Deposits (Liability)</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {refundableDeposits.map((d) => (
              <div key={d._id} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="font-bold text-slate-900">{d.partnerId} — {d.city}</p>
                <p className="text-lg font-black text-amber-700">{fmtRs(d.depositAmount)}</p>
                <p className="text-[10px] text-slate-500">Bond End: {d.bondEndDate ? new Date(d.bondEndDate).toLocaleDateString('en-IN') : '3 Years'}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
