'use client';

import { Search, Calendar, Download, RotateCcw } from 'lucide-react';

export default function ListFilterBar({
  search = '',
  onSearchChange,
  searchPlaceholder = 'Search...',
  filters = [],
  startDate = '',
  endDate = '',
  onStartDateChange,
  onEndDateChange,
  onReset,
  onExportCsv,
  exportLabel = 'Export CSV',
  exportLoading = false,
  totalCount = null,
  showDateFilter = true,
  className = ''
}) {
  const applyPresetDays = (days) => {
    if (!onStartDateChange || !onEndDateChange) return;
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - days);
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    onStartDateChange(fmt(start));
    onEndDateChange(fmt(end));
  };

  return (
    <div className={`bg-white dark:bg-slate-900 rounded-2xl border border-gray-100 dark:border-slate-800 p-4 shadow-sm space-y-3 ${className}`}>
      <div className="flex flex-wrap items-center gap-3">
        {onSearchChange && (
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 dark:border-slate-700 rounded-xl bg-gray-50 dark:bg-slate-800 text-gray-800 dark:text-slate-100 focus:ring-2 focus:ring-primary-500 focus:bg-white dark:focus:bg-slate-900 outline-none"
            />
          </div>
        )}

        {filters.map((f) => (
          <div key={f.key || f.label} className="min-w-[140px]">
            <select
              value={f.value}
              onChange={(e) => f.onChange?.(e.target.value)}
              aria-label={f.label}
              className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-slate-700 rounded-xl bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-primary-500 outline-none"
            >
              {(f.options || []).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        ))}

        {showDateFilter && onStartDateChange && onEndDateChange && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => onStartDateChange(e.target.value)}
                title="From Date"
                className="bg-transparent text-xs text-gray-700 dark:text-slate-200 outline-none"
              />
              <span className="text-xs text-gray-400">to</span>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => onEndDateChange(e.target.value)}
                title="To Date"
                className="bg-transparent text-xs text-gray-700 dark:text-slate-200 outline-none"
              />
            </div>

            <div className="hidden sm:flex items-center gap-1">
              {[
                { label: 'Today', days: 0 },
                { label: '7D', days: 7 },
                { label: '30D', days: 30 }
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPresetDays(preset.days)}
                  className="px-2 py-1 text-[11px] font-semibold rounded-lg border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-primary-50 hover:text-primary-700 hover:border-primary-200 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 ml-auto">
          {totalCount !== null && (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300">
              {totalCount} items
            </span>
          )}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
              title="Reset Filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              disabled={exportLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {exportLoading ? 'Exporting...' : exportLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
