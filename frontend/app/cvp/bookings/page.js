'use client';

import { useState, useEffect } from 'react';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import { BarChart3 } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function CvpBookingsPage() {
  const { token } = useAuthStore();
  const [venueBookings, setVenueBookings] = useState([]);
  const [serviceBookings, setServiceBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    fetch(`${API}/cvp/bookings`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setVenueBookings(d.venueBookings || []);
          setServiceBookings(d.serviceBookings || []);
        }
      })
      .finally(() => setLoading(false));
  }, [token]);

  const rows = [
    ...venueBookings.map((b) => ({ ...b, kind: 'Venue', title: b.venue?.businessName, total: b.totalAmount || b.amount || 0 })),
    ...serviceBookings.map((b) => ({ ...b, kind: 'Service', title: b.service?.title, total: b.pricing?.total || 0 }))
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  return (
    <CvpLayout>
      <div className="space-y-5">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2"><BarChart3 className="w-5 h-5 text-emerald-600" /> Booking Analytics</h2>
          <p className="text-xs text-slate-500">All venue &amp; service bookings generated across your onboarded city network.</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Booking #</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Venue / Service</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="text-center py-10 text-slate-400">Loading bookings...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="text-center py-10 text-slate-400">No bookings recorded yet for your onboarded listings.</td></tr>
                ) : rows.map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-sky-700">{r.bookingNumber || String(r._id).slice(-6)}</td>
                    <td className="px-4 py-3 font-bold">{r.kind}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">{r.title || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{r.customer?.name || r.customerInfo?.name || 'Guest'}</td>
                    <td className="px-4 py-3 uppercase font-bold text-[10px]">{r.bookingStatus || r.status}</td>
                    <td className="px-4 py-3 text-right font-black text-slate-900">₹{(r.total || 0).toLocaleString('en-IN')}</td>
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
