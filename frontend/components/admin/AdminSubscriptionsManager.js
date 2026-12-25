'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import { downloadCsv, matchesDateRange } from '@/lib/csvExport';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import {
  Crown,
  Sparkles,
  Zap,
  Users,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  IndianRupee,
  Calendar,
  Filter,
  RefreshCw,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  Sliders,
  RotateCcw,
  Tag,
  ShieldCheck,
  Building2,
  Layers,
  ArrowRight,
  Eye,
  EyeOff,
  Download,
  Ban
} from 'lucide-react';
import { downloadSubscriptionInvoice } from '@/lib/subscriptionInvoice';

export default function AdminSubscriptionsManager({ portalRole = 'owner' }) {
  const { token } = useAuthStore();
  const isVendor = portalRole === 'vendor';
  const entityLabel = isVendor ? 'Service' : 'Venue';
  const partnerLabel = isVendor ? 'Service Vendor' : 'Venue Owner';

  const [activeTab, setActiveTab] = useState('subscribers'); // 'subscribers' | 'plans'

  // Plans Management State
  const [plans, setPlans] = useState([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [newFeatureText, setNewFeatureText] = useState('');
  const [planSaving, setPlanSaving] = useState(false);

  // Subscribers State
  const [subscriptions, setSubscriptions] = useState([]);
  const [stats, setStats] = useState(null);
  const [subscribersLoading, setSubscribersLoading] = useState(true);
  const [filterPlan, setFilterPlan] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Manual Assign Modal
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [ownersList, setOwnersList] = useState([]);
  const [ownersLoading, setOwnersLoading] = useState(false);
  const [ownerSearch, setOwnerSearch] = useState('');
  const [assignForm, setAssignForm] = useState({
    ownerId: '',
    subscriberRole: portalRole,
    venueId: '',
    serviceId: '',
    plan: 'monthly',
    billingCycle: 'monthly',
    durationDays: 30,
    paymentStatus: 'paid',
    includeInRevenue: true,
    manualGrantReason: '',
    adminNote: ''
  });
  const [assigning, setAssigning] = useState(false);
  const [cancelModal, setCancelModal] = useState({ open: false, sub: null, reason: '', submitting: false });

  const handleCancelSubscription = async (e) => {
    e.preventDefault();
    if (!cancelModal.sub || !cancelModal.reason.trim()) return;
    setCancelModal((p) => ({ ...p, submitting: true }));
    setFeedback({ error: '', success: '' });
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/subscriptions/${cancelModal.sub._id}/cancel`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ reason: cancelModal.reason.trim() })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message || 'Subscription stopped successfully', error: '' });
        setCancelModal({ open: false, sub: null, reason: '', submitting: false });
        fetchSubscriptions();
      } else {
        setFeedback({ error: data.message || 'Failed to stop subscription', success: '' });
        setCancelModal((p) => ({ ...p, submitting: false }));
      }
    } catch {
      setFeedback({ error: 'Error stopping subscription', success: '' });
      setCancelModal((p) => ({ ...p, submitting: false }));
    }
  };

  const fetchOwnersList = async () => {
    if (!token) return;
    setOwnersLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/subscription-owners`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.owners)) {
        setOwnersList(data.owners);
      }
    } catch (err) {
      console.error('Fetch owners list error:', err);
    } finally {
      setOwnersLoading(false);
    }
  };

  useEffect(() => {
    if (showAssignModal && token) {
      fetchOwnersList();
    }
  }, [showAssignModal, token]);

  // Feedback notifications
  const [feedback, setFeedback] = useState({ error: '', success: '' });

  // Fetch Dynamic Subscription Plans
  const fetchPlans = async () => {
    try {
      setPlansLoading(true);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/subscription-plans?role=${portalRole}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setPlans(data.plans || []);
      }
    } catch (err) {
      console.error('Fetch plans error:', err);
    } finally {
      setPlansLoading(false);
    }
  };

  // Fetch Subscribers & Stats (scoped strictly to portalRole: 'owner' or 'vendor')
  const fetchSubscriptions = async () => {
    try {
      setSubscribersLoading(true);
      const url = `${process.env.NEXT_PUBLIC_API_URL}/admin/subscriptions?plan=${filterPlan}&subscriberRole=${portalRole}&page=${page}&limit=20`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setSubscriptions(data.subscriptions || []);
        setStats(data.stats);
        setTotalPages(data.pages || 1);
      }
    } catch (err) {
      console.error('Fetch subscriptions error:', err);
    } finally {
      setSubscribersLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchPlans();
      fetchSubscriptions();
    }
  }, [token, portalRole]);

  useEffect(() => {
    if (token && activeTab === 'subscribers') {
      fetchSubscriptions();
    }
  }, [token, filterPlan, page, activeTab, portalRole]);

  // Open Plan Edit Modal
  const handleEditPlan = (plan) => {
    setSelectedPlan({
      ...plan,
      limits: { ...plan.limits },
      features: [...(plan.features || [])]
    });
    setNewFeatureText('');
    setShowPlanModal(true);
  };

  // Open Create Plan Modal
  const handleCreateNewPlan = () => {
    setSelectedPlan({
      planId: `custom-tier-${Date.now().toString().slice(-4)}`,
      name: 'New Custom Tier',
      badge: 'Special',
      subtitle: isVendor ? 'Custom plan for service vendors' : 'Custom plan for venue partners',
      description: 'Exclusive benefits and customized limits',
      regularMonthlyPrice: 599,
      price: 399,
      offerPrice: 399,
      regularAnnualPrice: 5999,
      annualPrice: 3999,
      annualOfferPrice: 3999,
      perVenueMonthlyPrice: 90,
      minVenues: 8,
      durationDays: 30,
      billingCycle: 'monthly',
      limits: {
        maxVenues: 3,
        photosPerVenue: 20,
        videosPerVenue: 10,
        monthlyOnlineBookings: 999999,
        monthlyOfflineBookings: isVendor ? 0 : 999999,
        crm: 'Advanced',
        dashboard: 'Advanced',
        searchVisibility: 'Priority'
      },
      features: [
        `Up to 3 ${entityLabel} listings`,
        `20 Photographs per ${entityLabel.toLowerCase()}`,
        `10 ${entityLabel} videos per ${entityLabel.toLowerCase()}`,
        'Unlimited Online bookings',
        'Priority customer support'
      ],
      isActive: true,
      isHighlighted: false,
      displayOrder: plans.length + 1
    });
    setNewFeatureText('');
    setShowPlanModal(true);
  };

  // Save Plan Changes (Create or Update)
  const handleSavePlan = async (e) => {
    e.preventDefault();
    if (!selectedPlan.name) {
      alert('Plan Name is required');
      return;
    }

    try {
      setPlanSaving(true);
      setFeedback({ error: '', success: '' });

      const isNew = !selectedPlan._id;
      const url = isNew
        ? `${process.env.NEXT_PUBLIC_API_URL}/admin/subscription-plans?role=${portalRole}`
        : `${process.env.NEXT_PUBLIC_API_URL}/admin/subscription-plans/${selectedPlan._id}?role=${portalRole}`;

      const res = await fetch(url, {
        method: isNew ? 'POST' : 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ ...selectedPlan, subscriberRole: portalRole })
      });

      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message || 'Plan saved successfully', error: '' });
        setShowPlanModal(false);
        fetchPlans();
      } else {
        setFeedback({ error: data.message || 'Failed to save plan', success: '' });
      }
    } catch {
      setFeedback({ error: 'Error saving plan', success: '' });
    } finally {
      setPlanSaving(false);
    }
  };

  // Delete Plan
  const handleDeletePlan = async (plan) => {
    if (plan.planId === 'starter') {
      alert('Cannot delete Free Forever Starter plan as it is the default fallback.');
      return;
    }

    if (!window.confirm(`Are you sure you want to delete "${plan.name}"?`)) {
      return;
    }

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/subscription-plans/${plan._id}?role=${portalRole}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        fetchPlans();
      } else {
        setFeedback({ error: data.message || 'Failed to delete plan', success: '' });
      }
    } catch {
      setFeedback({ error: 'Error deleting plan', success: '' });
    }
  };

  // Reset all plans to factory defaults for current role (Venue vs Service)
  const handleResetDefaults = async () => {
    if (!window.confirm(`Reset all ${entityLabel} plans to default Plans.docx configuration? Any custom price or description edits for ${entityLabel}s will be restored.`)) {
      return;
    }

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/subscription-plans/reset-defaults?role=${portalRole}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        fetchPlans();
      } else {
        setFeedback({ error: data.message || 'Failed to reset plans', success: '' });
      }
    } catch {
      setFeedback({ error: 'Error resetting plans', success: '' });
    }
  };

  // Add Feature item to list
  const handleAddFeature = () => {
    if (!newFeatureText.trim()) return;
    setSelectedPlan((prev) => ({
      ...prev,
      features: [...(prev.features || []), newFeatureText.trim()]
    }));
    setNewFeatureText('');
  };

  // Remove Feature item
  const handleRemoveFeature = (idx) => {
    setSelectedPlan((prev) => ({
      ...prev,
      features: prev.features.filter((_, i) => i !== idx)
    }));
  };

  // Manual Assign Plan
  const handleAssignPlan = async (e) => {
    e.preventDefault();
    setAssigning(true);
    setFeedback({ error: '', success: '' });

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/subscriptions/assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(assignForm)
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        setShowAssignModal(false);
        setOwnerSearch('');
        setAssignForm({
          ownerId: '',
          subscriberRole: portalRole,
          venueId: '',
          serviceId: '',
          plan: 'monthly',
          billingCycle: 'monthly',
          durationDays: 30,
          paymentStatus: 'paid',
          includeInRevenue: true,
          manualGrantReason: '',
          adminNote: ''
        });
        fetchSubscriptions();
      } else {
        setFeedback({ error: data.message || 'Failed to assign plan', success: '' });
      }
    } catch {
      setFeedback({ error: 'Error assigning plan', success: '' });
    } finally {
      setAssigning(false);
    }
  };

  const getPlanBadge = (planKey) => {
    switch (planKey) {
      case 'yearly':
      case 'business':
      case 'custom':
        return (
          <span className="px-2.5 py-1 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-black uppercase rounded-lg flex items-center gap-1 w-fit">
            <Crown className="w-3 h-3 text-rose-500" />
            Yearly Plan
          </span>
        );
      case 'half_yearly':
        return (
          <span className="px-2.5 py-1 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-black uppercase rounded-lg flex items-center gap-1 w-fit">
            <Sparkles className="w-3 h-3 text-amber-500" />
            Half Yearly
          </span>
        );
      case 'quarterly':
        return (
          <span className="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-black uppercase rounded-lg flex items-center gap-1 w-fit">
            <Sparkles className="w-3 h-3 text-indigo-500" />
            Quarterly
          </span>
        );
      case 'monthly':
      case 'pro':
        return (
          <span className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-black uppercase rounded-lg flex items-center gap-1 w-fit">
            <Crown className="w-3 h-3 text-emerald-500" />
            Monthly Plan
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-xs font-black uppercase rounded-lg w-fit">
            Free Plan
          </span>
        );
    }
  };

  return (
    <AdminLayout
      title={isVendor ? 'Service Subscriptions & Pricing' : 'Venue Subscriptions & Pricing'}
      subtitle={
        isVendor
          ? 'Monitor vendor service memberships, assign plans & configure service subscription tiers'
          : 'Monitor venue owner memberships, assign plans & configure venue subscription tiers'
      }
    >
      <PermissionGuard permission={isVendor ? 'serviceSubscriptions' : 'subscriptions'}>
      <div className="space-y-6 pb-12">

        {/* Feedback Alert */}
        {feedback.error && (
          <div className="p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-2xl flex items-center justify-between gap-3 text-red-700 dark:text-red-300 text-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{feedback.error}</span>
            </div>
            <button onClick={() => setFeedback({ ...feedback, error: '' })}><X className="w-4 h-4" /></button>
          </div>
        )}
        {feedback.success && (
          <div className="p-4 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 rounded-2xl flex items-center justify-between gap-3 text-green-700 dark:text-green-300 text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{feedback.success}</span>
            </div>
            <button onClick={() => setFeedback({ ...feedback, success: '' })}><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* Tab Navigation Switch */}
        <div className="flex items-center justify-between bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('subscribers')}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'subscribers'
                  ? 'bg-primary-600 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Users className="w-4 h-4" />
              {entityLabel} Subscribers &amp; Assign
            </button>
            <button
              onClick={() => setActiveTab('plans')}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'plans'
                  ? 'bg-primary-600 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Sliders className="w-4 h-4" />
              Dynamic Plans Manager ({plans.length})
            </button>
          </div>

          {activeTab === 'plans' ? (
            <div className="flex items-center gap-2">
              <button
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl transition-all"
                title="Restore default plans from Excel configuration"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
              <button
                onClick={handleCreateNewPlan}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white text-xs font-bold rounded-xl shadow-sm transition-all"
              >
                <Plus className="w-4 h-4" />
                Add New Plan
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                setAssignForm((p) => ({
                  ...p,
                  subscriberRole: portalRole,
                  ownerId: '',
                  venueId: '',
                  serviceId: '',
                  includeInRevenue: true,
                  manualGrantReason: ''
                }));
                setShowAssignModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white text-xs font-bold rounded-xl shadow-sm transition-all"
            >
              <Plus className="w-4 h-4" />
              Assign Plan to {partnerLabel}
            </button>
          )}
        </div>

        {/* TAB 1: DYNAMIC PLANS MANAGER */}
        {activeTab === 'plans' && (
          <div className="space-y-6">
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-bold mb-0.5">Live Dynamic Plans Sync ({entityLabel} &amp; Partner Portals)</p>
                <p className="text-amber-800 dark:text-amber-300/80 leading-relaxed">
                  Har plan ki <strong>Pricing Value (Offer &amp; Regular)</strong>, <strong>Description &amp; Subtitle</strong>, aur <strong>Limits / Features</strong> yahan se change karne par turant {partnerLabel} ke subscription page aur checkout order me dynamically update ho jayegi!
                </p>
              </div>
            </div>

            {/* Plans Grid */}
            {plansLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-96 bg-slate-200 dark:bg-slate-800 rounded-3xl" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch pt-6">
                {plans.map((p, planIdx) => {
                  const key = String(p.planId || p.id || '').toLowerCase();
                  const isRec = Boolean(p.isHighlighted || key === 'pro');
                  const tierPalette = isRec
                    ? {
                        shell: 'border-2 border-amber-400 bg-white dark:bg-slate-900 shadow-[0_22px_50px_-14px_rgba(245,158,11,0.38)] ring-4 ring-amber-400/20 lg:-translate-y-2',
                        topBar: 'from-amber-400 via-orange-500 to-rose-500',
                        headerBg: 'bg-gradient-to-b from-amber-50/90 via-orange-50/35 to-transparent dark:from-amber-950/35 dark:via-slate-900',
                        badge: 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 text-white shadow-lg ring-2 ring-white dark:ring-slate-900 text-xs px-5 py-1.5 -top-4',
                        accentText: 'text-amber-600 dark:text-amber-400',
                        priceBox: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-800/60',
                        btn: 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 hover:brightness-105 text-white shadow-md shadow-amber-500/25',
                      }
                    : key === 'starter'
                    ? {
                        shell: 'border border-emerald-200/90 dark:border-emerald-800/60 bg-white dark:bg-slate-900 shadow-sm hover:shadow-lg',
                        topBar: 'from-emerald-400 to-teal-500',
                        headerBg: 'bg-gradient-to-b from-emerald-50/80 to-transparent dark:from-emerald-950/25',
                        badge: 'bg-emerald-600 text-white shadow text-[11px] px-4 py-1 -top-3.5 ring-2 ring-white dark:ring-slate-900',
                        accentText: 'text-emerald-600 dark:text-emerald-400',
                        priceBox: 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-800/50',
                        btn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
                      }
                    : key === 'business'
                    ? {
                        shell: 'border border-indigo-200/90 dark:border-indigo-800/60 bg-white dark:bg-slate-900 shadow-sm hover:shadow-lg',
                        topBar: 'from-indigo-500 via-violet-500 to-purple-600',
                        headerBg: 'bg-gradient-to-b from-indigo-50/80 to-transparent dark:from-indigo-950/25',
                        badge: 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow text-[11px] px-4 py-1 -top-3.5 ring-2 ring-white dark:ring-slate-900',
                        accentText: 'text-indigo-600 dark:text-indigo-400',
                        priceBox: 'bg-indigo-50/60 dark:bg-indigo-950/20 border-indigo-200/60 dark:border-indigo-800/50',
                        btn: 'bg-indigo-600 hover:bg-indigo-700 text-white',
                      }
                    : {
                        shell: 'border border-amber-300 dark:border-amber-700 bg-gradient-to-b from-amber-50/70 to-white dark:bg-slate-900 shadow-sm hover:shadow-lg',
                        topBar: 'from-amber-500 via-orange-400 to-rose-500',
                        headerBg: 'bg-gradient-to-b from-amber-50/90 to-transparent dark:from-slate-800/60',
                        badge: 'bg-amber-400 text-slate-950 shadow text-[11px] px-4 py-1 -top-3.5 ring-2 ring-white dark:ring-slate-900',
                        accentText: 'text-amber-700 dark:text-amber-300',
                        priceBox: 'bg-amber-50/70 dark:bg-slate-800/60 border-amber-200 dark:border-slate-700',
                        btn: 'bg-rose-600 hover:bg-rose-700 text-white',
                      };

                  const moSavePct = p.regularMonthlyPrice > p.price && p.regularMonthlyPrice > 0
                    ? Math.round(((p.regularMonthlyPrice - p.price) / p.regularMonthlyPrice) * 100)
                    : 0;

                  return (
                  <div
                    key={p._id || p.planId}
                    className={`rounded-3xl relative flex flex-col justify-between transition-all duration-300 ${tierPalette.shell}`}
                  >
                    {/* Centered Top Tier Pill */}
                    {(p.badge || isRec) && (
                      <span className={`absolute z-10 left-1/2 -translate-x-1/2 font-black uppercase tracking-wider rounded-full inline-flex items-center gap-1.5 whitespace-nowrap ${tierPalette.badge}`}>
                        {isRec && <Sparkles className="w-3.5 h-3.5 text-amber-100" />}
                        {p.badge || 'MOST POPULAR • RECOMMENDED'}
                      </span>
                    )}

                    {/* Top Gradient Bar */}
                    <div className={`h-2 w-full rounded-t-[22px] bg-gradient-to-r ${tierPalette.topBar}`} />

                    <div className="flex-1 flex flex-col justify-between">
                      {/* Header Band */}
                      <div className={`px-6 pt-5 pb-4 ${tierPalette.headerBg}`}>
                        <div className="flex items-center justify-between mb-3">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                            p.isActive !== false
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800'
                          }`}>
                            ● {p.isActive !== false ? 'Active' : 'Disabled'}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400">#{p.displayOrder ?? (planIdx + 1)}</span>
                        </div>

                        <h3 className="text-xl font-black tracking-tight text-slate-900 dark:text-white uppercase">{p.name}</h3>
                        <p className={`text-xs font-semibold mt-1 line-clamp-2 min-h-[32px] ${tierPalette.accentText}`}>
                          {p.subtitle || p.description || 'Flexible rental management tier'}
                        </p>
                      </div>

                      <div className="px-6 pb-6 space-y-4 flex-1 flex flex-col justify-between">
                        {/* Pricing Display Card */}
                        <div className={`p-4 rounded-2xl border ${tierPalette.priceBox}`}>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-baseline gap-1">
                                <span className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                                  ₹{Number(p.offerPrice ?? p.price ?? 0).toLocaleString('en-IN')}
                                </span>
                                <span className="text-xs font-semibold text-slate-500">
                                  {p.planId === 'free' ? '/Forever' : `/ ${p.durationDays || 30}d`}
                                </span>
                              </div>
                              {p.regularMonthlyPrice > (p.offerPrice ?? p.price ?? 0) && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                                  50% OFF
                                </span>
                              )}
                            </div>
                            {p.regularMonthlyPrice > (p.offerPrice ?? p.price ?? 0) && (
                              <p className="text-xs text-slate-400 line-through">₹{Number(p.regularMonthlyPrice).toLocaleString('en-IN')}/- regular</p>
                            )}
                          </div>
                        </div>

                        {/* Compact 2x2 Limits Grid */}
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 border border-slate-100 dark:border-slate-800">
                            <p className="text-[10px] font-semibold text-slate-400 uppercase">{entityLabel}s</p>
                            <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                              {p.limits?.maxVenues >= 99999 ? 'Unlimited' : `Up to ${p.limits?.maxVenues || 1}`}
                            </p>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 border border-slate-100 dark:border-slate-800">
                            <p className="text-[10px] font-semibold text-slate-400 uppercase">Bookings</p>
                            <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                              {p.limits?.monthlyOnlineBookings == null || p.limits?.monthlyOnlineBookings >= 99999 ? 'Unlimited' : `${p.limits.monthlyOnlineBookings}/mo`}
                            </p>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 border border-slate-100 dark:border-slate-800">
                            <p className="text-[10px] font-semibold text-slate-400 uppercase">Media / {entityLabel}</p>
                            <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">{p.limits?.photosPerVenue}P • {p.limits?.videosPerVenue}V</p>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 border border-slate-100 dark:border-slate-800">
                            <p className="text-[10px] font-semibold text-slate-400 uppercase">Visibility</p>
                            <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">{p.limits?.searchVisibility || 'Standard'}</p>
                          </div>
                        </div>

                        {/* Included Features */}
                        <div className="flex-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                            Key Benefits ({p.features?.length || 0})
                          </p>
                          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                            {(p.features || []).slice(0, 5).map((feat, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                                <span className="line-clamp-1">{feat}</span>
                              </li>
                            ))}
                            {(p.features?.length || 0) > 5 && (
                              <li className="text-[11px] font-semibold text-slate-400 pl-6">
                                + {p.features.length - 5} more included
                              </li>
                            )}
                          </ul>
                        </div>

                        {/* Action Buttons */}
                        <div className="pt-2 flex items-center gap-2">
                          <button
                            onClick={() => handleEditPlan(p)}
                            className={`flex-1 py-2.5 px-3 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 ${tierPalette.btn}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            Edit Plan Values
                          </button>

                          {p.planId !== 'starter' && (
                            <button
                              onClick={() => handleDeletePlan(p)}
                              className="p-2.5 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-all"
                              title="Delete Plan"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SUBSCRIBERS DIRECTORY & ASSIGN */}
        {activeTab === 'subscribers' && (
          <div className="space-y-6">
            {/* Top 4 KPI Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider">Active {entityLabel} Plans</span>
                  <Users className="w-4 h-4 text-primary-500" />
                </div>
                <p className="text-2xl font-black text-slate-900 dark:text-white">
                  {stats?.totalActive || 0}
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider">Monthly &amp; Quarterly</span>
                  <Crown className="w-4 h-4 text-emerald-500" />
                </div>
                <p className="text-2xl font-black text-emerald-600">
                  {(stats?.monthlyCount || 0) + (stats?.quarterlyCount || 0)}
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider">Half Yearly &amp; Yearly</span>
                  <Sparkles className="w-4 h-4 text-rose-500" />
                </div>
                <p className="text-2xl font-black text-rose-600">
                  {(stats?.halfYearlyCount || 0) + (stats?.yearlyCount || 0)}
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider">{entityLabel} Sub Revenue</span>
                  <IndianRupee className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-2xl font-black text-slate-900 dark:text-white">
                  ₹{(stats?.totalRevenue || 0).toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider pl-1">Filter Plan:</span>
                {['all', 'free', 'monthly', 'quarterly', 'half_yearly', 'yearly'].map((p) => (
                  <button
                    key={p}
                    onClick={() => {
                      setFilterPlan(p);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-all ${
                      filterPlan === p
                        ? 'bg-primary-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {p.replace('_', ' ')}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadCsv(
                    isVendor ? 'admin-service-subscriptions' : 'admin-venue-subscriptions',
                    ['Sr. No.', partnerLabel, entityLabel, 'Email', 'Phone', 'Plan', 'Billing Cycle', 'Amount', 'Start Date', 'Expiry Date', 'Status'],
                    subscriptions.map((sub, i) => [
                      i + 1,
                      sub.owner?.name || '',
                      sub.service?.title || sub.venue?.businessName || '',
                      sub.owner?.email || '',
                      sub.owner?.phone || '',
                      sub.plan || '',
                      sub.billingCycle || 'monthly',
                      sub.totalAmount || sub.amount || 0,
                      sub.startDate ? new Date(sub.startDate).toLocaleDateString('en-IN') : '',
                      sub.expiryDate ? new Date(sub.expiryDate).toLocaleDateString('en-IN') : '',
                      sub.status || '',
                    ])
                  )}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  Export CSV
                </button>
                <button
                  onClick={fetchSubscriptions}
                  className="p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                  title="Refresh"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Subscriptions Table */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3.5">Sr. No.</th>
                      <th className="px-4 py-3.5">{partnerLabel} Details</th>
                      <th className="px-4 py-3.5">Subscription Plan</th>
                      <th className="px-4 py-3.5">Cycle &amp; Amount</th>
                      <th className="px-4 py-3.5">Payment / Source</th>
                      <th className="px-4 py-3.5">Start Date</th>
                      <th className="px-4 py-3.5">Expiry Date</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5 text-right">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {subscribersLoading ? (
                      <tr>
                        <td colSpan={9} className="text-center py-12 text-slate-400">
                          Loading subscriptions...
                        </td>
                      </tr>
                    ) : subscriptions.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="text-center py-12 text-slate-400">
                          No subscriptions found in this category.
                        </td>
                      </tr>
                    ) : (
                      subscriptions.map((sub, idx) => (
                        <tr key={sub._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3.5 font-semibold text-slate-500">{idx + 1}</td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="font-bold text-slate-900 dark:text-white">{sub.owner?.name || 'Partner'}</p>
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                sub.subscriberRole === 'vendor'
                                  ? 'bg-purple-100 text-purple-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}>
                                {sub.subscriberRole === 'vendor' ? 'Vendor' : 'Owner'}
                              </span>
                            </div>
                            {sub.owner?.userId && (
                              <span className="inline-block text-[10px] font-mono font-bold text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded mt-0.5">
                                {sub.owner.userId}
                              </span>
                            )}
                            <p className="text-[11px] text-slate-400">{sub.owner?.email} • {sub.owner?.phone}</p>
                            {(sub.venue?.businessName || sub.service?.title) && (
                              <p className="text-[11px] font-bold text-rose-600 mt-0.5">
                                {sub.service ? `Service: ${sub.service.title}` : `Venue: ${sub.venue.businessName}`}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            {getPlanBadge(sub.plan)}
                            {sub.customVenuesCount ? (
                              <p className="text-[10px] text-amber-700 font-semibold mt-0.5">{sub.customVenuesCount} Venues</p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-slate-800 dark:text-slate-200">
                              ₹{(sub.totalAmount ?? sub.amount ?? 0).toLocaleString('en-IN')}
                            </p>
                            <p className="text-[10px] text-slate-400 capitalize">{sub.billingCycle || 'Monthly'}</p>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              sub.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'
                            }`}>
                              {sub.paymentStatus || 'free'}
                            </span>
                            {sub.includeInRevenue === false && (
                              <span className="ml-1 inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold uppercase">
                                Non-Revenue
                              </span>
                            )}
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {sub.source === 'admin' ? 'Admin Assigned' : sub.paymentDetails?.razorpay_payment_id ? `RZP: ${sub.paymentDetails.razorpay_payment_id.slice(-8)}` : 'Standard'}
                              {sub.coupon?.code ? ` • Coupon: ${sub.coupon.code}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400">
                            {new Date(sub.startDate || sub.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric'
                            })}
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400">
                            {sub.expiryDate ? (
                              new Date(sub.expiryDate).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric'
                              })
                            ) : (
                              <span className="text-slate-400 italic">No Expiry (Free)</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              sub.status === 'active'
                                ? 'bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-300'
                                : sub.status === 'cancelled'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                            }`}>
                              {sub.status}
                            </span>
                            {sub.cancelReason && (
                              <p className="text-[10px] text-rose-600 mt-0.5 max-w-[140px] truncate" title={sub.cancelReason}>
                                {sub.cancelReason}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => downloadSubscriptionInvoice(sub)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-primary-50 text-slate-700 hover:text-primary-700 font-semibold text-[11px] transition-colors"
                                title="Download Invoice PDF"
                              >
                                <Download className="w-3.5 h-3.5" />
                                PDF
                              </button>
                              {sub.status === 'active' && (
                                <button
                                  type="button"
                                  onClick={() => setCancelModal({ open: true, sub, reason: '', submitting: false })}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white font-semibold text-[11px] transition-colors"
                                  title="Stop / Cancel Subscription"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  Stop
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== MODAL: DYNAMIC PLAN EDITOR ==================== */}
        {showPlanModal && selectedPlan && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 md:p-8 space-y-6 shadow-2xl border border-slate-200 dark:border-slate-800 animate-scale-up">
              
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Sliders className="w-5 h-5 text-primary-600" />
                    {selectedPlan._id ? `Edit Plan: ${selectedPlan.name}` : 'Create New Subscription Plan'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure pricing values, plan description, limits, and dynamic services list.
                  </p>
                </div>
                <button
                  onClick={() => setShowPlanModal(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSavePlan} className="space-y-6">

                {/* Section 1: Basic Information & Badges */}
                <div className="space-y-4">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-primary-500" />
                    1. Basic Plan Details
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                        Plan Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={selectedPlan.name}
                        onChange={(e) => setSelectedPlan({ ...selectedPlan, name: e.target.value })}
                        placeholder="e.g. Pro Plan"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                        Badge Text (Optional)
                      </label>
                      <input
                        type="text"
                        value={selectedPlan.badge || ''}
                        onChange={(e) => setSelectedPlan({ ...selectedPlan, badge: e.target.value })}
                        placeholder="e.g. Recommended, Best Value"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                        Display Order
                      </label>
                      <input
                        type="number"
                        value={selectedPlan.displayOrder ?? 0}
                        onChange={(e) => setSelectedPlan({ ...selectedPlan, displayOrder: Number(e.target.value) })}
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                      Subtitle / Tagline
                    </label>
                    <input
                      type="text"
                      value={selectedPlan.subtitle || ''}
                      onChange={(e) => setSelectedPlan({ ...selectedPlan, subtitle: e.target.value })}
                      placeholder={`e.g. For growing ${entityLabel.toLowerCase()} businesses seeking max bookings`}
                      className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                      Plan Description
                    </label>
                    <textarea
                      rows={2}
                      value={selectedPlan.description || ''}
                      onChange={(e) => setSelectedPlan({ ...selectedPlan, description: e.target.value })}
                      placeholder={`Detailed description shown to ${partnerLabel.toLowerCase()}s`}
                      className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>

                  {/* Highlight & Active Toggles */}
                  <div className="flex items-center gap-6 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={selectedPlan.isActive}
                        onChange={(e) => setSelectedPlan({ ...selectedPlan, isActive: e.target.checked })}
                        className="w-4 h-4 accent-primary-600 rounded"
                      />
                      Active &amp; Available for Purchase
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={selectedPlan.isHighlighted}
                        onChange={(e) => setSelectedPlan({ ...selectedPlan, isHighlighted: e.target.checked })}
                        className="w-4 h-4 accent-primary-600 rounded"
                      />
                      Highlight Card (Featured / Recommended)
                    </label>
                  </div>
                </div>

                <hr className="border-slate-100 dark:border-slate-800" />

                {/* Section 2: Pricing & Plan Values */}
                <div className="space-y-4">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <IndianRupee className="w-3.5 h-3.5 text-emerald-500" />
                    2. Plan Pricing &amp; Value (₹ INR)
                  </h4>

                  {selectedPlan.planId === 'custom' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-amber-50/60 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-900">
                      <div>
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                          Per {entityLabel} Monthly Price (₹)
                        </label>
                        <input
                          type="number"
                          value={selectedPlan.perVenueMonthlyPrice ?? 90}
                          onChange={(e) => setSelectedPlan({ ...selectedPlan, perVenueMonthlyPrice: Number(e.target.value) })}
                          className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-black text-slate-900 dark:text-white"
                        />
                        <p className="text-[10px] text-slate-400 mt-1">Multiplied by {entityLabel.toLowerCase()}s count selected in slider</p>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                          Minimum {entityLabel}s Count Required
                        </label>
                        <input
                          type="number"
                          value={selectedPlan.minVenues ?? 8}
                          onChange={(e) => setSelectedPlan({ ...selectedPlan, minVenues: Number(e.target.value) })}
                          className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-black text-slate-900 dark:text-white"
                        />
                        <p className="text-[10px] text-slate-400 mt-1">Default minimum is 8 {entityLabel.toLowerCase()}s</p>
                      </div>
                    </div>
                  ) : ['free', 'monthly', 'quarterly', 'half_yearly', 'yearly'].includes(selectedPlan.planId) ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 mb-1 block">
                          Regular / Strike Price (₹)
                        </label>
                        <input
                          type="number"
                          value={selectedPlan.regularMonthlyPrice ?? 0}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setSelectedPlan({
                              ...selectedPlan,
                              regularMonthlyPrice: val,
                              regularAnnualPrice: val
                            });
                          }}
                          placeholder="e.g. 1000"
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-emerald-600 mb-1 block">
                          Offer / Pack Price (₹) *
                        </label>
                        <input
                          type="number"
                          value={selectedPlan.price ?? 0}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setSelectedPlan({
                              ...selectedPlan,
                              price: val,
                              offerPrice: val,
                              annualPrice: val
                            });
                          }}
                          placeholder="e.g. 499"
                          className="w-full px-3.5 py-2 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-black text-emerald-700 dark:text-emerald-300"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-500 mb-1 block">
                          Duration (Days)
                        </label>
                        <input
                          type="number"
                          value={selectedPlan.durationDays ?? 30}
                          onChange={(e) => setSelectedPlan({ ...selectedPlan, durationDays: Number(e.target.value) })}
                          placeholder="e.g. 30"
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 mb-1 block">
                          Monthly Regular Price (₹)
                        </label>
                        <input
                          type="number"
                          value={selectedPlan.regularMonthlyPrice ?? 0}
                          onChange={(e) => setSelectedPlan({ ...selectedPlan, regularMonthlyPrice: Number(e.target.value) })}
                          placeholder="e.g. 499"
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-emerald-600 mb-1 block">
                          Monthly Offer Price (₹) *
                        </label>
                        <input
                          type="number"
                          value={selectedPlan.price ?? 0}
                          onChange={(e) => setSelectedPlan({ ...selectedPlan, price: Number(e.target.value) })}
                          placeholder="e.g. 299"
                          className="w-full px-3.5 py-2 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-black text-emerald-700 dark:text-emerald-300"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-500 mb-1 block">
                          Annual Regular Price (₹)
                        </label>
                        <input
                          type="number"
                          value={selectedPlan.regularAnnualPrice ?? 0}
                          onChange={(e) => setSelectedPlan({ ...selectedPlan, regularAnnualPrice: Number(e.target.value) })}
                          placeholder="e.g. 5988"
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-emerald-600 mb-1 block">
                          Annual Offer Price (₹) *
                        </label>
                        <input
                          type="number"
                          value={selectedPlan.annualPrice ?? 0}
                          onChange={(e) => setSelectedPlan({ ...selectedPlan, annualPrice: Number(e.target.value) })}
                          placeholder="e.g. 2999"
                          className="w-full px-3.5 py-2 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-black text-emerald-700 dark:text-emerald-300"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <hr className="border-slate-100 dark:border-slate-800" />

                {/* Section 3: Quotas & Feature Limits */}
                <div className="space-y-4">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-blue-500" />
                    3. Quotas &amp; Limits Configuration
                  </h4>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">Max {entityLabel}s</label>
                      <input
                        type="number"
                        value={selectedPlan.limits?.maxVenues ?? 1}
                        onChange={(e) => setSelectedPlan({
                          ...selectedPlan,
                          limits: { ...selectedPlan.limits, maxVenues: Number(e.target.value) }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">Photos / {entityLabel}</label>
                      <input
                        type="number"
                        value={selectedPlan.limits?.photosPerVenue ?? 5}
                        onChange={(e) => setSelectedPlan({
                          ...selectedPlan,
                          limits: { ...selectedPlan.limits, photosPerVenue: Number(e.target.value) }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">Videos / {entityLabel}</label>
                      <input
                        type="number"
                        value={selectedPlan.limits?.monthlyMediaVideos ?? selectedPlan.limits?.videosPerVenue ?? 3}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setSelectedPlan({
                            ...selectedPlan,
                            limits: {
                              ...selectedPlan.limits,
                              videosPerVenue: val,
                              monthlyMediaVideos: val
                            }
                          });
                        }}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">Online Bookings/Mo</label>
                      <input
                        type="number"
                        value={selectedPlan.limits?.monthlyOnlineBookings ?? 3}
                        onChange={(e) => setSelectedPlan({
                          ...selectedPlan,
                          limits: { ...selectedPlan.limits, monthlyOnlineBookings: Number(e.target.value) }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                      />
                      <span className="text-[10px] text-slate-400">999999 for Unlimited</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {!isVendor && (
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 mb-1 block">Offline Bookings/Mo</label>
                        <input
                          type="number"
                          value={selectedPlan.limits?.monthlyOfflineBookings ?? 0}
                          onChange={(e) => setSelectedPlan({
                            ...selectedPlan,
                            limits: { ...selectedPlan.limits, monthlyOfflineBookings: Number(e.target.value) }
                          })}
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                        />
                      </div>
                    )}

                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">Social Photos / Mo</label>
                      <input
                        type="number"
                        value={selectedPlan.limits?.monthlyMediaPhotos ?? 0}
                        onChange={(e) => setSelectedPlan({
                          ...selectedPlan,
                          limits: { ...selectedPlan.limits, monthlyMediaPhotos: Number(e.target.value) }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">Push Notifications/Mo</label>
                      <input
                        type="number"
                        value={selectedPlan.limits?.monthlyPushNotifications ?? 0}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setSelectedPlan({
                            ...selectedPlan,
                            limits: {
                              ...selectedPlan.limits,
                              monthlyPushNotifications: val,
                              pushNotifications: val > 0
                            }
                          });
                        }}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">Search Boost Score</label>
                      <input
                        type="number"
                        value={selectedPlan.limits?.searchBoost ?? 1}
                        onChange={(e) => setSelectedPlan({
                          ...selectedPlan,
                          limits: { ...selectedPlan.limits, searchBoost: Number(e.target.value) }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">CRM Level</label>
                      <select
                        value={selectedPlan.limits?.crm || 'Basic'}
                        onChange={(e) => setSelectedPlan({
                          ...selectedPlan,
                          limits: { ...selectedPlan.limits, crm: e.target.value }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                      >
                        <option value="Limited">Limited CRM</option>
                        <option value="Basic">Basic CRM</option>
                        <option value="Advanced">Advanced CRM</option>
                        <option value="Enterprise">Enterprise CRM</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">Dashboard Access</label>
                      <select
                        value={selectedPlan.limits?.dashboard || 'Basic'}
                        onChange={(e) => setSelectedPlan({
                          ...selectedPlan,
                          limits: { ...selectedPlan.limits, dashboard: e.target.value }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                      >
                        <option value="Basic">Basic Dashboard</option>
                        <option value="Advanced">Advanced Dashboard</option>
                        <option value="Role-Based">Role-based Multi-user</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-500 mb-1 block">Search Visibility</label>
                      <select
                        value={selectedPlan.limits?.searchVisibility || 'Standard'}
                        onChange={(e) => setSelectedPlan({
                          ...selectedPlan,
                          limits: { ...selectedPlan.limits, searchVisibility: e.target.value }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                      >
                        <option value="Standard">Standard Visibility</option>
                        <option value="Ranked + Limited Promo">Ranked + Limited Promo</option>
                        <option value="High Search Ranking">High Search Ranking</option>
                        <option value="Priority Placement">Priority Placement</option>
                        <option value="Top Priority Placement">Top Priority Placement</option>
                        <option value="Priority">Priority Ranking</option>
                        <option value="Top Tier">Top Tier / Featured</option>
                        {selectedPlan.limits?.searchVisibility &&
                          !['Standard', 'Ranked + Limited Promo', 'High Search Ranking', 'Priority Placement', 'Top Priority Placement', 'Priority', 'Top Tier'].includes(selectedPlan.limits.searchVisibility) && (
                            <option value={selectedPlan.limits.searchVisibility}>{selectedPlan.limits.searchVisibility}</option>
                          )}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 bg-slate-50/70 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                    {[
                      { key: 'allowNewListing', label: `Allow New ${entityLabel}s` },
                      { key: 'mediaIsMonthly', label: 'Monthly Media Quota' },
                      { key: 'verifiedBadge', label: 'Verified Badge' },
                      { key: 'trustedBadge', label: 'Trusted Badge' },
                      { key: 'allowEnquiries', label: 'Enquiries & Leads' },
                      { key: 'allowCoupons', label: 'Coupons & Offers' },
                      { key: 'allowMultiStaff', label: 'Multi-Staff Access' },
                      { key: 'allowRoleAccess', label: 'Role-Based Access' }
                    ].map(({ key, label }) => (
                      <label key={key} className="flex items-center gap-2 cursor-pointer text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedPlan.limits?.[key])}
                          onChange={(e) => setSelectedPlan({
                            ...selectedPlan,
                            limits: { ...selectedPlan.limits, [key]: e.target.checked }
                          })}
                          className="w-3.5 h-3.5 accent-primary-600 rounded"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>

                <hr className="border-slate-100 dark:border-slate-800" />

                {/* Section 4: Dynamic Services & Features List */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-primary-500" />
                      4. Plan {entityLabel} Benefits &amp; Features List ({selectedPlan.features?.length || 0})
                    </h4>
                    <span className="text-[11px] text-slate-400">{isVendor ? 'Vendors' : 'Owners'} will see these bullet points</span>
                  </div>

                  {/* Add New Feature Row */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newFeatureText}
                      onChange={(e) => setNewFeatureText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddFeature();
                        }
                      }}
                      placeholder="Add a new service or feature bullet point (e.g. Dedicated Account Manager)..."
                      className="flex-1 px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddFeature}
                      className="px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-sm"
                    >
                      <Plus className="w-4 h-4" /> Add
                    </button>
                  </div>

                  {/* List of Features */}
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {(selectedPlan.features || []).map((feat, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 p-2 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-800 text-xs"
                      >
                        <div className="flex items-center gap-2 flex-1">
                          <Check className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                          <input
                            type="text"
                            value={feat}
                            onChange={(e) => {
                              const updated = [...selectedPlan.features];
                              updated[idx] = e.target.value;
                              setSelectedPlan({ ...selectedPlan, features: updated });
                            }}
                            className="w-full bg-transparent border-none outline-none text-xs font-medium text-slate-800 dark:text-slate-200"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveFeature(idx)}
                          className="p-1 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                          title="Remove Feature"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Form Actions */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowPlanModal(false)}
                    className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={planSaving}
                    className="px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-md disabled:opacity-50"
                  >
                    {planSaving ? 'Saving Changes...' : 'Save Plan Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Manually Assign Plan */}
        {showAssignModal && (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 animate-scale-up max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">Assign Plan to {partnerLabel}</h3>
                  <p className="text-xs text-slate-500">
                    Search by {partnerLabel.toLowerCase()} name, {entityLabel.toLowerCase()} name, RM ID, email or phone and assign plan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAssignModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleAssignPlan} className="space-y-4 pt-1">
                {(() => {
                  const q = ownerSearch.trim().toLowerCase();
                  const roleScopedOwners = ownersList.filter((o) =>
                    isVendor
                      ? (o.role === 'vendor' || (Array.isArray(o.services) && o.services.length > 0))
                      : (o.role !== 'vendor' || (Array.isArray(o.venues) && o.venues.length > 0))
                  );
                  const filteredOwners = roleScopedOwners.filter((o) => {
                    if (!q) return true;
                    return (
                      o.name?.toLowerCase().includes(q) ||
                      o.userId?.toLowerCase().includes(q) ||
                      o.email?.toLowerCase().includes(q) ||
                      o.phone?.includes(q) ||
                      (isVendor
                        ? o.serviceTitles?.some((st) => st.toLowerCase().includes(q))
                        : (o.venueNames?.some((vn) => vn.toLowerCase().includes(q)) || o.venueIds?.some((vid) => vid.toLowerCase().includes(q))))
                    );
                  });
                  const selectedPartner = roleScopedOwners.find((o) => o._id === assignForm.ownerId) || null;
                  const partnerEntities = isVendor ? (selectedPartner?.services || []) : (selectedPartner?.venues || []);

                  const handlePartnerSelect = (id) => {
                    const pObj = roleScopedOwners.find((o) => o._id === id);
                    setAssignForm((p) => ({
                      ...p,
                      ownerId: id,
                      subscriberRole: portalRole,
                      venueId: !isVendor ? (pObj?.venues?.[0]?._id || '') : '',
                      serviceId: isVendor ? (pObj?.services?.[0]?._id || '') : ''
                    }));
                  };

                  return (
                    <div className="space-y-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block">
                          Search &amp; Select {partnerLabel} *
                        </label>
                        <input
                          type="text"
                          placeholder={`Type ${partnerLabel.toLowerCase()} or ${entityLabel.toLowerCase()} name, RM ID, email or phone...`}
                          value={ownerSearch}
                          onChange={(e) => setOwnerSearch(e.target.value)}
                          className="w-full px-3.5 py-2 mb-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary-500"
                        />
                        {q && (
                          <div className="mb-2 flex flex-wrap items-center gap-1.5">
                            {filteredOwners.length === 0 ? (
                              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                                No matching {partnerLabel.toLowerCase()} or {entityLabel.toLowerCase()} found for &quot;{ownerSearch}&quot;.
                              </span>
                            ) : (
                              filteredOwners.slice(0, 6).map((o) => {
                                const isSelected = assignForm.ownerId === o._id;
                                const tag = isVendor ? o.serviceTitles?.[0] : o.venueNames?.[0];
                                return (
                                  <button
                                    key={o._id}
                                    type="button"
                                    onClick={() => handlePartnerSelect(o._id)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors text-left ${
                                      isSelected
                                        ? 'bg-primary-600 text-white border-primary-600'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-primary-400'
                                    }`}
                                  >
                                    {o.name}{tag ? ` • ${tag}` : ''}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                        <select
                          required
                          value={assignForm.ownerId}
                          onChange={(e) => handlePartnerSelect(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary-500 font-semibold"
                        >
                          <option value="">
                            {ownersLoading
                              ? `Loading ${partnerLabel.toLowerCase()}s...`
                              : `-- Select ${partnerLabel} (${filteredOwners.length}) --`}
                          </option>
                          {filteredOwners.map((o) => (
                            <option key={o._id} value={o._id}>
                              {o.name}
                              {!isVendor && o.venueNames?.length > 0 ? ` [Venues: ${o.venueNames.join(', ')}]` : ''}
                              {isVendor && o.serviceTitles?.length > 0 ? ` [Services: ${o.serviceTitles.join(', ')}]` : ''}
                              {o.userId ? ` (${o.userId})` : ''} — {o.phone || o.email}
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedPartner && partnerEntities.length > 0 && (
                        <div>
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block">
                            Select Target {entityLabel} *
                          </label>
                          {isVendor ? (
                            <select
                              value={assignForm.serviceId}
                              onChange={(e) => setAssignForm((p) => ({ ...p, serviceId: e.target.value }))}
                              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                            >
                              {partnerEntities.map((s) => (
                                <option key={s._id} value={s._id}>{s.title} ({s.category})</option>
                              ))}
                            </select>
                          ) : (
                            <select
                              value={assignForm.venueId}
                              onChange={(e) => setAssignForm((p) => ({ ...p, venueId: e.target.value }))}
                              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                            >
                              {partnerEntities.map((v) => (
                                <option key={v._id} value={v._id}>{v.businessName} {v.city ? `(${v.city})` : ''}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block">
                      Select Plan *
                    </label>
                    <select
                      value={assignForm.plan}
                      onChange={(e) => {
                        const nextPlan = e.target.value;
                        const matchObj = plans.find((p) => p.planId === nextPlan);
                        setAssignForm((p) => ({
                          ...p,
                          plan: nextPlan,
                          billingCycle: nextPlan,
                          durationDays: matchObj?.durationDays || (nextPlan === 'yearly' ? 365 : nextPlan === 'half_yearly' ? 180 : nextPlan === 'quarterly' ? 90 : nextPlan === 'free' ? 3650 : 30)
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary-500 font-semibold"
                    >
                      {plans.map((p) => (
                        <option key={p.planId} value={p.planId}>
                          {p.name} (₹{Number(p.offerPrice ?? p.price ?? 0).toLocaleString('en-IN')})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block">
                      Duration (Days)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={assignForm.durationDays}
                      onChange={(e) => setAssignForm((p) => ({ ...p, durationDays: Number(e.target.value) }))}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block">
                    Payment Recording
                  </label>
                  <select
                    value={assignForm.paymentStatus}
                    disabled={assignForm.plan === 'free'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAssignForm((p) => ({
                        ...p,
                        paymentStatus: val,
                        includeInRevenue: val === 'paid'
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary-500 font-semibold disabled:opacity-50"
                  >
                    <option value="paid">Paid (Offline / Received)</option>
                    <option value="free">Complimentary (Free VIP ₹0)</option>
                  </select>
                </div>

                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 space-y-2">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                    Include in Finance Revenue? *
                  </label>
                  <div className="flex gap-4 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-emerald-700">
                      <input
                        type="radio"
                        name="includeInRevenue"
                        disabled={assignForm.plan === 'free' || assignForm.paymentStatus === 'free'}
                        checked={assignForm.includeInRevenue === true && assignForm.plan !== 'free' && assignForm.paymentStatus !== 'free'}
                        onChange={() => setAssignForm((p) => ({ ...p, includeInRevenue: true }))}
                      />
                      Yes (Add to Revenue)
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700">
                      <input
                        type="radio"
                        name="includeInRevenue"
                        checked={assignForm.includeInRevenue === false || assignForm.plan === 'free' || assignForm.paymentStatus === 'free'}
                        onChange={() => setAssignForm((p) => ({ ...p, includeInRevenue: false }))}
                      />
                      No (Non-Revenue / Grant)
                    </label>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Choose &ldquo;No&rdquo; for complimentary/testing grants so it won&apos;t inflate Revenue or P&amp;L reports.
                  </p>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block">
                    Admin Note / Payment Reference (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. UPI Ref / Bank Transfer / VIP Partner Offer"
                    value={assignForm.adminNote}
                    onChange={(e) => setAssignForm((p) => ({ ...p, adminNote: e.target.value }))}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAssignModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-500"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={assigning || !assignForm.ownerId}
                    className="px-5 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                  >
                    {assigning ? 'Assigning...' : 'Assign Plan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Stop / Cancel Subscription with Reason */}
        {cancelModal.open && cancelModal.sub && (
          <div className="fixed inset-0 z-[125] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Ban className="w-4 h-4 text-rose-600" />
                    Stop / Cancel Subscription
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {partnerLabel}: <strong>{cancelModal.sub.owner?.name || partnerLabel}</strong> ({cancelModal.sub.plan})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelModal({ open: false, sub: null, reason: '', submitting: false })}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCancelSubscription} className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {['Payment dispute', 'Owner requested cancellation', 'Policy violation', 'Assigned by mistake'].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setCancelModal((p) => ({ ...p, reason: chip }))}
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-[11px] font-semibold border border-slate-200"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block">
                    Reason for Stopping Subscription *
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Enter reason why this subscription is being stopped..."
                    value={cancelModal.reason}
                    onChange={(e) => setCancelModal((p) => ({ ...p, reason: e.target.value }))}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCancelModal({ open: false, sub: null, reason: '', submitting: false })}
                    className="px-4 py-2 text-xs font-bold text-slate-500"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={cancelModal.submitting || !cancelModal.reason.trim()}
                    className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                  >
                    {cancelModal.submitting ? 'Stopping...' : 'Stop Subscription'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
      </PermissionGuard>
    </AdminLayout>
  );
}
