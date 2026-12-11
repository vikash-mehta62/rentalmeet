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
  Award,
  IndianRupee,
  ShieldCheck,
  Loader2,
  Building2
} from 'lucide-react';

export default function AmbassadorRoyaltyProgramsPage() {
  const { token } = useAuthStore();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState('');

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

  const activeProgram = data?.royaltyStatus?.royaltyProgram || data?.profile?.royaltyProgram || 'program_1';
  const royaltyStatus = data?.royaltyStatus || data?.profitShareStatus || {};
  const monthlyCount = royaltyStatus.monthlyProgram1Venues || 0;
  const monthlyTarget = royaltyStatus.monthlyTarget || 100;
  const monthlyProgress = Math.min(100, Math.round((monthlyCount / monthlyTarget) * 100));
  const verifiedReelsCount = royaltyStatus.verifiedReelsCount || 0;

  const handleSelectProgram = async (program) => {
    if (!token || switching || activeProgram === program) return;
    setSwitching(program);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/ambassador/royalty-program`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ royaltyProgram: program })
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || 'Royalty Program updated!');
        await fetchStatus();
      } else {
        toast.error(json.message || 'Failed to update program');
      }
    } catch {
      toast.error('Network error while switching program');
    } finally {
      setSwitching('');
    }
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-amber-500 via-primary-600 to-indigo-700 text-white p-6 sm:p-8 rounded-3xl shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm text-white text-xs font-bold uppercase tracking-wider mb-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-200" /> Official Ambassador Earning Plans
            </div>
            <h1 className="text-2xl sm:text-3xl font-black">
              Royalty Programs <span className="text-amber-200">(Choose Plan 1 or Plan 2)</span>
            </h1>
            <p className="text-xs text-amber-50 font-medium mt-1.5 max-w-2xl">
              Har verified venue listing par flat <strong>₹200/-</strong> paayein. Apne kaam ke hisab se <strong>Royalty Program 1</strong> (Booking Commission) ya <strong>Royalty Program 2</strong> (Venue Reel Bonus) chunein.
            </p>
          </div>

          <Link
            href="/ambassador/add-venue"
            className="px-6 py-3.5 bg-white text-slate-900 hover:bg-slate-100 rounded-2xl font-black text-xs flex items-center gap-2 shadow-lg active:scale-95 transition-all self-start sm:self-auto flex-shrink-0"
          >
            <PlusCircle className="w-4 h-4 text-primary-600" /> List Venue Now
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary-500 mx-auto" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* OPTION 1: ROYALTY PROGRAM 1 */}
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
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-600">Option 1</span>
                    <h2 className="text-xl font-black text-slate-900 dark:text-white">Royalty Program 1</h2>
                  </div>
                </div>
                {activeProgram === 'program_1' && (
                  <span className="px-3 py-1 rounded-full bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-300 text-xs font-black inline-flex items-center gap-1 border border-green-200 dark:border-green-800">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Active Plan
                  </span>
                )}
              </div>

              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                <strong>Listing + 25% Booking Commission:</strong> Venue listing income ke saath 1 saal tak har booking ki platform fee ka 25% hissa paayein.
              </p>

              {/* Key Highlights */}
              <div className="my-5 grid grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700">
                  <p className="text-[11px] text-slate-500 font-semibold">Per Venue Listing</p>
                  <p className="text-2xl font-black text-amber-600 mt-1">₹200/-</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Instant on venue approval</p>
                </div>
                <div className="p-4 rounded-2xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800">
                  <p className="text-[11px] text-purple-600 dark:text-purple-300 font-semibold">Booking Royalty</p>
                  <p className="text-2xl font-black text-purple-700 dark:text-purple-300 mt-1">25% Share</p>
                  <p className="text-[10px] text-purple-500 dark:text-purple-400 mt-0.5">Of platform fee for 1 Year</p>
                </div>
              </div>

              {/* 100 Venues / Month Progress */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 mb-5">
                <div className="flex justify-between text-xs font-bold mb-1.5">
                  <span className="text-slate-600 dark:text-slate-300">1-Month Commission Target (100 Venues)</span>
                  <span className="text-amber-600 font-black">{monthlyCount} / {monthlyTarget} Venues</span>
                </div>
                <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded-full transition-all duration-300"
                    style={{ width: `${monthlyProgress}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                  {royaltyStatus.profitShareUnlocked
                    ? `🔓 25% Booking Commission Unlocked! Valid for 1 year from each venue's listing date.`
                    : `1 month (30 days) me ${Math.max(0, monthlyTarget - monthlyCount)} aur approved venues list karne par sabhi listed venues par 25% platform fee commission unlock hoga.`}
                </p>
              </div>

              {/* Calculation Box */}
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900/80 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <p className="font-bold text-slate-800 dark:text-slate-200">Earning Calculation Example:</p>
                <div className="flex justify-between">
                  <span>100 Approved Venues × ₹200</span>
                  <span className="font-bold">₹20,000/-</span>
                </div>
                <div className="flex justify-between text-purple-600 font-bold">
                  <span>25% Platform Fee Share (Every Booking)</span>
                  <span>+ 1 Year / Venue</span>
                </div>
                <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
                <p className="text-[11px] text-slate-500">
                  * Har listed venue ke approval/listing date se next 12 months (365 days) tak us venue ki har paid booking par RentalMeet platform fee ka 25% aapke wallet me credit hoga.
                </p>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={activeProgram === 'program_1' || switching === 'program_1'}
                onClick={() => handleSelectProgram('program_1')}
                className={`w-full py-3.5 rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 ${
                  activeProgram === 'program_1'
                    ? 'bg-green-600 text-white cursor-default'
                    : 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-lg shadow-amber-500/20 active:scale-[0.99]'
                }`}
              >
                {switching === 'program_1' ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Selecting Program 1...</>
                ) : activeProgram === 'program_1' ? (
                  <><CheckCircle2 className="w-4 h-4" /> Royalty Program 1 Selected</>
                ) : (
                  'Select Royalty Program 1'
                )}
              </button>
            </div>
          </div>

          {/* OPTION 2: ROYALTY PROGRAM 2 */}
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
                    <span className="text-[11px] font-black uppercase tracking-wider text-blue-600">Option 2</span>
                    <h2 className="text-xl font-black text-slate-900 dark:text-white">Royalty Program 2</h2>
                  </div>
                </div>
                {activeProgram === 'program_2' && (
                  <span className="px-3 py-1 rounded-full bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-300 text-xs font-black inline-flex items-center gap-1 border border-green-200 dark:border-green-800">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Active Plan
                  </span>
                )}
              </div>

              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                <strong>Listing + Verified Reel Bonus:</strong> Har venue listing par ₹200 aur saath me 1 venue reel upload karke verify hone par ₹100 extra paayein. <strong>(Isme booking commission nahi rahega)</strong>
              </p>

              {/* Key Highlights */}
              <div className="my-5 grid grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700">
                  <p className="text-[11px] text-slate-500 font-semibold">Per Venue Listing</p>
                  <p className="text-2xl font-black text-blue-600 mt-1">₹200/-</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">On venue approval</p>
                </div>
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-300 font-semibold">+ 1 Verified Reel</p>
                  <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1">+ ₹100/-</p>
                  <p className="text-[10px] text-emerald-500 dark:text-emerald-400 mt-0.5">Total ₹300/- per venue</p>
                </div>
              </div>

              {/* Reel Verification Summary Box */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 mb-5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Verified Venue Reels</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Add Venue karte waqt ya My Venues se reel upload karein.
                  </p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-xl font-black text-blue-600">{verifiedReelsCount}</p>
                  <p className="text-[10px] text-slate-400 font-bold">₹{(verifiedReelsCount * 100).toLocaleString('en-IN')} earned</p>
                </div>
              </div>

              {/* Calculation Box */}
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900/80 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <p className="font-bold text-slate-800 dark:text-slate-200">Earning Calculation Example:</p>
                <div className="flex justify-between">
                  <span>1 Approved Venue Listing</span>
                  <span className="font-bold">₹200/-</span>
                </div>
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>1 Venue Reel (Admin Verified hone par)</span>
                  <span>+ ₹100/-</span>
                </div>
                <div className="flex justify-between text-sm font-black text-slate-900 dark:text-white pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span>Total Per Venue (With Verified Reel):</span>
                  <span className="text-green-600">₹300/-</span>
                </div>
                <p className="text-[11px] text-red-500 dark:text-red-400 font-semibold pt-1">
                  * Note: Royalty Program 2 ke venues par 25% booking commission लागू (applicable) nahi hoga.
                </p>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={activeProgram === 'program_2' || switching === 'program_2'}
                onClick={() => handleSelectProgram('program_2')}
                className={`w-full py-3.5 rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 ${
                  activeProgram === 'program_2'
                    ? 'bg-green-600 text-white cursor-default'
                    : 'bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/20 active:scale-[0.99]'
                }`}
              >
                {switching === 'program_2' ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Selecting Program 2...</>
                ) : activeProgram === 'program_2' ? (
                  <><CheckCircle2 className="w-4 h-4" /> Royalty Program 2 Selected</>
                ) : (
                  'Select Royalty Program 2'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Important Ambassador Inactivity Rules */}
      <div className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
        <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 text-amber-600" /> Important Ambassador Rules:
        </p>
        <p>• <strong>Venue Approval Rate:</strong> Both Royalty Program 1 and Program 2 pay flat <strong>₹200/-</strong> upon venue approval.</p>
        <p>• <strong>Inactive Ambassador Rule:</strong> If you do not list even 1 venue within 30 days, your Ambassador ID may be deactivated (Reactivation fee: ₹500/-).</p>
      </div>
    </div>
  );
}
