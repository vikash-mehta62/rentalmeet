'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import VendorLayout from '@/components/vendor/VendorLayout';
import VendorPermissionGuard from '@/components/vendor/VendorPermissionGuard';
import {
  MessageSquare, Lock, Sparkles, Search, Phone, Mail, Calendar,
  CheckCircle2, Clock, XCircle, Send
} from 'lucide-react';
import toast from 'react-hot-toast';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

export default function VendorEnquiriesPage() {
  const { token } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [requiresUpgrade, setRequiresUpgrade] = useState(false);
  const [lockedCount, setLockedCount] = useState(0);
  const [enquiries, setEnquiries] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const fetchEnquiries = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/vendor/enquiries`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success) {
        if (data.requiresUpgrade) {
          setRequiresUpgrade(true);
          setLockedCount(data.lockedCount || 0);
          setEnquiries([]);
        } else {
          setRequiresUpgrade(false);
          setEnquiries(data.enquiries || []);
        }
      }
    } catch {
      toast.error('Failed to load service enquiries');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchEnquiries();
  }, [fetchEnquiries]);

  const handleStatusUpdate = async (id, status) => {
    try {
      const res = await fetch(`${API_BASE}/vendor/enquiries/${id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(`Updated to ${status}`);
        fetchEnquiries();
      } else {
        toast.error(data?.message || 'Failed to update');
      }
    } catch {
      toast.error('Update failed');
    }
  };

  const filtered = enquiries.filter((e) => {
    const q = search.trim().toLowerCase();
    if (statusFilter !== 'all' && e.status !== statusFilter) return false;
    if (!q) return true;
    return [
      e.customerInfo?.name,
      e.customerInfo?.phone,
      e.customerInfo?.email,
      e.service?.title,
      e.bookingNumber,
    ].some((v) => String(v || '').toLowerCase().includes(q));
  });

  return (
    <VendorLayout title="Service Enquiries" subtitle="Direct customer enquiries for your services">
      <VendorPermissionGuard permission="enquiries">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading service enquiries...</div>
        ) : requiresUpgrade ? (
          <div className="max-w-2xl mx-auto bg-white rounded-3xl p-8 border border-amber-200 shadow-sm text-center space-y-5 mt-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-rose-500 text-white flex items-center justify-center mx-auto shadow-lg">
              <Lock className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 uppercase">
                <Sparkles className="w-3.5 h-3.5" /> Paid Plan Feature
              </span>
              <h2 className="text-2xl font-black text-slate-900">Unlock Direct Service Enquiries</h2>
              <p className="text-sm text-slate-600">
                {lockedCount > 0
                  ? `You currently have ${lockedCount} waiting service enquiry(s). Upgrade to Monthly (₹499) or any Paid Plan to view customer phone numbers & respond.`
                  : 'Upgrade to Monthly (₹499) or any Paid Plan to unlock customer contact details and respond to direct enquiries.'}
              </p>
            </div>
            <Link
              href="/vendor/subscription"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm"
            >
              <Sparkles className="w-4 h-4" /> Upgrade Service Plan (From ₹499)
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center justify-between">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search customer, phone, service..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex gap-2">
                {['all', 'enquiry', 'confirmed', 'cancelled'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize ${
                      statusFilter === st ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                No enquiries found.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filtered.map((enq) => (
                  <div key={enq._id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono text-slate-400">{enq.bookingNumber || enq.quotationNumber}</span>
                        <h3 className="text-sm font-black text-slate-900">{enq.customerInfo?.name || enq.customer?.name || 'Customer'}</h3>
                        <p className="text-xs text-rose-600 font-bold">{enq.service?.title || enq.serviceSnapshot?.title}</p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-100 text-amber-800">
                        {enq.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 space-y-1">
                      <div className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-slate-400" /> {enq.customerInfo?.phone || enq.customer?.phone || '—'}</div>
                      <div className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-slate-400" /> {enq.customerInfo?.email || enq.customer?.email || '—'}</div>
                      <div className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-slate-400" /> Event Date: {enq.eventDate ? new Date(enq.eventDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'TBD'}</div>
                    </div>
                    {enq.customerInfo?.notes && (
                      <p className="text-xs bg-slate-50 rounded-xl p-2.5 text-slate-600">{enq.customerInfo.notes}</p>
                    )}
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => handleStatusUpdate(enq._id, 'confirmed')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                      >
                        Convert / Confirm
                      </button>
                      <button
                        onClick={() => handleStatusUpdate(enq._id, 'cancelled')}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </VendorPermissionGuard>
    </VendorLayout>
  );
}
