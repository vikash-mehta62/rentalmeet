'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/lib/store';
import {
  Check, X, Crown, Sparkles, ShieldCheck, Building2, Wrench,
  Download, FileText, Award, Zap, Bell, Users, Tag, MessageSquare,
  Calendar, Video, Camera, ArrowUpRight, AlertCircle, CheckCircle2, RefreshCw
} from 'lucide-react';
import { downloadPartnerCertificate } from '@/lib/partnerCertificate';
import { downloadSubscriptionInvoice } from '@/lib/subscriptionInvoice';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

const PLAN_ORDER = ['free', 'monthly', 'quarterly', 'half_yearly', 'yearly'];

const PLAN_BADGE_COLORS = {
  free: 'bg-slate-100 text-slate-700 border-slate-200',
  monthly: 'bg-sky-50 text-sky-700 border-sky-200',
  quarterly: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  half_yearly: 'bg-amber-50 text-amber-800 border-amber-300',
  yearly: 'bg-rose-50 text-rose-700 border-rose-300',
};

const PLAN_DISPLAY_NAMES = {
  free: 'Free Plan',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  half_yearly: 'Half Yearly',
  yearly: 'Yearly',
};

function formatDateIST(d) {
  if (!d) return 'Forever';
  return new Date(d).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function SubscriptionPlansPortal({ portalRole = 'owner' }) {
  const { token, user } = useAuthStore();
  const isVendor = portalRole === 'vendor';
  const entityNoun = isVendor ? 'Service' : 'Venue';
  const entityNounPlural = isVendor ? 'Services' : 'Venues';

  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState([]);
  const [statusData, setStatusData] = useState(null);
  const [history, setHistory] = useState([]);
  const [selectedEntityId, setSelectedEntityId] = useState('');
  const [useAutopay, setUseAutopay] = useState(false);
  const [upgradingPlan, setUpgradingPlan] = useState(null);
  const [cancellingAutopay, setCancellingAutopay] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', success: '' });

  const fetchAll = useCallback(async (entityOverride = '') => {
    if (!token) return;
    setLoading(true);
    try {
      const targetEntity = entityOverride || selectedEntityId;
      const queryParam = targetEntity
        ? (isVendor ? `?serviceId=${encodeURIComponent(targetEntity)}` : `?venueId=${encodeURIComponent(targetEntity)}`)
        : '';

      const [plansRes, statusRes, histRes] = await Promise.all([
        fetch(`${API_BASE}/subscription/plans`),
        fetch(`${API_BASE}/subscription/my-status${queryParam}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_BASE}/subscription/my-history`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      const [pData, sData, hData] = await Promise.all([
        plansRes.json(),
        statusRes.json(),
        histRes.json(),
      ]);

      if (pData?.success && Array.isArray(pData.plans)) {
        const sorted = [...pData.plans].sort(
          (a, b) => PLAN_ORDER.indexOf(a.planId || a.id) - PLAN_ORDER.indexOf(b.planId || b.id)
        );
        setPlans(sorted);
      }
      if (sData?.success) {
        setStatusData(sData);
        if (!selectedEntityId && sData.selectedEntityId) {
          setSelectedEntityId(String(sData.selectedEntityId));
        } else if (!selectedEntityId && Array.isArray(sData.entities) && sData.entities[0]?._id) {
          setSelectedEntityId(String(sData.entities[0]._id));
        }
      }
      if (hData?.success) {
        setHistory(hData.history || []);
      }
    } catch (err) {
      console.error('Subscription fetch error:', err);
      setFeedback({ error: 'Failed to load subscription details.', success: '' });
    } finally {
      setLoading(false);
    }
  }, [token, selectedEntityId, isVendor]);

  useEffect(() => {
    if (token) fetchAll();
  }, [token]);

  const handleEntityChange = (newId) => {
    setSelectedEntityId(newId);
    fetchAll(newId);
  };

  const handleUpgrade = async (planObj) => {
    const planKey = planObj.planId || planObj.id;
    if (planKey === 'free') return;

    const entities = statusData?.entities || [];
    const selectedEntity = entities.find((e) => String(e._id) === String(selectedEntityId)) || entities[0] || null;

    setFeedback({ error: '', success: '' });
    setUpgradingPlan(planKey);

    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        setFeedback({ error: 'Razorpay checkout failed to load. Please check your internet connection.', success: '' });
        setUpgradingPlan(null);
        return;
      }

      const targetPayload = {
        plan: planKey,
        ...(isVendor ? { serviceId: selectedEntity?._id || null } : { venueId: selectedEntity?._id || null }),
      };

      if (useAutopay) {
        const resAuto = await fetch(`${API_BASE}/subscription/create-autopay`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(targetPayload),
        });
        const dataAuto = await resAuto.json();
        if (dataAuto?.success && dataAuto.subscriptionId) {
          const rzp = new window.Razorpay({
            key: dataAuto.key,
            subscription_id: dataAuto.subscriptionId,
            name: 'RentalMeet',
            description: `${planObj.name}${selectedEntity ? ` — ${selectedEntity.title}` : ''} (AutoPay)`,
            image: '/logo.png',
            handler: async (resp) => {
              const vRes = await fetch(`${API_BASE}/subscription/verify-autopay`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                  ...targetPayload,
                  razorpay_payment_id: resp.razorpay_payment_id,
                  razorpay_subscription_id: resp.razorpay_subscription_id,
                  razorpay_signature: resp.razorpay_signature,
                  razorpayPlanId: dataAuto.razorpayPlanId,
                }),
              });
              const vData = await vRes.json();
              if (vData?.success) {
                setFeedback({ error: '', success: vData.message || `${planObj.name} activated with AutoPay!` });
                fetchAll(selectedEntityId);
              } else {
                setFeedback({ error: vData?.message || 'AutoPay verification failed.', success: '' });
              }
              setUpgradingPlan(null);
            },
            prefill: { name: user?.name || '', email: user?.email || '', contact: user?.phone || '' },
            theme: { color: '#e11d48' },
            modal: { ondismiss: () => setUpgradingPlan(null) },
          });
          rzp.on('payment.failed', (r) => {
            setFeedback({ error: r?.error?.description || 'AutoPay failed.', success: '' });
            setUpgradingPlan(null);
          });
          rzp.open();
          return;
        }
      }

      const resOrd = await fetch(`${API_BASE}/subscription/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(targetPayload),
      });
      const dataOrd = await resOrd.json();
      if (!dataOrd?.success || !dataOrd.orderId) {
        setFeedback({ error: dataOrd?.message || 'Failed to create checkout order.', success: '' });
        setUpgradingPlan(null);
        return;
      }

      const rzp = new window.Razorpay({
        key: dataOrd.key,
        amount: dataOrd.amount,
        currency: dataOrd.currency || 'INR',
        name: 'RentalMeet',
        description: `${planObj.name}${selectedEntity ? ` — ${selectedEntity.title}` : ''}`,
        image: '/logo.png',
        order_id: dataOrd.orderId,
        handler: async (resp) => {
          try {
            const vRes = await fetch(`${API_BASE}/subscription/verify-payment`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                ...targetPayload,
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
              }),
            });
            const vData = await vRes.json();
            if (vData?.success) {
              setFeedback({ error: '', success: vData.message || `${planObj.name} activated!` });
              fetchAll(selectedEntityId);
            } else {
              setFeedback({ error: vData?.message || 'Payment verification failed.', success: '' });
            }
          } catch {
            setFeedback({ error: 'Verification request failed.', success: '' });
          } finally {
            setUpgradingPlan(null);
          }
        },
        prefill: { name: user?.name || '', email: user?.email || '', contact: user?.phone || '' },
        theme: { color: '#e11d48' },
        modal: { ondismiss: () => setUpgradingPlan(null) },
      });
      rzp.on('payment.failed', (r) => {
        setFeedback({ error: r?.error?.description || 'Payment failed.', success: '' });
        setUpgradingPlan(null);
      });
      rzp.open();
    } catch (err) {
      setFeedback({ error: err?.message || 'Unable to start payment.', success: '' });
      setUpgradingPlan(null);
    }
  };

  const handleCancelAutopay = async () => {
    if (!window.confirm('Disable AutoPay? Your active subscription stays valid until expiry.')) return;
    setCancellingAutopay(true);
    try {
      const res = await fetch(`${API_BASE}/subscription/cancel-autopay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(
          isVendor ? { serviceId: selectedEntityId || null } : { venueId: selectedEntityId || null }
        ),
      });
      const data = await res.json();
      if (data?.success) {
        setFeedback({ error: '', success: data.message });
        fetchAll(selectedEntityId);
      } else {
        setFeedback({ error: data?.message || 'Failed to cancel AutoPay.', success: '' });
      }
    } finally {
      setCancellingAutopay(false);
    }
  };

  const entities = statusData?.entities || [];
  const selectedEntity = entities.find((e) => String(e._id) === String(selectedEntityId)) || entities[0] || null;
  const activeSub = statusData?.subscription || {};
  const currentPlanId = activeSub.plan || statusData?.planId || 'free';
  const limits = statusData?.limits || {};
  const usage = statusData?.usage || {};

  const comparisonRows = [
    { label: `Listing First ${entityNoun}`, values: ['Free', 'Free', 'Free', 'Free', 'Free'] },
    { label: `New ${entityNoun} Listing`, values: [false, true, true, true, true] },
    { label: 'Profile Photos', values: ['3', '7', '10', '15', '20'] },
    { label: 'Social Post (Videos)', values: ['Total 3', '10 / Mo', '15 / Mo', '20 / Mo', '30 / Mo'] },
    { label: 'Social Post (Photos)', values: ['Total 3', '10 / Mo', '15 / Mo', '20 / Mo', '30 / Mo'] },
    { label: 'Search Listing / Ranking', values: ['Standard', 'Ranked (✓)', 'Ranked (✓)', 'Priority (✓)', 'Top Priority (✓)'] },
    { label: 'Verified Badge', values: [true, true, true, true, true] },
    { label: 'Trusted Badge', values: [false, true, true, true, true] },
    { label: 'Homepage Promo, Highlights & Ads', values: [false, 'Limited', 'Limited', 'Priority', 'Priority'] },
    { label: 'Push Notifications', values: ['—', '100 / Mo', '200 / Mo', '300 / Mo', '500 / Mo'] },
    { label: 'CRM & Customer Insights', values: ['Limited', 'Advanced', 'Advanced', 'Advanced', 'Advanced'] },
    { label: 'Bookings (Online)', values: ['3 / Mo', 'Unlimited', 'Unlimited', 'Unlimited', 'Unlimited'] },
    { label: 'Offline Booking Tracker', values: ['3 / Mo', 'Unlimited', 'Unlimited', 'Unlimited', 'Unlimited'] },
    { label: 'Direct Customer Enquiries', values: [false, true, true, true, true] },
    { label: 'Social Media Promotion', values: [false, true, true, true, true] },
    { label: 'Discount Coupons', values: [false, true, true, true, true] },
    { label: 'Multi Staff & Role Access', values: [false, true, true, true, true] },
    { label: 'Profile / Onboarding Assistance', values: [false, true, true, true, true] },
  ];

  const renderCell = (val) => {
    if (val === true) return <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700"><Check className="w-3.5 h-3.5 stroke-[2.5]" /></span>;
    if (val === false || val === '—') return <span className="text-slate-400 font-semibold">—</span>;
    return <span className="font-semibold text-slate-800">{val}</span>;
  };

  if (loading && !statusData) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <div className="animate-pulse space-y-4">
          <div className="h-28 bg-slate-200 rounded-2xl" />
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-80 bg-slate-200 rounded-2xl" />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header & Entity Selector */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-rose-950 text-white rounded-3xl p-6 shadow-xl border border-slate-700/60">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-bold mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              *50% OFF LAUNCH OFFER • {entityNoun.toUpperCase()}-WISE SUBSCRIPTION
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight flex items-center gap-2.5">
              <Crown className="w-7 h-7 text-amber-400" />
              {entityNoun} Subscription Plans & Benefits
            </h1>
            <p className="text-slate-300 text-sm mt-1">
              Each {entityNoun.toLowerCase()} runs its own subscription plan. Your 1st {entityNoun.toLowerCase()} is Free forever; upgrade any {entityNoun.toLowerCase()} to unlock Trusted Badge, Priority Search, Unlimited Bookings, Coupons, Multi-Staff & more.
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/15 min-w-[280px]">
            <label className="text-[11px] uppercase tracking-wider font-bold text-slate-300 block mb-1.5">
              Select {entityNoun} to Manage / Upgrade
            </label>
            {entities.length > 0 ? (
              <select
                value={selectedEntityId}
                onChange={(e) => handleEntityChange(e.target.value)}
                className="w-full rounded-xl bg-white text-slate-900 font-bold text-sm px-3 py-2.5 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                {entities.map((ent, idx) => (
                  <option key={ent._id} value={ent._id}>
                    #{idx + 1} {ent.title} ({PLAN_DISPLAY_NAMES[ent.subscription?.plan] || 'Free Plan'})
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-xs text-amber-200 font-semibold py-2">
                No {entityNounPlural.toLowerCase()} listed yet — create your first free {entityNoun.toLowerCase()} first!
              </div>
            )}

            <div className="mt-3 flex items-center justify-between text-xs">
              <span className="text-slate-300">Active Plan:</span>
              <span className="font-black text-amber-300">
                {activeSub.details?.name || 'Free Plan'}
                {activeSub.daysRemaining !== null && !activeSub.isFree ? ` (${activeSub.daysRemaining}d left)` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Selected Entity Live Quota Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-6 pt-5 border-t border-white/10">
          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <div className="text-[11px] text-slate-300 flex items-center gap-1"><Camera className="w-3.5 h-3.5 text-amber-300" /> Profile Photos</div>
            <div className="text-lg font-black mt-0.5">{usage.photosUsed ?? 0} / {usage.photosPerVenueLimit ?? 3}</div>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <div className="text-[11px] text-slate-300 flex items-center gap-1"><Video className="w-3.5 h-3.5 text-amber-300" /> Social Posts</div>
            <div className="text-sm font-black mt-0.5">
              V:{usage.videosUsed ?? 0}/{usage.videosPerVenueLimit ?? 3} • P:{usage.mediaPhotosUsed ?? 0}/{usage.mediaPhotosLimit ?? 3}
              <span className="block text-[10px] font-normal text-slate-400">{usage.mediaIsMonthly ? 'Per Month' : 'Total Free'}</span>
            </div>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <div className="text-[11px] text-slate-300 flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-emerald-300" /> Online Bookings</div>
            <div className="text-lg font-black mt-0.5">
              {usage.monthlyOnlineBookingsUsed ?? 0} / {(usage.monthlyOnlineBookingsLimit ?? 3) >= 99999 ? 'Unlimited' : (usage.monthlyOnlineBookingsLimit ?? 3)}
            </div>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <div className="text-[11px] text-slate-300 flex items-center gap-1"><FileText className="w-3.5 h-3.5 text-sky-300" /> Offline Bookings</div>
            <div className="text-lg font-black mt-0.5">
              {usage.monthlyOfflineBookingsUsed ?? 0} / {(usage.monthlyOfflineBookingsLimit ?? 3) >= 99999 ? 'Unlimited' : (usage.monthlyOfflineBookingsLimit ?? 3)}
            </div>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <div className="text-[11px] text-slate-300 flex items-center gap-1"><Bell className="w-3.5 h-3.5 text-pink-300" /> Push Alerts / Mo</div>
            <div className="text-lg font-black mt-0.5">
              {usage.pushNotificationsUsed ?? 0} / {usage.pushNotificationsLimit ?? 0}
            </div>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <div className="text-[11px] text-slate-300 flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-amber-300" /> Badges Active</div>
            <div className="text-xs font-bold mt-1 flex flex-wrap gap-1">
              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200">Verified ✓</span>
              {limits.trustedBadge && <span className="px-2 py-0.5 rounded bg-amber-500/30 text-amber-200">Trusted ✓</span>}
            </div>
          </div>
        </div>

        {/* Active Paid Actions (Certificate + Invoice + AutoPay Cancel) */}
        {!activeSub.isFree && activeSub._id && (
          <div className="mt-4 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-300">
              Active on <strong className="text-white">{selectedEntity?.title || entityNoun}</strong> • Valid until{' '}
              <strong className="text-amber-300">{formatDateIST(activeSub.expiryDate)}</strong>
              {activeSub.autoRenew && <span className="ml-2 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 font-bold">AutoPay Active</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => downloadPartnerCertificate(activeSub, user, entities, selectedEntity)}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 transition"
              >
                <Award className="w-4 h-4" /> Download Trusted Certificate
              </button>
              <button
                onClick={() => downloadSubscriptionInvoice(activeSub, user)}
                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-4 h-4" /> Download GST Invoice
              </button>
              {activeSub.autoRenew && (
                <button
                  onClick={handleCancelAutopay}
                  disabled={cancellingAutopay}
                  className="px-3.5 py-2 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 font-bold text-xs"
                >
                  {cancellingAutopay ? 'Cancelling...' : 'Disable AutoPay'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Feedback Alerts */}
      {feedback.error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0" /> {feedback.error}
        </div>
      )}
      {feedback.success && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0" /> {feedback.success}
        </div>
      )}

      {/* AutoPay Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-black text-slate-900">Choose Your 50% OFF Launch Plan</h2>
          <p className="text-xs text-slate-500">All paid prices exclude 18% GST. Applied directly to the selected {entityNoun.toLowerCase()}.</p>
        </div>
        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
          <input
            type="checkbox"
            checked={useAutopay}
            onChange={(e) => setUseAutopay(e.target.checked)}
            className="w-4 h-4 accent-rose-600 rounded"
          />
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5 text-rose-600" /> Enable AutoPay Renewal
          </span>
        </label>
      </div>

      {/* 5-Tier Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {plans.map((plan) => {
          const pId = plan.planId || plan.id;
          const isCurrent = currentPlanId === pId;
          const isFree = pId === 'free';
          const offerPrice = Number(plan.offerPrice ?? plan.price ?? 0);
          const regularPrice = Number(plan.regularMonthlyPrice ?? offerPrice);
          const highlighted = Boolean(plan.isHighlighted);
          const gstAmt = Math.round(offerPrice * 0.18);

          return (
            <div
              key={pId}
              className={`relative rounded-3xl p-5 flex flex-col justify-between transition-all border ${
                highlighted
                  ? 'bg-gradient-to-b from-slate-900 to-slate-950 text-white border-amber-400 shadow-xl ring-2 ring-amber-400/40'
                  : isCurrent
                    ? 'bg-emerald-50/40 border-emerald-400 shadow-md text-slate-900'
                    : 'bg-white border-slate-200 hover:border-rose-300 shadow-sm text-slate-900'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full ${
                    highlighted
                      ? 'bg-amber-400 text-slate-950'
                      : isFree
                        ? 'bg-slate-100 text-slate-700'
                        : 'bg-rose-100 text-rose-700'
                  }`}>
                    {plan.badge || (isFree ? 'Forever Free' : '50% OFF')}
                  </span>
                  {isCurrent && (
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500 text-white">
                      Active
                    </span>
                  )}
                </div>

                <h3 className="text-lg font-black">{plan.name}</h3>
                <p className={`text-xs mt-1 min-h-[32px] ${highlighted ? 'text-slate-300' : 'text-slate-500'}`}>
                  {plan.subtitle}
                </p>

                <div className="my-4 pb-4 border-b border-current/10">
                  {regularPrice > offerPrice && (
                    <div className={`text-xs line-through font-semibold ${highlighted ? 'text-slate-400' : 'text-slate-400'}`}>
                      ₹{regularPrice.toLocaleString('en-IN')}/-
                    </div>
                  )}
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-black">₹{offerPrice.toLocaleString('en-IN')}</span>
                    <span className={`text-xs font-semibold ${highlighted ? 'text-slate-300' : 'text-slate-500'}`}>
                      {isFree ? '/ Forever' : `/ ${plan.durationDays || 30} days`}
                    </span>
                  </div>
                  {!isFree && (
                    <div className={`text-[11px] mt-1 ${highlighted ? 'text-amber-200' : 'text-slate-500'}`}>
                      + ₹{gstAmt.toLocaleString('en-IN')} (18% GST) = ₹{(offerPrice + gstAmt).toLocaleString('en-IN')}
                    </div>
                  )}
                </div>

                <ul className="space-y-2 text-xs mb-5">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{plan.limits?.allowNewListing ? `Unlock New ${entityNoun} Listings` : `1st ${entityNoun} Listing Free`}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span><strong>{plan.limits?.photosPerVenue ?? 3}</strong> Profile Photos</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>
                      <strong>{plan.limits?.monthlyMediaVideos ?? 3} Videos</strong> & <strong>{plan.limits?.monthlyMediaPhotos ?? 3} Photos</strong>{' '}
                      {plan.limits?.mediaIsMonthly ? '/ Mo' : 'Total'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>
                      {(plan.limits?.monthlyOnlineBookings ?? 3) >= 99999
                        ? 'Unlimited Online & Offline Bookings'
                        : `${plan.limits?.monthlyOnlineBookings ?? 3} Online & ${plan.limits?.monthlyOfflineBookings ?? 3} Offline Bookings/Mo`}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    {(plan.limits?.monthlyPushNotifications ?? 0) > 0
                      ? <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      : <X className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />}
                    <span><strong>{plan.limits?.monthlyPushNotifications || 0}</strong> Push Notifications / Mo</span>
                  </li>
                  <li className="flex items-start gap-2">
                    {plan.limits?.trustedBadge
                      ? <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      : <X className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />}
                    <span>Trusted Badge & {plan.limits?.promoTier === 'priority' ? 'Priority Ads & Search' : plan.limits?.promoTier === 'limited' ? 'Search Boost & Ads' : 'Standard Listing'}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    {plan.limits?.allowMultiStaff
                      ? <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      : <X className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />}
                    <span>Coupons, Enquiries & Multi-Staff</span>
                  </li>
                </ul>
              </div>

              {isFree ? (
                <div className="w-full py-2.5 rounded-xl text-center text-xs font-bold bg-slate-100 text-slate-600">
                  {isCurrent ? 'Current Active Plan' : `Base ${entityNoun} Tier`}
                </div>
              ) : (
                <button
                  onClick={() => handleUpgrade(plan)}
                  disabled={upgradingPlan === pId}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${
                    highlighted
                      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      : 'bg-rose-600 hover:bg-rose-700 text-white'
                  } disabled:opacity-60`}
                >
                  {upgradingPlan === pId ? 'Processing...' : isCurrent ? `Renew ${plan.name}` : `Activate ${plan.name}`}
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Complete Feature Comparison Matrix Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-slate-900">Complete Feature & Limit Comparison</h2>
            <p className="text-xs text-slate-500">All 5 tiers compared per {entityNoun.toLowerCase()}</p>
          </div>
          <span className="text-[11px] font-black px-3 py-1 rounded-full bg-rose-100 text-rose-700">
            50% OFF OFFER PRICES IN EFFECT
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-100/70 text-slate-700 border-b border-slate-200">
                <th className="py-3 px-4 font-black">Plan Features</th>
                <th className="py-3 px-3 text-center font-black">Free<div className="text-[10px] font-semibold text-slate-500">₹0/-</div></th>
                <th className="py-3 px-3 text-center font-black">Monthly<div className="text-[10px] font-semibold text-rose-600">₹499/-</div></th>
                <th className="py-3 px-3 text-center font-black">Quarterly<div className="text-[10px] font-semibold text-rose-600">₹1,499/-</div></th>
                <th className="py-3 px-3 text-center font-black">Half Yearly<div className="text-[10px] font-semibold text-amber-600">₹4,499/-</div></th>
                <th className="py-3 px-3 text-center font-black bg-amber-50">Yearly<div className="text-[10px] font-semibold text-amber-700">₹5,999/-</div></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {comparisonRows.map((row) => (
                <tr key={row.label} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-bold text-slate-800">{row.label}</td>
                  {row.values.map((v, i) => (
                    <td key={i} className={`py-2.5 px-3 text-center ${i === 4 ? 'bg-amber-50/40' : ''}`}>
                      {renderCell(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subscription & Invoice History */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-black text-slate-900">Subscription Payment & Certificate History</h2>
          <span className="text-xs font-semibold text-slate-500">{history.length} records</span>
        </div>
        {history.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No paid subscriptions recorded yet. Upgrade any {entityNoun.toLowerCase()} above to unlock GST invoices & Trusted Partner Certificates.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-black">{entityNoun}</th>
                  <th className="py-3 px-4 font-black">Plan</th>
                  <th className="py-3 px-4 font-black">Amount (incl. GST)</th>
                  <th className="py-3 px-4 font-black">Validity</th>
                  <th className="py-3 px-4 font-black">Status</th>
                  <th className="py-3 px-4 font-black text-right">Downloads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => {
                  const norm = item.normalizedPlan || item.plan;
                  const targetObj = isVendor ? item.service : item.venue;
                  const canCert = norm !== 'free' && norm !== 'starter' && item.status === 'active';
                  return (
                    <tr key={item._id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {item.targetName || targetObj?.businessName || targetObj?.title || 'Account'}
                        <div className="text-[10px] font-mono text-slate-400">{item.subscriptionId}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${PLAN_BADGE_COLORS[norm] || 'bg-slate-100 text-slate-700'}`}>
                          {item.planName || PLAN_DISPLAY_NAMES[norm] || item.plan}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-800">
                        ₹{Number(item.totalAmount || item.amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {formatDateIST(item.startDate)} – {formatDateIST(item.expiryDate)}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          item.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          onClick={() => downloadSubscriptionInvoice(item, user)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" /> Invoice
                        </button>
                        {canCert && (
                          <button
                            onClick={() => downloadPartnerCertificate(item, user, entities, targetObj)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold inline-flex items-center gap-1"
                          >
                            <Award className="w-3.5 h-3.5" /> Certificate
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
