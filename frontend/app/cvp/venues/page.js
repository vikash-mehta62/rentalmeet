'use client';

import { useState, useEffect, useCallback } from 'react';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import { Building2, CheckCircle2, Crown, Clock, Plus, X, MapPin } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function CvpVenuesPage() {
  const { token } = useAuthStore();
  const [venues, setVenues] = useState([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, activeSubscriptions: 0, pending: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', success: '', creds: null });

  const [form, setForm] = useState({
    businessName: '',
    venueType: 'Banquet Hall',
    capacity: '100-150',
    areaSqft: '2500',
    foodType: 'Veg',
    city: '',
    state: '',
    area: '',
    address: '',
    pincode: '',
    pricePerDay: '',
    ownerName: '',
    ownerMobile: '',
    ownerEmail: ''
  });

  const loadVenues = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/cvp/venues?search=${encodeURIComponent(search)}&status=${status}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setVenues(data.venues || []);
        setStats(data.stats || { total: 0, verified: 0, activeSubscriptions: 0, pending: 0 });
      }
    } finally {
      setLoading(false);
    }
  }, [token, search, status]);

  useEffect(() => { loadVenues(); }, [loadVenues]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('prefill') === '1') {
      setForm((prev) => ({
        ...prev,
        businessName: sp.get('venueName') || prev.businessName,
        venueType: sp.get('venueType') || prev.venueType,
        city: sp.get('city') || prev.city,
        state: sp.get('state') || prev.state,
        address: sp.get('address') || prev.address,
        pincode: sp.get('pincode') || prev.pincode
      }));
      setShowAdd(true);
    }
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback({ error: '', success: '', creds: null });
    try {
      const payload = {
        businessName: form.businessName,
        venueType: [form.venueType],
        capacity: form.capacity,
        areaSqft: Number(form.areaSqft) || 1500,
        foodType: form.foodType,
        location: {
          city: form.city,
          state: form.state,
          area: form.area || form.city,
          address: form.address || form.city,
          pincode: form.pincode || '462001'
        },
        pricePerHour: Number(form.pricePerDay) ? Math.round(Number(form.pricePerDay) / 8) : 1500,
        pricing: { enabledOptions: { fullDay: true }, fullDayRate: Number(form.pricePerDay) || 12000 },
        ownerInfo: { fullName: form.ownerName, mobile: form.ownerMobile, email: form.ownerEmail }
      };
      const res = await fetch(`${API}/venues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: 'Venue onboarded under your City Partner territory!', error: '', creds: data.ownerCredentials || null });
        setShowAdd(false);
        setForm({ businessName: '', venueType: 'Banquet Hall', capacity: '100-150', areaSqft: '2500', foodType: 'Veg', city: '', state: '', area: '', address: '', pincode: '', pricePerDay: '', ownerName: '', ownerMobile: '', ownerEmail: '' });
        loadVenues();
      } else {
        setFeedback({ error: data.message || 'Failed to add venue', success: '', creds: null });
      }
    } catch {
      setFeedback({ error: 'Network error adding venue', success: '', creds: null });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CvpLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-slate-900 flex items-center gap-2"><Building2 className="w-5 h-5 text-primary-600" /> Venue Management</h2>
            <p className="text-xs text-slate-500">Manage venues onboarded in your assigned territory.</p>
          </div>
          <button onClick={() => setShowAdd(true)} className="px-4 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm">
            <Plus className="w-4 h-4" /> Add New Venue
          </button>
        </div>

        {feedback.error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{feedback.error}</div>}
        {feedback.success && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">{feedback.success}</div>}

        {/* 4 KPIs matching Screenshot 2 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl p-4 bg-amber-50 border border-amber-200"><p className="text-xs font-bold text-amber-800">Total Venues</p><p className="text-2xl font-black text-slate-900 mt-1">{stats.total}</p></div>
          <div className="rounded-2xl p-4 bg-purple-50 border border-purple-200"><p className="text-xs font-bold text-purple-800">Verified Venues</p><p className="text-2xl font-black text-slate-900 mt-1">{stats.verified}</p></div>
          <div className="rounded-2xl p-4 bg-emerald-50 border border-emerald-200"><p className="text-xs font-bold text-emerald-800">Active Subscriptions</p><p className="text-2xl font-black text-slate-900 mt-1">{stats.activeSubscriptions}</p></div>
          <div className="rounded-2xl p-4 bg-orange-50 border border-orange-200"><p className="text-xs font-bold text-orange-800">Pending Verification</p><p className="text-2xl font-black text-slate-900 mt-1">{stats.pending}</p></div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap gap-2 items-center justify-between">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search venues by name, city, SKU..." className="px-3 py-2 rounded-xl border border-slate-200 text-xs w-64 outline-none" />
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
                  <th className="px-4 py-3">Venue Name</th>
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
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">Loading venues...</td></tr>
                ) : venues.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">No venues onboarded yet. Click &quot;Add New Venue&quot; to start.</td></tr>
                ) : venues.map((v, idx) => (
                  <tr key={v._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">{v.businessName}<p className="text-[11px] font-normal text-slate-500">{v.owner?.name} • {v.owner?.phone}</p></td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 font-bold">{Array.isArray(v.venueType) ? v.venueType[0] : v.venueType}</span></td>
                    <td className="px-4 py-3 text-slate-600">{[v.location?.city, v.location?.state].filter(Boolean).join(', ')}</td>
                    <td className="px-4 py-3 font-semibold text-slate-700">{v.cityPartnerExecutive?.name || 'Self'} <span className="text-[10px] text-slate-400 block">{v.cityPartnerExecutive?.cvpTeamRole?.replace('_', ' ') || ''}</span></td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${v.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{v.status}</span></td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${v.hasActiveSubscription ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{v.hasActiveSubscription ? v.subscriptionPlan : 'Free'}</span></td>
                    <td className="px-4 py-3 text-right font-black text-slate-800">{v.bookingsCount || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Add New Venue Modal */}
        {showAdd && (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleCreate} className="bg-white rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-black text-slate-900">Onboard New Venue</h3>
                <button type="button" onClick={() => setShowAdd(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input required placeholder="Venue / Business Name *" className="px-3 py-2 border rounded-xl sm:col-span-2" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
                <select className="px-3 py-2 border rounded-xl" value={form.venueType} onChange={(e) => setForm({ ...form, venueType: e.target.value })}>
                  {['Banquet Hall', 'Wedding Venue', 'Hotel', 'Farm House', 'Conference Hall', 'Meeting Hall', 'Restaurant', 'Co-Work Space', 'Auditorium', 'Guest House', 'Training Center', 'Turf & Club'].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <input required placeholder="Full Day Rate (₹) *" type="number" className="px-3 py-2 border rounded-xl" value={form.pricePerDay} onChange={(e) => setForm({ ...form, pricePerDay: e.target.value })} />
                <input required placeholder="City *" className="px-3 py-2 border rounded-xl" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                <input required placeholder="State *" className="px-3 py-2 border rounded-xl" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
                <input required placeholder="Owner Full Name *" className="px-3 py-2 border rounded-xl" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} />
                <input required placeholder="Owner Mobile *" className="px-3 py-2 border rounded-xl" value={form.ownerMobile} onChange={(e) => setForm({ ...form, ownerMobile: e.target.value })} />
                <input type="email" placeholder="Owner Email" className="px-3 py-2 border rounded-xl sm:col-span-2" value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold">
                  {submitting ? 'Submitting...' : 'Submit Venue'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </CvpLayout>
  );
}
