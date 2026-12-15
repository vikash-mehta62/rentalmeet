'use client';

import { useState, useEffect, useCallback } from 'react';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import { Wallet, IndianRupee } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function CvpEarningsPage() {
  const { token, user } = useAuthStore();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bankForm, setBankForm] = useState({ accountHolderName: '', bankName: '', accountNumber: '', ifscCode: '', accountType: 'Current', upiId: '' });
  const [payoutAmt, setPayoutAmt] = useState('');
  const [msg, setMsg] = useState({ err: '', ok: '' });

  const loadEarnings = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/cvp/earnings`, { headers: { Authorization: `Bearer ${token}` } });
      const d = await res.json();
      if (d.success) {
        setData(d);
        if (d.bankDetails?.accountHolderName) setBankForm(d.bankDetails);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadEarnings(); }, [loadEarnings]);

  const saveBank = async (e) => {
    e.preventDefault();
    setMsg({ err: '', ok: '' });
    const res = await fetch(`${API}/cvp/bank-details`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(bankForm)
    });
    const d = await res.json();
    if (d.success) { setMsg({ ok: d.message, err: '' }); loadEarnings(); }
    else setMsg({ err: d.message || 'Failed to save bank details', ok: '' });
  };

  const requestPayout = async (e) => {
    e.preventDefault();
    setMsg({ err: '', ok: '' });
    const res = await fetch(`${API}/cvp/payout-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ amount: Number(payoutAmt) })
    });
    const d = await res.json();
    if (d.success) { setMsg({ ok: d.message, err: '' }); setPayoutAmt(''); loadEarnings(); }
    else setMsg({ err: d.message || 'Payout request failed', ok: '' });
  };

  const s = data?.summary || {};
  const isPrincipal = user?.role === 'city_partner';

  return (
    <CvpLayout>
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2"><Wallet className="w-5 h-5 text-emerald-600" /> Earnings &amp; Payouts (30% + 20% Share)</h2>
          <p className="text-xs text-slate-500">Booking Platform Fee Share (30%) &amp; Paid Subscription Share (20%) credited automatically on settlement/activation.</p>
        </div>

        {msg.err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{msg.err}</div>}
        {msg.ok && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">{msg.ok}</div>}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl p-4 bg-sky-50 border border-sky-200"><p className="text-xs font-bold text-sky-800">Booking Share (30%)</p><p className="text-2xl font-black text-slate-900 mt-1">₹{(s.bookingShareTotal || 0).toLocaleString('en-IN')}</p></div>
          <div className="rounded-2xl p-4 bg-purple-50 border border-purple-200"><p className="text-xs font-bold text-purple-800">Subscription Share (20%)</p><p className="text-2xl font-black text-slate-900 mt-1">₹{(s.subscriptionShareTotal || 0).toLocaleString('en-IN')}</p></div>
          <div className="rounded-2xl p-4 bg-emerald-50 border border-emerald-200">
            <p className="text-xs font-bold text-emerald-800">Available Balance</p>
            <p className="text-2xl font-black text-emerald-700 mt-1">₹{(s.availableBalance || 0).toLocaleString('en-IN')}</p>
            {(s.pendingPayouts || 0) > 0 && <p className="text-[11px] font-bold text-amber-700 mt-0.5">Pending Req: ₹{s.pendingPayouts.toLocaleString('en-IN')}</p>}
          </div>
          <div className="rounded-2xl p-4 bg-amber-50 border border-amber-200"><p className="text-xs font-bold text-amber-800">Total Paid Out</p><p className="text-2xl font-black text-slate-900 mt-1">₹{(s.totalPaidOut || 0).toLocaleString('en-IN')}</p></div>
        </div>

        {isPrincipal && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form onSubmit={saveBank} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
              <h3 className="text-sm font-black text-slate-900">Partner Bank Account for Payouts</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="Account Holder Name" className="px-3 py-2 border rounded-xl" value={bankForm.accountHolderName} onChange={(e) => setBankForm({ ...bankForm, accountHolderName: e.target.value })} />
                <input required placeholder="Bank Name" className="px-3 py-2 border rounded-xl" value={bankForm.bankName} onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })} />
                <input required placeholder="Account Number" className="px-3 py-2 border rounded-xl" value={bankForm.accountNumber} onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })} />
                <input required placeholder="IFSC Code" className="px-3 py-2 border rounded-xl uppercase" value={bankForm.ifscCode} onChange={(e) => setBankForm({ ...bankForm, ifscCode: e.target.value })} />
                <select className="px-3 py-2 border rounded-xl" value={bankForm.accountType} onChange={(e) => setBankForm({ ...bankForm, accountType: e.target.value })}><option value="Current">Current</option><option value="Saving">Saving</option></select>
                <input placeholder="UPI ID (Optional)" className="px-3 py-2 border rounded-xl" value={bankForm.upiId} onChange={(e) => setBankForm({ ...bankForm, upiId: e.target.value })} />
              </div>
              <button type="submit" className="px-5 py-2 rounded-xl bg-slate-900 text-white font-bold">Save Bank Details</button>
            </form>

            <form onSubmit={requestPayout} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
              <h3 className="text-sm font-black text-slate-900">Request Payout Withdrawal</h3>
              <p className="text-slate-500">Minimum withdrawal ₹500. Funds transfer directly to your verified bank account.</p>
              <input required type="number" min={500} placeholder="Amount (₹)" className="w-full px-3 py-2.5 border rounded-xl text-sm font-bold" value={payoutAmt} onChange={(e) => setPayoutAmt(e.target.value)} />
              <button type="submit" className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Submit Withdrawal Request</button>
            </form>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-black text-xs text-slate-700">Ledger History</div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/50 text-slate-500 uppercase font-bold border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Details / Executive</th>
                  <th className="px-4 py-3">Status / UTR</th>
                  <th className="px-4 py-3">Platform Fee</th>
                  <th className="px-4 py-3">Share</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={7} className="text-center py-8 text-slate-400">Loading ledger...</td></tr>
                ) : (data?.entries || []).length === 0 ? (
                  <tr><td colSpan={7} className="text-center py-8 text-slate-400">No ledger transactions yet.</td></tr>
                ) : data.entries.map((l) => (
                  <tr key={l._id}>
                    <td className="px-4 py-3 text-slate-500">{new Date(l.createdAt).toLocaleDateString('en-IN')}</td>
                    <td className="px-4 py-3 font-bold uppercase text-[10px]">{l.sourceType?.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3 text-slate-800">{l.description}{l.executiveUser ? ` • Exec: ${l.executiveUser.name}` : ''}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        l.status === 'paid' || l.status === 'settled' ? 'bg-emerald-100 text-emerald-700'
                          : l.status === 'requested' ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-700'
                      }`}>{l.status}</span>
                      {l.payoutTransactionRef && <span className="block text-[10px] font-mono text-slate-500 mt-0.5">UTR: {l.payoutTransactionRef}</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">₹{(l.grossBaseAmount || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 font-bold">{l.sharePercent}%</td>
                    <td className={`px-4 py-3 text-right font-black ${l.direction === 'debit' ? 'text-rose-600' : 'text-emerald-700'}`}>
                      {l.direction === 'debit' ? '-' : '+'}₹{(l.amount || 0).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </CvpLayout>
  );
}
