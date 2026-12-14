'use client';

import { useState, useEffect, useCallback } from 'react';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import toast from 'react-hot-toast';
import {
  Users, Store, CheckCircle2, Star, Clock, Search, Calendar,
  MapPin, Eye, Pencil, MoreHorizontal, Plus, X, ChevronLeft,
  ChevronRight, Utensils, Camera, Sparkles, Music, Flower2,
  Shield, Truck, Award, ArrowUp, Briefcase, Phone, Mail
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;
const LIMIT = 8;

const CATEGORY_OPTIONS = [
  'Catering',
  'Makeup & Beauty',
  'Photography',
  'Entertainment',
  'Security & Bouncer',
  'Decor & Floral',
  'Celebrity',
  'Logistic & Support'
];

function getCategoryStyle(category = '') {
  const c = category.toLowerCase();
  if (c.includes('cater')) return { bg: 'bg-orange-50 text-orange-700 border-orange-200/70', icon: Utensils };
  if (c.includes('photo')) return { bg: 'bg-sky-50 text-sky-700 border-sky-200/70', icon: Camera };
  if (c.includes('makeup') || c.includes('beauty')) return { bg: 'bg-purple-50 text-purple-700 border-purple-200/70', icon: Sparkles };
  if (c.includes('entertain') || c.includes('dj')) return { bg: 'bg-emerald-50 text-emerald-700 border-emerald-200/70', icon: Music };
  if (c.includes('decor') || c.includes('floral')) return { bg: 'bg-rose-50 text-rose-700 border-rose-200/70', icon: Flower2 };
  if (c.includes('security')) return { bg: 'bg-teal-50 text-teal-700 border-teal-200/70', icon: Shield };
  if (c.includes('logistic')) return { bg: 'bg-lime-50 text-lime-700 border-lime-200/70', icon: Truck };
  if (c.includes('celeb')) return { bg: 'bg-amber-50 text-amber-700 border-amber-200/70', icon: Award };
  return { bg: 'bg-slate-100 text-slate-700 border-slate-200', icon: Briefcase };
}

function getServiceSummary(s) {
  if (Array.isArray(s.packages) && s.packages.length > 0) {
    const names = s.packages.map((p) => p.name).filter(Boolean);
    if (names.length > 0) return names.slice(0, 2).join(', ');
  }
  if (s.description) return s.description;
  if (Number(s.startingPrice) > 0) return `Starts ₹${Number(s.startingPrice).toLocaleString('en-IN')}`;
  return s.category || 'Service Package';
}

export default function CvpVendorsPage() {
  const { token } = useAuthStore();
  const [partnerInfo, setPartnerInfo] = useState(null);
  const [vendors, setVendors] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    verified: 0,
    verifiedPct: 0,
    activeSubscriptions: 0,
    pending: 0,
    vendorTarget: 250,
    subscriptionTarget: 90,
    totalGrowthPct: 0,
    verifiedGrowthPct: 0,
    subGrowthPct: 0
  });
  const [cities, setCities] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);

  const [showAdd, setShowAdd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', success: '', creds: null });

  const [viewVendor, setViewVendor] = useState(null);
  const [editVendor, setEditVendor] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Kept aligned with existing CVP Add Vendor form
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

  const loadVendors = useCallback(async (pg = page) => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(pg),
        limit: String(LIMIT),
        search,
        category: categoryFilter,
        status: statusFilter,
        city: cityFilter
      });
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const res = await fetch(`${API}/cvp/vendors?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setVendors(data.vendors || []);
        if (data.partner) setPartnerInfo(data.partner);
        if (data.stats) setStats((prev) => ({ ...prev, ...data.stats }));
        setCities(data.cities || []);
        setCategories(data.categories || []);
        setTotal(data.total || 0);
        setPages(data.pages || 1);
      }
    } catch {
      toast.error('Failed to load vendors');
    } finally {
      setLoading(false);
    }
  }, [token, page, search, categoryFilter, statusFilter, cityFilter, startDate, endDate]);

  useEffect(() => { loadVendors(page); }, [loadVendors, page]);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setSearch(searchInput);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput);
    loadVendors(1);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback({ error: '', success: '', creds: null });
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
        toast.success(data.message || 'Vendor onboarded!');
        setShowAdd(false);
        setForm({ title: '', category: 'Catering', city: '', state: '', startingPrice: '', vendorName: '', vendorPhone: '', vendorEmail: '' });
        loadVendors(1);
      } else {
        setFeedback({ error: data.message || 'Failed to add vendor service', success: '', creds: null });
      }
    } catch {
      setFeedback({ error: 'Network error adding vendor', success: '', creds: null });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    if (!editVendor?._id) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`${API}/cvp/vendors/${editVendor._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: editVendor.title,
          category: editVendor.category,
          city: editVendor.city,
          state: editVendor.state,
          startingPrice: Number(editVendor.startingPrice) || 0,
          description: editVendor.description || ''
        })
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Vendor updated!');
        setEditVendor(null);
        loadVendors(page);
      } else {
        toast.error(data.message || 'Failed to update vendor');
      }
    } catch {
      toast.error('Network error updating vendor');
    } finally {
      setSavingEdit(false);
    }
  };

  const allCategoryChoices = Array.from(new Set([...CATEGORY_OPTIONS, ...categories])).filter(Boolean);
  const startEntry = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const endEntry = Math.min(total, page * LIMIT);

  const pageNumbers = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) pageNumbers.push(i);
  }

  return (
    <CvpLayout partnerInfo={partnerInfo}>
      <div className="space-y-5">
        {/* Top Title Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Vendor Management</h2>
              <p className="text-xs sm:text-sm text-slate-500">Discover, onboard and manage service vendors in your city</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Vendor</span>
          </button>
        </div>

        {feedback.error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{feedback.error}</div>}
        {feedback.success && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">{feedback.success}</div>}
        {feedback.creds && (
          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
            <strong>New Vendor Portal Credentials Generated:</strong> Email: <span className="font-mono">{feedback.creds.email}</span> • Password: <span className="font-mono bg-white px-2 py-0.5 rounded font-bold">{feedback.creds.temporaryPassword}</span>
          </div>
        )}

        {/* 4 Pastel KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Vendors */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-sky-50 to-blue-50/70 border border-sky-200/80 flex items-center gap-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
              <Store className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700">Total Vendors</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{stats.total}</span>
                {stats.totalGrowthPct > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-600">
                    <ArrowUp className="w-3 h-3" /> {stats.totalGrowthPct}%
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">Target: {stats.vendorTarget} / Month</p>
            </div>
          </div>

          {/* Verified Vendors */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-purple-50 to-fuchsia-50/60 border border-purple-200/80 flex items-center gap-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700">Verified Vendors</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{stats.verified}</span>
                {stats.verifiedGrowthPct > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-600">
                    <ArrowUp className="w-3 h-3" /> {stats.verifiedGrowthPct}%
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">{stats.verifiedPct}% of Total</p>
            </div>
          </div>

          {/* Active Subscriptions */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-emerald-50 to-teal-50/60 border border-emerald-200/80 flex items-center gap-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
              <Star className="w-6 h-6 fill-white" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700">Active Subscriptions</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{stats.activeSubscriptions}</span>
                {stats.subGrowthPct > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-600">
                    <ArrowUp className="w-3 h-3" /> {stats.subGrowthPct}%
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">Target: {stats.subscriptionTarget} / Month</p>
            </div>
          </div>

          {/* Pending Verification */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-200/80 flex items-center gap-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Clock className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700">Pending Verification</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{stats.pending}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">Review Required</p>
            </div>
          </div>
        </div>

        {/* Filter Toolbar */}
        <form
          onSubmit={handleSearchSubmit}
          className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
            <div className="relative lg:col-span-4">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search vendors by name, service or location..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-400"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={categoryFilter}
                onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-blue-400"
              >
                <option value="all">All Categories</option>
                {allCategoryChoices.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-blue-400"
              >
                <option value="all">All Status</option>
                <option value="approved">Verified</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={cityFilter}
                onChange={(e) => { setCityFilter(e.target.value); setPage(1); }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-blue-400"
              >
                <option value="all">All Cities</option>
                {cities.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div className="lg:col-span-2 flex gap-2">
              <button
                type="button"
                onClick={() => setShowDatePicker((p) => !p)}
                className={`flex-1 px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                  startDate || endDate
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{startDate || endDate ? 'Date Filtered' : 'Date Range'}</span>
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0f2952] hover:bg-[#14376d] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search</span>
              </button>
            </div>
          </div>

          {showDatePicker && (
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-500">From:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
              />
              <span className="font-semibold text-slate-500">To:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
              />
              {(startDate || endDate || categoryFilter !== 'all' || statusFilter !== 'all' || cityFilter !== 'all' || search) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearch('');
                    setCategoryFilter('all');
                    setStatusFilter('all');
                    setCityFilter('all');
                    setStartDate('');
                    setEndDate('');
                    setPage(1);
                  }}
                  className="ml-auto px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Reset Filters
                </button>
              )}
            </div>
          )}
        </form>

        {/* Data Table (Desktop) + Card List (Mobile) */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          {loading ? (
            <div className="py-14 text-center text-slate-400 text-xs">Loading vendors...</div>
          ) : vendors.length === 0 ? (
            <div className="py-14 text-center text-slate-400 text-xs">
              No vendors found. Click &quot;+ Add New Vendor&quot; to onboard your first vendor.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/90 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3.5 w-10">#</th>
                      <th className="px-4 py-3.5">Vendor Name</th>
                      <th className="px-4 py-3.5">Category</th>
                      <th className="px-4 py-3.5">Services</th>
                      <th className="px-4 py-3.5">Location</th>
                      <th className="px-4 py-3.5">Owner</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Subscription</th>
                      <th className="px-4 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {vendors.map((s, idx) => {
                      const catStyle = getCategoryStyle(s.category);
                      const CatIcon = catStyle.icon;
                      const isVerified = s.status === 'approved' || s.isVerified;
                      const thumb = s.featuredImage || (Array.isArray(s.images) ? s.images[0] : '');
                      return (
                        <tr key={s._id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-4 py-3 font-semibold text-slate-500">{(page - 1) * LIMIT + idx + 1}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              {thumb ? (
                                <img src={thumb} alt={s.title} className="w-12 h-8 rounded-lg object-cover border border-slate-200 shrink-0" />
                              ) : (
                                <div className="w-12 h-8 rounded-lg bg-gradient-to-br from-sky-100 to-indigo-100 border border-slate-200 flex items-center justify-center font-black text-sky-700 shrink-0">
                                  {(s.title || 'V').slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900 truncate max-w-[160px]">{s.title}</p>
                                {s.cityPartnerExecutive?.name && (
                                  <p className="text-[10px] text-slate-400">By {s.cityPartnerExecutive.name}</p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${catStyle.bg}`}>
                              <CatIcon className="w-3 h-3 shrink-0" />
                              <span>{s.category}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-[160px] truncate" title={getServiceSummary(s)}>
                            {getServiceSummary(s)}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{[s.city, s.state].filter(Boolean).join(', ') || '—'}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                            {s.vendor?.name || s.contactInfo?.fullName || '—'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              isVerified
                                ? 'bg-emerald-100 text-emerald-700'
                                : s.status === 'rejected'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-700'
                            }`}>
                              {isVerified ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                              <span>{isVerified ? 'Verified' : (s.status || 'Pending')}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              s.hasActiveSubscription
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}>
                              {s.hasActiveSubscription ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2 text-blue-600 font-bold">
                              <button
                                type="button"
                                onClick={() => setViewVendor(s)}
                                className="inline-flex items-center gap-1 hover:text-blue-800"
                              >
                                <Eye className="w-3.5 h-3.5" /> View
                              </button>
                              <span className="text-slate-300">|</span>
                              <button
                                type="button"
                                onClick={() => setEditVendor({ ...s })}
                                className="inline-flex items-center gap-1 hover:text-blue-800"
                              >
                                <Pencil className="w-3.5 h-3.5" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setViewVendor(s)}
                                className="p-1 text-slate-400 hover:text-slate-600"
                                title="More Details"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {vendors.map((s) => {
                  const catStyle = getCategoryStyle(s.category);
                  const CatIcon = catStyle.icon;
                  const isVerified = s.status === 'approved' || s.isVerified;
                  const thumb = s.featuredImage || (Array.isArray(s.images) ? s.images[0] : '');
                  return (
                    <div key={s._id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          {thumb ? (
                            <img src={thumb} alt={s.title} className="w-12 h-10 rounded-lg object-cover border border-slate-200 shrink-0" />
                          ) : (
                            <div className="w-12 h-10 rounded-lg bg-gradient-to-br from-sky-100 to-indigo-100 flex items-center justify-center font-black text-sky-700 text-xs shrink-0">
                              {(s.title || 'V').slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 text-sm truncate">{s.title}</p>
                            <p className="text-[11px] text-slate-500 truncate">{s.vendor?.name || s.contactInfo?.fullName || 'Vendor'} • {[s.city, s.state].filter(Boolean).join(', ')}</p>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          isVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                        }`}>
                          {isVerified ? 'Verified' : (s.status || 'Pending')}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${catStyle.bg}`}>
                          <CatIcon className="w-3 h-3" /> {s.category}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          s.hasActiveSubscription ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                        }`}>
                          Sub: {s.hasActiveSubscription ? 'Active' : 'Inactive'}
                        </span>
                      </div>

                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setViewVendor(s)}
                          className="flex-1 py-2 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold inline-flex items-center justify-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditVendor({ ...s })}
                          className="flex-1 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* Pagination Footer */}
          <div className="px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
            <p className="font-medium">
              Showing <strong className="text-slate-800">{startEntry}</strong> to <strong className="text-slate-800">{endEntry}</strong> of <strong className="text-slate-800">{total}</strong> vendors
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {pageNumbers.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setPage(num)}
                  className={`w-8 h-8 rounded-lg text-xs font-bold transition-colors ${
                    num === page
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {num}
                </button>
              ))}
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Add New Vendor Modal — Preserved Existing Form */}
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
                  {CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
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
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">
                  {submitting ? 'Submitting...' : 'Submit Vendor Service'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* View Vendor Modal */}
        {viewVendor && (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
              <div className="flex justify-between items-start gap-3">
                <div>
                  <h3 className="text-base font-black text-slate-900">{viewVendor.title}</h3>
                  <p className="text-xs text-slate-500">{viewVendor.category} • {[viewVendor.city, viewVendor.state].filter(Boolean).join(', ')}</p>
                </div>
                <button type="button" onClick={() => setViewVendor(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-2xl p-4">
                <div><p className="text-slate-400 font-semibold">Owner Name</p><p className="font-bold text-slate-800">{viewVendor.vendor?.name || viewVendor.contactInfo?.fullName || '—'}</p></div>
                <div><p className="text-slate-400 font-semibold">Starting Price</p><p className="font-bold text-slate-800">₹{Number(viewVendor.startingPrice || 0).toLocaleString('en-IN')}</p></div>
                <div className="flex items-center gap-1.5 text-slate-700"><Phone className="w-3.5 h-3.5 text-slate-400" /> {viewVendor.vendor?.phone || viewVendor.contactInfo?.primaryMobile || '—'}</div>
                <div className="flex items-center gap-1.5 text-slate-700 truncate"><Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" /> {viewVendor.vendor?.email || '—'}</div>
                <div><p className="text-slate-400 font-semibold">Status</p><p className="font-bold capitalize text-slate-800">{viewVendor.status}</p></div>
                <div><p className="text-slate-400 font-semibold">Subscription</p><p className="font-bold text-slate-800">{viewVendor.hasActiveSubscription ? `Active (${viewVendor.subscriptionPlan})` : 'Inactive / Free'}</p></div>
              </div>
              {viewVendor.description && (
                <div className="text-xs text-slate-600 bg-slate-50 rounded-xl p-3">{viewVendor.description}</div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setViewVendor(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700">Close</button>
              </div>
            </div>
          </div>
        )}

        {/* Edit Vendor Modal */}
        {editVendor && (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleEditSave} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-black text-slate-900">Edit Vendor Service</h3>
                <button type="button" onClick={() => setEditVendor(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input required placeholder="Service Title *" className="px-3 py-2 border rounded-xl sm:col-span-2" value={editVendor.title || ''} onChange={(e) => setEditVendor({ ...editVendor, title: e.target.value })} />
                <select className="px-3 py-2 border rounded-xl" value={editVendor.category || 'Catering'} onChange={(e) => setEditVendor({ ...editVendor, category: e.target.value })}>
                  {allCategoryChoices.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input placeholder="Starting Price (₹)" type="number" className="px-3 py-2 border rounded-xl" value={editVendor.startingPrice || ''} onChange={(e) => setEditVendor({ ...editVendor, startingPrice: e.target.value })} />
                <input placeholder="City" className="px-3 py-2 border rounded-xl" value={editVendor.city || ''} onChange={(e) => setEditVendor({ ...editVendor, city: e.target.value })} />
                <input placeholder="State" className="px-3 py-2 border rounded-xl" value={editVendor.state || ''} onChange={(e) => setEditVendor({ ...editVendor, state: e.target.value })} />
                <textarea rows={2} placeholder="Services summary / description" className="px-3 py-2 border rounded-xl sm:col-span-2" value={editVendor.description || ''} onChange={(e) => setEditVendor({ ...editVendor, description: e.target.value })} />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditVendor(null)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={savingEdit} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </CvpLayout>
  );
}
