'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import {
  X,
  Lock,
  Crown,
  Sparkles,
  Check,
  ArrowRight,
  Building2,
  Calculator,
  AlertTriangle,
  ExternalLink
} from 'lucide-react';
import toast from 'react-hot-toast';

const PLAN_RANK = {
  starter: 1,
  pro: 2,
  business: 3,
  custom: 4,
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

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

export default function VenueLimitUpgradeModal({
  isOpen,
  onClose,
  onUpgraded,
  initialSubStatus = null,
}) {
  const { token, user } = useAuthStore();
  const [subStatus, setSubStatus] = useState(initialSubStatus);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [upgradingPlan, setUpgradingPlan] = useState(null);
  const [customVenuesCount, setCustomVenuesCount] = useState(8);

  useEffect(() => {
    if (initialSubStatus) setSubStatus(initialSubStatus);
  }, [initialSubStatus]);

  useEffect(() => {
    if (!isOpen || !token) return;
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [plansRes, statusRes] = await Promise.all([
          fetch(`${API_BASE}/subscription/plans`),
          fetch(`${API_BASE}/subscription/my-status`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);
        const [plansData, statusData] = await Promise.all([plansRes.json(), statusRes.json()]);
        if (!active) return;
        if (plansData?.success && Array.isArray(plansData.plans)) {
          setPlans(plansData.plans);
        }
        if (statusData?.success) {
          setSubStatus(statusData);
          const used = statusData.usage?.venuesCount ?? statusData.venuesCount ?? 0;
          setCustomVenuesCount(Math.max(8, used + 1));
        }
      } catch (err) {
        console.error('Failed to load upgrade options:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isOpen, token]);

  if (!isOpen) return null;

  const currentPlanId =
    subStatus?.subscription?.plan || subStatus?.planId || 'starter';
  const currentPlanName =
    subStatus?.subscription?.details?.name ||
    subStatus?.planName ||
    'Free Forever';
  const venuesUsed =
    subStatus?.usage?.venuesCount ?? subStatus?.venuesCount ?? 0;
  const maxVenues =
    subStatus?.limits?.maxVenues ??
    subStatus?.subscription?.details?.limits?.maxVenues ??
    1;
  const currentRank = PLAN_RANK[currentPlanId] || 1;

  // Show ONLY plans bigger than the owner's current plan AND able to accommodate more venues than currently used
  const higherPlans = plans.filter((p) => {
    const key = p.planId || p.id;
    const rank = PLAN_RANK[key] || 0;
    const planMax = key === 'custom' ? Infinity : Number(p.limits?.maxVenues || 0);
    if (currentPlanId === 'custom') return key === 'custom';
    return rank > currentRank && planMax > venuesUsed;
  });

  const handleUpgrade = async (planKey) => {
    try {
      setUpgradingPlan(planKey);
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        toast.error('Payment gateway failed to load. Please check your connection.');
        setUpgradingPlan(null);
        return;
      }

      const resOrder = await fetch(`${API_BASE}/subscription/create-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          plan: planKey,
          billingCycle,
          venueCount: planKey === 'custom' ? customVenuesCount : undefined,
        }),
      });
      const dataOrder = await resOrder.json();
      if (!dataOrder?.success || !dataOrder?.order) {
        toast.error(dataOrder?.message || 'Unable to create payment order');
        setUpgradingPlan(null);
        return;
      }

      const options = {
        key: dataOrder.key,
        amount: dataOrder.order.amount,
        currency: 'INR',
        name: 'RentalMeet',
        description: `Upgrade to ${dataOrder.planDetails?.planName || planKey}`,
        image: '/logo.png',
        order_id: dataOrder.order.id,
        handler: async (response) => {
          try {
            const verifyRes = await fetch(`${API_BASE}/subscription/verify-payment`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                plan: planKey,
                billingCycle,
                venueCount: planKey === 'custom' ? customVenuesCount : undefined,
              }),
            });
            const verifyData = await verifyRes.json();
            if (verifyData?.success) {
              toast.success(verifyData.message || 'Plan upgraded! Ab aap naya venue add kar sakte hain.');
              onUpgraded?.(verifyData);
              onClose?.();
            } else {
              toast.error(verifyData?.message || 'Payment verification failed');
            }
          } catch {
            toast.error('Error verifying payment');
          } finally {
            setUpgradingPlan(null);
          }
        },
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        theme: { color: '#e11d48' },
        modal: {
          ondismiss: () => {
            fetch(`${API_BASE}/payment/attempt-status`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                attemptId: dataOrder.attemptId,
                razorpayOrderId: dataOrder.order?.id,
                status: 'cancelled',
                failureReason: 'Owner closed upgrade modal checkout'
              })
            }).catch(() => {});
            setUpgradingPlan(null);
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        fetch(`${API_BASE}/payment/attempt-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            attemptId: dataOrder.attemptId,
            razorpayOrderId: dataOrder.order?.id,
            status: 'failed',
            failureReason: resp?.error?.description || 'Payment failed'
          })
        }).catch(() => {});
        toast.error(resp?.error?.description || 'Payment failed');
        setUpgradingPlan(null);
      });
      rzp.open();
    } catch {
      toast.error('Unable to initiate upgrade checkout');
      setUpgradingPlan(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[130] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-rose-950 to-slate-900 text-white px-6 py-5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/25 text-rose-200 border border-rose-400/30 mb-1.5">
                <AlertTriangle className="w-3 h-3" /> Venue Limit Reached
              </span>
              <h2 className="text-lg sm:text-xl font-black">
                Venue Listing Limit Reached for Your Current Plan
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                Current Plan: <strong className="text-white">{currentPlanName}</strong> ({venuesUsed} / {maxVenues >= 99999 ? 'Unlimited' : maxVenues} Venues Used). Please upgrade to a higher plan below to add a new venue.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Current Quota Bar + Billing Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {venuesUsed} / {maxVenues >= 99999 ? 'Unlimited' : maxVenues} Venues Listed
                </p>
                <p className="text-[11px] text-slate-500">
                  Upgrade instantly unlocks more venue slots, higher media limits &amp; priority reach.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  billingCycle === 'monthly'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                  billingCycle === 'annual'
                    ? 'bg-primary-600 text-white'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Annual
                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-300 text-amber-950 font-black">
                  SAVE
                </span>
              </button>
            </div>
          </div>

          {/* Upgrade Cards */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[1, 2].map((i) => (
                <div key={i} className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              ))}
            </div>
          ) : higherPlans.length === 0 ? (
            <div className="p-6 text-center rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
              You are on the highest standard plan tier. For more venue slots, check the{' '}
              <Link href="/owner/subscription" onClick={onClose} className="font-bold underline">
                Subscription Plans
              </Link>{' '}
              page (Custom Plan) or contact support.
            </div>
          ) : (
            <div className={`grid grid-cols-1 ${higherPlans.length === 1 ? 'md:grid-cols-1 max-w-md mx-auto' : higherPlans.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-4`}>
              {higherPlans.map((p) => {
                const planKey = p.planId || p.id;
                const isCustom = planKey === 'custom';
                const monthlyPrice = p.price ?? 0;
                const annualPrice = p.annualPrice ?? p.price ?? 0;
                const displayPrice = billingCycle === 'annual' ? annualPrice : monthlyPrice;

                const customRate = p.perVenueMonthlyPrice ?? 90;
                const customMin = Math.max(p.minVenues ?? 8, venuesUsed + 1);
                const effectiveCustomVenues = Math.max(customMin, customVenuesCount);
                const customTotal =
                  billingCycle === 'annual'
                    ? effectiveCustomVenues * customRate * 12
                    : effectiveCustomVenues * customRate;

                return (
                  <div
                    key={planKey}
                    className={`rounded-2xl p-5 border flex flex-col justify-between bg-white dark:bg-slate-900 ${
                      p.isHighlighted || planKey === 'pro'
                        ? 'border-2 border-primary-500 shadow-lg ring-1 ring-primary-500/20'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-primary-50 text-primary-700 border border-primary-200">
                          <Crown className="w-3 h-3" /> {p.badge || p.name}
                        </span>
                        <span className="text-[11px] font-bold text-emerald-600">
                          {isCustom
                            ? `${effectiveCustomVenues} Venues`
                            : `Up to ${p.limits?.maxVenues || 1} Venues`}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-lg font-black text-slate-900 dark:text-white">{p.name}</h3>
                        {p.subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{p.subtitle}</p>}
                      </div>

                      {isCustom ? (
                        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 space-y-2">
                          <div className="flex items-center justify-between text-xs font-bold text-amber-900 dark:text-amber-200">
                            <span className="flex items-center gap-1">
                              <Calculator className="w-3.5 h-3.5" /> Select Venues
                            </span>
                            <span>{effectiveCustomVenues} Venues</span>
                          </div>
                          <input
                            type="range"
                            min={customMin}
                            max={Math.max(50, customMin + 20)}
                            value={effectiveCustomVenues}
                            onChange={(e) => setCustomVenuesCount(parseInt(e.target.value, 10) || customMin)}
                            className="w-full accent-amber-600 cursor-pointer"
                          />
                          <div className="flex items-baseline justify-between pt-1 border-t border-amber-200/70">
                            <span className="text-[11px] text-slate-600">
                              ₹{customRate}/venue/mo
                            </span>
                            <span className="text-xl font-black text-slate-900 dark:text-white">
                              ₹{customTotal.toLocaleString('en-IN')}
                              <span className="text-[11px] font-medium text-slate-500">
                                /{billingCycle === 'annual' ? 'yr' : 'mo'}
                              </span>
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="py-1">
                          <span className="text-2xl font-black text-slate-900 dark:text-white">
                            ₹{Number(displayPrice).toLocaleString('en-IN')}
                          </span>
                          <span className="text-xs text-slate-500">
                            /{billingCycle === 'annual' ? 'year' : 'month'} + GST
                          </span>
                        </div>
                      )}

                      <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 pt-1">
                        <p className="flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>
                            <strong>
                              {isCustom ? `${effectiveCustomVenues}` : p.limits?.maxVenues || 1}
                            </strong>{' '}
                            Venue Listings
                          </span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>{p.limits?.photosPerVenue || 15} Photos &amp; {p.limits?.videosPerVenue || 10} Videos / venue</span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>Unlimited Bookings &amp; Push Notifications</span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleUpgrade(planKey)}
                      disabled={upgradingPlan === planKey}
                      className="mt-4 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-primary-600 to-orange-500 hover:from-primary-700 hover:to-orange-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition-all disabled:opacity-50"
                    >
                      {upgradingPlan === planKey ? (
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          Upgrade to {p.name}
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/owner/subscription"
            onClick={onClose}
            className="text-xs font-bold text-primary-600 hover:text-primary-700 inline-flex items-center gap-1"
          >
            View Full Plan Comparison <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
