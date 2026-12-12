'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import {
  X, Lock, Crown, Sparkles, Check, ArrowRight, Building2, AlertTriangle, ExternalLink
} from 'lucide-react';
import toast from 'react-hot-toast';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
const PAID_ORDER = ['monthly', 'quarterly', 'half_yearly', 'yearly'];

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
  const isVendor = user?.role === 'vendor' || user?.role === 'vendor_staff';
  const entityNoun = isVendor ? 'Service' : 'Venue';
  const subPath = isVendor ? '/vendor/subscription' : '/owner/subscription';

  const [subStatus, setSubStatus] = useState(initialSubStatus);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedEntityId, setSelectedEntityId] = useState('');
  const [upgradingPlan, setUpgradingPlan] = useState(null);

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
          const paid = plansData.plans
            .filter((p) => (p.planId || p.id) !== 'free' && (p.planId || p.id) !== 'starter')
            .sort((a, b) => PAID_ORDER.indexOf(a.planId || a.id) - PAID_ORDER.indexOf(b.planId || b.id));
          setPlans(paid);
        }
        if (statusData?.success) {
          setSubStatus(statusData);
          const firstId = statusData.selectedEntityId || statusData.entities?.[0]?._id || '';
          if (firstId) setSelectedEntityId(String(firstId));
        }
      } catch (err) {
        console.error('Failed to load upgrade options:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [isOpen, token]);

  if (!isOpen) return null;

  const currentPlanName = subStatus?.subscription?.details?.name || subStatus?.planName || 'Free Plan';
  const entitiesUsed = subStatus?.usage?.entitiesCount ?? subStatus?.venuesCount ?? 0;
  const entities = subStatus?.entities || [];

  const handleUpgrade = async (planKey) => {
    try {
      setUpgradingPlan(planKey);
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        toast.error('Payment gateway failed to load.');
        setUpgradingPlan(null);
        return;
      }

      const payload = {
        plan: planKey,
        ...(isVendor ? { serviceId: selectedEntityId || null } : { venueId: selectedEntityId || null }),
      };

      const resOrder = await fetch(`${API_BASE}/subscription/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const dataOrder = await resOrder.json();
      if (!dataOrder?.success || !dataOrder?.orderId) {
        toast.error(dataOrder?.message || 'Unable to create payment order');
        setUpgradingPlan(null);
        return;
      }

      const rzp = new window.Razorpay({
        key: dataOrder.key,
        amount: dataOrder.amount,
        currency: 'INR',
        name: 'RentalMeet',
        description: `Activate ${dataOrder.planDetails?.planName || planKey}`,
        image: '/logo.png',
        order_id: dataOrder.orderId,
        handler: async (response) => {
          try {
            const verifyRes = await fetch(`${API_BASE}/subscription/verify-payment`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                ...payload,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (verifyData?.success) {
              toast.success(verifyData.message || 'Plan activated! Unlocked new listings & features.');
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
        prefill: { name: user?.name || '', email: user?.email || '', contact: user?.phone || '' },
        theme: { color: '#e11d48' },
        modal: { ondismiss: () => setUpgradingPlan(null) },
      });
      rzp.on('payment.failed', (resp) => {
        toast.error(resp?.error?.description || 'Payment failed');
        setUpgradingPlan(null);
      });
      rzp.open();
    } catch {
      toast.error('Unable to initiate upgrade checkout');
      setUpgradingPlan(null);
    }
  };

  const paidPrices = plans
    .map((p) => Number(p.offerPrice ?? p.price ?? 0))
    .filter((v) => Number.isFinite(v) && v > 0);
  const minPaidPrice = paidPrices.length > 0 ? Math.min(...paidPrices) : null;

  return (
    <div className="fixed inset-0 z-[130] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col">
        <div className="bg-gradient-to-r from-rose-50 via-amber-50/80 to-white text-slate-900 px-6 py-5 flex items-start justify-between gap-4 border-b border-rose-200/70">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-100 text-rose-700 border border-rose-200 mb-1.5">
                <AlertTriangle className="w-3 h-3" /> Upgrade Required (50% OFF Offer)
              </span>
              <h2 className="text-lg sm:text-xl font-black text-slate-900">
                Unlock Paid Features &amp; New {entityNoun} Listings
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Current Plan: <strong className="text-slate-900">{currentPlanName}</strong> ({entitiesUsed} {entityNoun}(s) listed). Subscribe to any Paid Plan{minPaidPrice ? ` starting at ₹${minPaidPrice.toLocaleString('en-IN')}/-` : ''} to unlock Trusted Badge, Unlimited Bookings, Coupons, Multi-Staff &amp; new listings.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 transition-colors shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {entities.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-800">Apply Subscription To {entityNoun}:</p>
                  <p className="text-[11px] text-slate-500">Plans are {entityNoun.toLowerCase()}-wise and immediately unlock new listings.</p>
                </div>
              </div>
              <select
                value={selectedEntityId}
                onChange={(e) => setSelectedEntityId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 min-w-[220px]"
              >
                {entities.map((ent, idx) => (
                  <option key={ent._id} value={ent._id}>
                    #{idx + 1} {ent.title} ({ent.subscription?.plan || 'free'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => <div key={i} className="h-60 rounded-2xl bg-slate-100 animate-pulse" />)}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {plans.map((p) => {
                const planKey = p.planId || p.id;
                const offer = Number(p.offerPrice ?? p.price ?? 0);
                const reg = Number(p.regularMonthlyPrice ?? offer);
                return (
                  <div
                    key={planKey}
                    className={`rounded-2xl p-4 border flex flex-col justify-between bg-white ${
                      p.isHighlighted
                        ? 'border-2 border-amber-400 shadow-lg ring-1 ring-amber-400/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                        <Crown className="w-3 h-3" /> {p.badge || '50% OFF'}
                      </span>
                      <div>
                        <h3 className="text-base font-black text-slate-900">{p.name}</h3>
                        <p className="text-[11px] text-slate-500">{p.durationDays} Days</p>
                      </div>
                      <div>
                        {reg > offer && (
                          <div className="text-xs text-slate-400 line-through">₹{reg.toLocaleString('en-IN')}/-</div>
                        )}
                        <div className="text-2xl font-black text-slate-900">
                          ₹{offer.toLocaleString('en-IN')}
                          <span className="text-[11px] font-normal text-slate-500"> + 18% GST</span>
                        </div>
                      </div>
                      <div className="space-y-1 text-[11px] text-slate-600 pt-1">
                        <p className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> {p.limits?.photosPerVenue || 7} Profile Photos</p>
                        <p className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> {p.limits?.monthlyMediaVideos || 10}V + {p.limits?.monthlyMediaPhotos || 10}P / Mo</p>
                        <p className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> {p.limits?.monthlyPushNotifications || 100} Push Alerts / Mo</p>
                        <p className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> Unlimited Bookings &amp; Trusted Badge</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUpgrade(planKey)}
                      disabled={upgradingPlan === planKey}
                      className="mt-4 w-full py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                    >
                      {upgradingPlan === planKey ? 'Processing...' : (<><Sparkles className="w-3.5 h-3.5" /> Activate {p.name} <ArrowRight className="w-3.5 h-3.5" /></>)}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <Link href={subPath} onClick={onClose} className="text-xs font-bold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1">
            View Full 5-Tier Comparison Matrix <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
