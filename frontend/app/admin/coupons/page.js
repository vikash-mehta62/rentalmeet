'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import { Tag, Plus, X, CheckCircle, XCircle, Trash2, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { downloadCsv, matchesDateRange } from '@/lib/csvExport';

const API = process.env.NEXT_PUBLIC_API_URL;

const EMPTY = {
  code: '', discountType: 'percentage', discountValue: '',
  maxDiscount: '', minBookingAmount: '', maxUses: '', expiryDate: '',
  appliesTo: 'total',
  couponFor: 'venue_booking',
  subscriptionTarget: 'all',
  applicablePlans: []
};

export default function AdminCoupons() {
  const { token } = useAuthStore();
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [scopeTab, setScopeTab] = useState('all'); // 'all' | 'booking' | 'subscription'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (token) fetchCoupons(); }, [token]);

  const fetchCoupons = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/admin/coupons`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) setCoupons(data.coupons);
    } catch (e) {}
    setLoading(false);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.code || !form.discountValue) return toast.error('Code and discount value required');
    setSaving(true);
    try {
      const res = await fetch(`${API}/admin/coupons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          code: form.code,
          discountType: form.discountType,
          discountValue: Number(form.discountValue),
          couponFor: form.couponFor,
          appliesTo: form.couponFor === 'subscription' ? 'subscription' : form.appliesTo,
          subscriptionTarget: form.couponFor === 'subscription' ? form.subscriptionTarget : 'all',
          applicablePlans: form.couponFor === 'subscription' ? form.applicablePlans : [],
          maxDiscount: form.maxDiscount ? Number(form.maxDiscount) : null,
          minBookingAmount: form.minBookingAmount ? Number(form.minBookingAmount) : 0,
          maxUses: form.maxUses ? Number(form.maxUses) : null,
          expiryDate: form.expiryDate || null
        })
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Coupon created!');
        setForm(EMPTY);
        setShowForm(false);
        fetchCoupons();
      } else {
        toast.error(data.message || 'Failed');
      }
    } catch (e) { toast.error('Something went wrong'); }
    setSaving(false);
  };

  const handleToggle = async (id) => {
    try {
      const res = await fetch(`${API}/admin/coupons/${id}/toggle`, {
        method: 'PUT', headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setCoupons(prev => prev.map(c => c._id === id ? data.coupon : c));
        toast.success(data.coupon.isActive ? 'Activated' : 'Deactivated');
      }
    } catch (e) { toast.error('Failed'); }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this coupon?')) return;
    try {
      const res = await fetch(`${API}/admin/coupons/${id}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) { setCoupons(prev => prev.filter(c => c._id !== id)); toast.success('Deleted'); }
    } catch (e) { toast.error('Failed'); }
  };

  const filtered = coupons.filter(c => {
    const isSub = c.couponFor === 'subscription' || c.appliesTo === 'subscription';
    if (scopeTab === 'subscription' && !isSub) return false;
    if (scopeTab === 'booking' && isSub) return false;
    return (!search || c.code?.toLowerCase().includes(search.toLowerCase()) || c.venue?.businessName?.toLowerCase().includes(search.toLowerCase())) &&
      matchesDateRange(c.expiryDate || c.createdAt, startDate, endDate);
  });

  const getStatusBadge = (c) => {
    const now = new Date();
    const expired = c.expiryDate && new Date(c.expiryDate) < now;
    const limitReached = c.maxUses !== null && c.usedCount >= c.maxUses;
    if (!c.isActive) return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600">Inactive</span>;
    if (expired) return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-600">Expired</span>;
    if (limitReached) return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-600">Limit Reached</span>;
    return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-700">Active</span>;
  };

  const inp = "w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500";
  const lbl = "block text-xs font-semibold text-gray-600 mb-1";

  return (
    <AdminLayout title="Coupons & Promo Codes" subtitle="Manage Venue Booking coupons and Subscription plan coupons">
      <PermissionGuard permission="coupons">

        <>

        <div className="flex flex-wrap gap-2 mb-4">
          {[
            { id: 'all', label: `All Coupons (${coupons.length})` },
            { id: 'booking', label: `Booking Coupons (${coupons.filter(c => c.couponFor !== 'subscription' && c.appliesTo !== 'subscription').length})` },
            { id: 'subscription', label: `Subscription Coupons (${coupons.filter(c => c.couponFor === 'subscription' || c.appliesTo === 'subscription').length})` }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setScopeTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                scopeTab === t.id ? 'bg-primary-600 text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input type="text" placeholder="Search by code or venue..." value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-gray-500">From</span>
            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
              className="px-2.5 py-2 border border-gray-300 rounded-lg text-xs bg-white" />
            <span className="text-xs text-gray-500">To</span>
            <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
              className="px-2.5 py-2 border border-gray-300 rounded-lg text-xs bg-white" />
            {(startDate || endDate) && (
              <button type="button" onClick={() => { setStartDate(''); setEndDate(''); }}
                className="px-2.5 py-2 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg">
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadCsv(
                'admin-coupons',
                ['Sr. No.', 'Code', 'Venue', 'Applies To', 'Discount Type', 'Discount Value', 'Min Booking', 'Used', 'Max Uses', 'Expiry Date', 'Active'],
                filtered.map((c, i) => [
                  i + 1,
                  c.code || '',
                  c.venue?.businessName || 'All Venues',
                  c.appliesTo || 'total',
                  c.discountType || '',
                  c.discountValue || 0,
                  c.minBookingAmount || 0,
                  c.usedCount || 0,
                  c.maxUses ?? 'Unlimited',
                  c.expiryDate ? new Date(c.expiryDate).toLocaleDateString('en-IN') : '',
                  c.isActive ? 'Yes' : 'No',
                ])
              )}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
            >
              Export CSV
            </button>
            <button onClick={() => setShowForm(p => !p)}
            className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-sm font-semibold transition-colors">
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {showForm ? 'Cancel' : 'New Coupon'}
          </button>
          </div>
        </div>

        {/* Create Form */}
        {showForm && (
          <form onSubmit={handleCreate} className="bg-white rounded-xl border border-gray-200 p-5 mb-6 shadow-soft">
            <h3 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2">
              <Tag className="w-4 h-4 text-primary-600" /> Create Global Coupon
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className={lbl}>Code *</label>
                <input className={inp} value={form.code} onChange={e => setForm(p => ({ ...p, code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. SAVE20" required />
              </div>
              <div>
                <label className={lbl}>Coupon Purpose *</label>
                <select
                  className={inp}
                  value={form.couponFor}
                  onChange={e => setForm(p => ({
                    ...p,
                    couponFor: e.target.value,
                    appliesTo: e.target.value === 'subscription' ? 'subscription' : 'total'
                  }))}
                >
                  <option value="venue_booking">Venue Booking Coupon</option>
                  <option value="subscription">Subscription Plan Coupon</option>
                </select>
              </div>
              {form.couponFor === 'subscription' ? (
                <div>
                  <label className={lbl}>Subscription Target *</label>
                  <select
                    className={inp}
                    value={form.subscriptionTarget}
                    onChange={e => setForm(p => ({ ...p, subscriptionTarget: e.target.value }))}
                  >
                    <option value="all">Both (Venue &amp; Vendor Plans)</option>
                    <option value="owner">Venue Owner Plans Only</option>
                    <option value="vendor">Service Vendor Plans Only</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className={lbl}>Applies To *</label>
                  <select className={inp} value={form.appliesTo} onChange={e => setForm(p => ({ ...p, appliesTo: e.target.value }))}>
                    <option value="total">Total (Venue + Amenities)</option>
                    <option value="platformFee">Platform Fee Only</option>
                    <option value="amenities">Amenities Only</option>
                    <option value="baseAmount">Base Amount Only</option>
                  </select>
                </div>
              )}
              <div>
                <label className={lbl}>Discount Type *</label>
                <select className={inp} value={form.discountType} onChange={e => setForm(p => ({ ...p, discountType: e.target.value }))}>
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed (₹)</option>
                </select>
              </div>
              <div>
                <label className={lbl}>Discount Value *</label>
                <input type="number" min="0" className={inp} value={form.discountValue}
                  onChange={e => setForm(p => ({ ...p, discountValue: e.target.value }))}
                  placeholder={form.discountType === 'percentage' ? '10' : '500'} required />
              </div>
              {form.discountType === 'percentage' && (
                <div>
                  <label className={lbl}>Max Discount (₹)</label>
                  <input type="number" min="0" className={inp} value={form.maxDiscount}
                    onChange={e => setForm(p => ({ ...p, maxDiscount: e.target.value }))} placeholder="Optional cap" />
                </div>
              )}
              <div>
                <label className={lbl}>Min Booking Amount (₹)</label>
                <input type="number" min="0" className={inp} value={form.minBookingAmount}
                  onChange={e => setForm(p => ({ ...p, minBookingAmount: e.target.value }))} placeholder="0 = no minimum" />
              </div>
              <div>
                <label className={lbl}>Max Uses</label>
                <input type="number" min="1" className={inp} value={form.maxUses}
                  onChange={e => setForm(p => ({ ...p, maxUses: e.target.value }))} placeholder="Blank = unlimited" />
              </div>
              <div>
                <label className={lbl}>Expiry Date</label>
                <input type="date" className={inp} value={form.expiryDate}
                  onChange={e => setForm(p => ({ ...p, expiryDate: e.target.value }))} />
              </div>
            </div>
            <div className="mt-4 flex gap-3">
              <button type="submit" disabled={saving}
                className="px-6 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50">
                {saving ? 'Creating...' : 'Create Coupon'}
              </button>
              <button type="button" onClick={() => { setShowForm(false); setForm(EMPTY); }}
                className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-semibold hover:bg-gray-50">
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-soft overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Sr. No.</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Code</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Venue</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Applies To</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Discount</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Min Amount</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Uses</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Expiry</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Status</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-600 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <tr><td colSpan={10} className="text-center py-12 text-gray-400">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={10} className="text-center py-12 text-gray-400">No coupons yet. Create one above.</td></tr>
              ) : filtered.map((c, idx) => (
                <tr key={c._id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 text-xs font-semibold text-gray-500">{idx + 1}</td>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-1.5 font-black text-primary-600 tracking-wider text-sm">
                      <Tag className="w-3.5 h-3.5" />{c.code}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {c.couponFor === 'subscription' || c.appliesTo === 'subscription'
                      ? <span className="text-xs text-amber-700 font-bold">👑 Subscriptions ({c.subscriptionTarget === 'owner' ? 'Venue' : c.subscriptionTarget === 'vendor' ? 'Vendor' : 'All'})</span>
                      : c.venue
                        ? <><p className="font-semibold text-slate-800 text-xs">{c.venue.businessName}</p><p className="text-[10px] text-gray-400">{c.venue.location?.city}</p></>
                        : <span className="text-xs text-indigo-600 font-semibold">🌐 All Venues</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      c.couponFor === 'subscription' || c.appliesTo === 'subscription' ? 'bg-amber-100 text-amber-800' :
                      c.appliesTo === 'platformFee' ? 'bg-blue-100 text-blue-700' :
                      c.appliesTo === 'amenities' ? 'bg-green-100 text-green-700' :
                      c.appliesTo === 'baseAmount' ? 'bg-orange-100 text-orange-700' :
                      'bg-gray-100 text-gray-600'
                    }`}>
                      {c.couponFor === 'subscription' || c.appliesTo === 'subscription' ? 'Subscription' :
                       c.appliesTo === 'platformFee' ? 'Platform Fee' :
                       c.appliesTo === 'amenities' ? 'Amenities' :
                       c.appliesTo === 'baseAmount' ? 'Base Amount' : 'Total'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {c.discountType === 'percentage'
                      ? `${c.discountValue}%${c.maxDiscount ? ` (max ₹${c.maxDiscount})` : ''}`
                      : `₹${c.discountValue}`} off
                  </td>
                  <td className="px-4 py-3 text-slate-500 text-xs">
                    {c.minBookingAmount > 0 ? `₹${c.minBookingAmount}` : '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {c.usedCount}{c.maxUses ? `/${c.maxUses}` : ''}
                  </td>
                  <td className="px-4 py-3 text-slate-500 text-xs">
                    {c.expiryDate ? new Date(c.expiryDate).toLocaleDateString('en-IN') : '—'}
                  </td>
                  <td className="px-4 py-3">{getStatusBadge(c)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button onClick={() => handleToggle(c._id)} title={c.isActive ? 'Deactivate' : 'Activate'}
                        className={`p-1.5 rounded-lg transition-colors ${c.isActive ? 'bg-red-50 hover:bg-red-100 text-red-600' : 'bg-green-50 hover:bg-green-100 text-green-600'}`}>
                        {c.isActive ? <XCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                      </button>
                      <button onClick={() => handleDelete(c._id)} title="Delete"
                        className="p-1.5 rounded-lg bg-gray-50 hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>

      </>

      </PermissionGuard>
    </AdminLayout>
  );
}

