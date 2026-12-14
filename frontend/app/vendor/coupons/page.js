'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import VendorLayout from '@/components/vendor/VendorLayout';
import toast from 'react-hot-toast';
import { Tag, Plus, X, Trash2, ToggleLeft, ToggleRight, Copy, Lock, Sparkles } from 'lucide-react';
import ListFilterBar from '@/components/common/ListFilterBar';
import { downloadCsv, matchesDateRange } from '@/lib/csvExport';

const EMPTY = { serviceId: '', code: '', discountType: 'percentage', discountValue: '', maxDiscount: '', minBookingAmount: '', maxUses: '', expiryDate: '' };

export default function VendorCoupons() {
  const { token } = useAuthStore();
  const [services, setServices] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [requiresUpgrade, setRequiresUpgrade] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [discountTypeFilter, setDiscountTypeFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    if (!token) return;
    Promise.all([
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/services`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/service-coupons`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
    ]).then(([svcData, cpData]) => {
      if (svcData.success) setServices(svcData.services.filter(s => s.status === 'approved'));
      if (cpData.requiresUpgrade) {
        setRequiresUpgrade(true);
        setCoupons([]);
      } else if (cpData.success) {
        setRequiresUpgrade(false);
        setCoupons(cpData.coupons || []);
      }
    }).finally(() => setLoading(false));
  }, [token]);

  const fetchCoupons = async () => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/service-coupons`, { headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json();
    if (data.success) setCoupons(data.coupons);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.serviceId || !form.code || !form.discountValue) return toast.error('Service, code and discount required');
    setSaving(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/service-coupons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, discountValue: Number(form.discountValue), maxDiscount: form.maxDiscount ? Number(form.maxDiscount) : null, minBookingAmount: form.minBookingAmount ? Number(form.minBookingAmount) : 0, maxUses: form.maxUses ? Number(form.maxUses) : null })
      });
      const data = await res.json();
      if (data.success) { toast.success('Coupon created!'); setForm(EMPTY); setShowForm(false); fetchCoupons(); }
      else toast.error(data.message);
    } catch { toast.error('Failed'); }
    setSaving(false);
  };

  const toggleActive = async (coupon) => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/service-coupons/${coupon._id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ isActive: !coupon.isActive })
    });
    const data = await res.json();
    if (data.success) { toast.success(data.coupon.isActive ? 'Activated' : 'Deactivated'); fetchCoupons(); }
  };

  const deleteCoupon = async (id) => {
    if (!confirm('Delete this coupon?')) return;
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/service-coupons/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json();
    if (data.success) { toast.success('Deleted'); fetchCoupons(); }
  };

  const inp = 'w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-primary-500 outline-none';

  const filteredCoupons = coupons.filter((c) => {
    const expired = Boolean(c.expiryDate && new Date() > new Date(c.expiryDate));
    if (statusFilter === 'active' && (!c.isActive || expired)) return false;
    if (statusFilter === 'inactive' && c.isActive !== false) return false;
    if (statusFilter === 'expired' && !expired) return false;
    if (discountTypeFilter !== 'all' && c.discountType !== discountTypeFilter) return false;
    if (serviceFilter !== 'all' && String(c.service?._id || c.service || '') !== serviceFilter) return false;
    if (search) {
      const hay = `${c.code || ''} ${c.service?.title || ''}`.toLowerCase();
      if (!hay.includes(search.toLowerCase())) return false;
    }
    return matchesDateRange(c.expiryDate || c.createdAt, startDate, endDate);
  });

  return (
    <VendorLayout title="Service Coupons" subtitle="Manage discount coupons for your services">
      {!loading && requiresUpgrade ? (
        <div className="max-w-2xl mx-auto bg-white rounded-3xl p-8 border border-amber-200 shadow-sm text-center space-y-5 mt-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-rose-500 text-white flex items-center justify-center mx-auto shadow-lg">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 uppercase">
              <Sparkles className="w-3.5 h-3.5" /> Paid Plan Feature
            </span>
            <h2 className="text-2xl font-black text-slate-900">Unlock Service Discount Coupons</h2>
            <p className="text-sm text-slate-600">
              Discount Coupon Manager is unlocked on Paid Service Plans. Upgrade any service to a Paid Plan to create promo codes and attract more bookings.
            </p>
          </div>
          <Link
            href="/vendor/subscription"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm"
          >
            <Sparkles className="w-4 h-4" /> Upgrade Service Plan
          </Link>
        </div>
      ) : (
      <>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500">{filteredCoupons.length} of {coupons.length} coupon(s)</p>
        <button onClick={() => setShowForm(p => !p)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-xl text-sm font-semibold transition-colors">
          {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showForm ? 'Cancel' : 'New Coupon'}
        </button>
      </div>

      <ListFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search coupon code or service..."
        filters={[
          {
            key: 'status',
            label: 'Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'All Status' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
              { value: 'expired', label: 'Expired' },
            ],
          },
          {
            key: 'discountType',
            label: 'Type',
            value: discountTypeFilter,
            onChange: setDiscountTypeFilter,
            options: [
              { value: 'all', label: 'All Types' },
              { value: 'percentage', label: 'Percentage (%)' },
              { value: 'fixed', label: 'Fixed (₹)' },
            ],
          },
          ...(services.length > 0
            ? [{
                key: 'service',
                label: 'Service',
                value: serviceFilter,
                onChange: setServiceFilter,
                options: [
                  { value: 'all', label: 'All Services' },
                  ...services.map((s) => ({ value: s._id, label: s.title })),
                ],
              }]
            : []),
        ]}
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        onReset={() => {
          setSearch('');
          setStatusFilter('all');
          setServiceFilter('all');
          setDiscountTypeFilter('all');
          setStartDate('');
          setEndDate('');
        }}
        onExport={() =>
          downloadCsv(
            'vendor-coupons',
            ['Sr. No.', 'Code', 'Service', 'Type', 'Value', 'Used', 'Max Uses', 'Expiry', 'Status'],
            filteredCoupons.map((c, idx) => [
              idx + 1,
              c.code || '',
              c.service?.title || '',
              c.discountType || '',
              c.discountValue || 0,
              c.usedCount || 0,
              c.maxUses ?? 'Unlimited',
              c.expiryDate ? new Date(c.expiryDate).toLocaleDateString('en-IN') : '',
              c.isActive ? 'Active' : 'Inactive',
            ])
          )
        }
      />

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-6">
          <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2"><Tag className="w-4 h-4 text-primary-500" />Create Coupon</h3>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div className="col-span-2 md:col-span-1">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Service *</label>
              <select className={inp} value={form.serviceId} onChange={e => setForm(p => ({ ...p, serviceId: e.target.value }))} required>
                <option value="">Select service</option>
                {services.map(s => <option key={s._id} value={s._id}>{s.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Coupon Code *</label>
              <input className={inp + ' uppercase'} value={form.code} onChange={e => setForm(p => ({ ...p, code: e.target.value.toUpperCase() }))} placeholder="e.g. SAVE20" required />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Discount Type *</label>
              <select className={inp} value={form.discountType} onChange={e => setForm(p => ({ ...p, discountType: e.target.value }))}>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed (₹)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Value *</label>
              <input type="number" min="1" className={inp} value={form.discountValue} onChange={e => setForm(p => ({ ...p, discountValue: e.target.value }))} required />
            </div>
            {form.discountType === 'percentage' && (
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Max Discount (₹)</label>
                <input type="number" min="0" className={inp} value={form.maxDiscount} onChange={e => setForm(p => ({ ...p, maxDiscount: e.target.value }))} placeholder="Optional cap" />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Min Booking (₹)</label>
              <input type="number" min="0" className={inp} value={form.minBookingAmount} onChange={e => setForm(p => ({ ...p, minBookingAmount: e.target.value }))} placeholder="0 = no min" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Max Uses</label>
              <input type="number" min="1" className={inp} value={form.maxUses} onChange={e => setForm(p => ({ ...p, maxUses: e.target.value }))} placeholder="Blank = unlimited" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Expiry Date</label>
              <input type="date" className={inp} value={form.expiryDate} onChange={e => setForm(p => ({ ...p, expiryDate: e.target.value }))} min={new Date().toISOString().slice(0,10)} />
            </div>
          </div>
          <div className="mt-4 flex gap-3">
            <button type="submit" disabled={saving} className="px-6 py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-xl text-sm font-bold disabled:opacity-50 transition-colors">
              {saving ? 'Creating...' : 'Create Coupon'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16"><div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : filteredCoupons.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
          <Tag className="w-14 h-14 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">{coupons.length === 0 ? 'No coupons yet' : 'No coupons match your filters'}</p>
          <p className="text-gray-400 text-sm mt-1">Create coupons to offer discounts on your services</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCoupons.map(c => {
            const expired = c.expiryDate && new Date() > new Date(c.expiryDate);
            const limitReached = c.maxUses !== null && c.usedCount >= c.maxUses;
            return (
              <div key={c._id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-3">
                    <div className="bg-primary-50 border border-primary-200 rounded-xl px-4 py-2 flex items-center gap-2">
                      <Tag className="w-3.5 h-3.5 text-primary-600" />
                      <span className="font-black text-primary-700 tracking-widest text-sm">{c.code}</span>
                      <button onClick={() => { navigator.clipboard.writeText(c.code); toast.success('Copied!'); }} className="text-primary-400 hover:text-primary-600">
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-gray-700">{c.service?.title || 'All Services'}</p>
                      <p className="text-xs text-gray-400">
                        {c.discountType === 'percentage' ? `${c.discountValue}% off${c.maxDiscount ? ` (max ₹${c.maxDiscount})` : ''}` : `₹${c.discountValue} off`}
                        {c.minBookingAmount > 0 ? ` · Min ₹${c.minBookingAmount}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-xs text-gray-500">{c.usedCount}{c.maxUses ? `/${c.maxUses}` : ''} uses</div>
                    {expired && <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-semibold">Expired</span>}
                    {limitReached && <span className="text-xs bg-orange-100 text-orange-600 px-2 py-0.5 rounded-full font-semibold">Limit Reached</span>}
                    {!expired && !limitReached && c.isActive && <span className="text-xs bg-green-100 text-green-600 px-2 py-0.5 rounded-full font-semibold">Active</span>}
                    {!c.isActive && <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full font-semibold">Inactive</span>}
                    <button onClick={() => toggleActive(c)} className="text-gray-400 hover:text-primary-600 transition-colors">
                      {c.isActive ? <ToggleRight className="w-5 h-5 text-green-500" /> : <ToggleLeft className="w-5 h-5" />}
                    </button>
                    <button onClick={() => deleteCoupon(c._id)} className="text-gray-400 hover:text-red-500 transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </>
      )}
    </VendorLayout>
  );
}
