'use client';

import { useState, useEffect, useRef } from 'react';
import VenueReviews from '@/components/venue/VenueReviews';
import {
  X, Building2, MapPin, IndianRupee, Calendar, Clock, Users, FileText,
  Image as ImageIcon, Utensils, CheckCircle, XCircle, Ban, Loader2,
  Phone, Mail, User, CreditCard, FileCheck, Download, Edit3, Navigation,
  Bus, Train, ShieldCheck, Check, Sparkles, Shield, Wifi, Coffee,
  ChevronDown, AlertTriangle, AlertCircle, PlayCircle, PauseCircle, ShieldAlert,
  RefreshCw, Car, Bike, Globe, ExternalLink, UtensilsCrossed, Layers, Share2,
  Camera, UserCheck, Star, MessageSquare
} from 'lucide-react';
import { normalizeCustomGST, normalizeCustomPlatformFee } from '@/lib/venuePricing';
import { downloadVenuePDF } from '@/utils/generateVenuePDF';

const DEFAULT_CUSTOM_PLATFORM_FEE = { enabled: false, feeType: 'fixed', feeValue: 0, platformCGSTRate: 9, platformSGSTRate: 9 };
const DEFAULT_CUSTOM_GST = { enabled: false, rate: 18, cgstRate: 9, sgstRate: 9, hsnCode: '9973' };

const REJECTION_REASONS = [
  'Incomplete or inaccurate venue information',
  'Poor quality images or missing required photos',
  'Pricing does not match platform or market standards',
  'Location or address details are invalid/unclear',
  'Amenities or capacity information is misleading',
  'Duplicate listing detected on platform',
  'Missing owner identification or property documents',
  'other'
];

const SUSPENSION_REASONS = [
  'Venue temporarily closed / Under renovation',
  'Owner requested temporary listing pause',
  'Quality or customer safety compliance issues reported',
  'Repeated booking rejections or communication failure',
  'Pricing dispute or unauthorized rate change',
  'Account verification / KYC compliance audit pending',
  'other'
];

const STOP_BOOKING_REASONS = [
  'Temporary maintenance / Renovation work in progress',
  'Venue owner requested pause on new online bookings',
  'High offline booking demand / Dates fully blocked',
  'Administrative review or safety verification hold',
  'Payment settlement or bank documentation pending',
  'other'
];

export default function VenueDetailsModal({ 
  venue, 
  onClose, 
  onStatusUpdate, 
  onToggleBooking,
  showActions = false,
  viewerRole = null,
  platformSettings = null, 
  customSettings = null, 
  onUpdateSettings = null,
  onQuickEdit = null,
  editLabel = 'Quick Edit',
  onVenueUpdated = null
}) {
  const effectiveRole = viewerRole || (showActions ? 'admin' : 'owner');
  const isAdminViewer = effectiveRole === 'admin';
  const isAmbassadorViewer = effectiveRole === 'ambassador';
  const canViewSensitiveDocs = !isAmbassadorViewer;
  const [currentVenue, setCurrentVenue] = useState(venue);
  const [activeTab, setActiveTab] = useState('basic');
  const [actionLoading, setActionLoading] = useState(null);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  
  // Status changer and stop booking states
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [statusModal, setStatusModal] = useState({ open: false, targetStatus: '', reason: '', customReason: '' });
  const [stopBookingModal, setStopBookingModal] = useState({ open: false, reason: '', customReason: '' });
  const [submittingAction, setSubmittingAction] = useState(false);
  const statusMenuRef = useRef(null);

  useEffect(() => {
    setCurrentVenue(venue);
  }, [venue]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (statusMenuRef.current && !statusMenuRef.current.contains(e.target)) {
        setStatusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const [localCustomSettings, setLocalCustomSettings] = useState(customSettings || {
    customPlatformFee: DEFAULT_CUSTOM_PLATFORM_FEE,
    customGST: DEFAULT_CUSTOM_GST
  });
  const normalizedVenuePlatformFee = normalizeCustomPlatformFee(currentVenue.customPlatformFee, platformSettings || {});
  const normalizedVenueGST = normalizeCustomGST(currentVenue.customGST || DEFAULT_CUSTOM_GST, platformSettings || {});
  const localCustomGST = normalizeCustomGST(localCustomSettings.customGST || DEFAULT_CUSTOM_GST, platformSettings || {});
  const localCustomPlatformFee = normalizeCustomPlatformFee(localCustomSettings.customPlatformFee || DEFAULT_CUSTOM_PLATFORM_FEE, platformSettings || {});
  const effectiveVenueGST = localCustomGST.enabled
    ? localCustomGST
    : normalizeCustomGST({ enabled: true, cgstRate: platformSettings?.venueCGST, sgstRate: platformSettings?.venueSGST, hsnCode: platformSettings?.venueHSN }, platformSettings || {});
  const effectivePlatformFee = localCustomPlatformFee.enabled
    ? localCustomPlatformFee
    : normalizeCustomPlatformFee({
        enabled: true,
        feeType: platformSettings?.platformFeeType || 'percentage',
        feeValue: platformSettings?.platformFeeValue ?? platformSettings?.platformFeePercentage,
        platformCGSTRate: platformSettings?.platformCGST,
        platformSGSTRate: platformSettings?.platformSGST
      }, platformSettings || {});
  const effectivePlatformFeeLabel = effectivePlatformFee.feeType === 'fixed'
    ? `Rs.${effectivePlatformFee.feeValue}`
    : `${effectivePlatformFee.feeValue}%`;

  const tabs = [
    { id: 'basic', label: '1. Basic Info', icon: Building2 },
    { id: 'location', label: '2. Address Location', icon: MapPin },
    { id: 'amenities', label: '3. Amenities', icon: Sparkles },
    { id: 'catering', label: '4. Catering Facility', icon: UtensilsCrossed },
    { id: 'facilities', label: '5. Additional Facilities', icon: Layers },
    { id: 'pricing', label: '6. Pricing & Taxes', icon: IndianRupee },
    { id: 'photos', label: '7. Photos', icon: Camera },
    { id: 'social', label: '8. Social Pages', icon: Share2 },
    ...(canViewSensitiveDocs ? [{ id: 'documents', label: '9. Documents & Proofs', icon: FileCheck }] : []),
    { id: 'rules', label: canViewSensitiveDocs ? '10. Rules & Terms' : '9. Rules & Terms', icon: ShieldCheck },
    { id: 'reviews', label: 'Reviews', icon: Star },
  ];

  if (showActions && isAdminViewer && (currentVenue.status === 'approved' || currentVenue.status === 'suspended')) {
    tabs.push({ id: 'settings', label: 'Custom Settings', icon: CreditCard });
  }

  // Handle status change selection
  const handleSelectStatus = (targetStatus) => {
    setStatusMenuOpen(false);
    if (targetStatus === 'rejected' || targetStatus === 'suspended') {
      setStatusModal({ open: true, targetStatus, reason: '', customReason: '' });
    } else {
      executeStatusChange(targetStatus, '');
    }
  };

  const executeStatusChange = async (targetStatus, reason = '') => {
    if (submittingAction) return;
    setSubmittingAction(true);
    try {
      if (onStatusUpdate) {
        const result = await onStatusUpdate(currentVenue._id, targetStatus, reason);
        if (result && result.venue) {
          setCurrentVenue(prev => ({ ...prev, ...result.venue }));
          if (onVenueUpdated) onVenueUpdated(result.venue);
        } else {
          setCurrentVenue(prev => ({
            ...prev,
            status: targetStatus,
            rejectionReason: targetStatus === 'rejected' ? reason : (targetStatus === 'approved' ? '' : prev.rejectionReason),
            suspensionReason: targetStatus === 'suspended' ? reason : (targetStatus === 'approved' ? '' : prev.suspensionReason)
          }));
        }
      }
      setStatusModal({ open: false, targetStatus: '', reason: '', customReason: '' });
    } catch (err) {
      console.error('Status update error:', err);
    } finally {
      setSubmittingAction(false);
    }
  };

  // Handle Stop Booking / Allow Booking toggle
  const executeToggleBooking = async (isBookingStopped, reason = '') => {
    if (submittingAction) return;
    setSubmittingAction(true);
    try {
      if (onToggleBooking) {
        const result = await onToggleBooking(currentVenue._id, isBookingStopped, reason);
        if (result && result.venue) {
          setCurrentVenue(prev => ({ ...prev, ...result.venue }));
          if (onVenueUpdated) onVenueUpdated(result.venue);
        } else {
          setCurrentVenue(prev => ({
            ...prev,
            isBookingStopped,
            stopBookingReason: isBookingStopped ? reason : '',
            stoppedBookingAt: isBookingStopped ? new Date() : null
          }));
        }
      }
      setStopBookingModal({ open: false, reason: '', customReason: '' });
    } catch (err) {
      console.error('Toggle booking error:', err);
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleUpdateSettings = async () => {
    if (onUpdateSettings) {
      setSettingsLoading(true);
      try {
        await onUpdateSettings({
          ...localCustomSettings,
          customPlatformFee: normalizeCustomPlatformFee(localCustomSettings.customPlatformFee, platformSettings || {}),
          customGST: normalizeCustomGST(localCustomSettings.customGST, platformSettings || {})
        });
      } catch (err) {
        console.error('Update settings error:', err);
      } finally {
        setSettingsLoading(false);
      }
    }
  };

  // Normalize amenities whether strings or objects (only enabled / available)
  const basicAmenitiesList = (currentVenue.amenities?.basic || []).map(a => 
    typeof a === 'string' ? { name: a, available: true, type: 'Included' } : a
  ).filter(a => a && a.available !== false && a.name);

  // Catering data (prefer cateringFacility, fallback gracefully to legacy amenities)
  const cf = currentVenue.cateringFacility || {};
  const cateringBeverages = (cf.beverages?.length ? cf.beverages : currentVenue.amenities?.beverages || [])
    .filter(b => b && Boolean(b.available));
  const cateringBreakfast = (cf.breakfast?.length ? cf.breakfast : currentVenue.amenities?.refreshmentFood || [])
    .filter(f => f && Boolean(f.available));
  const cateringLunchDinner = (cf.lunchDinner?.length ? cf.lunchDinner : currentVenue.amenities?.lunchThalis || [])
    .filter(t => t && Boolean(t.available));
  const inHouseCateringActive = Boolean(
    cf.available || cateringBeverages.length > 0 || cateringBreakfast.length > 0 || cateringLunchDinner.length > 0
  );
  const cateringKitchenAccess = cf.kitchenAccess?.available ? cf.kitchenAccess : currentVenue.amenities?.kitchenAccess;
  const cateringDiningArea = cf.diningArea?.available ? cf.diningArea : currentVenue.amenities?.diningArea;

  // Additional facilities (merge venue.additionalFacilities + legacy amenities.additional, deduplicated, enabled only)
  const additionalFacilitiesList = (() => {
    const map = new Map();
    (currentVenue.additionalFacilities || []).forEach(item => {
      if (item && Boolean(item.available) && item.name) {
        map.set(item.name.trim().toLowerCase(), item);
      }
    });
    (currentVenue.amenities?.additional || []).forEach(raw => {
      const item = typeof raw === 'string' ? { name: raw, available: true, type: 'Included' } : raw;
      if (item && item.available !== false && item.name) {
        const k = item.name.trim().toLowerCase();
        if (!map.has(k)) map.set(k, item);
      }
    });
    return Array.from(map.values());
  })();

  // Pricing normalization helper
  const normalizeModelKey = (val) => {
    const k = String(val || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (k === 'onlyrent') return 'onlyRent';
    if (k === 'rentwithamenities' || k === 'rentwithincludedamenities') return 'rentWithAmenities';
    if (k === 'perpax' || k === 'perpaxpackages') return 'perPax';
    if (k === 'custompricing' || k === 'custompricemodel' || k === 'custom') return 'customPricing';
    return val;
  };
  const vp = currentVenue.pricing || {};
  const selectedPricingModels = Array.from(new Set(
    (Array.isArray(vp.selectedPricingModels) ? vp.selectedPricingModels : []).map(normalizeModelKey).filter(Boolean)
  ));

  const onlineBookingSched = currentVenue.availability?.onlineBookingSchedule || currentVenue.pricing?.onlineBookingSchedule;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[92vh] overflow-hidden flex flex-col relative">
        
        {/* Modal Header */}
        <div className="bg-white border-b border-gray-200 px-5 py-3 flex items-center justify-between flex-shrink-0 flex-wrap gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-dark-800">{currentVenue.businessName}</h2>
              
              {/* Venue Lifecycle Status Badge */}
              <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold uppercase ${
                currentVenue.status === 'approved' ? 'bg-green-100 text-green-700' :
                currentVenue.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                currentVenue.status === 'rejected' ? 'bg-red-100 text-red-700' :
                currentVenue.status === 'resubmitted' ? 'bg-blue-100 text-blue-700' :
                'bg-amber-100 text-amber-700'
              }`}>
                {currentVenue.status}
              </span>

              {/* Booking Acceptance Status Badge (Separate!) */}
              {currentVenue.isBookingStopped ? (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-rose-100 text-rose-700 border border-rose-200 inline-flex items-center gap-1 shadow-xs">
                  <PauseCircle className="w-3 h-3 text-rose-600" /> Bookings Stopped
                </span>
              ) : (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1 shadow-xs">
                  <PlayCircle className="w-3 h-3 text-emerald-600" /> Bookings Allowed
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-0.5">SKU: {currentVenue.sku || 'N/A'}</p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Status Changer Dropdown */}
            {showActions && (
              <div className="relative" ref={statusMenuRef}>
                <button
                  type="button"
                  onClick={() => setStatusMenuOpen(!statusMenuOpen)}
                  disabled={submittingAction}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
                >
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  <span>Change Status</span>
                  <ChevronDown className="w-3 h-3 text-gray-300" />
                </button>

                {statusMenuOpen && (
                  <div className="absolute right-0 mt-1 w-48 bg-white rounded-xl shadow-xl border border-gray-200 py-1.5 z-50 text-xs">
                    <div className="px-3 py-1 text-[10px] font-bold text-gray-400 uppercase tracking-wider border-b border-gray-100">
                      Set Venue Status
                    </div>
                    {currentVenue.status !== 'approved' && (
                      <button
                        onClick={() => handleSelectStatus('approved')}
                        className="w-full text-left px-3 py-2 hover:bg-green-50 text-green-700 font-semibold flex items-center gap-2 transition-colors"
                      >
                        <CheckCircle className="w-3.5 h-3.5 text-green-600" /> Approve Venue
                      </button>
                    )}
                    {currentVenue.status !== 'suspended' && (
                      <button
                        onClick={() => handleSelectStatus('suspended')}
                        className="w-full text-left px-3 py-2 hover:bg-amber-50 text-amber-700 font-semibold flex items-center gap-2 transition-colors"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Suspend Venue (with reason)
                      </button>
                    )}
                    {currentVenue.status !== 'rejected' && (
                      <button
                        onClick={() => handleSelectStatus('rejected')}
                        className="w-full text-left px-3 py-2 hover:bg-red-50 text-red-700 font-semibold flex items-center gap-2 transition-colors"
                      >
                        <XCircle className="w-3.5 h-3.5 text-red-600" /> Reject Venue (with reason)
                      </button>
                    )}
                    {currentVenue.status !== 'pending' && (
                      <button
                        onClick={() => handleSelectStatus('pending')}
                        className="w-full text-left px-3 py-2 hover:bg-yellow-50 text-yellow-800 font-semibold flex items-center gap-2 transition-colors"
                      >
                        <Clock className="w-3.5 h-3.5 text-yellow-600" /> Set Pending
                      </button>
                    )}
                    {currentVenue.status !== 'resubmitted' && (
                      <button
                        onClick={() => handleSelectStatus('resubmitted')}
                        className="w-full text-left px-3 py-2 hover:bg-blue-50 text-blue-700 font-semibold flex items-center gap-2 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-blue-600" /> Mark Resubmitted
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Stop Booking / Allow Booking Toggle (Separate Control!) */}
            {showActions && (
              currentVenue.isBookingStopped ? (
                <button
                  type="button"
                  onClick={() => executeToggleBooking(false)}
                  disabled={submittingAction}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
                  title="Allow new online bookings for this venue"
                >
                  <PlayCircle className="w-3.5 h-3.5 text-white" />
                  <span>Allow Booking</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStopBookingModal({ open: true, reason: '', customReason: '' })}
                  disabled={submittingAction}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
                  title="Stop/pause all online bookings for this venue"
                >
                  <PauseCircle className="w-3.5 h-3.5 text-white" />
                  <span>Stop Booking</span>
                </button>
              )
            )}

            {!isAmbassadorViewer && (
              <button
                onClick={async () => {
                  setPdfLoading(true);
                  try {
                    await downloadVenuePDF(currentVenue, platformSettings);
                  } finally {
                    setPdfLoading(false);
                  }
                }}
                disabled={pdfLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
                title="Download Complete Venue PDF Dossier"
              >
                {pdfLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{pdfLoading ? 'Generating...' : 'Download PDF'}</span>
              </button>
            )}
            {onQuickEdit && (
              <button
                onClick={() => onQuickEdit(currentVenue)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
                title={editLabel}
              >
                <Edit3 className="w-3.5 h-3.5" />
                {editLabel}
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b border-gray-200 bg-gray-50 px-3 flex-shrink-0">
          <div className="flex flex-wrap gap-0.5">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-2 font-medium text-xs transition-all whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'border-b-2 border-primary-500 text-primary-600 bg-white -mb-px font-bold'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* Basic Info Tab */}
          {activeTab === 'basic' && (
            <div className="space-y-4">
              {/* Venue Owner & Primary Contact Card (Matching Edit Tab 1!) */}
              <div className="p-4 bg-gradient-to-br from-amber-50 to-orange-50/40 rounded-xl border border-amber-200/90 shadow-xs">
                <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-amber-500 text-white rounded-lg shadow-xs">
                      <User className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wider">
                        Venue Owner &amp; Primary Contact
                      </h4>
                      <p className="text-[11px] text-amber-800">
                        Owner identity, primary mobile, email &amp; booking coordination contact
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {currentVenue.listingSource && (
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                        Listing Source: {currentVenue.listingSource === 'ambassador' ? '👑 Ambassador' : currentVenue.listingSource === 'admin' ? '⚡ Admin' : '👤 Owner'}
                      </span>
                    )}
                    {currentVenue.venueId && (
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white text-slate-700 border border-amber-200">
                        {currentVenue.venueId}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-amber-100">
                    <span className="text-gray-500 block mb-0.5">Owner / Contact Name</span>
                    <p className="font-bold text-gray-900">{currentVenue.ownerInfo?.fullName || currentVenue.owner?.name || 'N/A'}</p>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-amber-100">
                    <span className="text-gray-500 block mb-0.5">Owner Mobile</span>
                    <p className="font-mono font-bold text-gray-900 flex items-center gap-1">
                      <Phone className="w-3 h-3 text-amber-600" />
                      {currentVenue.ownerInfo?.mobile || currentVenue.owner?.phone || 'N/A'}
                    </p>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-amber-100">
                    <span className="text-gray-500 block mb-0.5">Owner Login Email</span>
                    <p className="font-medium text-gray-900 truncate flex items-center gap-1" title={currentVenue.ownerInfo?.email || currentVenue.owner?.email || ''}>
                      <Mail className="w-3 h-3 text-amber-600 flex-shrink-0" />
                      {currentVenue.ownerInfo?.email || currentVenue.owner?.email || 'N/A'}
                    </p>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-amber-100">
                    <span className="text-gray-500 block mb-0.5">Alternate / Manager Phone</span>
                    <p className="font-mono font-semibold text-gray-900">
                      {currentVenue.ownerInfo?.alternatePhone || currentVenue.ownerInfo?.authorisedPerson?.alternatePhone || 'None'}
                    </p>
                  </div>
                </div>

                {/* Authorised Person & Ambassador Remark */}
                {(currentVenue.ownerInfo?.authorisedPerson?.fullName || currentVenue.ownerInfo?.authorisedPerson?.name || currentVenue.ambassadorRemark) && (
                  <div className="mt-3 pt-2.5 border-t border-amber-200/70 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {(currentVenue.ownerInfo?.authorisedPerson?.fullName || currentVenue.ownerInfo?.authorisedPerson?.name) && (
                      <div className="bg-white/80 p-2.5 rounded-lg border border-amber-100">
                        <span className="text-[10px] font-bold uppercase text-blue-800 block mb-0.5">Booking Authorised Person</span>
                        <p className="font-semibold text-gray-900">
                          {currentVenue.ownerInfo.authorisedPerson.fullName || currentVenue.ownerInfo.authorisedPerson.name}
                          {(currentVenue.ownerInfo.authorisedPerson.designation || currentVenue.ownerInfo.authorisedPerson.role)
                            ? ` (${currentVenue.ownerInfo.authorisedPerson.designation || currentVenue.ownerInfo.authorisedPerson.role})`
                            : ''}
                          {(currentVenue.ownerInfo.authorisedPerson.mobile || currentVenue.ownerInfo.authorisedPerson.phone)
                            ? ` • ${currentVenue.ownerInfo.authorisedPerson.mobile || currentVenue.ownerInfo.authorisedPerson.phone}`
                            : ''}
                        </p>
                      </div>
                    )}
                    {currentVenue.ambassadorRemark && (
                      <div className="bg-amber-100/70 p-2.5 rounded-lg border border-amber-300">
                        <span className="text-[10px] font-bold uppercase text-amber-900 flex items-center gap-1 mb-0.5">
                          <MessageSquare className="w-3 h-3" /> Ambassador Remark
                        </span>
                        <p className="font-medium text-amber-950">{currentVenue.ambassadorRemark}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Highlight Status & Booking Control Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                {/* 1. Venue Listing Lifecycle Status */}
                <div className="bg-white p-3 rounded-lg border border-gray-200 flex flex-col justify-between space-y-2 shadow-xs">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-primary-600" /> Listing Status
                      </span>
                      <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold uppercase ${
                        currentVenue.status === 'approved' ? 'bg-green-100 text-green-700' :
                        currentVenue.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                        currentVenue.status === 'rejected' ? 'bg-red-100 text-red-700' :
                        currentVenue.status === 'resubmitted' ? 'bg-blue-100 text-blue-700' :
                        'bg-amber-100 text-amber-700'
                      }`}>
                        {currentVenue.status}
                      </span>
                    </div>

                    {(currentVenue.status === 'rejected' || currentVenue.status === 'suspended' || currentVenue.status === 'resubmitted') && (currentVenue.rejectionReason || currentVenue.suspensionReason || currentVenue.statusReason) && (
                      <div className="mt-2 p-2 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                        <span className="font-bold">Status Reason:</span> {currentVenue.rejectionReason || currentVenue.suspensionReason || currentVenue.statusReason}
                      </div>
                    )}
                  </div>

                  {showActions && (
                    <div className="pt-1 border-t border-gray-100 flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-gray-400 font-bold uppercase">Quick Set:</span>
                      {currentVenue.status !== 'approved' && (
                        <button
                          onClick={() => handleSelectStatus('approved')}
                          className="px-2 py-0.5 bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 rounded text-[10px] font-bold"
                        >
                          Approve
                        </button>
                      )}
                      {currentVenue.status !== 'suspended' && (
                        <button
                          onClick={() => handleSelectStatus('suspended')}
                          className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded text-[10px] font-bold"
                        >
                          Suspend (Reason)
                        </button>
                      )}
                      {currentVenue.status !== 'rejected' && (
                        <button
                          onClick={() => handleSelectStatus('rejected')}
                          className="px-2 py-0.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded text-[10px] font-bold"
                        >
                          Reject (Reason)
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Venue Online Booking Acceptance Status (SEPARATE!) */}
                <div className="bg-white p-3 rounded-lg border border-gray-200 flex flex-col justify-between space-y-2 shadow-xs">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-primary-600" /> Booking Acceptance
                      </span>
                      {currentVenue.isBookingStopped ? (
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-rose-100 text-rose-700 border border-rose-200 inline-flex items-center gap-1">
                          <PauseCircle className="w-3 h-3 text-rose-600" /> Stopped / Paused
                        </span>
                      ) : (
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                          <PlayCircle className="w-3 h-3 text-emerald-600" /> Allowed (Active)
                        </span>
                      )}
                    </div>

                    {currentVenue.isBookingStopped ? (
                      <div className="mt-2 p-2 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-800">
                        <p><span className="font-bold">Stop Reason:</span> {currentVenue.stopBookingReason || 'Stopped by administration'}</p>
                        {currentVenue.stoppedBookingAt && (
                          <p className="text-[10px] text-rose-600 mt-0.5 font-medium">
                            Paused on: {new Date(currentVenue.stoppedBookingAt).toLocaleString('en-IN')}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-[11px] text-gray-500">
                        Customers are currently permitted to place online bookings for this venue.
                      </p>
                    )}
                  </div>

                  {showActions && (
                    <div className="pt-1 border-t border-gray-100 flex items-center justify-between">
                      <span className="text-[10px] text-gray-400 font-bold uppercase">Booking Control:</span>
                      {currentVenue.isBookingStopped ? (
                        <button
                          type="button"
                          onClick={() => executeToggleBooking(false)}
                          disabled={submittingAction}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-bold inline-flex items-center gap-1 shadow-xs transition-colors"
                        >
                          <PlayCircle className="w-3 h-3" /> Resume / Allow Booking
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setStopBookingModal({ open: true, reason: '', customReason: '' })}
                          disabled={submittingAction}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-xs font-bold inline-flex items-center gap-1 shadow-xs transition-colors"
                        >
                          <PauseCircle className="w-3 h-3" /> Stop Booking
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Basic Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-white p-4 rounded-xl border border-gray-200">
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Business Name</label>
                  <p className="text-sm text-gray-900 font-bold">{currentVenue.businessName}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Category / Venue Type</label>
                  <p className="text-sm text-gray-900 font-semibold">{Array.isArray(currentVenue.venueType) ? currentVenue.venueType.join(', ') : currentVenue.venueType}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Food Type</label>
                  <span className="inline-block px-2.5 py-0.5 bg-emerald-50 text-emerald-700 rounded-md text-xs font-bold border border-emerald-200">
                    {currentVenue.foodType || 'Veg'}
                  </span>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Guest Capacity</label>
                  <p className="text-sm text-gray-900 font-semibold">{currentVenue.capacity} guests</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Total Space Area</label>
                  <p className="text-sm text-gray-900 font-semibold">{currentVenue.areaSqft} sq.ft</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Year Established</label>
                  <p className="text-sm text-gray-900 font-semibold">{currentVenue.yearEstablished || 'Not Specified'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Floor Level</label>
                  <p className="text-sm text-gray-900 font-semibold">{currentVenue.floor || 'Ground Floor'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Total Bookings Completed</label>
                  <p className="text-sm text-gray-900 font-bold text-primary-600">{currentVenue.totalBookings || 0}</p>
                </div>
              </div>

              {/* Seating Arrangements Card */}
              {currentVenue.seatingArrangements && currentVenue.seatingArrangements.length > 0 && (
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-primary-600" />
                    Seating Arrangements Supported
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {currentVenue.seatingArrangements.map((seat, idx) => (
                      <span key={idx} className="px-3 py-1 bg-white text-slate-800 rounded-lg text-xs font-semibold border border-slate-300 shadow-xs flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary-500"></span>
                        {seat}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Services Available Card */}
              {currentVenue.servicesAvailable && currentVenue.servicesAvailable.length > 0 && (
                <div className="bg-indigo-50/70 p-4 rounded-xl border border-indigo-200">
                  <h4 className="text-xs font-bold text-indigo-950 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    Services Available
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {currentVenue.servicesAvailable.map((srv, idx) => (
                      <span key={idx} className="px-3 py-1 bg-white text-indigo-900 rounded-lg text-xs font-semibold border border-indigo-200 shadow-xs flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-indigo-600" />
                        {srv}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-gray-500 block mb-1.5">Venue Description & Highlights</label>
                <div className="bg-gray-50 p-3.5 rounded-lg border border-gray-200 text-sm text-gray-700 leading-relaxed whitespace-pre-line">
                  {currentVenue.description || 'No description provided.'}
                </div>
              </div>

              {currentVenue.rating > 0 && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-gray-500 block mb-1">Rating</label>
                    <p className="text-sm text-gray-900 font-bold">⭐ {currentVenue.rating.toFixed(1)} / 5.0</p>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-500 block mb-1">Customer Reviews</label>
                    <p className="text-sm text-gray-900 font-semibold">{currentVenue.reviewCount} verified reviews</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. Address Location Tab */}
          {activeTab === 'location' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white p-4 rounded-xl border border-gray-200">
                <div className="md:col-span-2">
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Complete Physical Address</label>
                  <p className="text-sm text-gray-900 bg-gray-50 p-3 rounded-lg border border-gray-200 font-medium">{currentVenue.location?.address || 'N/A'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Landmark</label>
                  <p className="text-sm text-gray-900 font-medium">{currentVenue.location?.landmark || 'N/A'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Area / Locality</label>
                  <p className="text-sm text-gray-900 font-medium">{currentVenue.location?.area || 'N/A'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">City</label>
                  <p className="text-sm text-gray-900 font-medium">{currentVenue.location?.city || 'N/A'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">State</label>
                  <p className="text-sm text-gray-900 font-medium">{currentVenue.location?.state || 'N/A'}</p>
                </div>
                {currentVenue.location?.village && (
                  <div>
                    <label className="text-xs font-semibold text-gray-500 block mb-1">Village / Ward</label>
                    <p className="text-sm text-gray-900 font-medium">{currentVenue.location?.village}</p>
                  </div>
                )}
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Pincode</label>
                  <p className="text-sm text-gray-900 font-medium">{currentVenue.location?.pincode || 'N/A'}</p>
                </div>
              </div>

              {/* Comprehensive Parking Details Card */}
              <div className="p-4 bg-blue-50/70 rounded-xl border border-blue-200">
                <h4 className="text-xs font-bold text-blue-950 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <Car className="w-4 h-4 text-blue-600" />
                  Parking Facility &amp; Capacity
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-lg border border-blue-100">
                    <span className="text-gray-500 block mb-1">Parking Type</span>
                    <span className="font-bold text-blue-950 px-2.5 py-0.5 rounded bg-blue-100/70 text-xs">
                      {currentVenue.location?.parkingDetails?.type || 'None'} Parking
                    </span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-blue-100">
                    <span className="text-gray-500 block mb-1 flex items-center gap-1">
                      <Bike className="w-3.5 h-3.5 text-blue-600" /> 2-Wheeler / Bike
                    </span>
                    <p className="font-bold text-gray-900">
                      {currentVenue.location?.parkingDetails?.twoWheelerCapacity || 0} Capacity
                    </p>
                    <p className="text-[11px] text-blue-700 font-semibold mt-0.5">
                      {(currentVenue.location?.parkingDetails?.type === 'Paid' || Number(currentVenue.location?.parkingDetails?.twoWheelerCharges || 0) > 0)
                        ? `₹${currentVenue.location?.parkingDetails?.twoWheelerCharges || 0}/bike`
                        : 'Free of charge'}
                    </p>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-blue-100">
                    <span className="text-gray-500 block mb-1 flex items-center gap-1">
                      <Car className="w-3.5 h-3.5 text-blue-600" /> 4-Wheeler / Car
                    </span>
                    <p className="font-bold text-gray-900">
                      {currentVenue.location?.parkingDetails?.carsCapacity || 0} Capacity
                    </p>
                    <p className="text-[11px] text-blue-700 font-semibold mt-0.5">
                      {(currentVenue.location?.parkingDetails?.type === 'Paid' || Number(currentVenue.location?.parkingDetails?.carCharges || 0) > 0)
                        ? `₹${currentVenue.location?.parkingDetails?.carCharges || 0}/car`
                        : 'Free of charge'}
                    </p>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-blue-100">
                    <span className="text-gray-500 block mb-1">Valet Parking</span>
                    {(() => {
                      const hasValet = Boolean(
                        currentVenue.location?.parkingDetails?.valetAvailable ||
                        currentVenue.location?.parkingDetails?.valetParking ||
                        currentVenue.servicesAvailable?.includes('Valet Parking') ||
                        additionalFacilitiesList.some(f => /valet/i.test(f?.name || ''))
                      );
                      return (
                        <span className={`font-bold px-2.5 py-0.5 rounded text-xs inline-block ${
                          hasValet ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'
                        }`}>
                          {hasValet ? '✓ Available' : '✗ Not Available'}
                        </span>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Transit Connectivity */}
              <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <Navigation className="w-4 h-4 text-primary-600" />
                  Transit &amp; Connectivity
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-xs text-gray-500 flex items-center gap-1 mb-1">
                      <Train className="w-3.5 h-3.5 text-purple-600" /> Nearest Metro Station
                    </span>
                    <p className="text-xs font-semibold text-gray-900">{currentVenue.location?.nearestMetro || currentVenue.location?.nearestMetroTrain || 'Not provided'}</p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500 flex items-center gap-1 mb-1">
                      <Bus className="w-3.5 h-3.5 text-emerald-600" /> Nearest Bus / Auto Stand
                    </span>
                    <p className="text-xs font-semibold text-gray-900">{currentVenue.location?.nearestBusStop || currentVenue.location?.nearestBusAuto || 'Not provided'}</p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500 flex items-center gap-1 mb-1">
                      <Train className="w-3.5 h-3.5 text-orange-600" /> Nearest Railway Station
                    </span>
                    <p className="text-xs font-semibold text-gray-900">{currentVenue.location?.nearestRailway || 'Not provided'}</p>
                  </div>
                </div>
              </div>

              {currentVenue.location?.googleMapLink && (
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1">Google Maps Direction Link</label>
                  <a
                    href={currentVenue.location.googleMapLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary-600 hover:text-primary-700 underline text-xs font-bold inline-flex items-center gap-1.5 bg-primary-50 px-3 py-2 rounded-lg border border-primary-200"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Open Google Maps Direction ({currentVenue.location.googleMapLink}) →
                  </a>
                </div>
              )}
            </div>
          )}

          {/* 3. Amenities Tab */}
          {activeTab === 'amenities' && (
            <div className="space-y-4">
              {basicAmenitiesList.length > 0 ? (() => {
                const groups = {
                  'Basic Facilities': [],
                  'Meeting / Conference Facilities': [],
                  'Event Facilities': [],
                  'Food Facilities': [],
                  'Other Facilities': []
                };

                basicAmenitiesList.forEach(item => {
                  const cat = item.category || 'Basic Facilities';
                  if (groups[cat]) {
                    groups[cat].push(item);
                  } else {
                    groups['Other Facilities'].push(item);
                  }
                });

                const groupIcons = {
                  'Basic Facilities': Shield,
                  'Meeting / Conference Facilities': Users,
                  'Event Facilities': Sparkles,
                  'Food Facilities': Utensils,
                  'Other Facilities': Check
                };

                const groupColors = {
                  'Basic Facilities': 'border-slate-200 bg-slate-50/70',
                  'Meeting / Conference Facilities': 'border-blue-200 bg-blue-50/70',
                  'Event Facilities': 'border-purple-200 bg-purple-50/70',
                  'Food Facilities': 'border-amber-200 bg-amber-50/70',
                  'Other Facilities': 'border-emerald-200 bg-emerald-50/70'
                };

                return Object.entries(groups).map(([groupTitle, items]) => {
                  if (!items || items.length === 0) return null;
                  const GroupIcon = groupIcons[groupTitle] || Shield;
                  const colorClass = groupColors[groupTitle] || 'border-gray-200 bg-gray-50';

                  return (
                    <div key={groupTitle} className={`p-4 rounded-xl border ${colorClass}`}>
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                          <GroupIcon className="w-4 h-4 text-primary-600" />
                          {groupTitle} ({items.length})
                        </h4>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                        {items.map((amenity, idx) => (
                          <div key={idx} className="bg-white rounded-lg p-2.5 border border-gray-200 shadow-xs flex flex-col justify-between space-y-1">
                            <span className="font-medium text-gray-900 text-xs">{amenity.name}</span>
                            <div className="flex items-center justify-between pt-0.5">
                              <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                                amenity.type === 'Paid' ? 'bg-orange-100 text-orange-700' : 'bg-green-100 text-green-700'
                              }`}>
                                {amenity.type || 'Included'}
                              </span>
                              {amenity.type === 'Paid' && amenity.rate > 0 && (
                                <span className="text-[11px] font-bold text-orange-700">
                                  ₹{amenity.rate} {amenity.rateType ? `(${amenity.rateType})` : ''}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                });
              })() : (
                <div className="text-center py-10 bg-gray-50 rounded-xl border border-dashed border-gray-300">
                  <Sparkles className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-gray-600">No amenities selected for this venue yet</p>
                </div>
              )}
            </div>
          )}

          {/* 4. Catering Facility Tab */}
          {activeTab === 'catering' && (
            <div className="space-y-4">
              {/* Catering Status Summary Cards */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <UtensilsCrossed className="w-4 h-4 text-amber-600" />
                  Catering Facility &amp; Kitchen Options
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">In-House Catering</span>
                    <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] inline-block ${
                      inHouseCateringActive ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'
                    }`}>
                      {inHouseCateringActive ? '✓ Available' : '✗ Not Offered'}
                    </span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">Outside Catering</span>
                    <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] inline-block ${
                      cf.outsideCateringAllowed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                    }`}>
                      {cf.outsideCateringAllowed ? '✓ Allowed' : '✗ Not Allowed'}
                    </span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">Food Type Served</span>
                    <span className="px-2.5 py-0.5 rounded-full font-bold text-[11px] bg-amber-100 text-amber-900 inline-block">
                      {currentVenue.foodType || 'Veg'}
                    </span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">Kitchen / Dining Access</span>
                    <p className="font-semibold text-gray-900">
                      {cateringKitchenAccess?.available
                        ? `Kitchen: ${cateringKitchenAccess.type || 'Included'}${cateringKitchenAccess.charges ? ` (₹${cateringKitchenAccess.charges})` : ''}`
                        : cateringDiningArea?.available
                        ? `Dining: ${cateringDiningArea.type || 'Included'}`
                        : 'Not specified'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Beverages */}
              {cateringBeverages.length > 0 && (
                <div className="p-4 bg-blue-50/70 rounded-xl border border-blue-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider mb-3 text-blue-950 flex items-center gap-1.5">
                    <Coffee className="w-4 h-4 text-blue-600" /> Beverages Offered ({cateringBeverages.length})
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {cateringBeverages.map((bev, idx) => (
                      <div key={idx} className="bg-white rounded-lg p-2.5 border border-blue-100 shadow-xs">
                        <p className="font-bold text-gray-900 text-xs mb-0.5">{bev.name}</p>
                        {bev.brand && <p className="text-[10px] text-gray-500">Brand: {bev.brand}</p>}
                        {Number(bev.ratePerUnit) > 0 && <p className="text-xs text-blue-700 font-bold mt-1">₹{bev.ratePerUnit}/unit</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Breakfast / Refreshment Snacks */}
              {cateringBreakfast.length > 0 && (
                <div className="p-4 bg-orange-50/70 rounded-xl border border-orange-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider mb-3 text-orange-950 flex items-center gap-1.5">
                    <Utensils className="w-4 h-4 text-orange-600" /> Breakfast &amp; Refreshments ({cateringBreakfast.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {cateringBreakfast.map((food, idx) => (
                      <div key={idx} className="bg-white rounded-lg p-2.5 border border-orange-100 shadow-xs flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-gray-900 text-xs">{food.name}</p>
                          {food.items && <p className="text-[11px] text-gray-500 mt-0.5">{food.items}</p>}
                        </div>
                        {Number(food.ratePerPlate) > 0 && (
                          <span className="text-xs font-bold text-orange-700 bg-orange-50 px-2 py-1 rounded whitespace-nowrap">₹{food.ratePerPlate}/plate</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Lunch / Dinner Buffets & Thalis */}
              {cateringLunchDinner.length > 0 && (
                <div className="p-4 bg-amber-50/70 rounded-xl border border-amber-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider mb-3 text-amber-950 flex items-center gap-1.5">
                    <UtensilsCrossed className="w-4 h-4 text-amber-600" /> Lunch &amp; Dinner Packages ({cateringLunchDinner.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {cateringLunchDinner.map((thali, idx) => (
                      <div key={idx} className="bg-white rounded-xl p-3 border border-amber-200 shadow-xs">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <h4 className="font-bold text-xs text-amber-950">{thali.name || thali.thaliType || thali.type}</h4>
                          <div className="flex items-center gap-1.5">
                            {thali.foodType && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">{thali.foodType}</span>
                            )}
                            {Number(thali.ratePerPlate) > 0 && (
                              <span className="text-xs font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded">₹{thali.ratePerPlate}/plate</span>
                            )}
                          </div>
                        </div>
                        {thali.items && <p className="text-[11px] text-gray-600 mb-1.5">{thali.items}</p>}
                        {Array.isArray(thali.categories) && thali.categories.map((cat, catIdx) => (
                          <div key={catIdx} className="bg-amber-50/50 rounded-lg p-2 mb-1 text-xs flex items-center justify-between">
                            <span className="font-medium text-gray-800">{cat.category}</span>
                            <span className="font-bold text-amber-800">₹{cat.ratePerPlate}/plate</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!inHouseCateringActive && (
                <div className="text-center py-6 bg-gray-50 rounded-xl border border-dashed border-gray-300 text-xs text-gray-500">
                  No in-house catering menus are enabled for this venue.
                </div>
              )}
            </div>
          )}

          {/* 5. Additional Facilities Tab */}
          {activeTab === 'facilities' && (
            <div className="space-y-4">
              {additionalFacilitiesList.length > 0 ? (
                <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider mb-3 text-emerald-950 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-emerald-600" /> Additional Facilities &amp; Event Services ({additionalFacilitiesList.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {additionalFacilitiesList.map((fac, idx) => (
                      <div key={idx} className="bg-white rounded-xl p-3.5 border border-emerald-100 shadow-xs flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-emerald-950 text-xs flex items-center gap-1.5">
                              <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                              {fac.name}
                            </span>
                            <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                              fac.type === 'Paid' ? 'bg-orange-100 text-orange-700' : 'bg-emerald-100 text-emerald-700'
                            }`}>
                              {fac.type === 'Paid'
                                ? `Paid${Number(fac.charges) > 0 ? ` • ₹${Number(fac.charges).toLocaleString('en-IN')}` : ''}`
                                : (fac.type || 'Included')}
                            </span>
                          </div>
                          {fac.description && (
                            <p className="text-[11px] text-gray-500 mt-1">{fac.description}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 bg-gray-50 rounded-xl border border-dashed border-gray-300">
                  <Layers className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-gray-600">No additional facilities selected</p>
                </div>
              )}

              {/* Partner Services Available */}
              {currentVenue.servicesAvailable && currentVenue.servicesAvailable.length > 0 && (
                <div className="bg-indigo-50/70 p-4 rounded-xl border border-indigo-200">
                  <h4 className="text-xs font-bold text-indigo-950 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    Event Services Supported At Venue ({currentVenue.servicesAvailable.length})
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {currentVenue.servicesAvailable.map((srv, idx) => (
                      <span key={idx} className="px-3 py-1.5 bg-white text-indigo-900 rounded-lg text-xs font-semibold border border-indigo-200 shadow-xs flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-indigo-600" />
                        {srv}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. Pricing & Taxes Tab */}
          {activeTab === 'pricing' && (() => {
            const hasOnlyRent = selectedPricingModels.includes('onlyRent') ||
              Number(vp.onlyRent?.hourly?.rate) > 0 || Number(vp.onlyRent?.halfDay?.rate) > 0 || Number(vp.onlyRent?.fullDay?.rate) > 0;
            const hasRentWithAmenities = selectedPricingModels.includes('rentWithAmenities') ||
              Number(vp.rentWithAmenities?.hourly?.rate) > 0 || Number(vp.rentWithAmenities?.halfDay?.rate) > 0 || Number(vp.rentWithAmenities?.fullDay?.rate) > 0;
            const hasPerPax = selectedPricingModels.includes('perPax') ||
              Object.values(vp.perPax || {}).some(pkg => Number(pkg?.rate) > 0);
            const customPackages = Array.isArray(vp.customPricing?.packages) ? vp.customPricing.packages : [];
            const hasCustomPricing = selectedPricingModels.includes('customPricing') ||
              Number(vp.customPricing?.hourly?.rate) > 0 || Number(vp.customPricing?.halfDay?.rate) > 0 ||
              Number(vp.customPricing?.fullDay?.rate) > 0 || customPackages.length > 0;

            return (
              <div className="space-y-5">
                {/* Active Pricing Models Bar */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                    <IndianRupee className="w-4 h-4 text-primary-600" />
                    Configured Pricing Models
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { key: 'onlyRent', label: '1. Only Rent', active: hasOnlyRent },
                      { key: 'rentWithAmenities', label: '2. Rent with Included Amenities', active: hasRentWithAmenities },
                      { key: 'perPax', label: '3. Per Pax (Food Packages)', active: hasPerPax },
                      { key: 'customPricing', label: '4. Custom Price Model', active: hasCustomPricing }
                    ].map((m) => (
                      <span key={m.key} className={`px-3 py-1.5 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 ${
                        m.active
                          ? 'bg-primary-50 text-primary-700 border-primary-300'
                          : 'bg-white text-gray-400 border-gray-200'
                      }`}>
                        <span>{m.active ? '✓' : '—'}</span> {m.label}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Model 1: Only Rent */}
                {hasOnlyRent && (
                  <div className="p-4 bg-blue-50/70 rounded-xl border border-blue-200 space-y-2.5">
                    <h4 className="text-xs font-bold text-blue-950 uppercase tracking-wider flex items-center gap-1.5">
                      <IndianRupee className="w-4 h-4 text-blue-600" /> Model 1: Only Rent Rates
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="bg-white p-3 rounded-lg border border-blue-100">
                        <span className="text-gray-500 block mb-0.5">Hourly Rate</span>
                        <p className="text-base font-bold text-blue-900">
                          {Number(vp.onlyRent?.hourly?.rate) > 0 ? `₹${Number(vp.onlyRent.hourly.rate).toLocaleString('en-IN')}/hr` : 'Not set'}
                        </p>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-blue-100">
                        <span className="text-gray-500 block mb-0.5">Half-Day Rate (4 hrs)</span>
                        <p className="text-base font-bold text-blue-900">
                          {Number(vp.onlyRent?.halfDay?.rate) > 0 ? `₹${Number(vp.onlyRent.halfDay.rate).toLocaleString('en-IN')}` : 'Not set'}
                        </p>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-blue-100">
                        <span className="text-gray-500 block mb-0.5">Full-Day Rate (8+ hrs)</span>
                        <p className="text-base font-bold text-blue-900">
                          {Number(vp.onlyRent?.fullDay?.rate) > 0 ? `₹${Number(vp.onlyRent.fullDay.rate).toLocaleString('en-IN')}` : 'Not set'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Model 2: Rent with Included Amenities */}
                {hasRentWithAmenities && (
                  <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200 space-y-2.5">
                    <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-600" /> Model 2: Rent with Included Amenities
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="bg-white p-3 rounded-lg border border-emerald-100">
                        <span className="text-gray-500 block mb-0.5">Hourly Rate</span>
                        <p className="text-base font-bold text-emerald-900">
                          {Number(vp.rentWithAmenities?.hourly?.rate) > 0 ? `₹${Number(vp.rentWithAmenities.hourly.rate).toLocaleString('en-IN')}/hr` : 'Not set'}
                        </p>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-emerald-100">
                        <span className="text-gray-500 block mb-0.5">Half-Day Rate (4 hrs)</span>
                        <p className="text-base font-bold text-emerald-900">
                          {Number(vp.rentWithAmenities?.halfDay?.rate) > 0 ? `₹${Number(vp.rentWithAmenities.halfDay.rate).toLocaleString('en-IN')}` : 'Not set'}
                        </p>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-emerald-100">
                        <span className="text-gray-500 block mb-0.5">Full-Day Rate (8+ hrs)</span>
                        <p className="text-base font-bold text-emerald-900">
                          {Number(vp.rentWithAmenities?.fullDay?.rate) > 0 ? `₹${Number(vp.rentWithAmenities.fullDay.rate).toLocaleString('en-IN')}` : 'Not set'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Model 3: Per Pax */}
                {hasPerPax && (
                  <div className="p-4 bg-amber-50/70 rounded-xl border border-amber-200 space-y-2.5">
                    <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                      <UtensilsCrossed className="w-4 h-4 text-amber-600" /> Model 3: Per Pax Rates (Per Person)
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      {[
                        { label: 'Without Food', val: vp.perPax?.withoutFood?.rate, minPax: vp.perPax?.withoutFood?.minPax },
                        { label: 'Breakfast Only', val: vp.perPax?.breakfastOnly?.rate ?? vp.perPax?.onlyBreakfast?.rate, minPax: vp.perPax?.breakfastOnly?.minPax },
                        { label: 'Breakfast + Lunch', val: vp.perPax?.breakfastLunch?.rate, minPax: vp.perPax?.breakfastLunch?.minPax },
                        { label: 'Lunch Only', val: vp.perPax?.lunchOnly?.rate ?? vp.perPax?.onlyLunch?.rate, minPax: vp.perPax?.lunchOnly?.minPax },
                        { label: 'Dinner Only', val: vp.perPax?.dinnerOnly?.rate ?? vp.perPax?.onlyDinner?.rate, minPax: vp.perPax?.dinnerOnly?.minPax },
                        { label: 'All Meals', val: vp.perPax?.allMeals?.rate, minPax: vp.perPax?.allMeals?.minPax }
                      ].map((pp) => (
                        <div key={pp.label} className="bg-white p-3 rounded-lg border border-amber-100">
                          <span className="text-gray-500 block mb-0.5">{pp.label}</span>
                          <p className="font-bold text-amber-900">
                            {Number(pp.val) > 0 ? `₹${Number(pp.val).toLocaleString('en-IN')} / pax` : 'Not set'}
                          </p>
                          {Number(pp.val) > 0 && Number(pp.minPax) > 0 && (
                            <span className="text-[10px] text-amber-700 font-medium">Min {pp.minPax} pax</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Model 4: Custom Price Model + Bookable Areas */}
                {hasCustomPricing && (
                  <div className="p-4 bg-violet-50/70 rounded-xl border border-violet-200 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <h4 className="text-xs font-bold text-violet-950 uppercase tracking-wider flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-violet-600" />
                        Model 4: Custom Price Model {vp.customPricing?.name ? `— ${vp.customPricing.name}` : ''}
                      </h4>
                      {customPackages.length > 0 && (
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800 border border-violet-300">
                          {customPackages.length} Bookable Area{customPackages.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>

                    {(Number(vp.customPricing?.hourly?.rate) > 0 || Number(vp.customPricing?.halfDay?.rate) > 0 || Number(vp.customPricing?.fullDay?.rate) > 0) && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div className="bg-white p-2.5 rounded-lg border border-violet-100">
                          <span className="text-gray-500 block">Custom Hourly</span>
                          <p className="font-bold text-violet-900">₹{Number(vp.customPricing?.hourly?.rate || 0).toLocaleString('en-IN')}/hr</p>
                        </div>
                        <div className="bg-white p-2.5 rounded-lg border border-violet-100">
                          <span className="text-gray-500 block">Custom Half-Day</span>
                          <p className="font-bold text-violet-900">₹{Number(vp.customPricing?.halfDay?.rate || 0).toLocaleString('en-IN')}</p>
                        </div>
                        <div className="bg-white p-2.5 rounded-lg border border-violet-100">
                          <span className="text-gray-500 block">Custom Full-Day</span>
                          <p className="font-bold text-violet-900">₹{Number(vp.customPricing?.fullDay?.rate || 0).toLocaleString('en-IN')}</p>
                        </div>
                      </div>
                    )}

                    {customPackages.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {customPackages.map((sp, idx) => (
                          <div key={idx} className="bg-white p-3 rounded-xl border border-violet-200 shadow-xs flex gap-3">
                            {sp.photo && (
                              <a href={sp.photo} target="_blank" rel="noreferrer" className="flex-shrink-0">
                                <img src={sp.photo} alt={sp.name || `Space ${idx + 1}`} className="w-16 h-16 rounded-lg object-cover border border-violet-100" />
                              </a>
                            )}
                            <div className="flex-1 min-w-0 text-xs space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-bold text-gray-900 truncate">{sp.name || `Space #${idx + 1}`}</p>
                                {sp.capacity && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-violet-100 text-violet-800 whitespace-nowrap">
                                    Cap: {sp.capacity}
                                  </span>
                                )}
                              </div>
                              {sp.description && <p className="text-[11px] text-gray-500 line-clamp-2">{sp.description}</p>}
                              <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold text-violet-900">
                                {Number(sp.hourlyRate) > 0 && <span className="bg-violet-50 px-2 py-0.5 rounded">Hr: ₹{Number(sp.hourlyRate).toLocaleString('en-IN')}</span>}
                                {Number(sp.halfDayRate) > 0 && <span className="bg-violet-50 px-2 py-0.5 rounded">Half: ₹{Number(sp.halfDayRate).toLocaleString('en-IN')}</span>}
                                {Number(sp.fullDayRate) > 0 && <span className="bg-violet-50 px-2 py-0.5 rounded">Full: ₹{Number(sp.fullDayRate).toLocaleString('en-IN')}</span>}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Base Weekday / Weekend Breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {vp.perHour && (
                    <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                      <h4 className="font-bold text-slate-800 text-xs uppercase mb-2">Hourly Rent (Base / Synced)</h4>
                      <div className="space-y-1 text-xs">
                        <div className="flex justify-between bg-white p-2 rounded">
                          <span className="text-gray-500">Weekday:</span>
                          <span className="font-bold text-primary-600">₹{vp.perHour.weekday || 0}/hr</span>
                        </div>
                        <div className="flex justify-between bg-white p-2 rounded">
                          <span className="text-gray-500">Weekend:</span>
                          <span className="font-bold text-primary-600">₹{vp.perHour.weekend || 0}/hr</span>
                        </div>
                      </div>
                    </div>
                  )}
                  {vp.halfDay && (
                    <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                      <h4 className="font-bold text-slate-800 text-xs uppercase mb-2">Half Day (4 hrs Base)</h4>
                      <div className="space-y-1 text-xs">
                        <div className="flex justify-between bg-white p-2 rounded">
                          <span className="text-gray-500">Weekday:</span>
                          <span className="font-bold text-emerald-700">₹{vp.halfDay.weekday || 0}</span>
                        </div>
                        <div className="flex justify-between bg-white p-2 rounded">
                          <span className="text-gray-500">Weekend:</span>
                          <span className="font-bold text-emerald-700">₹{vp.halfDay.weekend || 0}</span>
                        </div>
                      </div>
                    </div>
                  )}
                  {vp.fullDay && (
                    <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                      <h4 className="font-bold text-slate-800 text-xs uppercase mb-2">Full Day (8+ hrs Base)</h4>
                      <div className="space-y-1 text-xs">
                        <div className="flex justify-between bg-white p-2 rounded">
                          <span className="text-gray-500">Weekday:</span>
                          <span className="font-bold text-purple-700">₹{vp.fullDay.weekday || 0}</span>
                        </div>
                        <div className="flex justify-between bg-white p-2 rounded">
                          <span className="text-gray-500">Weekend:</span>
                          <span className="font-bold text-purple-700">₹{vp.fullDay.weekend || 0}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Extra Hour Rate */}
                {vp.extraHourRate && (Number(vp.extraHourRate.weekday) > 0 || Number(vp.extraHourRate.weekend) > 0) && (
                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-amber-900 block">Extra Hour Overtime Charge</span>
                      <span className="text-gray-500">Applicable for hours extending beyond booked slot</span>
                    </div>
                    <div className="flex gap-3">
                      <span className="font-semibold text-gray-700">Weekday: <strong>₹{vp.extraHourRate.weekday || 0}/hr</strong></span>
                      <span className="font-semibold text-gray-700">Weekend: <strong>₹{vp.extraHourRate.weekend || 0}/hr</strong></span>
                    </div>
                  </div>
                )}

                {/* Taxes & GST Settings Card */}
                <div className="p-4 bg-teal-50/70 rounded-xl border border-teal-200">
                  <h4 className="text-xs font-bold text-teal-950 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-teal-600" />
                    Taxes &amp; GST Configuration
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="bg-white p-3 rounded-lg border border-teal-100 shadow-xs">
                      <span className="text-gray-500 block mb-1">GST Application Mode</span>
                      <span className="font-bold text-teal-950 px-2 py-0.5 rounded bg-teal-100/70 text-xs">
                        {(() => {
                          const t = currentVenue.taxSettings?.taxType || currentVenue.taxSettings?.gstType;
                          if (t === 'Not Applicable' || t === 'GST Not Applicable' || currentVenue.taxSettings?.gstRate === 0) return 'GST Not Applicable';
                          if (t === 'Included (Inclusive)' || t === 'GST Included') return 'GST Included';
                          if (t === 'Extra (Exclusive)' || t === 'GST Extra') return 'GST Extra';
                          return (currentVenue.ownerInfo?.hasGST || currentVenue.ownerInfo?.gstNumber || currentVenue.customGST?.enabled) ? 'GST Extra' : 'GST Not Applicable';
                        })()}
                      </span>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-teal-100 shadow-xs">
                      <span className="text-gray-500 block mb-1">Applicable GST Rate</span>
                      <p className="font-bold text-gray-900 text-sm">
                        {currentVenue.customGST?.enabled
                          ? `${Number(currentVenue.customGST.cgstRate || 0) + Number(currentVenue.customGST.sgstRate || 0)}% (Custom)`
                          : (currentVenue.taxSettings?.taxType === 'GST Not Applicable' || currentVenue.taxSettings?.gstType === 'Not Applicable' || currentVenue.taxSettings?.gstRate === 0)
                          ? '0% (Exempt / N/A)'
                          : currentVenue.taxSettings?.gstRate !== undefined && currentVenue.taxSettings?.gstRate !== null
                          ? `${currentVenue.taxSettings.gstRate}%`
                          : (currentVenue.ownerInfo?.hasGST || currentVenue.ownerInfo?.gstNumber) ? '18% Standard' : '0% (Not Registered)'}
                      </p>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-teal-100 shadow-xs">
                      <span className="text-gray-500 block mb-1">GSTIN Registration Number</span>
                      <p className="font-mono font-bold text-teal-950">
                        {currentVenue.taxSettings?.gstin || currentVenue.ownerInfo?.gstNumber || currentVenue.documents?.gstNumber || 'Not provided / Unregistered'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Availability & Operating Schedule */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-2">
                    <h4 className="text-xs font-bold text-gray-900 uppercase flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-blue-600" /> Physical Operating Hours
                    </h4>
                    <p className="text-xs text-gray-700">
                      Opens: <strong>{currentVenue.availability?.openingTime || vp.openingTime || '09:00'}</strong> — Closes: <strong>{currentVenue.availability?.closingTime || vp.closingTime || '22:00'}</strong>
                    </p>
                  </div>

                  <div className="p-4 bg-indigo-50 rounded-xl border border-indigo-200 space-y-2">
                    <h4 className="text-xs font-bold text-indigo-950 uppercase flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-indigo-600" /> Online Booking Window
                    </h4>
                    <p className="text-xs text-indigo-900">
                      Accepting Bookings: <strong>{onlineBookingSched?.openingTime || '06:00'}</strong> to <strong>{onlineBookingSched?.closingTime || '02:00 next day'}</strong>
                    </p>
                  </div>
                </div>

                {/* Advance Booking & Confirmation Rules */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-200">
                    <span className="text-xs text-gray-500 block mb-1">Minimum Advance Booking Rule:</span>
                    <p className="text-sm font-bold text-primary-600">
                      {currentVenue.availability?.advanceBookingRule || vp.advanceBookingRule || '1 Day'}
                    </p>
                  </div>
                  <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-200">
                    <span className="text-xs text-gray-500 block mb-1">Maximum Time to Confirm Booking:</span>
                    <p className="text-sm font-bold text-amber-600">
                      {currentVenue.availability?.confirmationHours ?? vp.confirmationHours ?? 3} Hours
                    </p>
                  </div>
                </div>

                {/* Available Days */}
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1.5">Available Days of Week</label>
                  <div className="flex flex-wrap gap-1.5">
                    {(currentVenue.availability?.availableDays || vp.availableDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']).map((d) => (
                      <span key={d} className="px-3 py-1 bg-green-100 text-green-800 rounded-lg text-xs font-semibold">
                        ✓ {d}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 7. Photos Tab */}
          {activeTab === 'photos' && (() => {
            const imgs = Array.isArray(currentVenue.images) ? currentVenue.images : [];
            const knownCategories = [
              'Featured', 'Front / Entrance', 'Main Hall / Space', 'Additional Hall', 'Seating Area',
              'Stage', 'Dining Area', 'Kitchen', 'Bedroom', 'Washroom', 'Parking', 'Garden / Lawn',
              'Outdoor Area', 'Exterior', 'Interior', 'Amenities', 'Custom Area', 'Other', 'Additional'
            ];
            const extraCategories = Array.from(new Set(imgs.map(i => i.category).filter(c => c && !knownCategories.includes(c))));
            const allCategories = [...knownCategories, ...extraCategories];
            const uncategorized = imgs.filter(i => !i.category);

            return (
              <div className="space-y-4" data-lightbox-group="venue-photos">
                {imgs.length > 0 ? (
                  <>
                    {allCategories.map(category => {
                      const categoryImages = imgs.filter(img => img.category === category);
                      if (categoryImages.length === 0) return null;
                      return (
                        <div key={category}>
                          <h3 className="text-xs font-bold uppercase tracking-wider mb-2 text-gray-800">{category} Photos ({categoryImages.length})</h3>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {categoryImages.map((img, idx) => (
                              <div key={idx} className="relative group rounded-xl overflow-hidden border border-gray-200 shadow-xs bg-slate-100">
                                <img
                                  src={img.url}
                                  alt={`${category} Photo ${idx + 1}`}
                                  className="w-full h-32 object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                                {img.isFeatured && (
                                  <span className="absolute top-1.5 right-1.5 bg-yellow-500 text-white text-[10px] px-2 py-0.5 rounded font-bold shadow-xs">
                                    ⭐ Featured Cover
                                  </span>
                                )}
                                <a
                                  href={img.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-caption={`${category} Photo ${idx + 1}`}
                                  className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1"
                                >
                                  <Download className="w-3.5 h-3.5" /> View Photo
                                </a>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                    {uncategorized.length > 0 && (
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider mb-2 text-gray-800">Other Uploaded Photos ({uncategorized.length})</h3>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {uncategorized.map((img, idx) => (
                            <div key={idx} className="relative group rounded-xl overflow-hidden border border-gray-200 shadow-xs bg-slate-100">
                              <img src={img.url} alt={`Photo ${idx + 1}`} className="w-full h-32 object-cover" />
                              <a href={img.url} target="_blank" rel="noopener noreferrer" className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                                <Download className="w-3.5 h-3.5" /> View Photo
                              </a>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-8">
                    <ImageIcon className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500 text-sm">No images uploaded</p>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 8. Social Pages Tab */}
          {activeTab === 'social' && (() => {
            const sl = currentVenue.socialLinks || {};
            const youtubeLinks = Array.isArray(sl.youtube) ? sl.youtube.filter(Boolean) : (sl.youtube ? [sl.youtube] : []);
            const hasSocial = sl.website || sl.virtualTour || sl.instagram || sl.facebook || youtubeLinks.length > 0;
            return (
              <div className="space-y-4">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider mb-3 text-slate-800 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-primary-600" />
                    Social Media Profiles &amp; 360 Virtual Tour
                  </h3>
                  {hasSocial ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="bg-white p-3 rounded-lg border border-slate-200">
                        <span className="text-gray-500 block mb-1">Official Website URL</span>
                        {sl.website ? (
                          <a href={sl.website} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline font-semibold flex items-center gap-1 truncate">
                            <Globe className="w-3.5 h-3.5 flex-shrink-0" /> {sl.website}
                          </a>
                        ) : <span className="text-gray-400 italic">Not provided</span>}
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-slate-200">
                        <span className="text-gray-500 block mb-1">360° Virtual Tour Link</span>
                        {sl.virtualTour ? (
                          <a href={sl.virtualTour} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline font-semibold flex items-center gap-1 truncate">
                            <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" /> {sl.virtualTour}
                          </a>
                        ) : <span className="text-gray-400 italic">Not provided</span>}
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-slate-200">
                        <span className="text-gray-500 block mb-1">Instagram Profile</span>
                        {sl.instagram ? (
                          <a href={sl.instagram} target="_blank" rel="noreferrer" className="text-pink-600 hover:underline font-semibold flex items-center gap-1 truncate">
                            <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" /> {sl.instagram}
                          </a>
                        ) : <span className="text-gray-400 italic">Not provided</span>}
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-slate-200">
                        <span className="text-gray-500 block mb-1">Facebook Page</span>
                        {sl.facebook ? (
                          <a href={sl.facebook} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline font-semibold flex items-center gap-1 truncate">
                            <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" /> {sl.facebook}
                          </a>
                        ) : <span className="text-gray-400 italic">Not provided</span>}
                      </div>
                      {youtubeLinks.length > 0 && (
                        <div className="bg-white p-3 rounded-lg border border-slate-200 sm:col-span-2">
                          <span className="text-gray-500 block mb-1">YouTube Videos</span>
                          <div className="space-y-1">
                            {youtubeLinks.map((yt, idx) => (
                              <a key={idx} href={yt} target="_blank" rel="noreferrer" className="text-red-600 hover:underline font-semibold flex items-center gap-1 truncate">
                                <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" /> {yt}
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-center py-6 bg-white rounded-lg border border-dashed border-slate-300 text-xs text-gray-500">
                      No social links or website URLs added for this venue.
                    </div>
                  )}
                </div>

                {/* Public Enquiry / Coordination Contacts if stored on socialLinks */}
                {(sl.contactMobile || sl.alternateMobile || sl.contactEmail) && (
                  <div className="bg-blue-50/70 p-4 rounded-xl border border-blue-200">
                    <h4 className="text-xs font-bold uppercase tracking-wider mb-3 text-blue-950 flex items-center gap-1.5">
                      <Phone className="w-4 h-4 text-blue-600" /> Coordination Contact Info
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="bg-white p-2.5 rounded-lg border border-blue-100">
                        <span className="text-gray-500 block mb-0.5">Contact Mobile</span>
                        <p className="font-mono font-bold text-gray-900">{sl.contactMobile || 'N/A'}</p>
                      </div>
                      <div className="bg-white p-2.5 rounded-lg border border-blue-100">
                        <span className="text-gray-500 block mb-0.5">Alternate Mobile</span>
                        <p className="font-mono font-semibold text-gray-900">{sl.alternateMobile || 'None'}</p>
                      </div>
                      <div className="bg-white p-2.5 rounded-lg border border-blue-100">
                        <span className="text-gray-500 block mb-0.5">Contact Email</span>
                        <p className="font-medium text-gray-900 truncate">{sl.contactEmail || 'N/A'}</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 9. Documents & Proofs + Bank Details Tab (Admin & Owner only) */}
          {activeTab === 'documents' && canViewSensitiveDocs && (
            <div className="space-y-4" data-lightbox-group="venue-docs">
              {/* Authorised Signatory Details */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <h3 className="text-xs font-bold uppercase tracking-wider mb-3 text-slate-900 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-primary-600" />
                  Authorised Signatory / Representative Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-0.5">Authorised Name</span>
                    <p className="font-bold text-gray-900">{currentVenue.ownerInfo?.authorisedPerson?.fullName || currentVenue.ownerInfo?.authorisedPerson?.name || currentVenue.ownerInfo?.fullName || 'Same as Owner'}</p>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-0.5">Designation / Role</span>
                    <p className="font-semibold text-gray-900">{currentVenue.ownerInfo?.authorisedPerson?.designation || currentVenue.ownerInfo?.authorisedPerson?.role || currentVenue.ownerInfo?.role || 'Owner'}</p>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-0.5">Authorised Mobile</span>
                    <p className="font-mono font-bold text-gray-900">{currentVenue.ownerInfo?.authorisedPerson?.mobile || currentVenue.ownerInfo?.authorisedPerson?.phone || currentVenue.ownerInfo?.mobile || 'N/A'}</p>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-0.5">Authorised Email</span>
                    <p className="font-medium text-gray-900 truncate">{currentVenue.ownerInfo?.authorisedPerson?.email || currentVenue.ownerInfo?.email || 'N/A'}</p>
                  </div>
                </div>
              </div>

              {/* 1. Authorised Person ID Proofs (Aadhaar & PAN) */}
              <div className="bg-blue-50/80 rounded-xl p-4 border border-blue-200">
                <h3 className="text-sm font-bold mb-3 text-blue-900 flex items-center gap-1.5">
                  <FileCheck className="w-4 h-4 text-blue-600" />
                  1. Authorised Person ID Proofs (Aadhaar &amp; PAN)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Aadhaar Card */}
                  <div className="bg-white p-3.5 rounded-xl border border-blue-100 shadow-xs">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-blue-900">Aadhaar Card</span>
                      <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded font-bold">Mandatory</span>
                    </div>
                    <p className="text-xs font-mono font-bold text-gray-800 mb-3">
                      Number: {currentVenue.documents?.idProof?.aadhaarNumber || currentVenue.documents?.idProof?.number || 'Not provided'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] text-gray-500 block mb-1">Front Image</span>
                        {(currentVenue.documents?.idProof?.aadhaarFrontUrl || currentVenue.documents?.idProof?.frontUrl) ? (
                          <a href={currentVenue.documents.idProof.aadhaarFrontUrl || currentVenue.documents.idProof.frontUrl} target="_blank" rel="noreferrer">
                            <img
                              src={currentVenue.documents.idProof.aadhaarFrontUrl || currentVenue.documents.idProof.frontUrl}
                              alt="Aadhaar Front"
                              className="w-full h-24 object-contain bg-gray-50 rounded border hover:opacity-90"
                            />
                          </a>
                        ) : (
                          <p className="text-[11px] text-gray-400 italic">No image</p>
                        )}
                      </div>
                      <div>
                        <span className="text-[10px] text-gray-500 block mb-1">Back Image</span>
                        {(currentVenue.documents?.idProof?.aadhaarBackUrl || currentVenue.documents?.idProof?.backUrl) ? (
                          <a href={currentVenue.documents.idProof.aadhaarBackUrl || currentVenue.documents.idProof.backUrl} target="_blank" rel="noreferrer">
                            <img
                              src={currentVenue.documents.idProof.aadhaarBackUrl || currentVenue.documents.idProof.backUrl}
                              alt="Aadhaar Back"
                              className="w-full h-24 object-contain bg-gray-50 rounded border hover:opacity-90"
                            />
                          </a>
                        ) : (
                          <p className="text-[11px] text-gray-400 italic">No image</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* PAN Card */}
                  <div className="bg-white p-3.5 rounded-xl border border-blue-100 shadow-xs">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-blue-900">PAN Card</span>
                      <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded font-bold">Mandatory</span>
                    </div>
                    <p className="text-xs font-mono font-bold text-gray-800 mb-3">
                      Number: {currentVenue.documents?.idProof?.panNumber || 'Not provided'}
                    </p>
                    <div>
                      <span className="text-[10px] text-gray-500 block mb-1">PAN Card Image</span>
                      {(currentVenue.documents?.idProof?.panUrl) ? (
                        <a href={currentVenue.documents.idProof.panUrl} target="_blank" rel="noreferrer">
                          <img
                            src={currentVenue.documents.idProof.panUrl}
                            alt="PAN Card"
                            className="w-full h-24 object-contain bg-gray-50 rounded border hover:opacity-90"
                          />
                        </a>
                      ) : (
                        <p className="text-[11px] text-gray-400 italic">No image</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Owner / Authorised Person Selfie */}
              {currentVenue.documents?.selfieUrl && (
                <div className="bg-green-50/80 rounded-xl p-4 border border-green-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-green-900 mb-1">Live Captured Verification Selfie</h3>
                    <p className="text-xs text-gray-600">Captured during verification</p>
                  </div>
                  <a href={currentVenue.documents.selfieUrl} target="_blank" rel="noreferrer">
                    <img
                      src={currentVenue.documents.selfieUrl}
                      alt="Selfie"
                      className="w-20 h-20 object-cover rounded-xl border border-green-300 hover:opacity-90"
                    />
                  </a>
                </div>
              )}

              {/* 2. Business Documentation */}
              <div className="bg-emerald-50/80 rounded-xl p-4 border border-emerald-200">
                <h3 className="text-sm font-bold mb-3 text-emerald-950 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-emerald-600" />
                  2. Business Documentation Proof
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs mb-3">
                  <div>
                    <span className="text-gray-500 block mb-1">Business Proof Type:</span>
                    <p className="text-sm font-bold text-emerald-950 bg-white px-3 py-1.5 rounded border border-emerald-200">
                      {currentVenue.documents?.businessProof?.type || 'Not specified'}
                    </p>
                  </div>
                  {currentVenue.documents?.businessProof?.otherSpecify && (
                    <div>
                      <span className="text-gray-500 block mb-1">Other Specified:</span>
                      <p className="text-sm font-semibold text-gray-900 bg-white px-3 py-1.5 rounded border border-emerald-200">
                        {currentVenue.documents.businessProof.otherSpecify}
                      </p>
                    </div>
                  )}
                </div>
                {(currentVenue.documents?.businessProof?.documentUrl || currentVenue.documents?.businessProof?.url) && (
                  <div>
                    <a
                      href={currentVenue.documents.businessProof.documentUrl || currentVenue.documents.businessProof.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-white px-3 py-2 rounded-lg border border-emerald-300"
                    >
                      <Download className="w-3.5 h-3.5" /> View / Download Business Proof
                    </a>
                  </div>
                )}
              </div>

              {/* 3. Property Documentation Proof */}
              <div className="bg-indigo-50/80 rounded-xl p-4 border border-indigo-200">
                <h3 className="text-sm font-bold mb-3 text-indigo-950 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  3. Property Ownership / Tenancy Proof
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs mb-3">
                  <div>
                    <span className="text-gray-500 block mb-1">Property Proof Type:</span>
                    <p className="text-sm font-bold text-indigo-950 bg-white px-3 py-1.5 rounded border border-indigo-200">
                      {currentVenue.documents?.propertyProof?.type || 'Not specified'}
                    </p>
                  </div>
                  {currentVenue.documents?.propertyProof?.otherSpecify && (
                    <div>
                      <span className="text-gray-500 block mb-1">Specified Detail:</span>
                      <p className="text-sm font-semibold text-gray-900 bg-white px-3 py-1.5 rounded border border-indigo-200">
                        {currentVenue.documents.propertyProof.otherSpecify}
                      </p>
                    </div>
                  )}
                </div>
                {(currentVenue.documents?.propertyProof?.documentUrl || currentVenue.documents?.propertyProof?.url) && (
                  <div>
                    <a
                      href={currentVenue.documents.propertyProof.documentUrl || currentVenue.documents.propertyProof.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 hover:text-indigo-800 bg-white px-3 py-2 rounded-lg border border-indigo-300"
                    >
                      <Download className="w-3.5 h-3.5" /> View / Download Property Proof
                    </a>
                  </div>
                )}
              </div>

              {/* 4. Applicable Certificates & NOCs */}
              <div className="bg-amber-50/80 rounded-xl p-4 border border-amber-200">
                <h3 className="text-sm font-bold mb-3 text-amber-950 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  4. Applicable Certificates &amp; Compliance NOCs
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-white p-3 rounded-lg border border-amber-200 shadow-xs">
                    <span className="text-xs font-bold text-amber-900 block mb-1">Fire NOC Certificate</span>
                    {(currentVenue.documents?.fireNOC?.url || currentVenue.documents?.applicableCertificates?.fireNOCUrl) ? (
                      <a
                        href={currentVenue.documents.fireNOC?.url || currentVenue.documents.applicableCertificates?.fireNOCUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" /> Download Fire NOC
                      </a>
                    ) : (
                      <p className="text-[11px] text-gray-400 italic">Not provided</p>
                    )}
                  </div>

                  <div className="bg-white p-3 rounded-lg border border-amber-200 shadow-xs">
                    <span className="text-xs font-bold text-amber-900 block mb-1">FSSAI Food License</span>
                    {(currentVenue.documents?.fssai?.url || currentVenue.documents?.applicableCertificates?.fssaiUrl) ? (
                      <a
                        href={currentVenue.documents.fssai?.url || currentVenue.documents.applicableCertificates?.fssaiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" /> Download FSSAI Certificate
                      </a>
                    ) : (
                      <p className="text-[11px] text-gray-400 italic">Not provided</p>
                    )}
                  </div>

                  {currentVenue.documents?.applicableCertificates?.tradeLicenseUrl && (
                    <div className="bg-white p-3 rounded-lg border border-amber-200 shadow-xs">
                      <span className="text-xs font-bold text-amber-900 block mb-1">Municipal Trade License</span>
                      <a
                        href={currentVenue.documents.applicableCertificates.tradeLicenseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" /> Download Trade License
                      </a>
                    </div>
                  )}

                  {currentVenue.documents?.applicableCertificates?.pollutionCertificateUrl && (
                    <div className="bg-white p-3 rounded-lg border border-amber-200 shadow-xs">
                      <span className="text-xs font-bold text-amber-900 block mb-1">Pollution / Safety Clearance</span>
                      <a
                        href={currentVenue.documents.applicableCertificates.pollutionCertificateUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" /> Download Clearance Certificate
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* GST Registration Certificate */}
              <div className="bg-purple-50/80 rounded-xl p-4 border border-purple-200">
                <h3 className="text-sm font-bold mb-2 text-purple-950 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-purple-600" />
                  5. GST Registration Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-gray-500 block mb-0.5">Has GST Registration:</span>
                    <span className="font-bold text-gray-900">{currentVenue.ownerInfo?.hasGST || currentVenue.documents?.hasGST ? '✓ Yes' : '✗ No'}</span>
                  </div>
                  <div>
                    <span className="text-gray-500 block mb-0.5">GST Number:</span>
                    <span className="font-mono font-bold text-purple-950">{currentVenue.taxSettings?.gstin || currentVenue.ownerInfo?.gstNumber || currentVenue.documents?.gstNumber || 'N/A'}</span>
                  </div>
                  {(currentVenue.documents?.gstDocUrl || currentVenue.ownerInfo?.gstCertificateUrl) && (
                    <div className="sm:col-span-2 mt-1">
                      <a
                        href={currentVenue.documents?.gstDocUrl || currentVenue.ownerInfo?.gstCertificateUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-700 bg-white px-3 py-1.5 rounded-lg border border-purple-300"
                      >
                        <Download className="w-3.5 h-3.5" /> Download GST Registration Certificate
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* 6. Payout Bank Account Details (Included inside Tab 9 just like Edit Tab 9!) */}
              <div className="bg-emerald-50/80 rounded-xl p-4 border border-emerald-200">
                <h3 className="text-sm font-bold mb-3 text-emerald-950 flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  6. Payout Bank Account Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="text-gray-500 block mb-0.5">Account Holder Name</label>
                    <p className="text-sm font-bold text-gray-900">{currentVenue.bankDetails?.accountHolderName || 'N/A'}</p>
                  </div>
                  <div>
                    <label className="text-gray-500 block mb-0.5">Account Type</label>
                    <p className="text-sm font-bold text-emerald-800">{currentVenue.bankDetails?.accountType || 'Current'} Account</p>
                  </div>
                  <div>
                    <label className="text-gray-500 block mb-0.5">Bank Name</label>
                    <p className="text-sm font-bold text-gray-900">{currentVenue.bankDetails?.bankName || 'N/A'}</p>
                  </div>
                  <div>
                    <label className="text-gray-500 block mb-0.5">Branch Name</label>
                    <p className="text-sm text-gray-900">{currentVenue.bankDetails?.branchName || 'N/A'}</p>
                  </div>
                  <div>
                    <label className="text-gray-500 block mb-0.5">IFSC Code</label>
                    <p className="text-sm font-mono font-bold text-gray-900 bg-white px-2.5 py-1 rounded border border-emerald-200 inline-block">
                      {currentVenue.bankDetails?.ifscCode || 'N/A'}
                    </p>
                  </div>
                  <div>
                    <label className="text-gray-500 block mb-0.5">Account Number</label>
                    <p className="text-sm font-mono font-bold text-gray-900 bg-white px-2.5 py-1 rounded border border-emerald-200 inline-block">
                      {currentVenue.bankDetails?.accountNumber && !String(currentVenue.bankDetails.accountNumber).startsWith('U2FsdGVk')
                        ? currentVenue.bankDetails.accountNumber
                        : (currentVenue.bankDetails?.accountNumber ? 'Encrypted (Open Edit to update)' : 'N/A')}
                    </p>
                  </div>
                  {currentVenue.bankDetails?.bankProofUrl && (
                    <div className="sm:col-span-2 md:col-span-3 pt-1">
                      <label className="text-gray-500 block mb-1">Bank Proof (Passbook / Cancelled Cheque)</label>
                      <a
                        href={currentVenue.bankDetails.bankProofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-white px-3.5 py-2 rounded-lg border border-emerald-300 shadow-xs"
                      >
                        <Download className="w-3.5 h-3.5" /> Download Bank Proof Document
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 10. Rules & Terms Tab */}
          {activeTab === 'rules' && (
            <div className="space-y-4">
              {/* Venue Rules & Policies */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <h3 className="text-sm font-bold mb-3 text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-primary-600" />
                  Venue Rules &amp; Guest Guidelines
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs mb-3">
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">Alcohol Policy:</span>
                    <span className={`font-bold ${currentVenue.rulesAndPolicies?.alcoholAllowed ? 'text-green-700' : 'text-rose-700'}`}>
                      {currentVenue.rulesAndPolicies?.alcoholAllowed ? '✓ Allowed' : '✗ Not Allowed'}
                    </span>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">Smoking Policy:</span>
                    <span className={`font-bold ${currentVenue.rulesAndPolicies?.smokingAllowed ? 'text-green-700' : 'text-rose-700'}`}>
                      {currentVenue.rulesAndPolicies?.smokingAllowed ? '✓ Allowed' : '✗ Not Allowed'}
                    </span>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">Outside Food Allowed:</span>
                    <span className={`font-bold ${currentVenue.rulesAndPolicies?.outsideFoodAllowed ? 'text-green-700' : 'text-rose-700'}`}>
                      {currentVenue.rulesAndPolicies?.outsideFoodAllowed ? '✓ Allowed' : '✗ Not Allowed'}
                    </span>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">Music / DJ Deadline:</span>
                    <span className="font-bold text-gray-800">
                      {currentVenue.rulesAndPolicies?.musicDeadline || '10:00 PM'}
                    </span>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">Firecrackers Policy:</span>
                    <span className={`font-bold ${currentVenue.rulesAndPolicies?.firecrackersAllowed ? 'text-green-700' : 'text-rose-700'}`}>
                      {currentVenue.rulesAndPolicies?.firecrackersAllowed ? '✓ Allowed' : '✗ Not Allowed'}
                    </span>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-gray-500 block mb-1">Pet Friendly:</span>
                    <span className={`font-bold ${currentVenue.rulesAndPolicies?.petFriendly ? 'text-green-700' : 'text-rose-700'}`}>
                      {currentVenue.rulesAndPolicies?.petFriendly ? '✓ Yes' : '✗ No'}
                    </span>
                  </div>
                </div>

                {currentVenue.rulesAndPolicies?.customRules && (
                  <div>
                    <label className="text-xs font-semibold text-gray-500 block mb-1">Custom House Rules</label>
                    <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs text-gray-700 whitespace-pre-line">
                      {currentVenue.rulesAndPolicies.customRules}
                    </div>
                  </div>
                )}
              </div>

              {/* 4-Tier Custom Cancellation Policy */}
              <div className="bg-rose-50/70 p-4 rounded-xl border border-rose-200">
                <h3 className="text-sm font-bold mb-3 text-rose-950 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-rose-600" />
                  4-Tier Custom Cancellation Policy
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-lg border border-rose-100 shadow-xs">
                    <span className="text-gray-500 block mb-1">Tier 1: Before {currentVenue.cancellationPolicy?.tier1?.days || 7} Days</span>
                    <p className="text-base font-bold text-emerald-600">{currentVenue.cancellationPolicy?.tier1?.refundPercent ?? 100}% Refund</p>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-rose-100 shadow-xs">
                    <span className="text-gray-500 block mb-1">Tier 2: Within {currentVenue.cancellationPolicy?.tier2?.days || 3} Days</span>
                    <p className="text-base font-bold text-amber-600">{currentVenue.cancellationPolicy?.tier2?.refundPercent ?? 50}% Refund</p>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-rose-100 shadow-xs">
                    <span className="text-gray-500 block mb-1">Tier 3: Within {currentVenue.cancellationPolicy?.tier3?.hours || 24} Hours</span>
                    <p className="text-base font-bold text-rose-600">{currentVenue.cancellationPolicy?.tier3?.refundPercent ?? 0}% Refund</p>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-rose-100 shadow-xs">
                    <span className="text-gray-500 block mb-1">Tier 4: Event Day / No-Show</span>
                    <p className="text-base font-bold text-rose-700">{currentVenue.cancellationPolicy?.tier4?.refundPercent ?? 0}% Refund</p>
                  </div>
                </div>
              </div>

              {/* Terms Acceptance Badge */}
              <div className="bg-emerald-50/60 p-3.5 rounded-xl border border-emerald-200 flex items-center justify-between text-xs">
                <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  Platform Agreement &amp; Venue Onboarding Terms Accepted
                </span>
                <span className={`px-2.5 py-0.5 rounded-full font-bold ${
                  currentVenue.termsAccepted !== false ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}>
                  {currentVenue.termsAccepted !== false ? '✓ Accepted' : 'Pending'}
                </span>
              </div>
            </div>
          )}

          {/* 11. Reviews Tab */}
          {activeTab === 'reviews' && currentVenue?._id && (
            <div className="space-y-4">
              <VenueReviews venueId={currentVenue._id} />
            </div>
          )}

          {/* Custom Settings Tab (Admin Only) */}
          {activeTab === 'settings' && showActions && isAdminViewer && (currentVenue.status === 'approved' || currentVenue.status === 'suspended') && (
            <div className="space-y-4">
              {/* Effective Settings Preview */}
              {platformSettings && (
                <div className="bg-gray-100 rounded-lg p-3 border border-gray-300">
                  <h3 className="text-xs font-semibold text-gray-600 mb-2">Effective Booking Settings</h3>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white rounded p-2">
                      <span className="text-gray-500 block mb-0.5">Venue GST</span>
                      <span className="font-semibold text-gray-900">
                        CGST {effectiveVenueGST.cgstRate}% + SGST {effectiveVenueGST.sgstRate}%
                      </span>
                      <span className="text-[10px] text-gray-500 block mt-0.5">
                        HSN {effectiveVenueGST.hsnCode} {localCustomGST.enabled ? '(Custom)' : '(Default)'}
                      </span>
                    </div>
                    <div className="bg-white rounded p-2">
                      <span className="text-gray-500 block mb-0.5">Platform Fee</span>
                      <span className="font-semibold text-gray-900">{effectivePlatformFeeLabel}</span>
                      <span className="text-[10px] text-gray-500 block mt-0.5">
                        CGST {effectivePlatformFee.platformCGSTRate}% + SGST {effectivePlatformFee.platformSGSTRate}% {localCustomPlatformFee.enabled ? '(Custom)' : '(Default)'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Custom GST */}
              <div className="bg-white rounded-lg p-4 border border-gray-200">
                <div className="flex items-center justify-between mb-3">
                  <label className="text-sm font-semibold text-gray-700">Custom Venue GST</label>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localCustomGST.enabled}
                      onChange={(e) => setLocalCustomSettings({
                        ...localCustomSettings,
                        customGST: { ...localCustomGST, enabled: e.target.checked }
                      })}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-orange-500"></div>
                  </label>
                </div>
                {localCustomGST.enabled && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs text-gray-500 mb-1.5 block">CGST %</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={localCustomGST.cgstRate}
                        onChange={(e) => setLocalCustomSettings({
                          ...localCustomSettings,
                          customGST: { ...localCustomGST, cgstRate: Number(e.target.value) || 0 }
                        })}
                        className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1.5 block">SGST %</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={localCustomGST.sgstRate}
                        onChange={(e) => setLocalCustomSettings({
                          ...localCustomSettings,
                          customGST: { ...localCustomGST, sgstRate: Number(e.target.value) || 0 }
                        })}
                        className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1.5 block">HSN Code</label>
                      <input
                        type="text"
                        value={localCustomGST.hsnCode}
                        onChange={(e) => setLocalCustomSettings({
                          ...localCustomSettings,
                          customGST: { ...localCustomGST, hsnCode: e.target.value }
                        })}
                        className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Custom Platform Fee */}
              <div className="bg-white rounded-lg p-4 border border-gray-200">
                <div className="flex items-center justify-between mb-3">
                  <label className="text-sm font-semibold text-gray-700">Custom Platform Fee</label>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localCustomPlatformFee.enabled}
                      onChange={(e) => setLocalCustomSettings({
                        ...localCustomSettings,
                        customPlatformFee: { ...localCustomPlatformFee, enabled: e.target.checked }
                      })}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-orange-500"></div>
                  </label>
                </div>
                {localCustomPlatformFee.enabled && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-gray-500 mb-1.5 block">Fee Type</label>
                        <select
                          value={localCustomPlatformFee.feeType}
                          onChange={(e) => setLocalCustomSettings({
                            ...localCustomSettings,
                            customPlatformFee: { ...localCustomPlatformFee, feeType: e.target.value }
                          })}
                          className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                        >
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed">Fixed Amount (₹)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 mb-1.5 block">
                          {localCustomPlatformFee.feeType === 'percentage' ? 'Fee Percentage (%)' : 'Fee Amount (₹)'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step={localCustomPlatformFee.feeType === 'percentage' ? '0.01' : '1'}
                          value={localCustomPlatformFee.feeValue}
                          onChange={(e) => setLocalCustomSettings({
                            ...localCustomSettings,
                            customPlatformFee: { ...localCustomPlatformFee, feeValue: Number(e.target.value) || 0 }
                          })}
                          className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleUpdateSettings}
                  disabled={settingsLoading}
                  className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  {settingsLoading ? 'Saving...' : 'Save Settings Override'}
                </button>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between flex-shrink-0">
          <span className="text-xs text-gray-500">ID: {currentVenue._id}</span>
          <div className="flex items-center gap-2">
            {!isAmbassadorViewer && (
              <button
                onClick={async () => {
                  setPdfLoading(true);
                  try {
                    await downloadVenuePDF(currentVenue, platformSettings);
                  } finally {
                    setPdfLoading(false);
                  }
                }}
                disabled={pdfLoading}
                className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-sm transition-colors"
              >
                {pdfLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{pdfLoading ? 'Generating PDF...' : 'Download Venue PDF'}</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
            >
              Close
            </button>
          </div>
        </div>

      </div>

      {/* ── Modal 1: Status Change with Reason (Reject / Suspend / Custom) ── */}
      {statusModal.open && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 border border-gray-100">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                  statusModal.targetStatus === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-600'
                }`}>
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 capitalize">
                    {statusModal.targetStatus === 'rejected' ? 'Reject Venue Listing' : 'Suspend Venue Listing'}
                  </h3>
                  <p className="text-[11px] text-gray-500">{currentVenue.businessName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStatusModal({ open: false, targetStatus: '', reason: '', customReason: '' })}
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-600 mb-3 leading-relaxed">
              Please specify a reason for marking this venue as <strong className="uppercase text-gray-800">{statusModal.targetStatus}</strong>. This reason will be recorded in audit history and notified to the owner.
            </p>

            {/* Reason Selection Dropdown */}
            <div className="mb-3">
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Select Reason <span className="text-red-500">*</span>
              </label>
              <select
                value={statusModal.reason}
                onChange={(e) => setStatusModal({ ...statusModal, reason: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs bg-white font-medium focus:ring-2 focus:ring-primary-500"
              >
                <option value="">-- Choose a standard reason --</option>
                {(statusModal.targetStatus === 'rejected' ? REJECTION_REASONS : SUSPENSION_REASONS).map((r, idx) => (
                  <option key={idx} value={r}>
                    {r === 'other' ? 'Other / Custom Reason (Specify below)' : r}
                  </option>
                ))}
              </select>
            </div>

            {/* Custom Reason Textarea */}
            {(statusModal.reason === 'other' || statusModal.customReason) && (
              <div className="mb-3">
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Custom Reason Details <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={statusModal.customReason}
                  onChange={(e) => setStatusModal({ ...statusModal, customReason: e.target.value })}
                  placeholder="Enter detailed reason description..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-primary-500 resize-none"
                  rows={3}
                />
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setStatusModal({ open: false, targetStatus: '', reason: '', customReason: '' })}
                className="flex-1 px-3 py-2 border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  submittingAction || 
                  !statusModal.reason || 
                  (statusModal.reason === 'other' && !statusModal.customReason?.trim())
                }
                onClick={() => {
                  const finalReason = statusModal.reason === 'other' 
                    ? statusModal.customReason?.trim() 
                    : (statusModal.customReason?.trim() ? `${statusModal.reason} - ${statusModal.customReason.trim()}` : statusModal.reason);
                  executeStatusChange(statusModal.targetStatus, finalReason);
                }}
                className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-white rounded-xl text-xs font-bold shadow-xs transition-colors disabled:opacity-50 ${
                  statusModal.targetStatus === 'rejected' ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {submittingAction ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Updating...
                  </>
                ) : (
                  `Confirm ${statusModal.targetStatus === 'rejected' ? 'Rejection' : 'Suspension'}`
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal 2: Stop Booking Reason Modal ── */}
      {stopBookingModal.open && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 border border-gray-100">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
                  <PauseCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Stop Online Bookings</h3>
                  <p className="text-[11px] text-gray-500">{currentVenue.businessName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStopBookingModal({ open: false, reason: '', customReason: '' })}
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 mb-3 text-xs text-amber-800 leading-relaxed">
              <span className="font-bold">Notice:</span> Stopping bookings will immediately pause online customer checkouts for this venue across the platform. Default is Allowed.
            </div>

            {/* Reason Selection Dropdown */}
            <div className="mb-3">
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Reason for Stopping Bookings (Optional)
              </label>
              <select
                value={stopBookingModal.reason}
                onChange={(e) => setStopBookingModal({ ...stopBookingModal, reason: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs bg-white font-medium focus:ring-2 focus:ring-primary-500"
              >
                <option value="">-- Choose reason (or type below) --</option>
                {STOP_BOOKING_REASONS.map((r, idx) => (
                  <option key={idx} value={r}>
                    {r === 'other' ? 'Other / Custom Reason (Specify below)' : r}
                  </option>
                ))}
              </select>
            </div>

            {/* Custom Reason / Notes */}
            <div className="mb-3">
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Custom Notes / Reason Details
              </label>
              <textarea
                value={stopBookingModal.customReason}
                onChange={(e) => setStopBookingModal({ ...stopBookingModal, customReason: e.target.value })}
                placeholder="e.g. Under scheduled maintenance until next Monday..."
                className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-primary-500 resize-none"
                rows={3}
              />
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setStopBookingModal({ open: false, reason: '', customReason: '' })}
                className="flex-1 px-3 py-2 border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingAction}
                onClick={() => {
                  const finalReason = stopBookingModal.reason === 'other' 
                    ? stopBookingModal.customReason?.trim() 
                    : (stopBookingModal.customReason?.trim() 
                        ? (stopBookingModal.reason ? `${stopBookingModal.reason} - ${stopBookingModal.customReason.trim()}` : stopBookingModal.customReason.trim())
                        : stopBookingModal.reason);
                  executeToggleBooking(true, finalReason || 'Bookings temporarily stopped by administration');
                }}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
              >
                {submittingAction ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Stopping...
                  </>
                ) : (
                  '🚫 Confirm Stop Booking'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
