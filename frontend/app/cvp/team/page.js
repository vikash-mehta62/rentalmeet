'use client';

import { useState, useEffect, useCallback } from 'react';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import toast from 'react-hot-toast';
import {
  Users, CheckCircle2, UserCheck, MapPin, Search, Calendar,
  Plus, X, Pencil, Trash2, Phone, Mail, Shield, Briefcase,
  Star, Award, ChevronLeft, ChevronRight, ArrowUp
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;
const LIMIT = 8;

const ROLE_OPTIONS = [
  { value: 'team_lead', label: 'Team Lead', badge: 'bg-sky-50 text-sky-700 border-sky-200/80' },
  { value: 'operations_manager', label: 'Operations Manager', badge: 'bg-purple-50 text-purple-700 border-purple-200/80' },
  { value: 'field_executive', label: 'Field Executive', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
  { value: 'partnership_manager', label: 'Partnership Manager', badge: 'bg-amber-50 text-amber-700 border-amber-200/80' },
  { value: 'business_development', label: 'Business Development', badge: 'bg-blue-50 text-blue-700 border-blue-200/80' },
  { value: 'venue_coordinator', label: 'Venue Coordinator', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200/80' },
  { value: 'marketing_executive', label: 'Marketing Executive', badge: 'bg-rose-50 text-rose-700 border-rose-200/80' },
  { value: 'venue_executive', label: 'Venue Executive', badge: 'bg-cyan-50 text-cyan-700 border-cyan-200/80' },
  { value: 'vendor_executive', label: 'Vendor Executive', badge: 'bg-violet-50 text-violet-700 border-violet-200/80' },
  { value: 'coordinator', label: 'Coordinator', badge: 'bg-teal-50 text-teal-700 border-teal-200/80' },
  { value: 'ambassador', label: 'City Ambassador', badge: 'bg-orange-50 text-orange-700 border-orange-200/80' }
];

function getRoleMeta(role = '') {
  const found = ROLE_OPTIONS.find((r) => r.value === role);
  if (found) return found;
  return {
    value: role,
    label: (role || 'Team Member').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    badge: 'bg-slate-100 text-slate-700 border-slate-200'
  };
}

function formatDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function CvpTeamPage() {
  const { token, user } = useAuthStore();
  const [partnerInfo, setPartnerInfo] = useState(null);
  const [members, setMembers] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    inactive: 0,
    onLeave: 0,
    lastMonthTotal: 0,
    lastMonthActive: 0,
    lastMonthInactive: 0,
    addedThisMonth: 0,
    cities: []
  });
  const [cities, setCities] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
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
  const [feedback, setFeedback] = useState({ error: '', success: '' });
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    cvpTeamRole: 'team_lead',
    city: '',
    cvpStatus: 'active',
    joiningDate: new Date().toISOString().slice(0, 10)
  });

  const [editMember, setEditMember] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadTeam = useCallback(async (pg = page) => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(pg),
        limit: String(LIMIT),
        search,
        role: roleFilter,
        status: statusFilter,
        city: cityFilter
      });
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const res = await fetch(`${API}/cvp/team?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setMembers(data.members || []);
        if (data.partner) setPartnerInfo(data.partner);
        if (data.stats) setStats(data.stats);
        setCities(data.cities || []);
        setTotal(data.total || 0);
        setPages(data.pages || 1);
      }
    } catch {
      toast.error('Failed to load team members');
    } finally {
      setLoading(false);
    }
  }, [token, page, search, roleFilter, statusFilter, cityFilter, startDate, endDate]);

  useEffect(() => { loadTeam(page); }, [loadTeam, page]);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setSearch(searchInput);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const handleAddMember = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback({ error: '', success: '' });
    try {
      const res = await fetch(`${API}/cvp/team`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        toast.success(data.message || 'Team member added!');
        setShowAdd(false);
        setForm({
          name: '',
          email: '',
          phone: '',
          password: '',
          cvpTeamRole: 'team_lead',
          city: partnerInfo?.city || '',
          cvpStatus: 'active',
          joiningDate: new Date().toISOString().slice(0, 10)
        });
        loadTeam(1);
      } else {
        setFeedback({ error: data.message || 'Failed to add member', success: '' });
      }
    } catch {
      setFeedback({ error: 'Network error adding member', success: '' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    if (!editMember?._id) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`${API}/cvp/team/${editMember._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: editMember.name,
          phone: editMember.phone,
          city: editMember.city,
          cvpTeamRole: editMember.cvpTeamRole,
          cvpStatus: editMember.cvpStatus,
          joiningDate: editMember.effectiveJoiningDate ? String(editMember.effectiveJoiningDate).slice(0, 10) : undefined
        })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Member updated!');
        setEditMember(null);
        loadTeam(page);
      } else {
        toast.error(data.message || 'Failed to update member');
      }
    } catch {
      toast.error('Network error updating member');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (m) => {
    if (!confirm(`Remove ${m.name} from your CVP team?`)) return;
    try {
      const res = await fetch(`${API}/cvp/team/${m._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Team member removed');
        loadTeam(page);
      } else {
        toast.error(data.message || 'Failed to delete');
      }
    } catch {
      toast.error('Network error');
    }
  };

  const isPrincipal = user?.role === 'city_partner';
  const startEntry = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const endEntry = Math.min(total, page * LIMIT);
  const pageNumbers = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) pageNumbers.push(i);
  }

  return (
    <CvpLayout partnerInfo={partnerInfo}>
      <div className="space-y-5">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-primary-50 border border-primary-200 text-primary-600 flex items-center justify-center shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">My Team</h2>
              <p className="text-xs sm:text-sm text-slate-500">Manage your team, track performance and grow together.</p>
            </div>
          </div>
          {isPrincipal && (
            <button
              type="button"
              onClick={() => {
                setForm((p) => ({ ...p, city: p.city || partnerInfo?.city || '' }));
                setShowAdd(true);
              }}
              className="px-5 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Add Team Member</span>
            </button>
          )}
        </div>

        {feedback.error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{feedback.error}</div>}
        {feedback.success && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">{feedback.success}</div>}

        {/* 4 Pastel KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-200/80 flex items-center gap-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-primary-500 text-white flex items-center justify-center shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700">Total Team Members</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{stats.total}</span>
                {stats.addedThisMonth > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-600">
                    <ArrowUp className="w-3 h-3" /> +{stats.addedThisMonth}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">Last Month: {stats.lastMonthTotal}</p>
            </div>
          </div>

          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-purple-50 to-fuchsia-50/60 border border-purple-200/80 flex items-center gap-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700">Active Members</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{stats.active}</span>
                {stats.active - stats.lastMonthActive > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-600">
                    <ArrowUp className="w-3 h-3" /> +{stats.active - stats.lastMonthActive}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">Last Month: {stats.lastMonthActive}</p>
            </div>
          </div>

          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-emerald-50 to-teal-50/60 border border-emerald-200/80 flex items-center gap-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
              <UserCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700">Inactive / On Leave</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{stats.inactive}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {stats.onLeave > 0 ? `${stats.onLeave} On Leave` : `Last Month: ${stats.lastMonthInactive}`}
              </p>
            </div>
          </div>

          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-200/80 flex items-center gap-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <MapPin className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700">Territories Covered</p>
              <p className="text-2xl font-black text-slate-900 mt-0.5">
                {Math.max(1, (stats.cities || []).length)} {(stats.cities || []).length === 1 ? 'City' : 'Cities'}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate" title={(stats.cities || []).join(', ')}>
                {(stats.cities || []).join(', ') || partnerInfo?.city || 'City Territory'}
              </p>
            </div>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
            <div className="relative lg:col-span-4">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search team member by name, mobile or role..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-primary-400"
              />
            </div>
            <div className="lg:col-span-2">
              <select
                value={roleFilter}
                onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-primary-400"
              >
                <option value="all">All Roles</option>
                {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            <div className="lg:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-primary-400"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="lg:col-span-2">
              <select
                value={cityFilter}
                onChange={(e) => { setCityFilter(e.target.value); setPage(1); }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-primary-400"
              >
                <option value="all">All Cities</option>
                {cities.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="lg:col-span-2">
              <button
                type="button"
                onClick={() => setShowDatePicker((p) => !p)}
                className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  startDate || endDate
                    ? 'border-primary-300 bg-primary-50 text-primary-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{startDate || endDate ? 'Date Filtered' : 'Select Date Range'}</span>
              </button>
            </div>
          </div>

          {showDatePicker && (
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-500">Joining From:</span>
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
              {(startDate || endDate || roleFilter !== 'all' || statusFilter !== 'all' || cityFilter !== 'all' || search) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearch('');
                    setRoleFilter('all');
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
        </div>

        {/* Team Table + Mobile Card View */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          {loading ? (
            <div className="py-14 text-center text-slate-400 text-xs">Loading team members...</div>
          ) : members.length === 0 ? (
            <div className="py-14 text-center text-slate-400 text-xs">
              No team members found. Click &quot;+ Add Team Member&quot; to build your city team.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/90 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3.5 w-10">#</th>
                      <th className="px-4 py-3.5">Profile</th>
                      <th className="px-4 py-3.5">Name</th>
                      <th className="px-4 py-3.5">Role</th>
                      <th className="px-4 py-3.5">City / Territory</th>
                      <th className="px-4 py-3.5">Mobile</th>
                      <th className="px-4 py-3.5">Email</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Joining Date</th>
                      {isPrincipal && <th className="px-4 py-3.5 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {members.map((m, idx) => {
                      const roleMeta = getRoleMeta(m.cvpTeamRole || m.role);
                      const status = m.cvpStatus || (m.isActive ? 'active' : 'inactive');
                      return (
                        <tr key={m._id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-4 py-3 font-semibold text-slate-500">{(page - 1) * LIMIT + idx + 1}</td>
                          <td className="px-4 py-3">
                            {m.profilePicture ? (
                              <img src={m.profilePicture} alt={m.name} className="w-9 h-9 rounded-full object-cover border border-slate-200" />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-100 to-orange-100 border border-amber-200 flex items-center justify-center font-black text-amber-800 text-xs">
                                {(m.name || 'M').slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900">{m.name}</p>
                            <p className="text-[10px] text-slate-400">
                              Venues: {m.venuesAdded || 0} • Vendors: {m.vendorsAdded || 0}
                            </p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${roleMeta.badge}`}>
                              <Briefcase className="w-3 h-3 shrink-0" />
                              <span>{roleMeta.label}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">{m.city || partnerInfo?.city || '—'}</td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              <span>{m.phone || '—'}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-[180px] truncate">
                            <span className="inline-flex items-center gap-1">
                              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{m.email}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              status === 'active'
                                ? 'bg-emerald-100 text-emerald-700'
                                : status === 'on_leave'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-slate-100 text-slate-600'
                            }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${
                                status === 'active' ? 'bg-emerald-600' : status === 'on_leave' ? 'bg-amber-500' : 'bg-slate-500'
                              }`} />
                              <span>{status === 'active' ? 'Active' : status === 'on_leave' ? 'On Leave' : 'Inactive'}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDate(m.effectiveJoiningDate || m.createdAt)}</td>
                          {isPrincipal && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditMember({ ...m, cvpStatus: status })}
                                  className="p-1.5 rounded-lg border border-amber-200 bg-amber-50/70 text-primary-700 hover:bg-amber-100"
                                  title="Edit Team Member"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(m)}
                                  className="p-1.5 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100"
                                  title="Remove Member"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {members.map((m) => {
                  const roleMeta = getRoleMeta(m.cvpTeamRole || m.role);
                  const status = m.cvpStatus || (m.isActive ? 'active' : 'inactive');
                  return (
                    <div key={m._id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-100 to-orange-100 border border-amber-200 flex items-center justify-center font-black text-amber-800 text-xs shrink-0">
                            {(m.name || 'M').slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 text-sm truncate">{m.name}</p>
                            <p className="text-[11px] text-slate-500 truncate">{m.city || partnerInfo?.city || '—'} • Joined {formatDate(m.effectiveJoiningDate || m.createdAt)}</p>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          status === 'active' ? 'bg-emerald-100 text-emerald-700' : status === 'on_leave' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {status === 'active' ? 'Active' : status === 'on_leave' ? 'On Leave' : 'Inactive'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${roleMeta.badge}`}>
                          {roleMeta.label}
                        </span>
                        <span className="text-[11px] text-slate-600 font-medium">{m.phone}</span>
                      </div>

                      {isPrincipal && (
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditMember({ ...m, cvpStatus: status })}
                            className="flex-1 py-2 rounded-xl bg-amber-50 text-amber-800 text-xs font-bold inline-flex items-center justify-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(m)}
                            className="flex-1 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* Pagination Footer */}
          <div className="px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
            <p className="font-medium">
              Showing <strong className="text-slate-800">{startEntry}</strong> to <strong className="text-slate-800">{endEntry}</strong> of <strong className="text-slate-800">{total}</strong> team members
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
                      ? 'bg-primary-500 text-white'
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

        {/* Add Member Modal */}
        {showAdd && (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleAddMember} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-black text-slate-900">Add Team Member</h3>
                <button type="button" onClick={() => setShowAdd(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-3 text-xs">
                <input required placeholder="Full Name *" className="w-full px-3 py-2 border rounded-xl" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input required type="email" placeholder="Login Email *" className="w-full px-3 py-2 border rounded-xl" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                  <input required placeholder="Mobile Number *" className="w-full px-3 py-2 border rounded-xl" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </div>
                <input required type="password" placeholder="Initial Password *" className="w-full px-3 py-2 border rounded-xl" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select className="w-full px-3 py-2 border rounded-xl font-bold" value={form.cvpTeamRole} onChange={(e) => setForm({ ...form, cvpTeamRole: e.target.value })}>
                    {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                  <input placeholder="City / Territory" className="w-full px-3 py-2 border rounded-xl" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select className="w-full px-3 py-2 border rounded-xl font-bold" value={form.cvpStatus} onChange={(e) => setForm({ ...form, cvpStatus: e.target.value })}>
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="inactive">Inactive</option>
                  </select>
                  <input type="date" className="w-full px-3 py-2 border rounded-xl" value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold">
                  {submitting ? 'Creating...' : 'Create Team Member'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Edit Member Modal */}
        {editMember && (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleEditSave} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-black text-slate-900">Edit Team Member</h3>
                <button type="button" onClick={() => setEditMember(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-3 text-xs">
                <input required placeholder="Full Name *" className="w-full px-3 py-2 border rounded-xl" value={editMember.name || ''} onChange={(e) => setEditMember({ ...editMember, name: e.target.value })} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input required placeholder="Mobile Number *" className="w-full px-3 py-2 border rounded-xl" value={editMember.phone || ''} onChange={(e) => setEditMember({ ...editMember, phone: e.target.value })} />
                  <input placeholder="City / Territory" className="w-full px-3 py-2 border rounded-xl" value={editMember.city || ''} onChange={(e) => setEditMember({ ...editMember, city: e.target.value })} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select className="w-full px-3 py-2 border rounded-xl font-bold" value={editMember.cvpTeamRole || 'team_lead'} onChange={(e) => setEditMember({ ...editMember, cvpTeamRole: e.target.value })}>
                    {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                  <select className="w-full px-3 py-2 border rounded-xl font-bold" value={editMember.cvpStatus || 'active'} onChange={(e) => setEditMember({ ...editMember, cvpStatus: e.target.value })}>
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <input
                  type="date"
                  className="w-full px-3 py-2 border rounded-xl"
                  value={editMember.effectiveJoiningDate ? String(editMember.effectiveJoiningDate).slice(0, 10) : ''}
                  onChange={(e) => setEditMember({ ...editMember, effectiveJoiningDate: e.target.value })}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditMember(null)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={savingEdit} className="px-5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold">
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
