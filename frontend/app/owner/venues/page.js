'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import Link from 'next/link';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import VenueDetailsModal from '@/components/venue/VenueDetailsModal';
import OwnerVenueEditModal from '@/components/venue/OwnerVenueEditModal';
import {
  Building2, Plus, Eye, Edit, Trash2, Search,
  CheckCircle2, Clock, XCircle, AlertCircle, Calendar, IndianRupee, MapPin,
  PowerOff, Power, CalendarX, X, History, ChevronDown, ChevronUp,
  ShieldCheck, Info, Sparkles, Award
} from 'lucide-react';
import OwnerLayout from '@/components/owner/OwnerLayout';
import ListFilterBar from '@/components/common/ListFilterBar';
import { buildStateFilterOptions, buildCityFilterOptions } from '@/components/common/StateCityFilter';
import { getMergedVenueTypeOptions, matchesVenueTypeFilter, useVenueTypes } from '@/lib/venueCategories';
import { downloadPartnerCertificate } from '@/lib/partnerCertificate';
import ImageLightboxModal from '@/components/common/ImageLightboxModal';
import VenueLimitUpgradeModal from '@/components/owner/VenueLimitUpgradeModal';
import { downloadCsv, matchesDateRange } from '@/lib/csvExport';
import { calculateProfileCompletion, isVenueVerified } from '@/lib/venuePricing';
import toast from 'react-hot-toast';

export default function MyVenues() {
  const { token, user } = useAuthStore();
  const { names: dynamicVenueTypes } = useVenueTypes();
  const [loading, setLoading] = useState(true);
  const [venues, setVenues] = useState([]);
  const [filteredVenues, setFilteredVenues] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [venueTypeFilter, setVenueTypeFilter] = useState('all');
  const [verifiedFilter, setVerifiedFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [lightboxState, setLightboxState] = useState({ open: false, images: [], index: 0, title: '' });
  const [expandedHistory, setExpandedHistory] = useState({});
  const [selectedVenue, setSelectedVenue] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  // 10-Tab Owner Venue Edit/Register Modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingVenue, setEditingVenue] = useState(null);
  const [subStatus, setSubStatus] = useState(null);
  const [limitModalOpen, setLimitModalOpen] = useState(false);

  // Block dates modal state
  const [blockModal, setBlockModal] = useState(null); // venue object
  const [blockDates, setBlockDates] = useState([]);
  const [blockReason, setBlockReason] = useState('');
  const [blockLoading, setBlockLoading] = useState(false);
  const [togglingVenueId, setTogglingVenueId] = useState(null);
  const [venueBookedDates, setVenueBookedDates] = useState([]);

  const fetchSubStatus = async () => {
    if (!token) return null;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/my-status`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data?.success) {
        setSubStatus(data);
        return data;
      }
    } catch {}
    return null;
  };

  useEffect(() => {
    if (token) {
      fetchVenues();
      fetchSubStatus();
    }
  }, [token]);

  const handleOpenAddVenue = async () => {
    const latest = subStatus || (await fetchSubStatus());
    const maxVenues = latest?.limits?.maxVenues ?? latest?.subscription?.details?.limits?.maxVenues ?? 1;
    const usedVenues = Math.max(venues.length, latest?.usage?.venuesCount ?? latest?.venuesCount ?? 0);
    if (maxVenues < 99999 && usedVenues >= maxVenues) {
      setLimitModalOpen(true);
      return;
    }
    setEditingVenue(null);
    setEditModalOpen(true);
  };

  useEffect(() => {
    filterVenues();
  }, [searchTerm, statusFilter, venues]);

  const formatLocalDate = (d) => {
    const dateObj = new Date(d);
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const day = String(dateObj.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const fetchVenues = async () => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/venues`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      
      if (data.success) {
        setVenues(data.venues);
        setFilteredVenues(data.venues);
      }
    } catch (error) {
      console.error('Error fetching venues:', error);
    } finally {
      setLoading(false);
    }
  };

  const filterVenues = () => {
    let result = [...venues];

    if (searchTerm) {
      result = result.filter(v =>
        v.businessName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        v.sku?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        v.location?.city?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    if (statusFilter !== 'all') {
      result = result.filter(v => v.status === statusFilter);
    }

    if (stateFilter !== 'all') {
      result = result.filter(v => (v.location?.state || '').toLowerCase().includes(stateFilter.toLowerCase()));
    }

    if (cityFilter !== 'all') {
      result = result.filter(v => (v.location?.city || '').toLowerCase().includes(cityFilter.toLowerCase()));
    }

    if (venueTypeFilter !== 'all') {
      result = result.filter(v => matchesVenueTypeFilter(v, venueTypeFilter));
    }

    if (verifiedFilter === 'verified') {
      result = result.filter(v => isVenueVerified(v));
    } else if (verifiedFilter === 'info') {
      result = result.filter(v => !isVenueVerified(v));
    }

    if (startDate || endDate) {
      result = result.filter(v => matchesDateRange(v.createdAt, startDate, endDate));
    }

    setFilteredVenues(result);
  };

  useEffect(() => {
    filterVenues();
  }, [searchTerm, statusFilter, stateFilter, cityFilter, venueTypeFilter, verifiedFilter, startDate, endDate, venues]);

  const handleDeleteVenue = async (venue) => {
    if (!confirm(`Are you sure you want to delete "${venue.businessName}"? This action cannot be undone.`)) {
      return;
    }
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/venues/${venue._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Venue deleted successfully');
        fetchVenues();
        fetchSubStatus();
      } else {
        toast.error(data.message || 'Failed to delete venue');
      }
    } catch {
      toast.error('Error deleting venue');
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `owner-venues-${new Date().toISOString().split('T')[0]}.csv`,
      ['Sr. No.', 'SKU', 'Business Name', 'Venue Type', 'City', 'Status', 'Total Bookings', 'Total Earnings (INR)', 'Created At'],
      filteredVenues.map((v, idx) => [
        idx + 1,
        v.sku || v._id,
        v.businessName,
        Array.isArray(v.venueType) ? v.venueType.join('; ') : v.venueType || '',
        v.location?.city || '',
        v.status || '',
        v.totalBookings || 0,
        v.totalEarnings || 0,
        v.createdAt ? new Date(v.createdAt).toLocaleDateString('en-IN') : ''
      ])
    );
    toast.success('Venues exported to CSV');
  };


  const handleResubmit = async (venueId) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/venues/${venueId}/resubmit`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Venue re-submitted for admin review!');
        fetchVenues();
      } else {
        toast.error(data.message || 'Failed to re-submit');
      }
    } catch {
      toast.error('Something went wrong');
    }
  };

  const openModal = (venue) => {
    setSelectedVenue(venue);
    setModalOpen(true);
  };

  const closeModal = () => {
    setSelectedVenue(null);
    setModalOpen(false);
  };

  const handleToggleActive = async (venue) => {
    setTogglingVenueId(venue._id);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/venues/${venue._id}/toggle-active`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentIsActive: venue.isActive !== false })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message);
        fetchVenues();
      } else {
        toast.error(data.message);
      }
    } catch (e) {
      toast.error('Something went wrong');
    } finally {
      setTogglingVenueId(null);
    }
  };

  const handleAddBlockedDate = async () => {
    if (!blockDates.length) return toast.error('Please select at least one date');
    setBlockLoading(true);
    try {
      let lastBlockedDates = blockModal.blockedDates || [];
      let successCount = 0;
      for (const date of blockDates) {
        const dateStr = formatLocalDate(date);
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/venues/${blockModal._id}/blocked-dates`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: dateStr, reason: blockReason || 'Blocked by owner' })
        });
        const data = await res.json();
        if (data.success) {
          lastBlockedDates = data.blockedDates;
          successCount++;
        } else {
          toast.error(data.message || 'Failed to block date');
        }
      }
      if (successCount > 0) {
        toast.success(`${successCount} date(s) blocked successfully`);
        setBlockDates([]);
        setBlockReason('');
        fetchVenues();
        setBlockModal(prev => (prev ? { ...prev, blockedDates: lastBlockedDates } : null));
      }
    } catch (e) {
      toast.error('Something went wrong');
    } finally {
      setBlockLoading(false);
    }
  };

  const handleRemoveBlockedDate = async (venueId, dateId) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/venues/${venueId}/blocked-dates/${dateId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Date unblocked');
        fetchVenues();
        setBlockModal(prev => (prev ? { ...prev, blockedDates: data.blockedDates } : null));
      } else {
        toast.error(data.message || 'Failed to unblock date');
      }
    } catch (e) {
      toast.error('Something went wrong');
    }
  };

  const openBlockDatesModal = async (venue) => {
    setBlockModal(venue);
    setBlockDates([]);
    setBlockReason('');
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/bookings/booked-dates/${venue.sku}`);
      const data = await res.json();
      if (data.success) setVenueBookedDates(data.dates.map(d => new Date(d)));
    } catch (e) {
      setVenueBookedDates([]);
    }
  };

  const getStatusBadge = (status) => {
    const badges = {
      approved:     { bg: 'bg-green-100',  text: 'text-green-700',  icon: CheckCircle2, label: 'Approved' },
      pending:      { bg: 'bg-yellow-100', text: 'text-yellow-700', icon: Clock,        label: 'Pending Review' },
      rejected:     { bg: 'bg-red-100',    text: 'text-red-700',    icon: XCircle,      label: 'Rejected' },
      resubmitted:  { bg: 'bg-blue-100',   text: 'text-blue-700',   icon: Clock,        label: 'Resubmitted' },
      suspended:    { bg: 'bg-gray-100',   text: 'text-gray-700',   icon: AlertCircle,  label: 'Suspended' }
    };
    const badge = badges[status] || badges.pending;
    const Icon = badge.icon;
    
    return (
      <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium ${badge.bg} ${badge.text}`}>
        <Icon className="w-4 h-4" />
        {badge.label}
      </span>
    );
  };

  const stats = {
    total:       venues.length,
    approved:    venues.filter(v => v.status === 'approved').length,
    pending:     venues.filter(v => v.status === 'pending').length,
    rejected:    venues.filter(v => v.status === 'rejected').length,
    resubmitted: venues.filter(v => v.status === 'resubmitted').length,
  };

  if (loading) {
    return (
      <OwnerLayout title="My Venues" subtitle="Loading...">
        <div className="flex items-center justify-center py-12">
          <div className="text-center">
            <div className="w-16 h-16 border-4 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-gray-600">Loading venues...</p>
          </div>
        </div>
      </OwnerLayout>
    );
  }

  return (
    <OwnerLayout title="My Venues" subtitle={`${filteredVenues.length} venue(s) found`}>
      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <button
          onClick={() => setStatusFilter('all')}
          className={`p-4 rounded-xl border-2 transition-all ${
            statusFilter === 'all' 
              ? 'border-primary-500 bg-primary-50' 
              : 'border-gray-200 bg-white hover:border-gray-300'
          }`}
        >
          <p className="text-2xl font-bold text-dark-800">{stats.total}</p>
          <p className="text-sm text-gray-600">All Venues</p>
        </button>
        <button
          onClick={() => setStatusFilter('approved')}
          className={`p-4 rounded-xl border-2 transition-all ${
            statusFilter === 'approved' 
              ? 'border-green-500 bg-green-50' 
              : 'border-gray-200 bg-white hover:border-gray-300'
          }`}
        >
          <p className="text-2xl font-bold text-green-700">{stats.approved}</p>
          <p className="text-sm text-gray-600">Approved</p>
        </button>
        <button
          onClick={() => setStatusFilter('pending')}
          className={`p-4 rounded-xl border-2 transition-all ${
            statusFilter === 'pending' 
              ? 'border-yellow-500 bg-yellow-50' 
              : 'border-gray-200 bg-white hover:border-gray-300'
          }`}
        >
          <p className="text-2xl font-bold text-yellow-700">{stats.pending}</p>
          <p className="text-sm text-gray-600">Pending</p>
        </button>
        <button
          onClick={() => setStatusFilter('rejected')}
          className={`p-4 rounded-xl border-2 transition-all ${
            statusFilter === 'rejected' 
              ? 'border-red-500 bg-red-50' 
              : 'border-gray-200 bg-white hover:border-gray-300'
          }`}
        >
          <p className="text-2xl font-bold text-red-700">{stats.rejected}</p>
          <p className="text-sm text-gray-600">Rejected</p>
        </button>
      </div>

      {/* Search, Date & Export Bar */}
      <ListFilterBar
        search={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search by venue name, SKU, or city..."
        filters={[
          {
            key: 'status',
            label: 'Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'All Statuses' },
              { value: 'approved', label: 'Approved' },
              { value: 'pending', label: 'Pending' },
              { value: 'resubmitted', label: 'Resubmitted' },
              { value: 'rejected', label: 'Rejected' }
            ]
          },
          {
            key: 'venueType',
            label: 'Venue Type',
            value: venueTypeFilter,
            onChange: setVenueTypeFilter,
            options: [
              { value: 'all', label: 'All Venue Types' },
              ...getMergedVenueTypeOptions(dynamicVenueTypes, venues).map(vt => ({ value: vt, label: vt }))
            ]
          },
          {
            key: 'state',
            label: 'State',
            value: stateFilter,
            onChange: (val) => { setStateFilter(val); setCityFilter('all'); },
            options: buildStateFilterOptions(venues.map(v => v.location?.state).filter(Boolean))
          },
          {
            key: 'city',
            label: 'City',
            value: cityFilter,
            onChange: setCityFilter,
            options: buildCityFilterOptions(stateFilter, venues.map(v => ({ state: v.location?.state, city: v.location?.city })).filter(x => x.city))
          },
          {
            key: 'verified',
            label: 'Verification',
            value: verifiedFilter,
            onChange: setVerifiedFilter,
            options: [
              { value: 'all', label: 'All Verification' },
              { value: 'verified', label: 'Verified ✓' },
              { value: 'info', label: 'Info Only ℹ' }
            ]
          }
        ]}
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        onReset={() => {
          setSearchTerm('');
          setStatusFilter('all');
          setStateFilter('all');
          setCityFilter('all');
          setVenueTypeFilter('all');
          setVerifiedFilter('all');
          setStartDate('');
          setEndDate('');
        }}
        onExportCsv={handleExportCsv}
        totalCount={filteredVenues.length}
        className="mb-6"
      />

      {/* Add Venue Button */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleOpenAddVenue}
          className="btn-primary inline-flex items-center gap-2 cursor-pointer shadow-md"
        >
          <Plus className="w-5 h-5" />
          Add New Venue
        </button>
        {subStatus && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-semibold text-gray-700">
            <Sparkles className="w-3.5 h-3.5 text-primary-500" />
            Plan: <strong>{subStatus.planName || subStatus.subscription?.details?.name || 'Free Forever'}</strong>
            {' '}·{' '}
            <span>
              {Math.max(venues.length, subStatus.usage?.venuesCount ?? 0)} / {(subStatus.limits?.maxVenues ?? 1) >= 99999 ? 'Unlimited' : (subStatus.limits?.maxVenues ?? 1)} Venues
            </span>
          </span>
        )}
      </div>

      {/* Venues List */}
      {filteredVenues.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-soft border border-gray-100 p-12 text-center">
          <Building2 className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-xl font-semibold text-gray-700 mb-2">No venues found</h3>
          <p className="text-gray-500 mb-6">
            {statusFilter !== 'all' 
              ? `No ${statusFilter} venues at the moment` 
              : 'Start by adding your first venue'}
          </p>
          <button
            type="button"
            onClick={handleOpenAddVenue}
            className="btn-primary inline-flex items-center gap-2 cursor-pointer shadow-md"
          >
            <Plus className="w-5 h-5" />
            Add Your First Venue
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredVenues.map((venue) => {
            const profileScore = calculateProfileCompletion(venue);
            const verified = isVenueVerified(venue);

            return (
            <div key={venue._id} className="bg-white rounded-xl shadow-soft border border-gray-100 overflow-hidden hover:shadow-md transition-shadow">
              {/* Venue Image + Edit/Delete Action Bar */}
              <div className="relative h-48 bg-gray-200 group">
                {venue.images?.[0]?.url ? (
                  <img
                    src={venue.images[0].url}
                    alt={venue.businessName}
                    onClick={() =>
                      setLightboxState({
                        open: true,
                        images: (venue.images || []).map((img, i) => ({ url: img.url, caption: `${venue.businessName} (${i + 1})` })),
                        index: 0,
                        title: venue.businessName
                      })
                    }
                    className={`w-full h-full object-cover cursor-pointer transition-transform duration-300 group-hover:scale-105 ${venue.isActive === false ? 'opacity-50 grayscale' : ''}`}
                    title="Click to preview images"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Building2 className="w-16 h-16 text-gray-400" />
                  </div>
                )}
                {/* Quick Edit & Delete buttons with icon + text right on first image */}
                <div className="absolute bottom-3 right-3 z-10 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingVenue(venue);
                      setEditModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 hover:bg-primary-600 text-gray-800 hover:text-white text-xs font-bold shadow-md transition-colors cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteVenue(venue)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 hover:bg-red-600 text-red-600 hover:text-white text-xs font-bold shadow-md transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
                {/* Top-Left: Verified / Info Badge */}
                <div className="absolute top-3 left-3 flex items-center gap-1.5 z-10">
                  {verified ? (
                    <span className="bg-emerald-600/95 text-white px-2.5 py-1 rounded-full flex items-center gap-1 shadow-md text-xs font-bold backdrop-blur-xs">
                      <ShieldCheck className="w-3.5 h-3.5" /> Verified
                    </span>
                  ) : (
                    <span className="bg-blue-600/95 text-white px-2.5 py-1 rounded-full flex items-center gap-1 shadow-md text-xs font-bold backdrop-blur-xs">
                      <Info className="w-3.5 h-3.5" /> Info
                    </span>
                  )}
                </div>

                <div className="absolute top-3 right-3">
                  {getStatusBadge(venue.status)}
                </div>
                {venue.isActive === false && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="bg-black/70 text-white text-xs font-bold px-3 py-1.5 rounded-full flex items-center gap-1">
                      <PowerOff className="w-3.5 h-3.5" /> INACTIVE
                    </span>
                  </div>
                )}
              </div>

              {/* Venue Details */}
              <div className="p-4">
                <h3 className="text-lg font-bold text-dark-800 mb-2 line-clamp-1">
                  {venue.businessName}
                </h3>
                <p className="text-sm text-gray-600 mb-3 flex items-center gap-1">
                  <MapPin className="w-4 h-4" />
                  {venue.location?.city}, {venue.location?.area}
                </p>

                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100">
                    {venue.foodType || 'Veg'}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                    verified ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-blue-50 text-blue-700 border border-blue-200'
                  }`}>
                    {verified ? <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> : <Info className="w-3.5 h-3.5 text-blue-600" />}
                    <span>{verified ? 'Verified' : 'Info Mode'}</span>
                  </span>
                </div>

                {/* Profile Score Progress Bar */}
                <div className="mb-3.5 p-2.5 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      Profile Score:
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className={`font-bold text-xs ${
                        profileScore >= 70 ? 'text-emerald-600' : profileScore >= 40 ? 'text-amber-600' : 'text-rose-600'
                      }`}>
                        {profileScore}%
                      </span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                        verified ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                      }`}>
                        {verified ? '✓ Verified' : 'Incomplete'}
                      </span>
                    </div>
                  </div>
                  <div className="w-full bg-gray-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        profileScore >= 70 ? 'bg-emerald-500' : profileScore >= 40 ? 'bg-amber-500' : 'bg-rose-500'
                      }`}
                      style={{ width: `${Math.max(5, profileScore)}%` }}
                    />
                  </div>
                  {profileScore < 70 && (
                    <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5 leading-tight">
                      Reach 70%+ profile completion to earn the trusted Verified badge.
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-4 text-sm text-gray-600 mb-4">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-4 h-4" />
                    {venue.totalBookings || 0} bookings
                  </span>
                  <span className="flex items-center gap-1">
                    <IndianRupee className="w-4 h-4" />
                    ₹{venue.totalEarnings?.toLocaleString() || 0}
                  </span>
                </div>

                {/* Actions: View, Edit, Delete */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => openModal(venue)}
                    className="w-full h-10 px-2.5 bg-blue-50 hover:bg-blue-100 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900/60 rounded-xl font-semibold transition-colors flex items-center justify-center gap-1.5 text-xs sm:text-sm border border-blue-100 shadow-sm cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span>View</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingVenue(venue);
                      setEditModalOpen(true);
                    }}
                    className="w-full h-10 px-2.5 bg-primary-50 hover:bg-primary-100 text-primary-700 dark:bg-primary-950/40 dark:text-primary-300 dark:border-primary-800 rounded-xl font-bold transition-colors flex items-center justify-center gap-1.5 text-xs sm:text-sm border border-primary-200 shadow-xs cursor-pointer"
                  >
                    <Edit className="w-4 h-4" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteVenue(venue)}
                    className="w-full h-10 px-2.5 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800 rounded-xl font-bold transition-colors flex items-center justify-center gap-1.5 text-xs sm:text-sm border border-red-200 shadow-xs cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete</span>
                  </button>
                </div>

                {(() => {
                  const venueSub = subStatus?.entities?.find((e) => String(e._id) === String(venue._id))?.subscription;
                  const effectiveSub = venueSub && venueSub._id ? venueSub : subStatus?.subscription;
                  const canCert = effectiveSub && effectiveSub._id && !['starter', 'free'].includes(effectiveSub.plan);
                  if (!canCert) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => downloadPartnerCertificate(effectiveSub, user, [venue], venue)}
                      className="mt-2 w-full h-9 px-3 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl font-bold transition-colors flex items-center justify-center gap-1.5 text-xs shadow-xs cursor-pointer"
                      title={`Download Trusted Partner Certificate for ${venue.businessName}`}
                    >
                      <Award className="w-4 h-4 text-amber-600" />
                      <span>Download Venue Certificate (A4)</span>
                    </button>
                  );
                })()}

                {/* Rejected venue — show reason + edit + resubmit */}
                {venue.status === 'rejected' && (
                  <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-xl space-y-2">
                    <p className="text-xs font-bold text-red-700 flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" /> Rejected by Admin
                    </p>
                    {venue.rejectionReason && (
                      <p className="text-xs text-red-600 bg-white border border-red-200 rounded-lg px-2 py-1.5">
                        <strong>Reason:</strong> {venue.rejectionReason}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVenue(venue);
                          setEditModalOpen(true);
                        }}
                        className="flex-1 px-3 py-2 bg-white border border-red-300 hover:bg-red-50 text-red-700 rounded-lg text-xs font-bold transition-colors text-center flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Edit className="w-3.5 h-3.5" /> Edit & Fix
                      </button>
                      <button onClick={() => handleResubmit(venue._id)}
                        className="flex-1 px-3 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer">
                        ↩ Resubmit
                      </button>
                    </div>
                  </div>
                )}

                {/* Resubmitted — waiting for review */}
                {venue.status === 'resubmitted' && (
                  <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-xl">
                    <p className="text-xs text-blue-700 font-semibold flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Resubmitted — Awaiting admin review
                    </p>
                    {venue.rejectionReason && (
                      <p className="text-xs text-blue-600 mt-1">
                        <strong>Previous rejection:</strong> {venue.rejectionReason}
                      </p>
                    )}
                  </div>
                )}

                {/* Rejection history — shown for any venue that has history */}
                {venue.rejectionHistory?.length > 0 && (
                  <div className="mt-2">
                    <button
                      onClick={() => setExpandedHistory(p => ({ ...p, [venue._id]: !p[venue._id] }))}
                      className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 font-medium w-full"
                    >
                      <History className="w-3.5 h-3.5" />
                      {venue.rejectionHistory.length} rejection{venue.rejectionHistory.length > 1 ? 's' : ''} in history
                      {expandedHistory[venue._id] ? <ChevronUp className="w-3.5 h-3.5 ml-auto" /> : <ChevronDown className="w-3.5 h-3.5 ml-auto" />}
                    </button>
                    {expandedHistory[venue._id] && (
                      <div className="mt-2 space-y-1.5">
                        {[...venue.rejectionHistory].reverse().map((h, i) => (
                          <div key={i} className="flex items-start gap-2 bg-red-50 border border-red-100 rounded-lg px-2.5 py-2">
                            <XCircle className="w-3.5 h-3.5 text-red-400 flex-shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs text-red-700">{h.reason}</p>
                              <p className="text-[10px] text-gray-400 mt-0.5">
                                {new Date(h.rejectedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Approved venue extra controls */}
                {venue.status === 'approved' && (
                  <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2.5 border-t border-gray-100">
                    {/* Temporarily Disable / Enable Venue button */}
                    <button
                      onClick={() => handleToggleActive(venue)}
                      disabled={togglingVenueId === venue._id}
                      className={`w-full h-10 px-2 rounded-xl font-semibold transition-all text-xs flex items-center justify-center gap-1.5 shadow-sm border ${
                        venue.isActive !== false
                          ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                      } ${togglingVenueId === venue._id ? 'opacity-60 cursor-not-allowed' : ''}`}
                      title={venue.isActive !== false ? 'Temporarily hide venue from listings' : 'Activate and show venue in listings'}
                    >
                      {togglingVenueId === venue._id ? (
                        <span className="inline-block w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      ) : venue.isActive !== false ? (
                        <PowerOff className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                      ) : (
                        <Power className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                      )}
                      <span className="whitespace-nowrap truncate">{venue.isActive !== false ? 'Temporarily Disable' : 'Enable Venue'}</span>
                    </button>

                    {/* Block Dates button */}
                    <button
                      onClick={() => openBlockDatesModal(venue)}
                      className="w-full h-10 px-2 rounded-xl font-semibold transition-all text-xs flex items-center justify-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 shadow-sm"
                      title="Block specific dates for this venue"
                    >
                      <CalendarX className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
                      <span className="whitespace-nowrap">Block Dates</span>
                      {venue.blockedDates?.length > 0 && (
                        <span className="bg-blue-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center leading-none">
                          {venue.blockedDates.length}
                        </span>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
          })}
        </div>
      )}

      {/* Venue Details Modal */}
      {modalOpen && selectedVenue && (
        <VenueDetailsModal
          venue={selectedVenue}
          viewerRole="owner"
          onClose={closeModal}
          showActions={false}
          editLabel="Edit Venue"
          onQuickEdit={(v) => {
            closeModal();
            setEditingVenue(v);
            setEditModalOpen(true);
          }}
        />
      )}

      {/* Block Dates Modal */}
      {blockModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4" onClick={() => setBlockModal(null)}>
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 flex-shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
                  <CalendarX className="w-5 h-5 text-blue-600" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-gray-900 leading-tight">Block Specific Dates</h2>
                  <p className="text-xs text-gray-500 truncate max-w-[240px]">{blockModal.businessName}</p>
                </div>
              </div>
              <button onClick={() => setBlockModal(null)} className="p-2 hover:bg-gray-100 rounded-xl transition-colors">
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 px-6 py-5 space-y-4">
              {/* Block Dates Form Box */}
              <div className="rounded-2xl border-2 border-blue-100 bg-blue-50/70 p-4">
                <div className="flex items-start gap-3 mb-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Calendar className="w-4 h-4 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-blue-950">Select Dates to Block</p>
                    <p className="text-xs text-blue-700 mt-0.5">Pick dates when your venue is unavailable for customer bookings.</p>
                  </div>
                </div>

                <DatePicker
                  selected={null}
                  onChange={(date) => {
                    if (!date) return;
                    setBlockDates(prev => {
                      const exists = prev.some(d => d.toDateString() === date.toDateString());
                      return exists ? prev.filter(d => d.toDateString() !== date.toDateString()) : [...prev, date];
                    });
                  }}
                  highlightDates={blockDates}
                  minDate={new Date()}
                  filterDate={(date) => {
                    const isBooked = venueBookedDates.some(bd =>
                      bd.getFullYear() === date.getFullYear() &&
                      bd.getMonth() === date.getMonth() &&
                      bd.getDate() === date.getDate()
                    );
                    return !isBooked;
                  }}
                  dateFormat="dd/MM/yyyy"
                  placeholderText="Click to pick dates..."
                  className="w-full px-3 py-2.5 border border-blue-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-400 bg-white text-gray-800 placeholder-gray-400"
                  inline={false}
                />

                {blockDates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {blockDates.map((d, i) => (
                      <span key={i} className="flex items-center gap-1 bg-blue-600 text-white text-xs font-semibold px-2.5 py-1 rounded-full shadow-sm">
                        {d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        <button onClick={() => setBlockDates(prev => prev.filter((_, idx) => idx !== i))} className="hover:opacity-70 ml-0.5">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <input
                  type="text"
                  value={blockReason}
                  onChange={e => setBlockReason(e.target.value)}
                  placeholder="Reason (optional) — e.g. Maintenance, Private booking"
                  className="w-full mt-3 px-3 py-2.5 border border-blue-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-400 bg-white text-gray-800 placeholder-gray-400"
                />

                <button
                  onClick={handleAddBlockedDate}
                  disabled={blockLoading || !blockDates.length}
                  className="w-full mt-3 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold text-sm transition-colors shadow-sm"
                >
                  {blockLoading ? 'Blocking...' : `Block ${blockDates.length > 0 ? blockDates.length + ' Date(s)' : 'Selected Dates'}`}
                </button>
              </div>

              {/* Existing blocked dates */}
              {blockModal.blockedDates?.length > 0 ? (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-bold text-gray-600 uppercase tracking-wider">
                      Currently Blocked ({blockModal.blockedDates.length})
                    </p>
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {blockModal.blockedDates.map((b) => {
                      const d = new Date(b.date);
                      const dateLabel = isNaN(d.getTime())
                        ? b.date
                        : d.toLocaleDateString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric'
                          });
                      return (
                        <div key={b._id} className="flex items-center justify-between bg-white border border-red-100 rounded-xl px-4 py-2.5 shadow-sm hover:border-red-200 transition-colors">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center flex-shrink-0">
                              <CalendarX className="w-4 h-4 text-red-500" />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-gray-800">{dateLabel}</p>
                              {b.reason && <p className="text-xs text-gray-500">{b.reason}</p>}
                            </div>
                          </div>
                          <button
                            onClick={() => handleRemoveBlockedDate(blockModal._id, b._id)}
                            className="p-1.5 hover:bg-red-50 rounded-lg text-red-400 hover:text-red-600 transition-colors"
                            title="Unblock date"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="text-center py-4 text-xs text-gray-400">
                  No dates are currently blocked for this venue.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Owner 10-Tab Venue Edit / Register Modal */}
      {editModalOpen && (
        <OwnerVenueEditModal
          isOpen={editModalOpen}
          venue={editingVenue}
          onClose={() => {
            setEditModalOpen(false);
            setEditingVenue(null);
          }}
          onSaveSuccess={() => {
            fetchVenues();
            fetchSubStatus();
          }}
        />
      )}

      <VenueLimitUpgradeModal
        isOpen={limitModalOpen}
        onClose={() => setLimitModalOpen(false)}
        initialSubStatus={subStatus}
        onUpgraded={async () => {
          await fetchSubStatus();
          setLimitModalOpen(false);
          setEditingVenue(null);
          setEditModalOpen(true);
        }}
      />

      <ImageLightboxModal
        isOpen={lightboxState.open}
        images={lightboxState.images}
        initialIndex={lightboxState.index}
        title={lightboxState.title}
        onClose={() => setLightboxState({ open: false, images: [], index: 0, title: '' })}
      />
    </OwnerLayout>
  );
}

