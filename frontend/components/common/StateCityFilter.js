'use client';

import { useMemo } from 'react';
import { State, City } from 'country-state-city';
import { MapPin } from 'lucide-react';

const INDIA_STATES = State.getStatesOfCountry('IN').sort((a, b) => a.name.localeCompare(b.name));

export function findIndiaStateIso(stateName = '') {
  if (!stateName || stateName === 'all') return '';
  const norm = String(stateName).trim().toLowerCase();
  const match = INDIA_STATES.find(
    (s) => s.name.toLowerCase() === norm || s.isoCode.toLowerCase() === norm
  );
  return match?.isoCode || '';
}

export function buildStateFilterOptions(extraStates = [], allLabel = 'All States') {
  const map = new Map();
  INDIA_STATES.forEach((s) => map.set(s.name.toLowerCase(), s.name));
  (extraStates || []).forEach((s) => {
    const clean = String(s || '').trim();
    if (clean && !map.has(clean.toLowerCase())) {
      map.set(clean.toLowerCase(), clean);
    }
  });
  const sorted = Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  return [{ value: 'all', label: allLabel }, ...sorted.map((s) => ({ value: s, label: s }))];
}

export function buildCityFilterOptions(selectedState = 'all', extraCities = [], allLabel = 'All Cities') {
  const iso = findIndiaStateIso(selectedState);
  const map = new Map();

  if (iso) {
    City.getCitiesOfState('IN', iso).forEach((c) => {
      const clean = String(c.name || '').trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    });
  }

  (extraCities || []).forEach((item) => {
    if (!item) return;
    if (typeof item === 'string') {
      if (!iso) {
        const clean = item.trim();
        if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
      }
    } else if (typeof item === 'object') {
      const cName = String(item.city || '').trim();
      const sName = String(item.state || '').trim().toLowerCase();
      if (!cName) return;
      if (!selectedState || selectedState === 'all' || !sName || sName === String(selectedState).trim().toLowerCase()) {
        if (!map.has(cName.toLowerCase())) map.set(cName.toLowerCase(), cName);
      }
    }
  });

  const sorted = Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  const hasStateSelected = Boolean(selectedState && selectedState !== 'all');
  return [
    {
      value: 'all',
      label: hasStateSelected
        ? `All Cities (${selectedState})`
        : sorted.length > 0
          ? allLabel
          : 'Select State for Cities',
    },
    ...sorted.map((c) => ({ value: c, label: c })),
  ];
}

export default function StateCityFilter({
  stateValue = 'all',
  cityValue = 'all',
  onStateChange,
  onCityChange,
  extraStates = [],
  extraCities = [],
  compact = false,
  className = '',
}) {
  const stateOptions = useMemo(() => buildStateFilterOptions(extraStates), [extraStates]);
  const cityOptions = useMemo(
    () => buildCityFilterOptions(stateValue, extraCities),
    [stateValue, extraCities]
  );

  const baseClass = compact
    ? 'h-9 py-1.5 text-xs sm:text-sm border border-gray-200 dark:border-slate-700 rounded-lg bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-primary-500 outline-none font-medium'
    : 'h-[38px] py-1.5 text-sm border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-primary-500 outline-none font-medium';

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <div className="relative min-w-[155px]">
        <MapPin className="w-3.5 h-3.5 text-primary-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <select
          value={stateValue || 'all'}
          onChange={(e) => {
            onStateChange?.(e.target.value);
            onCityChange?.('all');
          }}
          aria-label="Filter by State"
          style={{ paddingLeft: '2rem' }}
          className={`w-full pr-3 ${baseClass}`}
        >
          {stateOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-[155px]">
        <select
          value={cityValue || 'all'}
          onChange={(e) => onCityChange?.(e.target.value)}
          aria-label="Filter by City"
          className={`w-full px-3 ${baseClass}`}
          disabled={!stateValue || (stateValue === 'all' && cityOptions.length <= 1)}
        >
          {cityOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
