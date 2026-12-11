'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import VendorLayout from '@/components/vendor/VendorLayout';
import VendorPermissionGuard from '@/components/vendor/VendorPermissionGuard';
import {
  ClipboardList, Plus, IndianRupee, Calendar, Search, Crown,
  Download, XCircle, CreditCard, CheckCircle2, X
} from 'lucide-react';
import { downloadBackendPdf } from '@/lib/backendPdf';
import toast from 'react-hot-toast';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

export default function VendorOfflineBookingsPage() {
  const { token } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [services, setServices] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [stats, setStats] = useState(null);
  const [subStatus, setSubStatus] = useState(null);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    service: '',
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    eventDate: '',
    eventSlot: 'Full Day',
    eventType: 'Wedding',
    totalAmount: '',
    advanceAmount: '',
    paymentMode: 'Cash',
    notes: '',
  });

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [sRes, bRes, stRes, subRes] = await Promise.all([
        fetch(`${API_BASE}/vendor/services`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/offline-bookings?limit=50${search ? `&search=${encodeURIComponent(search)}` : ''}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_BASE}/offline-bookings/stats`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/subscription/my-status`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const [sData, bData, stData, subData] = await Promise.all([sRes.json(), bRes.json(), stRes.json(), subRes.json()]);
      if (sData?.success) {
        const list = sData.services || [];
        setServices(list);
        if (!form.service && list[0]?._id) setForm((p) => ({ ...p, service: list[0]._id }));
      }
      if (bData?.success) setBookings(bData.bookings || []);
      if (stData?.success) setStats(stData.stats);
      if (subData?.success) setSubStatus(subData);
    } catch {
      toast.error('Failed to load offline bookings');
    } finally {
      setLoading(false);
    }
  }, [token, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.service || !form.customerName || !form.customerPhone || !form.eventDate || !form.totalAmount) {
      toast.error('Please fill all mandatory fields');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/offline-bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success('Offline booking created!');
        setCreateOpen(false);
        setForm({ ...form, customerName: '', customerPhone: '', customerEmail: '', totalAmount: '', advanceAmount: '', notes: '' });
        loadData();
      } else {
        toast.error(data?.message || 'Failed to create offline booking');
      }
    } catch {
      toast.error('Error saving booking');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (b) => {
    if (!window.confirm(`Cancel offline booking ${b.bookingId}?`)) return;
    try {
      const res = await fetch(`${API_BASE}/offline-bookings/${b._id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ cancellationReason: 'Cancelled by vendor' }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success('Booking cancelled');
        loadData();
      }
    } catch {
      toast.error('Cancel failed');
    }
  };

  const usage = subStatus?.usage || {};
  const offLimit = usage.monthlyOfflineBookingsLimit ?? 3;
  const offUsed = usage.monthlyOfflineBookingsUsed ?? 0;

  return (
    <VendorLayout title="Offline Bookings" subtitle="Manage walk-in & direct phone service bookings">
      <VendorPermissionGuard permission="offlineBookings">
        <div className="space-y-6">
          {/* Quota + Action Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-slate-500">Monthly Quota: </span>
                <strong className="text-slate-900">
                  {offUsed} / {offLimit >= 99999 ? 'Unlimited' : offLimit}
                </strong>
              </div>
              {stats && (
                <>
                  <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                    Collected: ₹{Number(stats.totalAmountCollected || 0).toLocaleString('en-IN')}
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                    Due: ₹{Number(stats.totalBalanceDue || 0).toLocaleString('en-IN')}
                  </div>
                </>
              )}
              {offLimit < 99999 && (
                <Link href="/vendor/subscription" className="text-rose-600 font-bold inline-flex items-center gap-1 hover:underline">
                  <Crown className="w-3.5 h-3.5" /> Unlock Unlimited
                </Link>
              )}
            </div>

            <button
              onClick={() => setCreateOpen(true)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> New Offline Booking
            </button>
          </div>

          {/* Search */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search booking ID, customer name, phone..."
              className="flex-1 text-xs outline-none"
            />
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading offline bookings...</div>
            ) : bookings.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">No offline bookings recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-black">Booking ID</th>
                      <th className="py-3 px-4 font-black">Customer</th>
                      <th className="py-3 px-4 font-black">Service</th>
                      <th className="py-3 px-4 font-black">Event Date &amp; Slot</th>
                      <th className="py-3 px-4 font-black">Amount / Paid / Due</th>
                      <th className="py-3 px-4 font-black">Status</th>
                      <th className="py-3 px-4 font-black text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bookings.map((b) => (
                      <tr key={b._id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{b.bookingId}</td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{b.customerName}</div>
                          <div className="text-[11px] text-slate-500">{b.customerPhone}</div>
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-700">{b.serviceTitle || b.venueName}</td>
                        <td className="py-3 px-4">
                          <div>{b.eventDate ? new Date(b.eventDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</div>
                          <div className="text-[10px] text-slate-400">{b.eventSlot}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold">₹{Number(b.totalAmount || 0).toLocaleString('en-IN')}</div>
                          <div className="text-[10px] text-emerald-700">Paid: ₹{Number(b.totalPaid || 0).toLocaleString('en-IN')}</div>
                          <div className="text-[10px] text-amber-700">Due: ₹{Number(b.balanceDue || 0).toLocaleString('en-IN')}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            b.bookingStatus === 'Cancelled' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                          }`}>
                            {b.bookingStatus}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1">
                          <button
                            onClick={() => downloadBackendPdf({ endpoint: `/offline-booking/${b._id}`, filename: `Offline-Booking-${b.bookingId}.pdf` })}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                            title="Download PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {b.bookingStatus !== 'Cancelled' && (
                            <button
                              onClick={() => handleCancel(b)}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                              title="Cancel Booking"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Create Modal */}
        {createOpen && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form onSubmit={handleCreate} className="bg-white rounded-3xl max-w-xl w-full shadow-2xl overflow-hidden">
              <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
                <h3 className="font-black">Record Offline Service Booking</h3>
                <button type="button" onClick={() => setCreateOpen(false)}><X className="w-4 h-4" /></button>
              </div>
              <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div className="sm:col-span-2">
                  <label className="font-bold text-slate-700 block mb-1">Service *</label>
                  <select required value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2">
                    <option value="">Select Service</option>
                    {services.map((s) => <option key={s._id} value={s._id}>{s.title}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Customer Name *</label>
                  <input required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Customer Phone *</label>
                  <input required value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="10-digit mobile" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Event Date *</label>
                  <input type="date" required value={form.eventDate} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Event Slot</label>
                  <select value={form.eventSlot} onChange={(e) => setForm({ ...form, eventSlot: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2">
                    <option value="Full Day">Full Day</option>
                    <option value="Morning">Morning</option>
                    <option value="Evening">Evening</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Total Amount (₹) *</label>
                  <input type="number" required min="1" value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Advance Received (₹)</label>
                  <input type="number" min="0" value={form.advanceAmount} onChange={(e) => setForm({ ...form, advanceAmount: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
                </div>
              </div>
              <div className="px-6 py-4 bg-slate-50 border-t flex justify-end gap-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-rose-600 text-white text-xs font-black">
                  {saving ? 'Saving...' : 'Create Booking'}
                </button>
              </div>
            </form>
          </div>
        )}
      </VendorPermissionGuard>
    </VendorLayout>
  );
}
