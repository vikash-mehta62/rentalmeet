'use client';

import { useState } from 'react';
import { Plus, Trash2, Upload, Image as ImageIcon, Loader2, Layers } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/lib/store';

export default function CustomSpacesEditor({ value = {}, onChange, dark = false }) {
  const { token } = useAuthStore();
  const [uploadingIdx, setUploadingIdx] = useState(null);

  const customPricing = value || {};
  const packages = Array.isArray(customPricing.packages) ? customPricing.packages : [];

  const emit = (patch) => {
    const nextPackages = Array.isArray(patch.packages) ? patch.packages : packages;
    const pickMinRate = (key) => {
      const vals = nextPackages.map((p) => Number(p?.[key] || 0)).filter((n) => n > 0);
      return vals.length > 0 ? Math.min(...vals) : 0;
    };
    const nextName =
      patch.name !== undefined
        ? patch.name
        : customPricing.name || (nextPackages.length > 0 ? 'Custom Areas' : '');

    onChange({
      ...customPricing,
      ...patch,
      name: nextName,
      hourly: patch.hourly || { rate: pickMinRate('hourlyRate'), extraPerHour: Number(customPricing.hourly?.extraPerHour || 0) },
      halfDay: patch.halfDay || { rate: pickMinRate('halfDayRate'), extraPerHour: Number(customPricing.halfDay?.extraPerHour || 0) },
      fullDay: patch.fullDay || { rate: pickMinRate('fullDayRate'), extraPerHour: Number(customPricing.fullDay?.extraPerHour || 0) }
    });
  };

  const hasLegacyFlatRates =
    packages.length === 0 &&
    (Number(customPricing.hourly?.rate || 0) > 0 ||
      Number(customPricing.halfDay?.rate || 0) > 0 ||
      Number(customPricing.fullDay?.rate || 0) > 0);

  const handleConvertLegacyToArea = () => {
    emit({
      packages: [
        {
          name: customPricing.name || 'Main Area',
          description: '',
          capacity: '',
          photo: '',
          hourlyRate: Number(customPricing.hourly?.rate || 0),
          halfDayRate: Number(customPricing.halfDay?.rate || 0),
          fullDayRate: Number(customPricing.fullDay?.rate || 0)
        }
      ]
    });
  };

  const handleAddSpace = () => {
    emit({
      packages: [
        ...packages,
        {
          name: '',
          description: '',
          capacity: '',
          photo: '',
          hourlyRate: 0,
          halfDayRate: 0,
          fullDayRate: 0
        }
      ]
    });
  };

  const handleUpdateSpace = (idx, field, val) => {
    const next = packages.map((pkg, i) => (i === idx ? { ...pkg, [field]: val } : pkg));
    emit({ packages: next });
  };

  const handleRemoveSpace = (idx) => {
    emit({ packages: packages.filter((_, i) => i !== idx) });
  };

  const handlePhotoUpload = async (idx, file) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast.error('Image must be under 8MB');
      return;
    }
    setUploadingIdx(idx);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'venues/spaces');
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd
      });
      const data = await res.json();
      if (data.success && data.url) {
        handleUpdateSpace(idx, 'photo', data.url);
        toast.success('Area photo uploaded');
      } else {
        toast.error(data.message || 'Upload failed');
      }
    } catch {
      toast.error('Photo upload error');
    } finally {
      setUploadingIdx(null);
    }
  };

  const baseBoxCls = dark
    ? 'p-4 rounded-2xl bg-purple-50/60 dark:bg-slate-800/40 border border-purple-200 dark:border-slate-700 space-y-4'
    : 'p-4 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-4';
  const inputCls = dark
    ? 'w-full px-3 py-2 text-xs rounded-xl border border-purple-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
    : 'w-full px-3 py-2 text-xs rounded-xl border border-purple-200 bg-white text-slate-900';

  return (
    <div className={baseBoxCls}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-purple-900 dark:text-purple-200 uppercase tracking-wider flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-purple-600" />
            4. Custom Price Model — Bookable Areas
          </h4>
          <p className="text-[11px] text-purple-700 dark:text-purple-300 mt-0.5">
            Add each bookable area directly with its name, short description, photo &amp; hourly / half-day / full-day rates.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAddSpace}
          className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" /> Add Area
        </button>
      </div>

      {hasLegacyFlatRates && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <span>
            Existing flat custom rate detected (
            {[
              customPricing.hourly?.rate > 0 ? `Hr: ₹${customPricing.hourly.rate}` : null,
              customPricing.halfDay?.rate > 0 ? `Half: ₹${customPricing.halfDay.rate}` : null,
              customPricing.fullDay?.rate > 0 ? `Full: ₹${customPricing.fullDay.rate}` : null
            ]
              .filter(Boolean)
              .join(' • ')}
            ).
          </span>
          <button
            type="button"
            onClick={handleConvertLegacyToArea}
            className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[11px]"
          >
            Convert to Area #1
          </button>
        </div>
      )}

      {packages.length === 0 ? (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-purple-200 dark:border-slate-700 text-center space-y-2.5">
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
            No Areas Added Yet
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Add different bookable areas of your venue (e.g. Terrace Lawn, Grand Banquet Hall, VIP Conference Area) with individual photos and pricing.
          </p>
          <button
            type="button"
            onClick={handleAddSpace}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" /> Add First Area
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-purple-800 dark:text-purple-300">
            Added Areas ({packages.length})
          </p>
          {packages.map((pkg, idx) => (
            <div
              key={pkg._id || idx}
              className="p-4 bg-white dark:bg-slate-900 rounded-2xl border-2 border-purple-200 dark:border-slate-700 space-y-3 shadow-2xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-purple-800 dark:text-purple-300">
                  Area #{idx + 1} {pkg.name ? `— ${pkg.name}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveSpace(idx)}
                  className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg text-xs inline-flex items-center gap-1"
                  title="Remove area"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Area Name *
                  </label>
                  <input
                    type="text"
                    value={pkg.name || ''}
                    onChange={(e) => handleUpdateSpace(idx, 'name', e.target.value)}
                    placeholder="e.g. Royal Banquet Hall / Rooftop Deck / Poolside Area"
                    className={`${inputCls} font-bold`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Capacity (Optional)
                  </label>
                  <input
                    type="text"
                    value={pkg.capacity || ''}
                    onChange={(e) => handleUpdateSpace(idx, 'capacity', e.target.value)}
                    placeholder="e.g. 50-80 Pax"
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Short Description
                </label>
                <textarea
                  rows={2}
                  value={pkg.description || ''}
                  onChange={(e) => handleUpdateSpace(idx, 'description', e.target.value)}
                  placeholder="Describe this area (floor, AC, stage, AV setup, seating arrangement...)"
                  className={inputCls}
                />
              </div>

              {/* Photo Upload + Preview */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-2.5 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700">
                {pkg.photo ? (
                  <img
                    src={pkg.photo}
                    alt={pkg.name || 'Area'}
                    className="w-20 h-14 rounded-lg object-cover border border-purple-200 flex-shrink-0"
                  />
                ) : (
                  <div className="w-20 h-14 rounded-lg bg-purple-100 dark:bg-slate-800 flex items-center justify-center text-purple-400 flex-shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}
                <div className="flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-purple-300 dark:border-slate-600 rounded-lg text-[11px] font-bold text-purple-700 dark:text-purple-300 hover:bg-purple-50 cursor-pointer inline-flex items-center gap-1.5">
                      {uploadingIdx === idx ? (
                        <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading...</>
                      ) : (
                        <><Upload className="w-3.5 h-3.5" /> {pkg.photo ? 'Change Area Photo' : 'Upload Area Photo'}</>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingIdx === idx}
                        onChange={(e) => handlePhotoUpload(idx, e.target.files?.[0])}
                        className="hidden"
                      />
                    </label>
                    {pkg.photo && (
                      <button
                        type="button"
                        onClick={() => handleUpdateSpace(idx, 'photo', '')}
                        className="text-[11px] text-red-500 font-semibold hover:underline"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={pkg.photo || ''}
                    onChange={(e) => handleUpdateSpace(idx, 'photo', e.target.value)}
                    placeholder="Or paste area photo URL"
                    className="w-full px-2.5 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              {/* 3 Rate tiers for this specific Area */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">Per/Hr Rate (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={pkg.hourlyRate || ''}
                    onChange={(e) => handleUpdateSpace(idx, 'hourlyRate', Number(e.target.value) || 0)}
                    placeholder="₹ 1500"
                    className={`${inputCls} font-bold`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">Half/Day Rate (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={pkg.halfDayRate || ''}
                    onChange={(e) => handleUpdateSpace(idx, 'halfDayRate', Number(e.target.value) || 0)}
                    placeholder="₹ 6000"
                    className={`${inputCls} font-bold`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">Full/Day Rate (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={pkg.fullDayRate || ''}
                    onChange={(e) => handleUpdateSpace(idx, 'fullDayRate', Number(e.target.value) || 0)}
                    placeholder="₹ 11000"
                    className={`${inputCls} font-bold`}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
