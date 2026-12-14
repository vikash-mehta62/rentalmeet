'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import VenueDetailsModal from '@/components/venue/VenueDetailsModal';
import AdminVenueQuickEditModal from '@/components/venue/AdminVenueQuickEditModal';
import PermissionGuard from '@/components/admin/PermissionGuard';
import {
  Building2, Eye, Search, Filter, Download,
  ChevronDown, ChevronLeft, ChevronRight, Award, User, Loader2,
  Edit3, Check, X, Pencil, Sparkles, Calendar, Shield, Plus, CheckCircle2, Info, Film
} from 'lucide-react';
import toast from 'react-hot-toast';
import { normalizeCustomGST, normalizeCustomPlatformFee } from '@/lib/venuePricing';
import { downloadVenuePDF } from '@/utils/generateVenuePDF';
import StateCityFilter from '@/components/common/StateCityFilter';
import { getISTDateRange, formatDateIST, formatTimeIST } from '@/lib/istDate';
import { downloadPartnerCertificate } from '@/lib/partnerCertificate';

const LIMIT = 12;
const DEFAULT_CUSTOM_PLATFORM_FEE = { enabled: false, feeType: 'fixed', feeValue: 0, platformCGSTRate: 9, platformSGSTRate: 9 };
const DEFAULT_CUSTOM_GST = { enabled: false, rate: 18, cgstRate: 9, sgstRate: 9, hsnCode: '9973' };

const getAdminCreatorName = (venue) => {
  if (venue?.addedByAdmin?.name) return venue.addedByAdmin.name;
  const adminHistory = venue?.statusHistory?.find(
    (s) => s.action === 'ADMIN_VENUE_CREATED' || s.reason?.toLowerCase()?.includes('admin')
  );
  if (adminHistory?.changedBy?.name) return adminHistory.changedBy.name;
  return null;
};

export default function AdminVenues() {
  const { token, user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [venues, setVenues] = useState([]);
  const [stats, setStats] = useState({ total: 0, approved: 0, pending: 0, rejected: 0, resubmitted: 0, suspended: 0, withRemarks: 0 });
  const [statusFilter, setStatusFilter] = useState('all');
  const [verifiedFilter, setVerifiedFilter] = useState('all'); // 'all' | 'verified' | 'info'
  const [venueTypeFilter, setVenueTypeFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | 'owner' | 'ambassador'
  const [hasRemarkFilter, setHasRemarkFilter] = useState('all'); // 'all' | 'true'
  const [stateFilter, setStateFilter] = useState('all');
  const [verifyingReelId, setVerifyingReelId] = useState(null);
  const [cityFilter, setCityFilter] = useState('all');
  const [hasMapPinFilter, setHasMapPinFilter] = useState('all'); // 'all' | 'true' | 'false'
  const [venueTypes, setVenueTypes] = useState([]);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVenue, setSelectedVenue] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [platformSettings, setPlatformSettings] = useState(null);
  const [customSettings, setCustomSettings] = useState({
    customPlatformFee: DEFAULT_CUSTOM_PLATFORM_FEE,
    customGST: DEFAULT_CUSTOM_GST
  });
  const [venueTypeDropdownOpen, setVenueTypeDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalVenues, setTotalVenues] = useState(0);
  const [rejectModal, setRejectModal] = useState({ open: false, venueId: null, reason: '', customReason: '' });
  const [rejectingLoading, setRejectingLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [dateFilter, setDateFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const getDateRange = useCallback((filter, customStart, customEnd) => {
    return getISTDateRange(filter, customStart, customEnd);
  }, []);

  // Quick Edit & Inline Edit State
  const [quickEditVenue, setQuickEditVenue] = useState(null);
  const [inlineEdit, setInlineEdit] = useState({ venueId: null, field: null, value: '' });
  const [inlineSaving, setInlineSaving] = useState(false);

  const startInlineEdit = (venue, field) => {
    let value = '';
    if (field === 'city') value = venue.location?.city || '';
    else if (field === 'capacity') value = venue.capacity || '';
    else if (field === 'foodType') value = venue.foodType || 'Veg';
    else if (field === 'status') value = venue.status || 'approved';
    else value = venue[field] || '';

    setInlineEdit({ venueId: venue._id, field, value });
  };

  const handleInlineSave = async (venueId, field, overrideVal) => {
    if (inlineSaving) return;
    const valueToSave = overrideVal !== undefined ? overrideVal : inlineEdit.value;
    setInlineSaving(true);
    try {
      let body = {};
      if (field === 'city') {
        body = { location: { city: valueToSave } };
      } else if (field === 'capacity') {
        body = { capacity: Number(valueToSave) || 0 };
      } else {
        body = { [field]: valueToSave };
      }

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venues/${venueId}/quick-edit`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Venue ${field} updated! ✅`);
        setVenues(prev => prev.map(v => {
          if (v._id === venueId) {
            if (field === 'city') {
              return { ...v, location: { ...v.location, city: valueToSave } };
            }
            return { ...v, [field]: valueToSave };
          }
          return v;
        }));
        setInlineEdit({ venueId: null, field: null, value: '' });
      } else {
        toast.error(data.message || 'Failed to update');
      }
    } catch (err) {
      toast.error('Failed to update venue');
    } finally {
      setInlineSaving(false);
    }
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams({ page: 1, limit: 10000 });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (verifiedFilter !== 'all') params.set('verified', verifiedFilter);
      if (venueTypeFilter !== 'all') params.set('venueType', venueTypeFilter);
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      if (hasRemarkFilter !== 'all') params.set('hasRemark', hasRemarkFilter);
      if (searchQuery) params.set('search', searchQuery);
      const { start, end } = getDateRange(dateFilter, startDate, endDate);
      if (start) params.set('startDate', start);
      if (end) params.set('endDate', end);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venues?${params}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!data.success) { toast.error('Export failed'); return; }
      const allVenues = data.venues;
      const headers = ['Sr. No.','Venue ID','Venue Name','Listing Date','Source','Ambassador Name','Ambassador Phone','Owner ID','Owner Name','Owner Email','Owner Phone','City','Area','State','Total Bookings','Total Earnings','Remark','Status','Verification','Trusted by','Subscription'];
      const rows = allVenues.map((v, i) => [
        i+1,
        v.venueId || `RM-VEN-${String(v._id).slice(-6).toUpperCase()}`,
        v.businessName||'N/A',
        v.createdAt ? new Date(v.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'N/A',
        v.listingSource === 'city_partner' || v.cityPartner ? `CVP (${v.cityPartner?.partnerId || 'City Partner'})` : (v.listingSource === 'ambassador' || v.ambassador) ? 'Ambassador' : (v.listingSource === 'admin' || v.addedByAdmin || getAdminCreatorName(v)) ? `Admin Added (${getAdminCreatorName(v) || 'Admin'})` : 'Direct Owner',
        v.ambassador?.name || 'N/A',
        v.ambassador?.phone || 'N/A',
        v.owner?.userId || (v.owner?._id ? `RM-${String(v.owner._id).slice(-8).toUpperCase()}` : 'N/A'),
        v.owner?.name||'N/A', v.owner?.email||'N/A', v.owner?.phone||'N/A',
        v.location?.city||'N/A', v.location?.area||'N/A', v.location?.state||'N/A',
        v.totalBookings||0,
        v.totalEarnings ? `₹${v.totalEarnings}` : '₹0',
        v.ambassadorRemark || '—',
        v.status||'N/A',
        v.isVerified ? 'Verified' : 'Info',
        v.hasActiveSubscription ? 'Trusted by RentalMeet' : 'No',
        v.hasActiveSubscription ? String(v.ownerPlan || 'pro').toUpperCase() : 'Starter (Free)'
      ]);
      const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${c}"`).join(','))].join('\n');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      link.download = `venues_${new Date().toISOString().split('T')[0]}.csv`;
      link.click();
      toast.success(`Exported ${allVenues.length} venues!`);
    } catch { toast.error('Export failed'); }
    finally { setExporting(false); }
  };

  const fetchAbortRef = useRef(null);

  const fetchVenues = useCallback(async (page = 1) => {
    if (fetchAbortRef.current) {
      fetchAbortRef.current.abort();
    }
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: LIMIT });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (verifiedFilter !== 'all') params.set('verified', verifiedFilter);
      if (venueTypeFilter !== 'all') params.set('venueType', venueTypeFilter);
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      if (stateFilter !== 'all') params.set('state', stateFilter);
      if (cityFilter !== 'all') params.set('city', cityFilter);
      if (hasMapPinFilter !== 'all') params.set('hasMapPin', hasMapPinFilter);
      if (hasRemarkFilter !== 'all') params.set('hasRemark', hasRemarkFilter);
      if (searchQuery) params.set('search', searchQuery);
      const { start, end } = getDateRange(dateFilter, startDate, endDate);
      if (start) params.set('startDate', start);
      if (end) params.set('endDate', end);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venues?${params}`, {
        headers: { 'Authorization': `Bearer ${token}` },
        cache: 'no-store',
        signal: controller.signal
      });
      const data = await response.json();
      if (data.success) {
        setVenues(data.venues);
        setTotalPages(data.totalPages || 1);
        setTotalVenues(data.total || 0);
        if (data.stats) setStats(data.stats);
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
      toast.error('Failed to load venues');
    } finally {
      if (fetchAbortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [token, statusFilter, verifiedFilter, venueTypeFilter, sourceFilter, stateFilter, cityFilter, hasMapPinFilter, hasRemarkFilter, searchQuery, dateFilter, startDate, endDate, getDateRange]);

  const fetchPlatformSettings = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/platform-settings`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) setPlatformSettings(data.settings);
    } catch (e) {
      console.error('Failed to fetch platform settings', e);
    }
  };

  const fetchVenueTypes = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venue-types`);
      const data = await res.json();
      if (data.success) setVenueTypes(data.venueTypes || data.types || []);
    } catch (e) {
      console.error('Failed to fetch venue types', e);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams(window.location.search);
      const st = qs.get('status');
      if (st) setStatusFilter(st);
    }
  }, []);

  useEffect(() => {
    if (token) { fetchPlatformSettings(); fetchVenueTypes(); }
  }, [token]);

  useEffect(() => {
    if (token) { setCurrentPage(1); fetchVenues(1); }
  }, [token, statusFilter, verifiedFilter, venueTypeFilter, sourceFilter, stateFilter, cityFilter, hasMapPinFilter, hasRemarkFilter, searchQuery, dateFilter, startDate, endDate]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setVenueTypeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const openModal = (venue) => {
    setSelectedVenue(venue);
    setCustomSettings({
      customPlatformFee: normalizeCustomPlatformFee(venue.customPlatformFee),
      customGST: normalizeCustomGST(venue.customGST)
    });
    setModalOpen(true);
  };

  const handleStatusChange = async (venueId, actionOrStatus, reason = '') => {
    try {
      const statusLower = (actionOrStatus || '').toLowerCase();
      let endpoint = '';
      let body = {};

      if (statusLower === 'approved' || statusLower === 'approve') {
        endpoint = 'approve';
      } else if (statusLower === 'rejected' || statusLower === 'reject') {
        endpoint = 'reject';
        body = { reason };
      } else if (statusLower === 'suspended' || statusLower === 'suspend') {
        endpoint = 'suspend';
        body = { reason };
      } else if (statusLower === 'activate' || statusLower === 'active') {
        endpoint = 'activate';
      } else {
        endpoint = 'status';
        body = { status: statusLower, reason };
      }

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venues/${venueId}/${endpoint}`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (data.success) {
        const updatedVenue = data.venue;
        const finalStatus = updatedVenue?.status || (endpoint === 'approve' || endpoint === 'activate' ? 'approved' : endpoint === 'reject' ? 'rejected' : endpoint === 'suspend' ? 'suspended' : statusLower);
        toast.success(data.message || `Venue ${finalStatus} successfully`);
        fetchVenues(currentPage);
        if (selectedVenue && selectedVenue._id === venueId) {
          setSelectedVenue(prev => ({
            ...prev,
            ...(updatedVenue || {}),
            status: finalStatus,
            rejectionReason: endpoint === 'reject' ? reason : (finalStatus === 'approved' ? '' : prev?.rejectionReason),
            suspensionReason: endpoint === 'suspend' ? reason : (finalStatus === 'approved' ? '' : prev?.suspensionReason)
          }));
        }
        setRejectModal({ open: false, venueId: null, reason: '' });
        return data;
      } else {
        toast.error(data.message || 'Failed to update status');
        return null;
      }
    } catch {
      toast.error('Failed to update status');
      return null;
    }
  };

  const handleVerifyReel = async (venueId, action) => {
    let reason = '';
    if (action === 'reject') {
      reason = window.prompt('Enter Reel rejection reason (optional):') || '';
    }
    setVerifyingReelId(venueId);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venues/${venueId}/reel-verify`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Reel status updated!');
        fetchVenues(currentPage);
      } else {
        toast.error(data.message || 'Failed to update reel status');
      }
    } catch {
      toast.error('Failed to verify reel');
    } finally {
      setVerifyingReelId(null);
    }
  };

  const handleToggleBooking = async (venueId, isBookingStopped, stopBookingReason = '') => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venues/${venueId}/booking-status`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ isBookingStopped, stopBookingReason })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || (isBookingStopped ? 'Bookings stopped' : 'Bookings allowed'));
        fetchVenues(currentPage);
        if (selectedVenue && selectedVenue._id === venueId) {
          setSelectedVenue(prev => ({
            ...prev,
            ...(data.venue || {}),
            isBookingStopped,
            stopBookingReason: isBookingStopped ? stopBookingReason : ''
          }));
        }
        return data;
      } else {
        toast.error(data.message || 'Failed to update booking status');
        return null;
      }
    } catch {
      toast.error('Failed to update booking status');
      return null;
    }
  };

  const handleSaveCustomSettings = async () => {
    if (!selectedVenue) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venues/${selectedVenue._id}/settings`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(customSettings)
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Custom settings saved');
        setSelectedVenue({ ...selectedVenue, ...customSettings });
        fetchVenues(currentPage);
      } else toast.error(data.message || 'Failed to update settings');
    } catch { toast.error('Failed to update settings'); }
  };

  if (loading && venues.length === 0) {
    return (
      <AdminLayout title="Venues Management" subtitle="Loading venues...">
        <div className="flex items-center justify-center py-12">
          <div className="w-16 h-16 border-4 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout title="Venues Management" subtitle={`Total ${totalVenues} venues`}>
      <PermissionGuard permission="venues">
        {/* Venue Type Filter & Add Venue Action */}
        <div className="bg-white rounded-lg shadow-soft border border-gray-100 p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1">
            <Building2 className="w-5 h-5 text-gray-600" />
            <label className="text-sm font-semibold text-gray-700 whitespace-nowrap">Filter by Venue Type:</label>
            <div className="flex-1 relative" ref={dropdownRef}>
              <button
                onClick={() => setVenueTypeDropdownOpen(!venueTypeDropdownOpen)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-white flex items-center justify-between hover:border-gray-400 transition-colors"
              >
                <span className="flex items-center gap-2">
                  {venueTypeFilter === 'all' ? <><Building2 className="w-4 h-4" /><span>All Venues</span></> : <span>{venueTypeFilter}</span>}
                </span>
                <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform ${venueTypeDropdownOpen ? 'rotate-180' : ''}`} />
              </button>
              {venueTypeDropdownOpen && (
                <div className="absolute z-50 w-full mt-2 bg-white border border-gray-200 rounded-lg shadow-lg max-h-80 overflow-y-auto">
                  <button onClick={() => { setVenueTypeFilter('all'); setVenueTypeDropdownOpen(false); }}
                    className={`w-full px-4 py-3 text-left hover:bg-gray-50 flex items-center gap-3 ${venueTypeFilter === 'all' ? 'bg-primary-50 text-primary-700 font-semibold' : 'text-gray-700'}`}>
                    <Building2 className="w-5 h-5" /><span>All Venues</span>
                  </button>
                  {venueTypes.map((type) => (
                    <button key={type._id} onClick={() => { setVenueTypeFilter(type.name); setVenueTypeDropdownOpen(false); }}
                      className={`w-full px-4 py-3 text-left hover:bg-gray-50 flex items-center gap-3 border-t border-gray-100 ${venueTypeFilter === type.name ? 'bg-primary-50 text-primary-700 font-semibold' : 'text-gray-700'}`}>
                      <span>{type.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {(user?.role === 'admin' || user?.permissions?.addVenue === true || (user?.permissions?.addVenue !== false && user?.permissions?.venues === true)) && (
            <Link
              href="/admin/venues/add"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-bold shadow-sm transition-all whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add New Venue
            </Link>
          )}
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mb-5">
          {[
            { label: 'Total', value: stats.total, cls: 'bg-white border-gray-200 text-dark-800', filter: 'all' },
            { label: 'Approved', value: stats.approved, cls: 'bg-green-50/90 border-green-200 text-green-700', filter: 'approved' },
            { label: 'Pending', value: stats.pending, cls: 'bg-yellow-50/90 border-yellow-200 text-yellow-700', filter: 'pending' },
            { label: 'Rejected', value: stats.rejected, cls: 'bg-red-50/90 border-red-200 text-red-700', filter: 'rejected' },
            { label: 'Resubmitted ↩', value: stats.resubmitted, cls: 'bg-blue-50/90 border-blue-200 text-blue-700', filter: 'resubmitted' },
            { label: 'Suspended', value: stats.suspended, cls: 'bg-gray-50 border-gray-200 text-gray-700', filter: 'suspended' },
          ].map(({ label, value, cls, filter }) => (
            <div key={label} onClick={() => { setStatusFilter(filter); setHasRemarkFilter('all'); }}
              className={`rounded-xl shadow-soft border p-3.5 cursor-pointer hover:shadow-md transition-all flex flex-col justify-between ${cls} ${statusFilter === filter && hasRemarkFilter === 'all' ? 'ring-2 ring-primary-400' : ''}`}>
              <p className="text-xs font-medium opacity-85 mb-1 truncate">{label}</p>
              <p className="text-2xl font-bold tracking-tight">{value}</p>
            </div>
          ))}
          <div
            onClick={() => setHasRemarkFilter((prev) => (prev === 'true' ? 'all' : 'true'))}
            className={`rounded-xl shadow-soft border p-3.5 cursor-pointer hover:shadow-md transition-all flex flex-col justify-between bg-amber-50 border-amber-300 text-amber-900 ${hasRemarkFilter === 'true' ? 'ring-2 ring-amber-500' : ''}`}
            title="Click to filter venues with Ambassador Remarks"
          >
            <p className="text-xs font-bold mb-1 truncate">With Remarks 💬</p>
            <p className="text-2xl font-bold tracking-tight">{stats.withRemarks || 0}</p>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl shadow-soft border border-gray-200/80 p-4 mb-5 space-y-3">
          {/* Row 1: Generous Search + Quick Reset + Export */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search by venue name, venue ID, owner name/email, or city..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full h-10 pl-10 pr-9 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none bg-white text-dark-800 placeholder:text-gray-400"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700 rounded-full hover:bg-gray-100"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {(searchInput || venueTypeFilter !== 'all' || statusFilter !== 'all' || verifiedFilter !== 'all' || sourceFilter !== 'all' || hasRemarkFilter !== 'all' || stateFilter !== 'all' || cityFilter !== 'all' || hasMapPinFilter !== 'all' || dateFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setVenueTypeFilter('all');
                    setStatusFilter('all');
                    setVerifiedFilter('all');
                    setSourceFilter('all');
                    setHasRemarkFilter('all');
                    setStateFilter('all');
                    setCityFilter('all');
                    setHasMapPinFilter('all');
                    setDateFilter('all');
                    setStartDate('');
                    setEndDate('');
                  }}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <X className="w-4 h-4" /> Reset
                </button>
              )}
              <button
                onClick={handleExportCSV}
                disabled={exporting || totalVenues === 0}
                className="inline-flex items-center justify-center gap-2 h-10 px-4 bg-green-500 hover:bg-green-600 text-white rounded-lg text-sm font-semibold shadow-sm transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />{exporting ? 'Exporting...' : `Export CSV (${totalVenues})`}
              </button>
            </div>
          </div>

          {/* Row 2: Structured Dropdown Filters */}
          <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-gray-100">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 mr-1">
              <Filter className="w-3.5 h-3.5 text-gray-500" /> Filters:
            </span>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
              className="h-[38px] px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white text-sm font-medium text-gray-700">
              <option value="all">All Status</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="resubmitted">Resubmitted ↩</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
            </select>
            <select value={verifiedFilter} onChange={(e) => setVerifiedFilter(e.target.value)}
              className="h-[38px] px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white text-sm font-medium text-gray-700">
              <option value="all">All Verification</option>
              <option value="verified">Verified ✓</option>
              <option value="info">Info Only ℹ</option>
              <option value="subscription">Trusted / Subscription 👑</option>
              <option value="free">No Subscription (Free)</option>
            </select>
            <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}
              className="h-[38px] px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white text-sm font-medium text-gray-700">
              <option value="all">All Sources</option>
              <option value="city_partner">CVP Listed 🏛️</option>
              <option value="ambassador">Ambassador Listed 🏆</option>
              <option value="owner">Direct Owner 🏢</option>
              <option value="admin">Admin Added 🛡️</option>
            </select>
            <select value={hasRemarkFilter} onChange={(e) => setHasRemarkFilter(e.target.value)}
              className="h-[38px] px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white text-sm font-medium text-gray-700">
              <option value="all">All Remarks</option>
              <option value="true">With Remark 💬</option>
            </select>
            <StateCityFilter
              stateValue={stateFilter}
              cityValue={cityFilter}
              onStateChange={setStateFilter}
              onCityChange={setCityFilter}
              extraStates={venues.map(v => v.location?.state).filter(Boolean)}
              extraCities={venues.map(v => ({ state: v.location?.state, city: v.location?.city })).filter(x => x.city)}
            />
            <select value={hasMapPinFilter} onChange={(e) => setHasMapPinFilter(e.target.value)}
              className="h-[38px] px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white text-sm font-medium text-gray-700">
              <option value="all">All Map Pins</option>
              <option value="true">GPS Pinned 📍</option>
              <option value="false">Missing GPS Pin</option>
            </select>

            {/* Date Filter */}
            <div className="inline-flex items-center gap-1.5 h-[38px] border border-gray-300 rounded-lg px-2.5 bg-white">
              <Calendar className="w-4 h-4 text-gray-500 shrink-0" />
              <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}
                className="bg-transparent text-sm focus:outline-none font-medium text-gray-700 cursor-pointer">
                <option value="all">All Dates</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="last7days">Last 7 Days</option>
                <option value="last30days">Last 30 Days</option>
                <option value="thisMonth">This Month</option>
                <option value="custom">Custom Range</option>
              </select>
            </div>

            {dateFilter === 'custom' && (
              <div className="flex items-center gap-1.5 bg-gray-50 px-2.5 h-[38px] rounded-lg border border-gray-200">
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                  className="px-2 py-1 text-xs border border-gray-300 rounded bg-white text-gray-700" />
                <span className="text-xs text-gray-400">to</span>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                  className="px-2 py-1 text-xs border border-gray-300 rounded bg-white text-gray-700" />
              </div>
            )}
          </div>
        </div>

        {/* Inline Edit & Quick Edit Helper Banner */}
        <div className="mb-4 px-4 py-2.5 bg-gradient-to-r from-amber-50 to-primary-50 dark:from-slate-800 dark:to-slate-800/80 border border-amber-200/80 dark:border-slate-700 rounded-xl flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200 font-medium">
            <span className="p-1 bg-amber-500 text-white rounded-lg"><Sparkles className="w-3.5 h-3.5" /></span>
            <span><strong>Pro Tip:</strong> Double-click on <strong>Venue Name</strong>, <strong>City</strong>, or <strong>Status</strong> to quick edit inline, or click <strong>Quick Edit</strong> button for full venue controls!</span>
          </div>
        </div>

        {/* Venues Table */}
        <div className="bg-white rounded-lg shadow-soft border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  {['Sr. No.','Venue','Owner','Location','Listing Date','Bookings','Earnings','Remark','Status','Actions'].map(h => (
                    <th key={h} className={`px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap ${['Bookings','Earnings'].includes(h) ? 'bg-yellow-50' : ''}`}>
                      {h === 'Earnings' ? (
                        <div className="flex items-center gap-1" title="Owner earnings (excluding platform fee & GST)">
                          {h}
                          <span className="text-[10px] text-gray-400">(Owner)</span>
                        </div>
                      ) : h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {loading ? (
                  <tr><td colSpan="10" className="px-6 py-8 text-center text-gray-500">Loading...</td></tr>
                ) : venues.length === 0 ? (
                  <tr><td colSpan="10" className="px-6 py-8 text-center text-gray-500">No venues found</td></tr>
                ) : venues.map((venue, index) => (
                  <tr key={venue._id} className="hover:bg-gray-50/80 transition-colors group">
                    <td className="px-4 py-3 text-xs font-semibold text-gray-700">{(currentPage - 1) * LIMIT + index + 1}</td>
                    
                    {/* Venue Name - Inline editable */}
                    <td className="px-4 py-3" onDoubleClick={() => startInlineEdit(venue, 'businessName')}>
                      {inlineEdit.venueId === venue._id && inlineEdit.field === 'businessName' ? (
                        <div className="flex items-center gap-1.5 min-w-[180px]">
                          <input
                            type="text"
                            autoFocus
                            value={inlineEdit.value}
                            onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleInlineSave(venue._id, 'businessName');
                              if (e.key === 'Escape') setInlineEdit({ venueId: null, field: null, value: '' });
                            }}
                            className="w-full px-2 py-1 text-xs border-2 border-primary-500 rounded bg-white font-semibold text-dark-800"
                          />
                          <button
                            onClick={() => handleInlineSave(venue._id, 'businessName')}
                            disabled={inlineSaving}
                            className="p-1 bg-green-500 hover:bg-green-600 text-white rounded text-xs"
                            title="Save"
                          >
                            {inlineSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                          </button>
                          <button
                            onClick={() => setInlineEdit({ venueId: null, field: null, value: '' })}
                            className="p-1 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded text-xs"
                            title="Cancel"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-1 group/edit cursor-pointer" title="Double click to edit">
                          <div>
                            <p className="text-xs font-semibold text-dark-800 hover:text-primary-600 flex items-center gap-1">
                              {venue.businessName}
                              <Pencil className="w-2.5 h-2.5 text-gray-400 opacity-0 group-hover/edit:opacity-100 transition-opacity" />
                            </p>
                            {/* Second row: Venue ID & Source badge */}
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span 
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold bg-gray-100 text-gray-700 border border-gray-200"
                                title={`Venue ID: ${venue.venueId || venue._id} | Slug: ${venue.sku || 'N/A'}`}
                              >
                                ID: {venue.venueId || `RM-VEN-${String(venue._id).slice(-6).toUpperCase()}`}
                              </span>
                              {(() => {
                                const isAmb = venue.listingSource === 'ambassador' || venue.ambassador;
                                const isCvp = venue.listingSource === 'city_partner' || !!venue.cityPartner;
                                const adminCreator = getAdminCreatorName(venue);
                                const isAdmin = venue.listingSource === 'admin' || !!venue.addedByAdmin || !!adminCreator;

                                if (isCvp && !isAmb) {
                                  return (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-bold text-[10px] border border-indigo-200" title={`City Partner: ${venue.cityPartner?.partnerId || ''} | Exec: ${venue.cityPartnerExecutive?.name || 'Principal'}`}>
                                      CVP: {venue.cityPartner?.partnerId || venue.cityPartner?.city || 'Partner'}
                                      {venue.cityPartnerExecutive?.name ? ` • ${venue.cityPartnerExecutive.name}` : ''}
                                    </span>
                                  );
                                }

                                if (isAmb) {
                                  const prog = venue.ambassadorProgram === 'program_2' ? 'Listing + Reel + Royalty' : 'Listing + Royalty';
                                  const reel = venue.ambassadorReel;
                                  return (
                                    <>
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px] border border-amber-200" title={venue.ambassador?.email || ''}>
                                        <Award className="w-3 h-3 text-amber-600" /> Amb: {venue.ambassador?.name || 'Ambassador Partner'}
                                      </span>
                                      {venue.cityPartner && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-bold text-[10px] border border-indigo-200">
                                          CVP: {venue.cityPartner.partnerId || venue.cityPartner.city}
                                        </span>
                                      )}
                                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${venue.ambassadorProgram === 'program_2' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-purple-50 text-purple-700 border-purple-200'}`}>
                                        {prog}
                                      </span>
                                      {reel?.url && (
                                        <div className="w-full mt-1 flex flex-wrap items-center gap-1.5">
                                          <a
                                            href={reel.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10px] font-bold border border-slate-200"
                                          >
                                            <Film className="w-3 h-3 text-blue-600" /> Watch Reel
                                          </a>
                                          {reel.status === 'approved' ? (
                                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">✓ Reel Verified (+₹100)</span>
                                          ) : reel.status === 'rejected' ? (
                                            <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">✗ Reel Rejected</span>
                                          ) : (
                                            <>
                                              <button
                                                type="button"
                                                disabled={verifyingReelId === venue._id}
                                                onClick={() => handleVerifyReel(venue._id, 'approve')}
                                                className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold disabled:opacity-50"
                                              >
                                                {verifyingReelId === venue._id ? '...' : 'Approve Reel (+₹100)'}
                                              </button>
                                              <button
                                                type="button"
                                                disabled={verifyingReelId === venue._id}
                                                onClick={() => handleVerifyReel(venue._id, 'reject')}
                                                className="px-2 py-0.5 rounded bg-red-100 hover:bg-red-200 text-red-700 text-[10px] font-bold disabled:opacity-50"
                                              >
                                                Reject
                                              </button>
                                            </>
                                          )}
                                        </div>
                                      )}
                                    </>
                                  );
                                }

                                if (isAdmin) {
                                  return (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold text-[10px] border border-blue-200" title={`Onboarded by Admin: ${venue.addedByAdmin?.email || adminCreator || 'Admin'}`}>
                                      <Shield className="w-3 h-3 text-blue-600" /> Admin: {adminCreator || venue.addedByAdmin?.name || 'Admin'}
                                    </span>
                                  );
                                }

                                return (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-gray-100 text-gray-600 text-[10px]">
                                    Direct Owner
                                  </span>
                                );
                              })()}
                            </div>
                            {venue.status === 'resubmitted' && venue.rejectionReason && (
                              <p className="text-[10px] text-blue-600 mt-0.5 max-w-[180px] truncate">↩ {venue.rejectionReason}</p>
                            )}
                            {venue.status === 'rejected' && venue.rejectionReason && (
                              <p className="text-[10px] text-red-500 mt-0.5 max-w-[180px] truncate">✗ {venue.rejectionReason}</p>
                            )}
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Owner Info */}
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium text-dark-800">{venue.owner?.name || 'N/A'}</p>
                      <p className="text-xs text-gray-500">{venue.owner?.email || 'N/A'}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] text-gray-600 font-semibold bg-gray-100 px-1.5 py-0.5 rounded border border-gray-200" title={`Owner ID: ${venue.owner?.userId || venue.owner?._id || 'N/A'}`}>
                          ID: {venue.owner?.userId || (venue.owner?._id ? `RM-${String(venue.owner._id).slice(-8).toUpperCase()}` : 'N/A')}
                        </span>
                        {venue.owner?.phone && (
                          <span className="text-[11px] text-gray-500 font-medium">
                            {venue.owner.phone}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Location City - Inline editable */}
                    <td className="px-4 py-3" onDoubleClick={() => startInlineEdit(venue, 'city')}>
                      {inlineEdit.venueId === venue._id && inlineEdit.field === 'city' ? (
                        <div className="flex items-center gap-1 min-w-[120px]">
                          <input
                            type="text"
                            autoFocus
                            value={inlineEdit.value}
                            onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleInlineSave(venue._id, 'city');
                              if (e.key === 'Escape') setInlineEdit({ venueId: null, field: null, value: '' });
                            }}
                            className="w-full px-2 py-1 text-xs border-2 border-primary-500 rounded bg-white font-medium"
                          />
                          <button
                            onClick={() => handleInlineSave(venue._id, 'city')}
                            disabled={inlineSaving}
                            className="p-1 bg-green-500 hover:bg-green-600 text-white rounded text-xs"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => setInlineEdit({ venueId: null, field: null, value: '' })}
                            className="p-1 bg-gray-200 text-gray-700 rounded text-xs"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="group/edit cursor-pointer" title="Double click to edit city">
                          <p className="text-xs text-gray-700 font-medium hover:text-primary-600 flex items-center gap-1">
                            {venue.location?.city || 'N/A'}
                            <Pencil className="w-2.5 h-2.5 text-gray-400 opacity-0 group-hover/edit:opacity-100 transition-opacity" />
                          </p>
                          <p className="text-xs text-gray-500">{venue.location?.area}</p>
                        </div>
                      )}
                    </td>

                    {/* Listing Date */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      {venue.createdAt ? (
                        <div>
                          <p className="text-xs font-semibold text-gray-800">
                            {formatDateIST(venue.createdAt)}
                          </p>
                          <p className="text-[10px] text-gray-400">
                            {formatTimeIST(venue.createdAt)}
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>

                    {/* Bookings */}
                    <td className="px-4 py-3 bg-yellow-50">
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-blue-100 text-blue-700 font-bold text-xs">{venue.totalBookings || 0}</span>
                    </td>

                    {/* Earnings */}
                    <td className="px-4 py-3 bg-yellow-50">
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-green-700">₹{(venue.totalEarnings || 0).toLocaleString('en-IN')}</span>
                        <span className="text-[9px] text-gray-500">(Excl. platform fee)</span>
                      </div>
                    </td>

                    {/* Remark Column */}
                    <td className="px-4 py-3 max-w-[210px]">
                      {venue.ambassadorRemark ? (
                        <div className="px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-900 break-words leading-snug">
                          {venue.ambassadorRemark}
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>

                    {/* Status - Inline editable */}
                    <td className="px-4 py-3" onDoubleClick={() => startInlineEdit(venue, 'status')}>
                      {inlineEdit.venueId === venue._id && inlineEdit.field === 'status' ? (
                        <select
                          autoFocus
                          value={inlineEdit.value}
                          onChange={(e) => {
                            const val = e.target.value;
                            setInlineEdit({ ...inlineEdit, value: val });
                            handleInlineSave(venue._id, 'status', val);
                          }}
                          onBlur={() => setInlineEdit({ venueId: null, field: null, value: '' })}
                          className="px-2 py-1 text-xs border-2 border-primary-500 rounded bg-white font-semibold"
                        >
                          <option value="approved">Approved</option>
                          <option value="pending">Pending</option>
                          <option value="rejected">Rejected</option>
                          <option value="suspended">Suspended</option>
                          <option value="resubmitted">Resubmitted</option>
                        </select>
                      ) : (
                        <div className="group/edit cursor-pointer" title="Double click to change status">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                            venue.status === 'approved' ? 'bg-green-100 text-green-700' :
                            venue.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                            venue.status === 'rejected' ? 'bg-red-100 text-red-700' :
                            venue.status === 'resubmitted' ? 'bg-blue-100 text-blue-700' :
                            'bg-gray-100 text-gray-700'
                          }`}>
                            {venue.status}
                            <Pencil className="w-2.5 h-2.5 opacity-0 group-hover/edit:opacity-100 transition-opacity" />
                          </span>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {venue.isVerified ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Verified
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700 border border-blue-200">
                                <Info className="w-2.5 h-2.5" /> Info
                              </span>
                            )}
                            {venue.hasActiveSubscription && (
                              <span
                                title={`Trusted by RentalMeet (${String(venue.ownerPlan || 'pro').toUpperCase()} Plan)`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300"
                              >
                                <Award className="w-2.5 h-2.5 text-amber-700" /> Trusted ({String(venue.ownerPlan || 'pro').toUpperCase()})
                              </span>
                            )}
                          </div>
                          {venue.isBookingStopped && (
                            <div className="mt-1">
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                🚫 Bookings Stopped
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Actions Column */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => openModal(venue)}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
                          title="View Complete Details"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                        <button
                          onClick={() => downloadVenuePDF(venue, platformSettings)}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
                          title="Download Venue PDF Dossier"
                        >
                          <Download className="w-3.5 h-3.5" /> PDF
                        </button>
                        <button
                          onClick={() => setQuickEditVenue(venue)}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
                          title="Admin Quick Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Quick Edit
                        </button>
                        {venue.hasActiveSubscription && (
                          <button
                            onClick={() =>
                              downloadPartnerCertificate(
                                {
                                  plan: venue.ownerPlan || 'pro',
                                  planName: `${String(venue.ownerPlan || 'pro').toUpperCase()} Plan`,
                                  status: 'active',
                                  startDate: venue.createdAt,
                                  subscriptionId: venue.venueId || venue._id,
                                },
                                venue.owner || {},
                                [venue],
                                venue
                              )
                            }
                            className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-xs font-semibold transition-colors shadow-xs"
                            title={`Download Trusted Certificate for ${venue.businessName}`}
                          >
                            <Award className="w-3.5 h-3.5 text-amber-700" /> Cert
                          </button>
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
            <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-between">
              <div className="text-xs text-gray-500">
                Showing {((currentPage - 1) * LIMIT) + 1} to {Math.min(currentPage * LIMIT, totalVenues)} of {totalVenues} venues
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => { const p = Math.max(1, currentPage - 1); setCurrentPage(p); fetchVenues(p); }}
                  disabled={currentPage === 1}
                  className="px-3 py-1 border border-gray-300 rounded text-xs disabled:opacity-50 hover:bg-gray-50 flex items-center gap-1">
                  <ChevronLeft className="w-3 h-3" /> Prev
                </button>
                <span className="text-xs font-semibold text-gray-700">{currentPage} / {totalPages}</span>
                <button onClick={() => { const p = Math.min(totalPages, currentPage + 1); setCurrentPage(p); fetchVenues(p); }}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1 border border-gray-300 rounded text-xs disabled:opacity-50 hover:bg-gray-50 flex items-center gap-1">
                  Next <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </div>
      </PermissionGuard>

      {/* Modal */}
      {selectedVenue && modalOpen && (
        <VenueDetailsModal
          venue={selectedVenue}
          token={token}
          viewerRole="admin"
          onClose={() => setModalOpen(false)}
          onStatusUpdate={(venueId, actionOrStatus, reason) => handleStatusChange(venueId, actionOrStatus, reason)}
          onToggleBooking={(venueId, isBookingStopped, reason) => handleToggleBooking(venueId, isBookingStopped, reason)}
          onVenueUpdated={(updated) => {
            setSelectedVenue(prev => ({ ...prev, ...updated }));
            fetchVenues(currentPage);
          }}
          showActions={true}
          platformSettings={platformSettings}
          customSettings={customSettings}
          onUpdateSettings={handleSaveCustomSettings}
          onQuickEdit={(v) => {
            setModalOpen(false);
            setQuickEditVenue(v);
          }}
        />
      )}

      {/* Admin Venue Quick Edit Modal */}
      {quickEditVenue && (
        <AdminVenueQuickEditModal
          venue={quickEditVenue}
          token={token}
          venueTypes={venueTypes}
          onClose={() => setQuickEditVenue(null)}
          onSaveSuccess={(updatedVenue) => {
            fetchVenues(currentPage);
            if (selectedVenue && selectedVenue._id === updatedVenue._id) {
              setSelectedVenue(updatedVenue);
            }
          }}
        />
      )}

      {/* Reject Modal */}
      {rejectModal.open && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6">
            <h3 className="text-lg font-bold text-dark-800 mb-4">Reject Venue</h3>
            <p className="text-sm text-gray-600 mb-4">Please select a reason for rejection:</p>
            
            {/* Rejection Reason Dropdown */}
            <div className="mb-4">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Rejection Reason *
              </label>
              <select
                value={rejectModal.reason}
                onChange={(e) => setRejectModal({ ...rejectModal, reason: e.target.value })}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white"
              >
                <option value="">-- Select a reason --</option>
                <option value="Incomplete or inaccurate venue information">Incomplete or inaccurate venue information</option>
                <option value="Poor quality images or missing photos">Poor quality images or missing photos</option>
                <option value="Pricing does not match market standards">Pricing does not match market standards</option>
                <option value="Location details are unclear or incorrect">Location details are unclear or incorrect</option>
                <option value="Amenities information is insufficient">Amenities information is insufficient</option>
                <option value="Venue does not meet platform quality standards">Venue does not meet platform quality standards</option>
                <option value="Duplicate listing detected">Duplicate listing detected</option>
                <option value="Unverified or suspicious venue ownership">Unverified or suspicious venue ownership</option>
                <option value="Missing required documents">Missing required documents</option>
                <option value="Contact information is invalid">Contact information is invalid</option>
                <option value="other">Other (Specify below)</option>
              </select>
            </div>

            {/* Custom Reason Text Area (shows when "Other" is selected) */}
            {rejectModal.reason === 'other' && (
              <div className="mb-4">
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Please specify the reason *
                </label>
                <textarea
                  value={rejectModal.customReason || ''}
                  onChange={(e) => setRejectModal({ ...rejectModal, customReason: e.target.value })}
                  placeholder="Enter custom rejection reason..."
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 resize-none"
                  rows={4}
                />
              </div>
            )}

            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setRejectModal({ open: false, venueId: null, reason: '', customReason: '' })}
                className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const finalReason = rejectModal.reason === 'other' 
                    ? rejectModal.customReason?.trim() 
                    : rejectModal.reason;
                  
                  if (!finalReason) {
                    toast.error(rejectModal.reason === 'other' 
                      ? 'Please specify a custom rejection reason' 
                      : 'Please select a rejection reason');
                    return;
                  }
                  setRejectingLoading(true);
                  try {
                    await handleStatusChange(rejectModal.venueId, 'reject', finalReason);
                    setModalOpen(false);
                  } finally {
                    setRejectingLoading(false);
                  }
                }}
                disabled={rejectingLoading || !rejectModal.reason || (rejectModal.reason === 'other' && !rejectModal.customReason?.trim())}
                className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg font-semibold disabled:opacity-50 transition-colors"
              >
                {rejectingLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Rejecting...
                  </>
                ) : (
                  'Reject Venue'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
