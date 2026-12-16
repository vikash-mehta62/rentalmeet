'use client';

import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Phone, CheckCircle2, Loader2 } from 'lucide-react';

/**
 * Shared 10-digit mobile input + optional inline OTP verifier.
 * Reused across field onboarding forms (CVP Venues/Vendors, Ambassador Venues).
 */
export default function PhoneOtpVerifier({
  label = 'Mobile Number',
  required = true,
  phone = '',
  onPhoneChange,
  onBlurPhone,
  nameForOtp = 'Partner',
  purpose = 'owner_verification',
  isVerified = false,
  onVerifiedChange,
  recommendedText = 'Verify via OTP recommended',
  placeholder = '10-digit mobile number',
  showOtp = true,
  hasError = false,
  darkMode = false,
}) {
  const [otpSent, setOtpSent] = useState(false);
  const [enteredOtp, setEnteredOtp] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpTimer, setOtpTimer] = useState(0);

  useEffect(() => {
    if (otpTimer <= 0) return;
    const interval = setInterval(() => setOtpTimer((prev) => prev - 1), 1000);
    return () => clearInterval(interval);
  }, [otpTimer]);

  const cleanPhone = String(phone || '').replace(/\D/g, '').slice(-10);

  const handleSendOtp = async () => {
    if (cleanPhone.length !== 10) {
      toast.error('Please enter a valid 10-digit mobile number');
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/send-phone-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: cleanPhone,
          name: nameForOtp || 'Partner',
          purpose
        })
      });

      const data = await res.json();
      if (data.success) {
        setOtpSent(true);
        setOtpTimer(60);
        toast.success(data.message || 'OTP sent to mobile number!');
      } else {
        toast.error(data.message || 'Failed to send OTP');
      }
    } catch {
      toast.error('Network error sending OTP');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!enteredOtp || enteredOtp.trim().length < 4) {
      toast.error('Please enter the 6-digit OTP');
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/verify-phone-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: cleanPhone,
          otp: enteredOtp.trim()
        })
      });

      const data = await res.json();
      if (data.success) {
        onVerifiedChange?.(true);
        setOtpSent(false);
        setEnteredOtp('');
        toast.success('Mobile number verified!');
      } else {
        toast.error(data.message || 'Invalid OTP');
      }
    } catch {
      toast.error('Verification failed');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const labelClass = darkMode
    ? 'block text-xs font-bold text-slate-700 dark:text-slate-300'
    : 'block text-xs font-bold text-slate-700 uppercase tracking-wider';

  const inputClass = darkMode
    ? 'w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono focus:ring-2 focus:ring-primary-500 focus:outline-none'
    : `w-full pl-9 pr-3 py-2 bg-slate-50 border rounded-xl text-sm focus:ring-2 focus:ring-primary-500 outline-none font-mono ${
        hasError ? 'border-red-400 bg-red-50/20' : 'border-slate-200'
      }`;

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label className={labelClass}>
          {label} {required && <span className="text-red-500">*</span>}
        </label>
        {showOtp && (
          isVerified ? (
            <span className="text-[11px] font-bold text-green-600 dark:text-green-400 flex items-center gap-1 shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" /> Verified
            </span>
          ) : (
            <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400 shrink-0">
              {recommendedText}
            </span>
          )
        )}
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Phone className={`w-4 h-4 absolute ${darkMode ? 'left-3.5' : 'left-3'} top-1/2 -translate-y-1/2 text-slate-400`} />
          <input
            type="tel"
            required={required}
            maxLength={10}
            value={phone}
            onChange={(e) => {
              const val = e.target.value.replace(/\D/g, '').slice(0, 10);
              onPhoneChange?.(val);
              if (isVerified) onVerifiedChange?.(false);
              if (otpSent) setOtpSent(false);
            }}
            onBlur={(e) => onBlurPhone?.(e.target.value)}
            placeholder={placeholder}
            className={inputClass}
          />
        </div>

        {showOtp && !isVerified && (
          <button
            type="button"
            onClick={handleSendOtp}
            disabled={sendingOtp || otpTimer > 0 || cleanPhone.length !== 10}
            className="px-4 py-2 bg-primary-50 hover:bg-primary-100 dark:bg-primary-950/60 dark:hover:bg-primary-900 text-primary-700 dark:text-primary-300 text-xs font-bold rounded-xl border border-primary-200 dark:border-primary-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {sendingOtp ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : otpTimer > 0 ? (
              `Resend (${otpTimer}s)`
            ) : (
              'Send OTP'
            )}
          </button>
        )}
      </div>

      {showOtp && otpSent && !isVerified && (
        <div className="mt-2.5 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl space-y-2">
          <div className="text-xs font-medium text-amber-800 dark:text-amber-200">
            <span>Enter 6-digit OTP sent to {cleanPhone}</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={6}
              value={enteredOtp}
              onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, ''))}
              placeholder="6-digit OTP"
              className="w-36 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-center font-mono text-sm tracking-widest focus:ring-2 focus:ring-primary-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleVerifyOtp}
              disabled={verifyingOtp || enteredOtp.length < 4}
              className="px-4 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50"
            >
              {verifyingOtp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Verify'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
