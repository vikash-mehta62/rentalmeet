'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import toast from 'react-hot-toast';
import {
  TrendingUp,
  Film,
  CheckCircle2,
  PlusCircle,
  AlertTriangle,
  Sparkles,
  Lock,
  CalendarClock,
  Loader2,
  X,
  ArrowRight,
  ShieldCheck
} from 'lucide-react';

const PLAN_LABELS = {
  program_1: 'Listing + Royalty',
  program_2: 'Listing + Reel + Royalty'
};

export default function AmbassadorRoyaltyPlansPage() {
  const { token } = useAuthStore();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Double-confirmation modal state: { program: 'program_1'|'program_2', mode: 'lock_current'|'schedule_next_month', step: 1|2, acknowledged: false }
  const [confirmModal, setConfirmModal] = useState(null);

  const fetchStatus = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/ambassador/dashboard`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, [token]);

  const rs = data?.royaltyStatus || data?.profitShareStatus || {};
  const activeProgram = rs.royaltyProgram || data?.profile?.royaltyProgram || 'program_1';
  const isLockedThisMonth = Boolean(rs.isLockedThisMonth);
  const currentMonthLabel = rs.currentMonthLabel || 'This Month';
  const nextMonthLabel = rs.nextMonthLabel || 'Next Month';
  const scheduledProgram = rs.scheduledRoyaltyProgram || null;
  const monthlyCount = rs.monthlyProgram1Venues || 0;
  const monthlyTarget = rs.monthlyTarget || 100;
  const monthlyProgress = Math.min(100, Math.round((monthlyCount / monthlyTarget) * 100));
  const verifiedReelsCount = rs.verifiedReelsCount || 0;

  const openConfirmFlow = (targetProgram, mode) => {
    setConfirmModal({
      program: targetProgram,
      mode,
      step: 1,
      acknowledged: false
    });
  };

  const handleConfirmPlanAction = async () => {
    if (!token || !confirmModal || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/ambassador/royalty-program`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          royaltyProgram: confirmModal.program,
          mode: confirmModal.mode === 'schedule_next_month' ? 'schedule_next_month' : 'activate',
          confirmed: true
        })
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || 'Earning plan updated successfully.');
        setConfirmModal(null);
        await fetchStatus();
      } else {
        toast.error(json.message || 'Could not update plan.');
      }
    } catch {
      toast.error('Network error while updating plan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelSchedule = async () => {
    if (!token || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/ambassador/royalty-program`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action: 'cancel_schedule' })
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || 'Scheduled switch cancelled.');
        await fetchStatus();
      } else {
        toast.error(json.message || 'Failed to cancel scheduled switch.');
      }
    } catch {
      toast.error('Network error.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-amber-500 via-primary-600 to-indigo-700 text-white p-6 sm:p-8 rounded-3xl shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm text-white text-xs font-bold uppercase tracking-wider mb-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-200" /> Monthly Ambassador Earning Plans
            </div>
            <h1 className="text-2xl sm:text-3xl font-black">
              Royalty Plans <span className="text-amber-200">({currentMonthLabel})</span>
            </h1>
            <p className="text-xs text-amber-50 font-medium mt-1.5 max-w-2xl leading-relaxed">
              Earn a flat <strong>₹200</strong> for every approved venue listing. Select your preferred earning structure below—your selected plan stays locked for the entire calendar month and resets automatically on the <strong>1st of every month</strong>.
            </p>
          </div>

          <Link
            href="/ambassador/add-venue"
            className="px-6 py-3.5 bg-white text-slate-900 hover:bg-slate-100 rounded-2xl font-black text-xs flex items-center gap-2 shadow-lg active:scale-95 transition-all self-start sm:self-auto flex-shrink-0"
          >
            <PlusCircle className="w-4 h-4 text-primary-600" /> List New Venue
          </Link>
        </div>
      </div>

      {/* Monthly Cycle & Lock Notice Strip */}
      {!loading && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className={`p-2.5 rounded-xl flex-shrink-0 ${isLockedThisMonth ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600' : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600'}`}>
              {isLockedThisMonth ? <Lock className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
            </div>
            <div className="text-xs space-y-0.5">
              <p className="font-bold text-slate-900 dark:text-white">
                {isLockedThisMonth
                  ? `Active Plan Locked for ${currentMonthLabel}: ${PLAN_LABELS[activeProgram]}`
                  : `Select & Confirm Your Plan for ${currentMonthLabel}`}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                {isLockedThisMonth
                  ? `Plan changes are disabled mid-month. Monthly listing counters reset on 1st ${nextMonthLabel}.`
                  : `Once confirmed, your plan remains locked until the end of ${currentMonthLabel}.`}
              </p>
            </div>
          </div>

          {scheduledProgram && (
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs">
              <CalendarClock className="w-4 h-4 text-blue-600 flex-shrink-0" />
              <div>
                <span className="font-bold text-blue-900 dark:text-blue-200">
                  Queued for 1st {nextMonthLabel}:
                </span>{' '}
                <span className="font-semibold text-blue-700 dark:text-blue-300">
                  {PLAN_LABELS[scheduledProgram]}
                </span>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCancelSchedule}
                className="ml-1 text-[11px] font-bold text-red-600 hover:underline disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary-500 mx-auto" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* OPTION 1: LISTING + ROYALTY */}
          <div
            className={`rounded-3xl p-6 sm:p-8 border-2 transition-all flex flex-col justify-between shadow-sm ${
              activeProgram === 'program_1'
                ? 'bg-gradient-to-b from-amber-50/70 to-white dark:from-amber-950/30 dark:to-slate-900 border-amber-500 shadow-amber-500/10'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600">
                    <TrendingUp className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-600">Option 1 • Listing Only</span>
                    <h2 className="text-xl font-black text-slate-900 dark:text-white">Listing + Royalty</h2>
                  </div>
                </div>
                {activeProgram === 'program_1' && (
                  <span className="px-3 py-1 rounded-full bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-300 text-xs font-black inline-flex items-center gap-1 border border-green-200 dark:border-green-800">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {isLockedThisMonth ? 'Active & Locked' : 'Current Default'}
                  </span>
                )}
              </div>

              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                Earn a fixed <strong>₹200 listing payout</strong> per approved venue plus unlock <strong>25% of RentalMeet&apos;s platform fee</strong> for <strong>1 full year</strong> on every venue listed within a qualified 100-venue calendar month.
              </p>

              {/* Key Highlights */}
              <div className="my-5 grid grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700">
                  <p className="text-[11px] text-slate-500 font-semibold">Per Venue Listing</p>
                  <p className="text-2xl font-black text-amber-600 mt-1">₹200</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Unlocked at 70%+ profile &amp; Verified</p>
                </div>
                <div className="p-4 rounded-2xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800">
                  <p className="text-[11px] text-purple-600 dark:text-purple-300 font-semibold">Booking Commission</p>
                  <p className="text-2xl font-black text-purple-700 dark:text-purple-300 mt-1">25% Share</p>
                  <p className="text-[10px] text-purple-500 dark:text-purple-400 mt-0.5">Of platform fee for 1 year</p>
                </div>
              </div>

              {/* 100 Venues / Calendar Month Progress */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 mb-5">
                <div className="flex justify-between text-xs font-bold mb-1.5">
                  <span className="text-slate-600 dark:text-slate-300">{currentMonthLabel} Milestone (Resets 1st)</span>
                  <span className="text-amber-600 font-black">{monthlyCount} / {monthlyTarget} Venues</span>
                </div>
                <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded-full transition-all duration-300"
                    style={{ width: `${monthlyProgress}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                  {rs.currentMonthCommissionUnlocked
                    ? `Commission milestone achieved for ${currentMonthLabel}! Venues listed this month earn 25% of platform fees for 365 days.`
                    : `Approve ${Math.max(0, monthlyTarget - monthlyCount)} more venues before the end of ${currentMonthLabel} to unlock 25% booking commission for 1 full year from each venue's listing date.`}
                </p>
              </div>

              {/* Calculation Summary */}
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900/80 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <p className="font-bold text-slate-800 dark:text-slate-200">Monthly Earnings Projection:</p>
                <div className="flex justify-between">
                  <span>100 Approved Venues × ₹200</span>
                  <span className="font-bold">₹20,000</span>
                </div>
                <div className="flex justify-between text-purple-600 font-bold">
                  <span>Platform Fee Commission (Per Booking)</span>
                  <span>25% for 12 Months</span>
                </div>
                <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  * Counters reset strictly on the 1st of each calendar month. Venue payouts (₹200) and milestone qualification unlock once a listing is Admin-approved with at least <strong>70% profile completion &amp; Verified</strong> status, retaining its 1-year commission window from qualification date.
                </p>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              {activeProgram === 'program_1' ? (
                <button
                  type="button"
                  disabled={isLockedThisMonth || submitting}
                  onClick={() => openConfirmFlow('program_1', 'lock_current')}
                  className={`w-full py-3.5 rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 ${
                    isLockedThisMonth
                      ? 'bg-green-600 text-white cursor-default'
                      : 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-lg shadow-amber-500/20'
                  }`}
                >
                  {isLockedThisMonth ? (
                    <><Lock className="w-4 h-4" /> Locked for {currentMonthLabel}</>
                  ) : (
                    <>Confirm &amp; Lock Listing + Royalty for {currentMonthLabel}</>
                  )}
                </button>
              ) : isLockedThisMonth ? (
                scheduledProgram === 'program_1' ? (
                  <div className="w-full py-3.5 rounded-2xl font-black text-xs bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center justify-center gap-2">
                    <CalendarClock className="w-4 h-4" /> Scheduled for 1st {nextMonthLabel}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => openConfirmFlow('program_1', 'schedule_next_month')}
                    className="w-full py-3.5 rounded-2xl font-black text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-lg shadow-amber-500/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
                  >
                    <CalendarClock className="w-4 h-4" /> Switch to This Plan Next Month
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => openConfirmFlow('program_1', 'lock_current')}
                  className="w-full py-3.5 rounded-2xl font-black text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-lg shadow-amber-500/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
                >
                  Activate Listing + Royalty
                </button>
              )}
            </div>
          </div>

          {/* OPTION 2: LISTING + REEL + ROYALTY */}
          <div
            className={`rounded-3xl p-6 sm:p-8 border-2 transition-all flex flex-col justify-between shadow-sm ${
              activeProgram === 'program_2'
                ? 'bg-gradient-to-b from-blue-50/70 to-white dark:from-blue-950/30 dark:to-slate-900 border-blue-500 shadow-blue-500/10'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600">
                    <Film className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[11px] font-black uppercase tracking-wider text-blue-600">Option 2 • Reel + Full Royalty</span>
                    <h2 className="text-xl font-black text-slate-900 dark:text-white">Listing + Reel + Royalty</h2>
                  </div>
                </div>
                {activeProgram === 'program_2' && (
                  <span className="px-3 py-1 rounded-full bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-300 text-xs font-black inline-flex items-center gap-1 border border-green-200 dark:border-green-800">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {isLockedThisMonth ? 'Active & Locked' : 'Current Plan'}
                  </span>
                )}
              </div>

              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                Earn <strong>₹200 per approved venue</strong> plus an extra <strong>₹100 bonus</strong> per Admin-verified Venue Reel, <strong>AND unlock 25% of RentalMeet&apos;s platform fee</strong> for <strong>1 full year</strong> when you complete <strong>100 approved venues</strong> within a calendar month.
              </p>

              {/* Key Highlights */}
              <div className="my-5 grid grid-cols-3 gap-2.5">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700">
                  <p className="text-[10px] text-slate-500 font-semibold">Per Listing</p>
                  <p className="text-xl font-black text-blue-600 mt-1">₹200</p>
                  <p className="text-[9px] text-slate-400 mt-0.5">70%+ &amp; Verified</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                  <p className="text-[10px] text-emerald-600 dark:text-emerald-300 font-semibold">+1 Verified Reel</p>
                  <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-1">+₹100</p>
                  <p className="text-[9px] text-emerald-500 dark:text-emerald-400 mt-0.5">₹300 / venue</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800">
                  <p className="text-[10px] text-purple-600 dark:text-purple-300 font-semibold">Booking Commission</p>
                  <p className="text-xl font-black text-purple-700 dark:text-purple-300 mt-1">25% Share</p>
                  <p className="text-[9px] text-purple-500 dark:text-purple-400 mt-0.5">Of platform fee for 1 year</p>
                </div>
              </div>

              {/* 100 Venues / Calendar Month Progress + Reel Summary */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 mb-5 space-y-3">
                <div>
                  <div className="flex justify-between text-xs font-bold mb-1.5">
                    <span className="text-slate-600 dark:text-slate-300">{currentMonthLabel} Milestone (Resets 1st)</span>
                    <span className="text-blue-600 font-black">{monthlyCount} / {monthlyTarget} Venues</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-500 to-purple-600 rounded-full transition-all duration-300"
                      style={{ width: `${monthlyProgress}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-700 text-xs">
                  <span className="text-slate-600 dark:text-slate-300 font-semibold">Verified Venue Reels: <strong>{verifiedReelsCount}</strong></span>
                  <span className="text-emerald-600 font-black">₹{(verifiedReelsCount * 100).toLocaleString('en-IN')} bonus</span>
                </div>
              </div>

              {/* Calculation Box */}
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900/80 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <p className="font-bold text-slate-800 dark:text-slate-200">Monthly Earnings Projection:</p>
                <div className="flex justify-between">
                  <span>100 Approved Venues × ₹200</span>
                  <span className="font-bold">₹20,000</span>
                </div>
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>100 Admin-Verified Reels × ₹100</span>
                  <span>+₹10,000</span>
                </div>
                <div className="flex justify-between text-purple-600 font-bold">
                  <span>Platform Fee Commission (Per Booking)</span>
                  <span>25% for 12 Months</span>
                </div>
                <div className="flex justify-between text-sm font-black text-slate-900 dark:text-white pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span>100-Venue + Reel Payout:</span>
                  <span className="text-green-600">₹30,000 + 25% Royalty</span>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              {activeProgram === 'program_2' ? (
                <button
                  type="button"
                  disabled={isLockedThisMonth || submitting}
                  onClick={() => openConfirmFlow('program_2', 'lock_current')}
                  className={`w-full py-3.5 rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 ${
                    isLockedThisMonth
                      ? 'bg-green-600 text-white cursor-default'
                      : 'bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/20'
                  }`}
                >
                  {isLockedThisMonth ? (
                    <><Lock className="w-4 h-4" /> Locked for {currentMonthLabel}</>
                  ) : (
                    <>Confirm &amp; Lock Listing + Reel + Royalty for {currentMonthLabel}</>
                  )}
                </button>
              ) : isLockedThisMonth ? (
                scheduledProgram === 'program_2' ? (
                  <div className="w-full py-3.5 rounded-2xl font-black text-xs bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center justify-center gap-2">
                    <CalendarClock className="w-4 h-4" /> Scheduled for 1st {nextMonthLabel}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => openConfirmFlow('program_2', 'schedule_next_month')}
                    className="w-full py-3.5 rounded-2xl font-black text-xs bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
                  >
                    <CalendarClock className="w-4 h-4" /> Switch to This Plan Next Month
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => openConfirmFlow('program_2', 'lock_current')}
                  className="w-full py-3.5 rounded-2xl font-black text-xs bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
                >
                  Activate Listing + Reel + Royalty
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Program Rules & Monthly Reset Notice */}
      <div className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
        <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 text-amber-600" /> Monthly Cycle &amp; Governance Policy:
        </p>
        <p>• <strong>Calendar Month Reset (1st of Every Month):</strong> Monthly venue milestones and active plan locks reset cleanly on the 1st day of every calendar month.</p>
        <p>• <strong>1-Month Plan Lock:</strong> Once an earning plan is confirmed for a calendar month, it cannot be changed mid-month. Any requested switch takes effect on the <strong>1st of the following month</strong>.</p>
        <p>• <strong>Inactivity Rule:</strong> If no venue is submitted within 30 days of Ambassador approval, the account may be deactivated (₹500 reactivation fee applies).</p>
      </div>

      {/* 2-Step Double Confirmation Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 sm:p-7 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase tracking-wider">
                  Confirmation Step {confirmModal.step} of 2
                </span>
                <h3 className="text-lg font-black text-slate-900 dark:text-white mt-1.5">
                  {confirmModal.mode === 'schedule_next_month'
                    ? `Schedule Switch for ${nextMonthLabel}`
                    : `Activate ${PLAN_LABELS[confirmModal.program]}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {confirmModal.step === 1 ? (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-2 text-slate-600 dark:text-slate-300 leading-relaxed">
                  {confirmModal.mode === 'schedule_next_month' ? (
                    <>
                      <p>
                        Your current plan (<strong>{PLAN_LABELS[activeProgram]}</strong>) remains active and locked through the end of <strong>{currentMonthLabel}</strong>.
                      </p>
                      <p>
                        Scheduling this change will automatically activate <strong>{PLAN_LABELS[confirmModal.program]}</strong> on <strong>1st {nextMonthLabel}</strong>, when all monthly listing counters reset to zero.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        You are selecting <strong>{PLAN_LABELS[confirmModal.program]}</strong> for <strong>{currentMonthLabel}</strong>.
                      </p>
                      <p>
                        Once locked, you will <strong>not be able to change plans for the remainder of this calendar month</strong>. Next switch can only take effect on <strong>1st {nextMonthLabel}</strong>.
                      </p>
                    </>
                  )}
                </div>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmModal(null)}
                    className="flex-1 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmModal((prev) => ({ ...prev, step: 2 }))}
                    className="flex-1 py-3 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-black inline-flex items-center justify-center gap-1.5"
                  >
                    Continue <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                  <p className="font-bold">Final Confirmation Required</p>
                  <p>
                    {confirmModal.mode === 'schedule_next_month'
                      ? `Please confirm that you want to switch your account to ${PLAN_LABELS[confirmModal.program]} effective 1st ${nextMonthLabel}.`
                      : `Please confirm that you want to lock ${PLAN_LABELS[confirmModal.program]} for all venue listings in ${currentMonthLabel}.`}
                  </p>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={confirmModal.acknowledged}
                    onChange={(e) => setConfirmModal((prev) => ({ ...prev, acknowledged: e.target.checked }))}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                  />
                  <span>
                    I understand that plans reset on the 1st of every calendar month and cannot be changed during an active locked month.
                  </span>
                </label>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmModal((prev) => ({ ...prev, step: 1, acknowledged: false }))}
                    className="flex-1 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!confirmModal.acknowledged || submitting}
                    onClick={handleConfirmPlanAction}
                    className="flex-1 py-3 rounded-xl bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-black inline-flex items-center justify-center gap-1.5"
                  >
                    {submitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Confirming...</> : 'Final Confirm'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
