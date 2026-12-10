'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import OwnerLayout from '@/components/owner/OwnerLayout';
import {
  Check,
  Crown,
  Sparkles,
  Zap,
  Building2,
  Calendar,
  Camera,
  Film,
  ShieldCheck,
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  Clock,
  ArrowRight,
  Calculator,
  Percent,
  Sliders,
  Download,
  Receipt,
  Award
} from 'lucide-react';
import { downloadSubscriptionInvoice } from '@/lib/subscriptionInvoice';
import { downloadPartnerCertificate } from '@/lib/partnerCertificate';
import { downloadCsv } from '@/lib/csvExport';

export default function OwnerSubscriptionPage() {
  const { token, user } = useAuthStore();
  const [plans, setPlans] = useState([]);
  const [subStatus, setSubStatus] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [upgrading, setUpgrading] = useState(null);
  const [feedback, setFeedback] = useState({ error: '', success: '' });
  const [billingCycle, setBillingCycle] = useState('monthly'); // 'monthly' | 'annual'
  const [customVenuesCount, setCustomVenuesCount] = useState(8); // min 8 venues for custom plan
  const [autoPayEnabled, setAutoPayEnabled] = useState(true);
  const [cancellingAutopay, setCancellingAutopay] = useState(false);
  const [autoCertTriggered, setAutoCertTriggered] = useState(false);

  const fetchStatusAndPlans = async () => {
    try {
      setLoading(true);
      const [resPlans, resStatus, resHistory] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/plans`),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/my-status`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/my-history`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      const dataPlans = await resPlans.json();
      const dataStatus = await resStatus.json();
      const dataHistory = await resHistory.json();

      if (dataPlans.success) setPlans(dataPlans.plans);
      if (dataStatus.success) setSubStatus(dataStatus);
      if (dataHistory.success) setHistory(dataHistory.history || []);
    } catch (err) {
      console.error('Fetch subscription error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) fetchStatusAndPlans();
  }, [token]);

  const ownerVenues = subStatus?.venues || [];

  useEffect(() => {
    if (loading || autoCertTriggered || !subStatus) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('download') === 'certificate') {
      const eligible = history.find((h) => h.status === 'active' && h.plan !== 'starter') ||
        (subStatus?.subscription?.status === 'active' && subStatus?.subscription?.plan !== 'starter' ? subStatus.subscription : null);
      if (eligible) {
        setAutoCertTriggered(true);
        downloadPartnerCertificate(eligible, user, ownerVenues);
      }
    }
  }, [loading, autoCertTriggered, subStatus, history, user]);

  // Load Razorpay script dynamically
  const loadRazorpayScript = () => {
    return new Promise((resolve) => {
      if (window.Razorpay) return resolve(true);
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleCancelAutopay = async () => {
    if (!confirm('Kya aap AutoPay (automatic renewal) band karna chahte hain? Current plan billing cycle end hone tak active rahega.')) {
      return;
    }
    try {
      setCancellingAutopay(true);
      setFeedback({ error: '', success: '' });
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/cancel-autopay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message || 'AutoPay cancelled. Current plan remains active until cycle end.', error: '' });
        fetchStatusAndPlans();
      } else {
        setFeedback({ error: data.message || 'Failed to cancel AutoPay.', success: '' });
      }
    } catch (err) {
      console.error('Cancel AutoPay error:', err);
      setFeedback({ error: 'An error occurred while cancelling AutoPay.', success: '' });
    } finally {
      setCancellingAutopay(false);
    }
  };

  const handleUpgrade = async (planKey) => {
    try {
      setUpgrading(planKey);
      setFeedback({ error: '', success: '' });

      const loaded = await loadRazorpayScript();
      if (!loaded) {
        setFeedback({ error: 'Failed to load Razorpay checkout. Please check internet connection.', success: '' });
        setUpgrading(null);
        return;
      }

      const useAutopay = autoPayEnabled && planKey !== 'starter';

      if (useAutopay) {
        // 1A. Create Razorpay Recurring Subscription (AutoPay)
        const resAutopay = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/create-autopay`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            plan: planKey,
            billingCycle,
            venueCount: planKey === 'custom' ? customVenuesCount : undefined
          })
        });
        const dataAutopay = await resAutopay.json();

        if (dataAutopay.success && dataAutopay.subscriptionId) {
          const options = {
          key: dataAutopay.key,
          subscription_id: dataAutopay.subscriptionId,
          name: 'RentalMeet',
          description: `AutoPay: ${dataAutopay.planDetails.planName} (${billingCycle === 'annual' ? 'Annual' : 'Monthly'})`,
          image: '/logo.png',
          handler: async function (response) {
            try {
              const resVerify = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/verify-autopay`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_subscription_id: response.razorpay_subscription_id,
                  razorpay_signature: response.razorpay_signature,
                  plan: planKey,
                  billingCycle,
                  venueCount: planKey === 'custom' ? customVenuesCount : undefined
                })
              });

              const dataVerify = await resVerify.json();
              if (dataVerify.success) {
                setFeedback({ success: 'AutoPay & Subscription activated successfully! Future renewals will happen automatically.', error: '' });
                fetchStatusAndPlans();
              } else {
                setFeedback({ error: dataVerify.message || 'AutoPay verification failed.', success: '' });
              }
            } catch (err) {
              console.error('AutoPay verify error:', err);
              setFeedback({ error: 'Failed to verify AutoPay with server.', success: '' });
            } finally {
              setUpgrading(null);
            }
          },
          prefill: {
            name: user?.name || '',
            email: user?.email || '',
            contact: user?.phone || ''
          },
          theme: {
            color: '#e11d48'
          },
          modal: {
            ondismiss: () => {
              fetch(`${process.env.NEXT_PUBLIC_API_URL}/payment/attempt-status`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                  attemptId: dataAutopay.attemptId,
                  razorpaySubscriptionId: dataAutopay.subscriptionId,
                  status: 'cancelled',
                  failureReason: 'Owner closed AutoPay checkout'
                })
              }).catch(() => {});
              setUpgrading(null);
            }
          }
        };

          const rzp = new window.Razorpay(options);
          rzp.on('payment.failed', function (resp) {
            fetch(`${process.env.NEXT_PUBLIC_API_URL}/payment/attempt-status`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                attemptId: dataAutopay.attemptId,
                razorpaySubscriptionId: dataAutopay.subscriptionId,
                status: 'failed',
                failureReason: resp.error?.description || 'AutoPay setup failed'
              })
            }).catch(() => {});
            setFeedback({ error: resp.error.description || 'AutoPay setup failed or cancelled.', success: '' });
            setUpgrading(null);
          });
          rzp.open();
          return;
        }
        // Fallback smoothly to standard one-time checkout when AutoPay isn't enabled on merchant keys
      }

      // 1B. Create one-time order on backend
      const resOrder = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/create-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          plan: planKey,
          billingCycle,
          venueCount: planKey === 'custom' ? customVenuesCount : undefined
        })
      });
      const dataOrder = await resOrder.json();

      if (!dataOrder.success || !dataOrder.order) {
        setFeedback({ error: dataOrder.message || 'Failed to create subscription order.', success: '' });
        setUpgrading(null);
        return;
      }

      // 2. Open Razorpay Modal
      const options = {
        key: dataOrder.key,
        amount: dataOrder.order.amount,
        currency: 'INR',
        name: 'RentalMeet',
        description: `Upgrade to ${dataOrder.planDetails.planName} (${billingCycle === 'annual' ? 'Annual' : 'Monthly'})`,
        image: '/logo.png',
        order_id: dataOrder.order.id,
        handler: async function (response) {
          try {
            const resVerify = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/verify-payment`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
              },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                plan: planKey,
                billingCycle,
                venueCount: planKey === 'custom' ? customVenuesCount : undefined
              })
            });

            const dataVerify = await resVerify.json();
            if (dataVerify.success) {
              setFeedback({ success: 'Subscription activated successfully! Welcome to your new plan.', error: '' });
              fetchStatusAndPlans();
            } else {
              setFeedback({ error: dataVerify.message || 'Payment verification failed.', success: '' });
            }
          } catch (err) {
            console.error('Payment verify error:', err);
            setFeedback({ error: 'Failed to verify payment with server.', success: '' });
          } finally {
            setUpgrading(null);
          }
        },
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
          contact: user?.phone || ''
        },
        theme: {
          color: '#e11d48'
        },
        modal: {
          ondismiss: () => {
            fetch(`${process.env.NEXT_PUBLIC_API_URL}/payment/attempt-status`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                attemptId: dataOrder.attemptId,
                razorpayOrderId: dataOrder.order?.id,
                status: 'cancelled',
                failureReason: 'Owner closed subscription checkout'
              })
            }).catch(() => {});
            setUpgrading(null);
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (resp) {
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/payment/attempt-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            attemptId: dataOrder.attemptId,
            razorpayOrderId: dataOrder.order?.id,
            status: 'failed',
            failureReason: resp.error?.description || 'Payment failed'
          })
        }).catch(() => {});
        setFeedback({ error: resp.error.description || 'Payment failed or cancelled.', success: '' });
        setUpgrading(null);
      });
      rzp.open();
    } catch (err) {
      console.error('Upgrade process error:', err);
      setFeedback({ error: 'An unexpected error occurred during checkout.', success: '' });
      setUpgrading(null);
    }
  };

  const currentPlanId = subStatus?.subscription?.plan || subStatus?.planId || 'starter';
  const activePlanName = subStatus?.subscription?.details?.name || subStatus?.planName || 'Free Forever Starter Plan';
  const activeStatus = subStatus?.subscription?.status || subStatus?.status || 'Active';
  const activeDaysRemaining = subStatus?.subscription?.daysRemaining ?? subStatus?.daysRemaining;
  const usedVenuesCount = subStatus?.usage?.venuesCount ?? subStatus?.venuesCount ?? 0;
  const maxVenuesLimit = subStatus?.limits?.maxVenues ?? subStatus?.subscription?.details?.limits?.maxVenues ?? 1;
  const usedBookingsCount = subStatus?.usage?.monthlyOnlineBookingsUsed ?? subStatus?.monthlyBookingsCount ?? 0;
  const maxBookingsLimit = subStatus?.limits?.monthlyOnlineBookings ?? subStatus?.subscription?.details?.limits?.monthlyOnlineBookings ?? 3;
  const activeHistoryRecord =
    history.find((h) => h.status === 'active') ||
    (subStatus?.subscription
      ? {
          _id: subStatus.subscription._id,
          subscriptionId: subStatus.subscription.subscriptionId || 'STARTER-FREE',
          plan: currentPlanId,
          planName: activePlanName,
          billingCycle: subStatus.subscription.details?.billingCycle || 'free',
          amount: 0,
          taxAmount: 0,
          totalAmount: 0,
          status: activeStatus,
          startDate: subStatus.subscription.startDate,
          expiryDate: subStatus.subscription.expiryDate,
          paymentStatus: currentPlanId === 'starter' ? 'free' : 'paid',
          source: currentPlanId === 'starter' ? 'free' : 'razorpay'
        }
      : null);

  // Custom Plan Calculator values
  const customMonthlyTotal = customVenuesCount * 90;
  const customAnnualTotal = customVenuesCount * 90 * 12;

  return (
    <OwnerLayout
      title="Subscription Plans"
      subtitle="Choose the perfect plan for your venues · Unlock high-resolution media, unlimited bookings, and priority exposure"
    >
      <div className="space-y-8 pb-16">
        {/* Feedback Alert */}
        {feedback.error && (
          <div className="p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-2xl flex items-center gap-3 text-red-700 dark:text-red-300 text-xs">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{feedback.error}</span>
          </div>
        )}
        {feedback.success && (
          <div className="p-4 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 rounded-2xl flex items-center gap-3 text-green-700 dark:text-green-300 text-xs">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{feedback.success}</span>
          </div>
        )}

        {/* Current Plan Status Card */}
        {subStatus && (
          <div className="rounded-3xl p-6 sm:p-7 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white shadow-xl border border-indigo-900/50 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-primary-500/20 text-primary-300 border border-primary-500/40 flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5 text-primary-400" />
                  Current Active Plan
                </span>
                <span className="text-xs text-slate-400 font-medium capitalize">
                  {activeStatus}
                </span>
                {subStatus?.subscription?.autoRenew && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                    AutoPay Active
                  </span>
                )}
              </div>
              <h2 className="text-2xl font-black">{activePlanName}</h2>
              <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
                {activeDaysRemaining !== null && activeDaysRemaining !== undefined
                  ? `${activeDaysRemaining} days remaining in current billing cycle. Auto-renews or reverts to Free Forever on expiry.`
                  : 'Free Forever Starter Plan active. Upgrade anytime to unlock unlimited bookings and priority listings.'}
              </p>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <div className="px-4 py-2.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 text-center">
                <span className="block text-[10px] text-slate-300 uppercase tracking-wider font-bold">Venues Listed</span>
                <span className="text-lg font-black">{usedVenuesCount} / {maxVenuesLimit === Infinity || maxVenuesLimit >= 99999 ? 'Unlimited' : maxVenuesLimit}</span>
              </div>
              <div className="px-4 py-2.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 text-center">
                <span className="block text-[10px] text-slate-300 uppercase tracking-wider font-bold">Bookings Quota</span>
                <span className="text-lg font-black">{usedBookingsCount} / {maxBookingsLimit === Infinity || maxBookingsLimit >= 99999 ? 'Unlimited' : maxBookingsLimit}</span>
              </div>
              {subStatus?.subscription?.autoRenew && (
                <button
                  type="button"
                  onClick={handleCancelAutopay}
                  disabled={cancellingAutopay}
                  className="px-4 py-3 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 font-bold text-xs inline-flex items-center gap-2 transition-all disabled:opacity-50"
                >
                  {cancellingAutopay ? 'Cancelling...' : 'Disable AutoPay'}
                </button>
              )}
              {activeHistoryRecord && (
                <button
                  type="button"
                  onClick={() => downloadSubscriptionInvoice(activeHistoryRecord, user)}
                  className="px-4 py-3 rounded-2xl bg-white text-slate-900 hover:bg-primary-50 font-bold text-xs inline-flex items-center gap-2 shadow-md transition-all"
                >
                  <Download className="w-4 h-4 text-primary-600" />
                  Current Plan Invoice
                </button>
              )}
              {activeHistoryRecord && activeHistoryRecord.plan !== 'starter' && activeHistoryRecord.status === 'active' && (
                <button
                  type="button"
                  onClick={() => downloadPartnerCertificate(activeHistoryRecord, user, ownerVenues, ownerVenues[0] || null)}
                  className="px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:from-amber-300 hover:to-amber-400 font-black text-xs inline-flex items-center gap-2 shadow-md transition-all"
                >
                  <Award className="w-4 h-4" />
                  Trusted Certificate (A4)
                </button>
              )}
            </div>
          </div>
        )}

        {/* Venue-Wise Trusted Certificates Strip */}
        {activeHistoryRecord && activeHistoryRecord.plan !== 'starter' && activeHistoryRecord.status === 'active' && ownerVenues.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-200/80 dark:border-amber-900/40 shadow-soft p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-500" />
                  Venue-wise Trusted Partner Certificates
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Download an individual Certificate of Trust (A4 PDF) for each of your listed venues.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
                {ownerVenues.length} Venue{ownerVenues.length > 1 ? 's' : ''}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {ownerVenues.map((v) => (
                <div
                  key={v._id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{v.businessName}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {v.venueId ? `${v.venueId} • ` : ''}{[v.location?.city, v.location?.state].filter(Boolean).join(', ') || 'India'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadPartnerCertificate(activeHistoryRecord, user, [v], v)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[11px] shadow-xs transition-colors"
                    title={`Download Certificate for ${v.businessName}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Certificate
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Monthly vs Annual Toggle */}
        <div className="flex flex-col items-center justify-center space-y-3 pt-2">
          <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setBillingCycle('monthly')}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                billingCycle === 'monthly'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Monthly Billing
            </button>
            <button
              onClick={() => setBillingCycle('annual')}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                billingCycle === 'annual'
                  ? 'bg-gradient-to-r from-primary-600 to-indigo-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <span>Annual Billing</span>
              <span className="px-2 py-0.5 bg-amber-400 text-amber-950 text-[10px] font-black rounded-full uppercase">
                Save 50%
              </span>
            </button>
          </div>
          <p className="text-xs text-slate-400 font-medium">
            {billingCycle === 'annual' ? '🎉 Annual discount applied to all premium plans' : 'Pay month-to-month with instant cancellation anytime'}
          </p>

          {/* AutoPay Toggle */}
          <div className="flex items-center gap-3 bg-white dark:bg-slate-900 px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <button
              type="button"
              onClick={() => setAutoPayEnabled((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                autoPayEnabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
              }`}
              role="switch"
              aria-checked={autoPayEnabled}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                  autoPayEnabled ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
            <div className="text-left">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {autoPayEnabled ? 'AutoPay Enabled (UPI Autopay / Card Recurring)' : 'One-Time Payment (Manual Renewal)'}
              </p>
              <p className="text-[10px] text-slate-500">
                {autoPayEnabled
                  ? 'Har cycle ke end par automatic payment ho jayega; aap kabhi bhi disable kar sakte hain.'
                  : 'Sirf current billing cycle ke liye payment hoga, auto-renewal nahi hoga.'}
              </p>
            </div>
          </div>
        </div>

        {/* Dynamic Plans Pricing Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch pt-6">
          {loading ? (
            [1, 2, 3, 4].map((i) => (
              <div key={i} className="h-[520px] rounded-3xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            ))
          ) : (
            plans.map((p) => {
              const isCurrent = currentPlanId === p.planId || currentPlanId === p.id;
              const isCustom = p.planId === 'custom' || p.id === 'custom';
              const isStarter = p.planId === 'starter' || p.id === 'starter';
              const planKey = String(p.planId || p.id || '').toLowerCase();
              const isRec = Boolean(p.isHighlighted || planKey === 'pro');
              const tierPalette = isRec
                ? {
                    shell: 'border-2 border-amber-400 bg-white dark:bg-slate-900 shadow-[0_22px_50px_-14px_rgba(245,158,11,0.38)] ring-4 ring-amber-400/20 xl:-translate-y-2',
                    topBar: 'from-amber-400 via-orange-500 to-rose-500',
                    headerBg: 'bg-gradient-to-b from-amber-50/90 via-orange-50/35 to-transparent dark:from-amber-950/35 dark:via-slate-900',
                    badge: 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 text-white shadow-lg ring-2 ring-white dark:ring-slate-900 text-xs px-5 py-1.5 -top-4',
                    accentText: 'text-amber-600 dark:text-amber-400',
                  }
                : planKey === 'starter'
                ? {
                    shell: 'border border-emerald-200/90 dark:border-emerald-800/60 bg-white dark:bg-slate-900 shadow-sm hover:shadow-lg',
                    topBar: 'from-emerald-400 to-teal-500',
                    headerBg: 'bg-gradient-to-b from-emerald-50/80 to-transparent dark:from-emerald-950/25',
                    badge: 'bg-emerald-600 text-white shadow text-[11px] px-4 py-1 -top-3.5 ring-2 ring-white dark:ring-slate-900',
                    accentText: 'text-emerald-600 dark:text-emerald-400',
                  }
                : planKey === 'business'
                ? {
                    shell: 'border border-indigo-200/90 dark:border-indigo-800/60 bg-white dark:bg-slate-900 shadow-sm hover:shadow-lg',
                    topBar: 'from-indigo-500 via-violet-500 to-purple-600',
                    headerBg: 'bg-gradient-to-b from-indigo-50/80 to-transparent dark:from-indigo-950/25',
                    badge: 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow text-[11px] px-4 py-1 -top-3.5 ring-2 ring-white dark:ring-slate-900',
                    accentText: 'text-indigo-600 dark:text-indigo-400',
                  }
                : {
                    shell: 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm hover:shadow-lg',
                    topBar: 'from-slate-800 via-slate-700 to-amber-500',
                    headerBg: 'bg-gradient-to-b from-slate-100/90 to-transparent dark:from-slate-800/60',
                    badge: 'bg-slate-900 text-amber-300 shadow text-[11px] px-4 py-1 -top-3.5 ring-2 ring-white dark:ring-slate-900',
                    accentText: 'text-slate-700 dark:text-amber-300',
                  };

              const monthlyPrice = p.price ?? 0;
              const annualPrice = p.annualPrice ?? p.price ?? 0;
              const currentPrice = billingCycle === 'annual' ? annualPrice : monthlyPrice;

              const regularMonthly = p.regularMonthlyPrice ?? 0;
              const regularAnnual = p.regularAnnualPrice ?? 0;
              const regularPrice = billingCycle === 'annual' ? regularAnnual : regularMonthly;
              const savePct = regularPrice > currentPrice && regularPrice > 0
                ? Math.round(((regularPrice - currentPrice) / regularPrice) * 100)
                : 0;

              const customRate = p.perVenueMonthlyPrice ?? 90;
              const customMin = p.minVenues ?? 8;
              const effectiveVenues = Math.max(customMin, customVenuesCount);
              const customCalcTotal = billingCycle === 'annual'
                ? effectiveVenues * customRate * 12
                : effectiveVenues * customRate;

              return (
                <div
                  key={planKey}
                  className={`rounded-3xl relative flex flex-col justify-between transition-all duration-300 ${tierPalette.shell}`}
                >
                  {/* Centered Tier Pill */}
                  {(p.badge || isRec) && (
                    <div className={`absolute z-10 left-1/2 -translate-x-1/2 font-black uppercase tracking-wider rounded-full flex items-center gap-1.5 whitespace-nowrap ${tierPalette.badge}`}>
                      {isRec && <Sparkles className="w-3.5 h-3.5 text-amber-100" />}
                      {p.badge || 'MOST POPULAR • RECOMMENDED'}
                    </div>
                  )}

                  {/* Top Accent Strip */}
                  <div className={`h-2 w-full rounded-t-[22px] bg-gradient-to-r ${tierPalette.topBar}`} />

                  <div className="flex-1 flex flex-col justify-between">
                    <div className={`px-6 pt-5 pb-3 ${tierPalette.headerBg}`}>
                      <h3 className="text-xl font-black tracking-tight text-slate-900 dark:text-white uppercase">{p.name}</h3>
                      {(p.subtitle || p.description) && (
                        <p className={`text-xs font-semibold mt-1 line-clamp-2 ${tierPalette.accentText}`}>{p.subtitle || p.description}</p>
                      )}
                    </div>

                    <div className="px-6 pb-6 space-y-4 flex-1 flex flex-col justify-between">
                    {/* Price display */}
                    {isCustom ? (
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                            <Calculator className="w-3.5 h-3.5 text-amber-600" />
                            Calculator Deploy
                          </span>
                          <span className="font-black text-amber-700 dark:text-amber-300">₹{customRate} / venue / mo</span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                            <span>Number of Venues:</span>
                            <span className="px-2 py-0.5 bg-white dark:bg-slate-900 rounded font-black text-amber-700 border border-slate-200 dark:border-slate-700">
                              {effectiveVenues}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={customMin}
                            max="50"
                            step="1"
                            value={effectiveVenues}
                            onChange={(e) => setCustomVenuesCount(parseInt(e.target.value) || customMin)}
                            className="w-full accent-amber-600 cursor-pointer h-2 bg-amber-200 rounded-lg"
                          />
                          <div className="flex justify-between text-[10px] text-slate-400">
                            <span>Min: {customMin} Venues</span>
                            <span>Max: 50+</span>
                          </div>
                        </div>

                        <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700 space-y-0.5">
                          <div className="flex items-baseline justify-between">
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              {billingCycle === 'annual' ? 'Total Annual:' : 'Total Monthly:'}
                            </span>
                            <span className="text-xl font-black text-slate-900 dark:text-white">
                              ₹{customCalcTotal.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 text-right">
                            + 18% GST Extra (Total: ₹{Math.round(customCalcTotal * 1.18).toLocaleString('en-IN')})
                          </p>
                        </div>
                      </div>
                    ) : isStarter ? (
                      <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/50">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">₹0</span>
                          <span className="text-xs font-semibold text-slate-500">/ month</span>
                        </div>
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold mt-1">Free forever • No card required</p>
                      </div>
                    ) : (
                      <div className={`p-4 rounded-2xl border ${isRec ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-800/60' : 'bg-indigo-50/60 dark:bg-indigo-950/20 border-indigo-200/60 dark:border-indigo-800/50'}`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                              ₹{currentPrice.toLocaleString('en-IN')}
                            </span>
                            <span className="text-xs font-semibold text-slate-500">
                              /{billingCycle === 'annual' ? 'year' : 'mo'}
                            </span>
                          </div>
                          {savePct > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black">
                              SAVE {savePct}%
                            </span>
                          )}
                        </div>
                        {regularPrice > currentPrice && (
                          <p className="text-xs text-slate-400 line-through mt-0.5">
                            ₹{regularPrice.toLocaleString('en-IN')}/{billingCycle === 'annual' ? 'yr' : 'mo'}
                          </p>
                        )}
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1.5">
                          + 18% GST Extra (₹{Math.round(currentPrice * 1.18).toLocaleString('en-IN')} incl. GST)
                        </p>
                      </div>
                    )}

                    {/* Compact 2x2 Limits Grid */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 border border-slate-100 dark:border-slate-800">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase">Venue Listings</p>
                        <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                          {isCustom ? `${effectiveVenues} Venues` : (p.limits?.maxVenues >= 99999 ? 'Unlimited' : `Up to ${p.limits?.maxVenues || 1}`)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 border border-slate-100 dark:border-slate-800">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase">Bookings / Mo</p>
                        <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                          {p.limits?.monthlyOnlineBookings == null || p.limits?.monthlyOnlineBookings >= 99999 ? 'Unlimited' : `${p.limits.monthlyOnlineBookings}/mo`}
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 border border-slate-100 dark:border-slate-800">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase">Media / Venue</p>
                        <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">{p.limits?.photosPerVenue || 5}P • {p.limits?.videosPerVenue || 3}V</p>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 border border-slate-100 dark:border-slate-800">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase">Visibility</p>
                        <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">{p.limits?.searchVisibility || 'Standard'}</p>
                      </div>
                    </div>

                    {/* Features list */}
                    {(p.features && p.features.length > 0) && (
                      <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 flex-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Included Benefits:</p>
                        {p.features.map((feat, fIdx) => (
                          <p key={fIdx} className="flex items-start gap-2">
                            <span className="w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                            <span>{feat}</span>
                          </p>
                        ))}
                      </div>
                    )}
                    </div>
                  </div>

                  {/* Action Button */}
                  <div className="px-6 pb-6 pt-2">
                    {isCurrent && !isStarter && !subStatus?.subscription?.autoRenew && autoPayEnabled ? (
                      <button
                        onClick={() => handleUpgrade(planKey)}
                        disabled={upgrading === planKey}
                        className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50"
                      >
                        {upgrading === planKey ? (
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <>
                            Enable AutoPay on Current Plan
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    ) : isCurrent ? (
                      <button
                        disabled
                        className="w-full py-3 bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold text-xs rounded-xl cursor-default"
                      >
                        {subStatus?.subscription?.autoRenew && !isStarter ? '✓ Active (AutoPay On)' : '✓ Currently Active'}
                      </button>
                    ) : isStarter ? (
                      <button
                        disabled
                        className="w-full py-3 bg-slate-100 dark:bg-slate-800 text-slate-400 font-bold text-xs rounded-xl cursor-default"
                      >
                        Free Forever
                      </button>
                    ) : (
                      <button
                        onClick={() => handleUpgrade(planKey)}
                        disabled={upgrading === planKey}
                        className={`w-full py-3 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 ${
                          isCustom
                            ? 'bg-orange-600 hover:bg-orange-700'
                            : isRec
                            ? 'bg-gradient-to-r from-rose-600 via-primary-600 to-amber-500 hover:brightness-105'
                            : 'bg-indigo-600 hover:bg-indigo-700'
                        }`}
                      >
                        {upgrading === planKey ? (
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <>
                            {autoPayEnabled ? `Subscribe with AutoPay` : `Pay One-Time • ${p.name}`}
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Subscription & Payment History + Invoice Downloads */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary-50 dark:bg-primary-950/40 text-primary-600">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Subscription &amp; Payment History
                </h3>
                <p className="text-xs text-slate-500">
                  Apne saare past aur current plans ki payment details aur GST invoice PDF download karein.
                </p>
              </div>
            </div>

            {history.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'my-subscription-history',
                    ['Sr. No.', 'Subscription ID', 'Plan', 'Cycle', 'Source', 'Base Amount', 'GST', 'Total', 'Payment Status', 'Start Date', 'Expiry Date', 'Status'],
                    history.map((h, i) => [
                      i + 1,
                      h.subscriptionId || h._id,
                      h.planName || h.plan,
                      h.billingCycle || 'monthly',
                      h.source || 'razorpay',
                      h.amount || 0,
                      h.taxAmount || 0,
                      h.totalAmount ?? h.amount ?? 0,
                      h.paymentStatus || 'free',
                      h.startDate ? new Date(h.startDate).toLocaleDateString('en-IN') : '',
                      h.expiryDate ? new Date(h.expiryDate).toLocaleDateString('en-IN') : 'Lifetime',
                      h.status || ''
                    ])
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
              >
                <Download className="w-3.5 h-3.5" />
                Export History CSV
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="py-10 text-center rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500">
              Abhi tak koi paid ya admin-assigned subscription history nahi hai. Current plan: <strong>{activePlanName}</strong>.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Sr. No.</th>
                    <th className="px-4 py-3">Invoice / Sub ID</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Payment / Source</th>
                    <th className="px-4 py-3 text-right">Amount (Incl. GST)</th>
                    <th className="px-4 py-3">Validity</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {history.map((item, idx) => (
                    <tr key={item._id || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-semibold text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-3">
                        <code className="font-mono text-[11px] font-bold text-primary-600 bg-primary-50 px-2 py-0.5 rounded">
                          {item.subscriptionId || String(item._id).slice(-8).toUpperCase()}
                        </code>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900 dark:text-white">{item.planName || item.plan}</p>
                        <p className="text-[10px] text-slate-400 capitalize">
                          {item.billingCycle || 'monthly'}
                          {item.customVenuesCount ? ` • ${item.customVenuesCount} Venues` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            item.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {item.paymentStatus || 'free'}
                          </span>
                          {(item.autoRenew || item.razorpaySubscriptionId) && (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-100 text-indigo-700">
                              AutoPay
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {item.source === 'admin'
                            ? `Admin Assigned${item.adminNote ? ` (${item.adminNote})` : ''}`
                            : item.paymentDetails?.razorpay_payment_id
                            ? `RZP: ${item.paymentDetails.razorpay_payment_id}`
                            : 'Standard'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <p className="font-black text-slate-900 dark:text-white">
                          ₹{Number(item.totalAmount ?? item.amount ?? 0).toLocaleString('en-IN')}
                        </p>
                        {Number(item.taxAmount || 0) > 0 && (
                          <p className="text-[10px] text-slate-400">
                            Base ₹{Number(item.amount || 0).toLocaleString('en-IN')} + GST ₹{Number(item.taxAmount).toLocaleString('en-IN')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <p>{new Date(item.startDate || item.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                        <p className="text-[10px] text-slate-400">
                          to {item.expiryDate ? new Date(item.expiryDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Lifetime'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          item.status === 'active'
                            ? 'bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {item.plan !== 'starter' && item.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => downloadPartnerCertificate(item, user, ownerVenues)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[11px] transition-colors"
                            >
                              <Award className="w-3.5 h-3.5" />
                              Certificate
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => downloadSubscriptionInvoice(item, user)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-primary-600 text-white font-bold text-[11px] transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Invoice
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Operating Rules */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-primary-600 dark:text-primary-400">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              Subscription Operating Rules &amp; Data Safeguards
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-600 dark:text-slate-300">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1.5">
              <p className="font-bold text-slate-900 dark:text-white">Booking Count Policy</p>
              <p className="leading-relaxed">
                Only accepted and confirmed bookings count against Starter’s 3/month limit. Cancelled and rejected requests never consume quota.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1.5">
              <p className="font-bold text-slate-900 dark:text-white">Zero Data Deletion on Expiry</p>
              <p className="leading-relaxed">
                On expiry, paid limits pause but no confirmed booking, customer record, or venue detail is ever deleted.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1.5">
              <p className="font-bold text-slate-900 dark:text-white">Instant Plan Activation</p>
              <p className="leading-relaxed">
                Upgrading instantly activates your venue quota, unlimited bookings, and priority placement in search results.
              </p>
            </div>
          </div>
        </div>

      </div>
    </OwnerLayout>
  );
}
