'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import { formatDateTimeIST } from '@/lib/istDate';
import { Building2, Plus } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function CvpVenuesPage() {
  const router = useRouter();
  const { token } = useAuthStore();
  const [venues, setVenues] = useState([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, activeSubscriptions: 0, pending: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');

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
      router.replace(`/cvp/venues/add${window.location.search}`);
    }
  }, [router]);

  return (
    <CvpLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-slate-900 flex items-center gap-2"><Building2 className="w-5 h-5 text-primary-600" /> Venue Management</h2>
            <p className="text-xs text-slate-500">Manage venues onboarded in your assigned territory.</p>
          </div>
          <Link href="/cvp/venues/add" className="px-4 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm">
            <Plus className="w-4 h-4" /> Add New Venue
          </Link>
        </div>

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
                    <td className="px-4 py-3 font-semibold text-slate-700">
                      {v.cityPartnerExecutive?.name || 'Self'}
                      <span className="text-[10px] text-slate-400 block">
                        {(v.cityPartnerExecutive?.cvpTeamRole || v.cityPartnerExecutive?.role || '').replace(/_/g, ' ')}
                        {v.createdAt ? ` • ${formatDateTimeIST(v.createdAt)}` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${v.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{v.status}</span></td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${v.hasActiveSubscription ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{v.hasActiveSubscription ? v.subscriptionPlan : 'Free'}</span></td>
                    <td className="px-4 py-3 text-right font-black text-slate-800">{v.bookingsCount || 0}</td>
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
