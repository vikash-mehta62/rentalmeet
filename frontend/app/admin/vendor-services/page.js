'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import toast from 'react-hot-toast';
import {
  Search, Eye, X, CheckCircle, XCircle, Package, Plus, UserCheck, Award,
  ChevronDown, ChevronUp, ExternalLink, CreditCard, MapPin, Calendar, Download,
  ChevronLeft, ChevronRight, Edit3, PauseCircle, Info
} from 'lucide-react';
import { downloadVerifiedCertificate } from '@/lib/partnerCertificate';
import AdminVendorServiceQuickEditModal from '@/components/vendor/AdminVendorServiceQuickEditModal';
import StateCityFilter from '@/components/common/StateCityFilter';
import { matchesDateRange } from '@/lib/csvExport';

const STATUS_STYLE = {
  draft:        'bg-gray-100 text-gray-500',
  pending:      'bg-yellow-100 text-yellow-700',
  approved:     'bg-green-100 text-green-700',
  rejected:     'bg-red-100 text-red-700',
  suspended:    'bg-orange-100 text-orange-700',
  resubmitted:  'bg-blue-100 text-blue-700',
};

function DocLink({ label, url }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer"
      className="flex items-center gap-1 text-xs text-primary-600 hover:underline font-medium">
      <ExternalLink className="w-3 h-3" /> {label}
    </a>
  );
}

function DocImage({ label, url }) {
  if (!url) return null;
  return (
    <div>
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <a href={url} target="_blank" rel="noopener noreferrer">
        <img src={url} alt={label} className="w-full h-24 object-contain bg-white rounded border border-gray-200 p-1 hover:opacity-80 transition-opacity" />
      </a>
    </div>
  );
}

export default function AdminVendorServices() {
  const LIMIT = 10;
  const { token } = useAuthStore();
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [verifiedFilter, setVerifiedFilter] = useState('all'); // 'all' | 'verified' | 'info'
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selected, setSelected] = useState(null);
  const [quickEditService, setQuickEditService] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [rejectModal, setRejectModal] = useState({ open: false, id: '', reason: '' });
  const [actionLoading, setActionLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalServices, setTotalServices] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [stats, setStats] = useState({ total: 0, pending: 0, resubmitted: 0, approved: 0, rejected: 0 });

  const fetchServices = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: LIMIT });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (verifiedFilter !== 'all') params.set('verified', verifiedFilter);
      if (categoryFilter !== 'all') params.set('category', categoryFilter);
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      if (stateFilter !== 'all') params.set('state', stateFilter);
      if (cityFilter !== 'all') params.set('city', cityFilter);
      if (searchQuery) params.set('search', searchQuery);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/vendor-services?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setServices(data.services);
        setTotalPages(data.totalPages || 1);
        setTotalServices(data.total || 0);
        if (data.stats) setStats(data.stats);
      }
    } catch { toast.error('Failed to load services'); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (token) {
      setCurrentPage(1);
      fetchServices(1);
    }
  }, [token, statusFilter, verifiedFilter, categoryFilter, sourceFilter, stateFilter, cityFilter, searchQuery]);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const handlePageChange = (page) => {
    setCurrentPage(page);
    fetchServices(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAction = async (id, action, reason = '') => {
    setActionLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/vendor-services/${id}/${action}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message);
        fetchServices(currentPage);
        if (selected?._id === id) setSelected(prev => ({ ...prev, status: data.service.status, rejectionReason: data.service.rejectionReason }));
        setRejectModal({ open: false, id: '', reason: '' });
      } else toast.error(data.message);
    } catch { toast.error('Something went wrong'); }
    finally { setActionLoading(false); }
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams({ export: 'true' });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (verifiedFilter !== 'all') params.set('verified', verifiedFilter);
      if (categoryFilter !== 'all') params.set('category', categoryFilter);
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      if (stateFilter !== 'all') params.set('state', stateFilter);
      if (cityFilter !== 'all') params.set('city', cityFilter);
      if (searchQuery) params.set('search', searchQuery);

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/vendor-services?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!data.success) {
        toast.error('Export failed');
        return;
      }

      const allServices = data.services;
      const rows = [
        ['#', 'Title', 'Company', 'Category', 'Source', 'Vendor', 'Vendor Email', 'City', 'State', 'Starting Price', 'Status', 'Submitted'],
        ...allServices.map((s, i) => [
          i + 1,
          s.title || '',
          s.companyName || '',
          s.category || '',
          s.cityPartner ? `CVP (${s.cityPartner.partnerId || s.cityPartner.city})` : s.listingSource === 'ambassador' ? 'Ambassador' : (s.listingSource === 'admin' || s.addedByAdmin) ? 'Admin Added' : 'Vendor Self',
          s.vendor?.name || '',
          s.vendor?.email || '',
          s.city || '',
          s.state || '',
          s.startingPrice || 0,
          s.status || '',
          new Date(s.createdAt).toLocaleDateString('en-IN'),
        ])
      ];
      const csv = rows.map(r => r.map(c => `"${c ?? ''}"`).join(',')).join('\n');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      link.download = `Vendor_Services_${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      toast.success(`Exported ${allServices.length} services!`);
    } catch (e) {
      toast.error('Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <AdminLayout title="Services" subtitle="All submitted services">
      <PermissionGuard permission="vendorServices">

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mb-6">
          {[
            { label: 'Total',       value: stats.total,             cls: 'bg-white border-gray-100' },
            { label: 'Approved',    value: stats.approved,          cls: 'bg-green-50 border-green-200' },
            { label: 'Pending',     value: stats.pending,           cls: 'bg-yellow-50 border-yellow-200' },
            { label: 'Resubmitted', value: stats.resubmitted,       cls: 'bg-blue-50 border-blue-200' },
            { label: 'Rejected',    value: stats.rejected,          cls: 'bg-red-50 border-red-200' },
            { label: 'Suspended',   value: stats.suspended || 0,    cls: 'bg-gray-50 border-gray-200' },
            { label: 'Draft',       value: stats.draft || 0,        cls: 'bg-slate-50 border-slate-200' },
          ].map(({ label, value, cls }) => (
            <div key={label} className={`rounded-xl border shadow-sm p-3.5 ${cls}`}>
              <p className="text-xs text-gray-500 mb-1">{label}</p>
              <p className="text-2xl font-bold text-gray-800">{value}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-5 space-y-3">
          <div className="flex flex-wrap gap-3 items-center">
            <div className="flex-1 min-w-[200px] relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input type="text" placeholder="Search by title, vendor, category, city..."
                value={searchInput} onChange={e => setSearchInput(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500" />
            </div>
            <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-primary-500">
              <option value="all">All Categories</option>
              {['Catering', 'Photography', 'Videography', 'Decoration', 'DJ & Sound', 'Makeup & Styling', 'Event Planner', 'Security', 'Valet Parking', 'Anchor & Host', 'Other'].map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <StateCityFilter
              stateValue={stateFilter}
              cityValue={cityFilter}
              onStateChange={setStateFilter}
              onCityChange={setCityFilter}
              extraStates={services.map(s => s.state).filter(Boolean)}
              extraCities={services.map(s => ({ state: s.state, city: s.city })).filter(x => x.city)}
            />
          </div>
          <div className="flex flex-wrap gap-3 items-center justify-between pt-2 border-t border-gray-100">
            <div className="flex flex-wrap gap-2.5 items-center">
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-primary-500">
                <option value="all">All Status</option>
                <option value="draft">Draft</option>
                <option value="pending">Pending</option>
                <option value="resubmitted">Resubmitted</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
              </select>
              <select value={verifiedFilter} onChange={e => setVerifiedFilter(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-primary-500 font-medium">
                <option value="all">All Verification</option>
                <option value="trusted">Trusted (Paid Subscription) ★</option>
                <option value="free">Free Tier Only</option>
                <option value="verified">Verified ✓</option>
                <option value="info">Info Only ℹ</option>
              </select>
              <select value={sourceFilter} onChange={e => setSourceFilter(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-primary-500">
                <option value="all">All Sources</option>
                <option value="city_partner">CVP Listed 🏛️</option>
                <option value="vendor">Vendor Self</option>
                <option value="ambassador">Ambassador</option>
                <option value="admin">Admin Added</option>
              </select>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-gray-500">From</span>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-2 border border-gray-300 rounded-lg text-xs bg-white" />
                <span className="text-xs text-gray-500">To</span>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-2 border border-gray-300 rounded-lg text-xs bg-white" />
                {(startDate || endDate || stateFilter !== 'all' || cityFilter !== 'all' || categoryFilter !== 'all' || sourceFilter !== 'all') && (
                  <button type="button" onClick={() => { setStartDate(''); setEndDate(''); setStateFilter('all'); setCityFilter('all'); setCategoryFilter('all'); setSourceFilter('all'); setStatusFilter('all'); setVerifiedFilter('all'); setSearchInput(''); }}
                    className="px-2.5 py-2 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg">
                    Reset
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={handleExportCSV} disabled={exporting || totalServices === 0}
                className="flex items-center gap-2 px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg text-sm font-semibold disabled:opacity-50">
                <Download className="w-4 h-4" /> {exporting ? 'Exporting...' : `CSV (${totalServices})`}
              </button>
              <Link
                href="/admin/vendor-services/add"
                className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-semibold whitespace-nowrap shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Service
              </Link>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Sr. No.</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Service</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Vendor</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Listed By</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Category</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Location</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Price</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Status</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Submitted</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {loading ? (
                  <tr><td colSpan={10} className="text-center py-12 text-gray-400">Loading...</td></tr>
                ) : services.length === 0 ? (
                  <tr><td colSpan={10} className="text-center py-12 text-gray-400">No services found</td></tr>
                ) : services.filter((s) => matchesDateRange(s.createdAt, startDate, endDate)).map((svc, i) => (
                  <tr key={svc._id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 text-xs text-gray-400">{(currentPage - 1) * LIMIT + i + 1}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {svc.featuredImage
                          ? <img src={svc.featuredImage} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0 border border-gray-100" />
                          : <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0"><Package className="w-4 h-4 text-gray-400" /></div>
                        }
                        <div>
                          <p className="font-semibold text-gray-800 text-xs">{svc.title}</p>
                          {svc.companyName && <p className="text-xs text-gray-400">{svc.companyName}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-semibold text-gray-700">{svc.vendor?.name || '—'}</p>
                      <p className="text-xs text-gray-400">{svc.vendor?.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      {svc.cityPartner ? (
                        <div>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                            CVP: {svc.cityPartner.partnerId || svc.cityPartner.city}
                          </span>
                          <p className="text-[10px] text-gray-500">{svc.cityPartnerExecutive?.name || svc.listedBy?.name || 'Partner'}</p>
                        </div>
                      ) : svc.listedBy?.name ? (
                        <div>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {svc.listedBy.name}
                          </span>
                          <p className="text-[10px] text-gray-400 capitalize">{svc.listedBy.role || svc.listingSource || 'Admin'}</p>
                        </div>
                      ) : (
                        <div>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-gray-100 text-gray-600">
                            {svc.vendor?.name || 'Vendor Self'}
                          </span>
                          <p className="text-[10px] text-gray-400">Self Listed</p>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">{svc.category || '—'}</td>
                    <td className="px-4 py-3 text-xs text-gray-600">{[svc.city, svc.state].filter(Boolean).join(', ') || '—'}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-green-700">{svc.startingPrice ? `₹${svc.startingPrice.toLocaleString()}+` : '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1 items-start">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLE[svc.status] || STATUS_STYLE.draft}`}>
                          {svc.status}
                        </span>
                        {svc.isTrusted ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 capitalize">
                            ★ Trusted ({String(svc.servicePlan || 'paid').replace('_', ' ')})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            Free Plan
                          </span>
                        )}
                        {svc.isVerified ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                            <CheckCircle className="w-2.5 h-2.5" /> Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700 border border-blue-200">
                            <Info className="w-2.5 h-2.5" /> Info
                          </span>
                        )}
                        {svc.isBookingStopped && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                            🚫 Bookings Paused
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">{new Date(svc.createdAt).toLocaleDateString('en-IN')}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => setSelected(svc)}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
                          title="View Details">
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                        <button
                          onClick={() => setQuickEditService(svc)}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
                          title="Admin Quick Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit
                        </button>
                        {svc.isVerified && (
                          <button
                            onClick={() => downloadVerifiedCertificate({ type: 'service', entity: svc })}
                            className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-xs font-semibold transition-colors shadow-xs"
                            title={`Download Verified Certificate for ${svc.title}`}
                          >
                            <Award className="w-3.5 h-3.5 text-amber-700" /> Cert
                          </button>
                        )}
                        {(svc.status === 'pending' || svc.status === 'resubmitted') && (
                          <>
                            <button onClick={() => handleAction(svc._id, 'approve')} disabled={actionLoading}
                              className="px-2.5 py-1.5 bg-green-500 hover:bg-green-600 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50">✓</button>
                            <button onClick={() => setRejectModal({ open: true, id: svc._id, reason: '' })}
                              className="px-2.5 py-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg text-xs font-bold transition-colors">✗</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-6 py-4 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-4">
              <p className="text-sm text-gray-600">
                Showing {(currentPage - 1) * LIMIT + 1}–{Math.min(currentPage * LIMIT, totalServices)} of {totalServices} services
              </p>
              <div className="flex items-center gap-2">
                <button onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage === 1}
                  className="p-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="flex gap-1">
                  {[...Array(totalPages)].map((_, i) => {
                    const page = i + 1;
                    if (page === 1 || page === totalPages || (page >= currentPage - 1 && page <= currentPage + 1)) {
                      return (
                        <button key={page} onClick={() => handlePageChange(page)}
                          className={`px-3 py-1.5 rounded-lg text-sm font-medium ${currentPage === page ? 'bg-primary-500 text-white' : 'border border-gray-300 hover:bg-gray-50'}`}>
                          {page}
                        </button>
                      );
                    } else if (page === currentPage - 2 || page === currentPage + 2) {
                      return <span key={page} className="px-2 text-gray-400">...</span>;
                    }
                    return null;
                  })}
                </div>
                <button onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage === totalPages}
                  className="p-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Service Detail Modal */}
        {selected && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 flex-shrink-0">
                <div className="flex items-center gap-3">
                  {selected.featuredImage && <img src={selected.featuredImage} alt="" className="w-12 h-12 rounded-xl object-cover border border-gray-200" />}
                  <div>
                    <h2 className="text-base font-bold text-gray-900">{selected.title}</h2>
                    <p className="text-xs text-gray-400">{selected.vendor?.name} · {selected.category}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${STATUS_STYLE[selected.status] || STATUS_STYLE.draft}`}>{selected.status}</span>
                  {selected.isBookingStopped && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold border border-rose-200">
                      🚫 Bookings Paused
                    </span>
                  )}
                  <button
                    onClick={() => {
                      const toEdit = selected;
                      setSelected(null);
                      setQuickEditService(toEdit);
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
                    title="Admin Quick Edit"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit Service
                  </button>
                  <button onClick={() => setSelected(null)} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5 text-gray-400" /></button>
                </div>
              </div>

              <div className="overflow-y-auto flex-1 p-6 space-y-5">
                {/* Listed By Card */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-slate-500 font-medium block">Listed By</span>
                    <span className="text-sm font-bold text-slate-800">
                      {selected.listedBy?.name || selected.vendor?.name || 'Self Listed by Vendor'}
                    </span>
                    <span className="text-xs text-slate-500 block">
                      Role: <strong className="capitalize">{selected.listedBy?.role || selected.listingSource || 'Vendor'}</strong>
                      {selected.listedBy?.email ? ` · ${selected.listedBy.email}` : ''}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-800 capitalize">
                    Source: {selected.listingSource || 'vendor'}
                  </span>
                </div>

                {/* Basic Info */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                  {[
                    ['Company', selected.companyName],
                    ['Brand', selected.brandName],
                    ['Experience', selected.experienceYears ? `${selected.experienceYears} yrs` : null],
                    ['Starting Price', selected.startingPrice ? `₹${selected.startingPrice.toLocaleString()}` : null],
                    ['Min Order', selected.minimumOrderPrice ? `₹${selected.minimumOrderPrice.toLocaleString()}` : null],
                    ['Pincode', selected.pincode],
                    ['Address', selected.officeAddress],
                    ['Area', selected.area],
                    ['Serviceable Areas', selected.serviceableAreas?.join(', ')],
                  ].filter(([, v]) => v).map(([label, value]) => (
                    <div key={label}>
                      <p className="text-xs text-gray-400 mb-0.5">{label}</p>
                      <p className="font-semibold text-gray-800 text-xs">{value}</p>
                    </div>
                  ))}
                </div>

                {/* Description */}
                {selected.description && (
                  <div className="bg-gray-50 rounded-xl p-3">
                    <p className="text-xs font-bold text-gray-500 mb-1">Description</p>
                    <p className="text-xs text-gray-700">{selected.description}</p>
                  </div>
                )}

                {/* Contact Info */}
                {selected.contactInfo && (
                  <div className="bg-blue-50 rounded-xl p-4 border border-blue-100">
                    <p className="text-xs font-bold text-blue-800 mb-2">Contact Info</p>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <p><span className="text-gray-500">Name:</span> <span className="font-semibold">{selected.contactInfo.fullName}</span></p>
                      <p><span className="text-gray-500">Mobile:</span> <span className="font-semibold">{selected.contactInfo.primaryMobile}</span></p>
                      <p><span className="text-gray-500">Role:</span> <span className="font-semibold capitalize">{selected.contactInfo.role}</span></p>
                      {selected.contactInfo.secondaryMobile && <p><span className="text-gray-500">Alt:</span> <span className="font-semibold">{selected.contactInfo.secondaryMobile}</span></p>}
                    </div>
                  </div>
                )}

                {/* Portfolio */}
                {selected.images?.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-gray-500 mb-2">Portfolio Photos</p>
                    <div className="flex gap-2 flex-wrap">
                      {selected.images.map((img, i) => (
                        <a key={i} href={img} target="_blank" rel="noopener noreferrer">
                          <img src={img} alt="" className="w-20 h-16 object-cover rounded-lg border border-gray-200 hover:opacity-80 transition-opacity" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Rate List */}
                {selected.packages?.filter(p => p.name).length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-gray-500 mb-2">Rate List / Packages</p>
                    <div className="overflow-x-auto rounded-xl border border-gray-200">
                      <table className="w-full text-xs">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-3 py-2 text-left text-gray-500">Sr. No.</th>
                            <th className="px-3 py-2 text-left text-gray-500">Service</th>
                            <th className="px-3 py-2 text-left text-gray-500">Rate</th>
                            <th className="px-3 py-2 text-left text-gray-500">Unit</th>
                            <th className="px-3 py-2 text-left text-gray-500">Min</th>
                            <th className="px-3 py-2 text-left text-gray-500">Max</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {selected.packages.filter(p => p.name).map((pkg, i) => (
                            <tr key={i}>
                              <td className="px-3 py-2 font-semibold text-gray-500">{i + 1}</td>
                              <td className="px-3 py-2">{pkg.name}</td>
                              <td className="px-3 py-2 text-green-700 font-semibold">₹{pkg.price?.toLocaleString()}</td>
                              <td className="px-3 py-2">{pkg.unit}</td>
                              <td className="px-3 py-2">{pkg.minQty || '—'}</td>
                              <td className="px-3 py-2">{pkg.maxQty || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Business Docs */}
                {selected.businessDocs && Object.values(selected.businessDocs).some(Boolean) && (
                  <div className="bg-yellow-50 rounded-xl p-4 border border-yellow-100">
                    <p className="text-xs font-bold text-yellow-800 mb-3">Business Documents</p>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      <DocLink label="Registration Certificate" url={selected.businessDocs.registrationCertificate} />
                      <DocLink label="MSME" url={selected.businessDocs.msme} />
                      <DocLink label="GST Certificate" url={selected.businessDocs.gst} />
                      <DocLink label="PAN (Business)" url={selected.businessDocs.pan} />
                      <DocLink label="Trade License" url={selected.businessDocs.tradeLicense} />
                      <DocLink label="FSSAI" url={selected.businessDocs.fssai} />
                    </div>
                  </div>
                )}

                {/* Owner / KYC Docs */}
                {selected.ownerDocs && Object.values(selected.ownerDocs).some(Boolean) && (
                  <div className="bg-green-50 rounded-xl p-4 border border-green-100">
                    <p className="text-xs font-bold text-green-800 mb-3">Owner / KYC Documents</p>
                    <div className="grid grid-cols-2 gap-3">
                      <DocImage label="Aadhaar Front" url={selected.ownerDocs.aadhaarFront} />
                      <DocImage label="Aadhaar Back" url={selected.ownerDocs.aadhaarBack} />
                      <DocImage label="PAN Card" url={selected.ownerDocs.pan} />
                      <DocImage label="Selfie" url={selected.ownerDocs.selfie} />
                    </div>
                  </div>
                )}

                {/* Bank Details */}
                {selected.bankDetails?.accountNumber && (
                  <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
                    <p className="text-xs font-bold text-gray-700 mb-2 flex items-center gap-1"><CreditCard className="w-3.5 h-3.5" /> Bank Details</p>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <p><span className="text-gray-500">Name:</span> <span className="font-semibold">{selected.bankDetails.accountHolderName}</span></p>
                      <p><span className="text-gray-500">Bank:</span> <span className="font-semibold">{selected.bankDetails.bankName}</span></p>
                      <p><span className="text-gray-500">A/C No:</span> <span className="font-semibold">{selected.bankDetails.accountNumber}</span></p>
                      <p><span className="text-gray-500">IFSC:</span> <span className="font-semibold">{selected.bankDetails.ifsc}</span></p>
                      <p><span className="text-gray-500">Type:</span> <span className="font-semibold capitalize">{selected.bankDetails.accountType}</span></p>
                      {selected.bankDetails.upiId && <p><span className="text-gray-500">UPI:</span> <span className="font-semibold">{selected.bankDetails.upiId}</span></p>}
                    </div>
                    {selected.bankDetails.proof && <DocLink label="View Bank Proof" url={selected.bankDetails.proof} />}
                  </div>
                )}

                {/* Rejection History */}
                {selected.rejectionHistory?.length > 0 && (
                  <div className="bg-red-50 rounded-xl p-4 border border-red-100">
                    <p className="text-xs font-bold text-red-800 mb-3 flex items-center gap-1">
                      🕐 Rejection History ({selected.rejectionHistory.length})
                    </p>
                    <div className="space-y-2">
                      {[...selected.rejectionHistory].reverse().map((h, i) => (
                        <div key={i} className="bg-white rounded-lg p-3 border border-red-200">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-bold text-red-700">Rejection #{selected.rejectionHistory.length - i}</span>
                            <span className="text-xs text-gray-400">{new Date(h.rejectedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                          </div>
                          <p className="text-xs text-gray-700">{h.reason}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Resubmission info */}
                {selected.status === 'resubmitted' && selected.resubmittedAt && (
                  <div className="bg-blue-50 rounded-xl p-3 border border-blue-200">
                    <p className="text-xs font-bold text-blue-700">Resubmitted by vendor on {new Date(selected.resubmittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                  </div>
                )}

                {/* Actions */}
                {(selected.status === 'pending' || selected.status === 'resubmitted') && (
                  <div className="flex gap-2 pt-2 border-t border-gray-100">
                    <button onClick={() => handleAction(selected._id, 'approve')} disabled={actionLoading}
                      className="flex items-center gap-1.5 px-5 py-2.5 bg-green-500 hover:bg-green-600 text-white rounded-xl text-sm font-bold disabled:opacity-50 transition-colors">
                      <CheckCircle className="w-4 h-4" /> Approve Service
                    </button>
                    <button onClick={() => setRejectModal({ open: true, id: selected._id, reason: '' })}
                      className="flex items-center gap-1.5 px-5 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl text-sm font-bold transition-colors">
                      <XCircle className="w-4 h-4" /> Reject
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Reject Modal */}
        {rejectModal.open && (
          <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
              <h3 className="text-base font-bold text-gray-900 mb-4">Reject Service</h3>
              <textarea
                value={rejectModal.reason}
                onChange={e => setRejectModal(p => ({ ...p, reason: e.target.value }))}
                placeholder="Rejection reason (required)..."
                className="w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-red-400 mb-4"
                rows={3}
              />
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (!rejectModal.reason.trim()) { toast.error('Reason required'); return; }
                    handleAction(rejectModal.id, 'reject', rejectModal.reason);
                  }}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl font-bold text-sm disabled:opacity-50">
                  {actionLoading ? 'Rejecting...' : 'Confirm Reject'}
                </button>
                <button onClick={() => setRejectModal({ open: false, id: '', reason: '' })}
                  className="flex-1 py-2.5 border border-gray-300 text-gray-700 rounded-xl font-bold text-sm hover:bg-gray-50">
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Admin Vendor Service Quick Edit Modal */}
        {quickEditService && (
          <AdminVendorServiceQuickEditModal
            service={quickEditService}
            token={token}
            onClose={() => setQuickEditService(null)}
            onSaveSuccess={(updatedService) => {
              fetchServices(currentPage);
              if (selected && selected._id === updatedService._id) {
                setSelected(updatedService);
              }
            }}
          />
        )}

      </PermissionGuard>
    </AdminLayout>
  );
}
