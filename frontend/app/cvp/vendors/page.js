'use client';

import { useState, useEffect, useCallback } from 'react';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import { Briefcase, Plus, X } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function CvpVendorsPage() {
  const { token } = useAuthStore();
  const [vendors, setVendors] = useState([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, activeSubscriptions: 0, pending: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', success: '', creds: null });

  const [form, setForm] = useState({
    title: '',
    category: 'Catering',
    city: '',
    state: '',
    startingPrice: '',
    vendorName: '',
    vendorPhone: '',
    vendorEmail: ''
  });

  const loadVendors = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/cvp/vendors?search=${encodeURIComponent(search)}&status=${status}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setVendors(data.vendors || []);
        setStats(data.stats || { total: 0, verified: 0, activeSubscriptions: 0, pending: 0 });
      }
    } finally {
      setLoading(false);
    }
  }, [token, search, status]);

  useEffect(() => { loadVendors(); }, [loadVendors]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback({ error: '', success: '' });
    try {
      const res = await fetch(`${API}/cvp/vendors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: form.title,
          category: form.category,
          city: form.city,
          state: form.state,
          startingPrice: Number(form.startingPrice) || 0,
          vendorName: form.vendorName,
          vendorPhone: form.vendorPhone,
          vendorEmail: form.vendorEmail
        })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '', creds: data.vendorCredentials || null });
        setShowAdd(false);
        setForm({ title: '', category: 'Catering', city: '', state: '', startingPrice: '', vendorName: '', vendorPhone: '', vendorEmail: '' });
        loadVendors();
      } else {
        setFeedback({ error: data.message || 'Failed to add vendor service', success: '', creds: null });
      }
    } catch {
      setFeedback({ error: 'Network error adding vendor', success: '' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CvpLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-slate-900 flex items-center gap-2"><Briefcase className="w-5 h-5 text-purple-600" /> Vendor Management</h2>
            <p className="text-xs text-slate-500">Discover, onboard and manage service vendors in your city territory.</p>
          </div>
          <button onClick={() => setShowAdd(true)} className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm">
            <Plus className="w-4 h-4" /> Add New Vendor
          </button>
        </div>

        {feedback.error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{feedback.error}</div>}
        {feedback.success && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">{feedback.success}</div>}
        {feedback.creds && (
          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
            <strong>New Vendor Portal Credentials Generated:</strong> Email: <span className="font-mono">{feedback.creds.email}</span> • Password: <span className="font-mono bg-white px-2 py-0.5 rounded font-bold">{feedback.creds.temporaryPassword}</span>
          </div>
        )}

        {/* 4 KPIs matching Screenshot 3 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl p-4 bg-sky-50 border border-sky-200"><p className="text-xs font-bold text-sky-800">Total Vendors</p><p className="text-2xl font-black text-slate-900 mt-1">{stats.total}</p></div>
          <div className="rounded-2xl p-4 bg-purple-50 border border-purple-200"><p className="text-xs font-bold text-purple-800">Verified Vendors</p><p className="text-2xl font-black text-slate-900 mt-1">{stats.verified}</p></div>
          <div className="rounded-2xl p-4 bg-emerald-50 border border-emerald-200"><p className="text-xs font-bold text-emerald-800">Active Subscriptions</p><p className="text-2xl font-black text-slate-900 mt-1">{stats.activeSubscriptions}</p></div>
          <div className="rounded-2xl p-4 bg-amber-50 border border-amber-200"><p className="text-xs font-bold text-amber-800">Pending Verification</p><p className="text-2xl font-black text-slate-900 mt-1">{stats.pending}</p></div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap gap-2 items-center justify-between">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search vendors by name, service, city..." className="px-3 py-2 rounded-xl border border-slate-200 text-xs w-64 outline-none" />
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold">
            <option value="all">All Status</option>
            <option value="approved">Verified / Approved</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Vendor / Service</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Added By (Team)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Subscription</th>
                  <th className="px-4 py-3 text-right">Bookings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">Loading vendors...</td></tr>
                ) : vendors.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">No vendors onboarded yet. Click &quot;Add New Vendor&quot; to start.</td></tr>
                ) : vendors.map((s, idx) => (
                  <tr key={s._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">{s.title}<p className="text-[11px] font-normal text-slate-500">{s.vendor?.name} • {s.vendor?.phone}</p></td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-bold">{s.category}</span></td>
                    <td className="px-4 py-3 text-slate-600">{[s.city, s.state].filter(Boolean).join(', ')}</td>
                    <td className="px-4 py-3 font-semibold text-slate-700">{s.cityPartnerExecutive?.name || 'Self'} <span className="text-[10px] text-slate-400 block">{s.cityPartnerExecutive?.cvpTeamRole?.replace('_', ' ') || ''}</span></td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${s.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{s.status}</span></td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${s.hasActiveSubscription ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{s.hasActiveSubscription ? s.subscriptionPlan : 'Free'}</span></td>
                    <td className="px-4 py-3 text-right font-black text-slate-800">{s.bookingsCount || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Add New Vendor Modal */}
        {showAdd && (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleCreate} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-black text-slate-900">Onboard New Service Vendor</h3>
                <button type="button" onClick={() => setShowAdd(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input required placeholder="Service Business / Title *" className="px-3 py-2 border rounded-xl sm:col-span-2" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                <select className="px-3 py-2 border rounded-xl" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {['Catering', 'Makeup & Beauty', 'Photography', 'Entertainment', 'Security & Bouncer', 'Decor & Floral', 'Celebrity', 'Logistic & Support'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input placeholder="Starting Price (₹)" type="number" className="px-3 py-2 border rounded-xl" value={form.startingPrice} onChange={(e) => setForm({ ...form, startingPrice: e.target.value })} />
                <input placeholder="City" className="px-3 py-2 border rounded-xl" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                <input placeholder="State" className="px-3 py-2 border rounded-xl" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
                <input required placeholder="Vendor Owner Name *" className="px-3 py-2 border rounded-xl" value={form.vendorName} onChange={(e) => setForm({ ...form, vendorName: e.target.value })} />
                <input required placeholder="Vendor Mobile *" className="px-3 py-2 border rounded-xl" value={form.vendorPhone} onChange={(e) => setForm({ ...form, vendorPhone: e.target.value })} />
                <input type="email" placeholder="Vendor Email" className="px-3 py-2 border rounded-xl sm:col-span-2" value={form.vendorEmail} onChange={(e) => setForm({ ...form, vendorEmail: e.target.value })} />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold">
                  {submitting ? 'Submitting...' : 'Submit Vendor Service'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </CvpLayout>
  );
}
