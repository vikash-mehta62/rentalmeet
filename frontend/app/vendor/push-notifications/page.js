'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import VendorLayout from '@/components/vendor/VendorLayout';
import VendorPermissionGuard from '@/components/vendor/VendorPermissionGuard';
import { Bell, Send, Sparkles, Lock, History } from 'lucide-react';
import toast from 'react-hot-toast';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

export default function VendorPushNotificationsPage() {
  const { token } = useAuthStore();
  const [services, setServices] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [requiresUpgrade, setRequiresUpgrade] = useState(false);
  const [currentPlan, setCurrentPlan] = useState('free');
  const [monthlyLimit, setMonthlyLimit] = useState(0);
  const [usedThisMonth, setUsedThisMonth] = useState(0);
  const [form, setForm] = useState({
    title: '',
    body: '',
    targetAudience: 'all_customers',
    serviceId: '',
    actionLink: '',
  });

  const loadData = useCallback(async (svcId = '') => {
    if (!token) return;
    setLoading(true);
    try {
      const q = svcId ? `?serviceId=${encodeURIComponent(svcId)}` : '';
      const [resSvc, resPush] = await Promise.all([
        fetch(`${API_BASE}/vendor/services`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/vendor/push-notifications${q}`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const [dSvc, dPush] = await Promise.all([resSvc.json(), resPush.json()]);
      if (dSvc?.success) setServices(dSvc.services || []);
      if (dPush?.requiresUpgrade) {
        setRequiresUpgrade(true);
        setCurrentPlan(dPush.currentPlan || 'free');
        setMonthlyLimit(0);
        setUsedThisMonth(0);
        setHistory([]);
      } else if (dPush?.success) {
        setRequiresUpgrade(false);
        setCurrentPlan(dPush.currentPlan || 'monthly');
        setMonthlyLimit(Number(dPush.monthlyLimit || 100));
        setUsedThisMonth(Number(dPush.usedThisMonth || 0));
        setHistory(dPush.history || []);
      }
    } catch {
      toast.error('Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) {
      toast.error('Title and message are required');
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`${API_BASE}/vendor/push-notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(data.message || 'Broadcast sent!');
        setForm({ ...form, title: '', body: '', actionLink: '' });
        loadData(form.serviceId);
      } else {
        toast.error(data?.message || 'Failed to send broadcast');
      }
    } catch {
      toast.error('Error sending broadcast');
    } finally {
      setSending(false);
    }
  };

  return (
    <VendorLayout title="Push Notifications" subtitle="Broadcast seasonal offers & updates to your service customers">
      <VendorPermissionGuard permission="notifications">
        {!loading && requiresUpgrade ? (
          <div className="max-w-2xl mx-auto bg-white rounded-3xl p-8 border border-amber-200 shadow-sm text-center space-y-5 mt-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-rose-500 text-white flex items-center justify-center mx-auto shadow-lg">
              <Lock className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 uppercase">
                <Sparkles className="w-3.5 h-3.5" /> Paid Plan Feature
              </span>
              <h2 className="text-2xl font-black text-slate-900">Unlock Service Push Notifications</h2>
              <p className="text-sm text-slate-600">
                Upgrade any service to a Paid Plan to broadcast offers directly to customers.
              </p>
            </div>
            <Link
              href="/vendor/subscription"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm"
            >
              <Sparkles className="w-4 h-4" /> View 5-Tier Plans
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="p-2 rounded-xl bg-rose-50 text-rose-600"><Bell className="w-5 h-5" /></span>
                  <div>
                    <h3 className="text-sm font-black text-slate-900">Compose Service Broadcast</h3>
                    <p className="text-xs text-slate-500">Monthly Quota: <strong>{usedThisMonth} / {monthlyLimit}</strong> notifications used</p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 capitalize">{currentPlan.replace('_', ' ')}</span>
              </div>

              <form onSubmit={handleSend} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Select Service</label>
                    <select
                      value={form.serviceId}
                      onChange={(e) => {
                        setForm({ ...form, serviceId: e.target.value });
                        loadData(e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs bg-slate-50"
                    >
                      <option value="">All My Services</option>
                      {services.map((s) => (
                        <option key={s._id} value={s._id}>{s.title}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Action Link (Optional)</label>
                    <input
                      value={form.actionLink}
                      onChange={(e) => setForm({ ...form, actionLink: e.target.value })}
                      placeholder="/services"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Notification Title *</label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. 20% Festive Discount on Catering Packages!"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Message *</label>
                  <textarea
                    required
                    rows={4}
                    value={form.body}
                    onChange={(e) => setForm({ ...form, body: e.target.value })}
                    placeholder="Write your announcement or offer details..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={sending}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" /> {sending ? 'Sending...' : 'Send Notification Broadcast'}
                </button>
              </form>
            </div>

            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2 pb-2 border-b border-slate-100">
                <History className="w-4 h-4 text-slate-500" /> Recent Broadcasts ({history.length})
              </h3>
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {history.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">No broadcasts sent yet.</p>
                ) : history.map((h) => (
                  <div key={h._id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                    <div className="text-xs font-bold text-slate-900">{h.title}</div>
                    <div className="text-[11px] text-slate-600">{h.body}</div>
                    <div className="text-[10px] text-slate-500 flex items-center justify-between pt-1">
                      <span>
                        Delivered: {h.data?.deliveredCount ?? 0}
                        {Number(h.data?.successCount || 0) > 0 ? ` (${h.data.successCount} FCM)` : ''}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded font-bold ${Number(h.data?.deliveredCount || 0) > 0 ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                        {Number(h.data?.deliveredCount || 0) > 0 ? 'Delivered' : 'No Recipients'}
                      </span>
                      <span>{new Date(h.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </VendorPermissionGuard>
    </VendorLayout>
  );
}
