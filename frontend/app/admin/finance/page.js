'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import {
  LayoutDashboard, TrendingUp, Users, Receipt, ShieldAlert, FileSpreadsheet,
  ListChecks, RefreshCw, AlertTriangle, BarChart3, Settings, Calendar, Filter
} from 'lucide-react';
import {
  FinanceOverviewTab,
  FinanceRevenueTab,
  FinancePnLTab
} from '@/components/admin/finance/FinanceOverviewAndRevenue';
import {
  FinancePartnerPayoutsTab,
  FinanceExpensesTab,
  FinanceLiabilitiesTab
} from '@/components/admin/finance/FinancePartnersExpensesLiabilities';
import {
  FinanceLedgerTab,
  FinanceReconciliationTab,
  FinanceDisputesTab,
  FinanceReportsTab,
  FinanceSettingsTab
} from '@/components/admin/finance/FinanceOpsReportsSettings';

const NAV_ITEMS = [
  { id: 'overview', label: '1. Overview (Dashboard)', icon: LayoutDashboard, endpoint: 'overview' },
  { id: 'revenue', label: '2. Revenue', icon: TrendingUp, endpoint: 'revenue' },
  { id: 'partner-payouts', label: '3. Partner Payouts', icon: Users, endpoint: 'partner-payouts' },
  { id: 'expenses', label: '4. Expenses', icon: Receipt, endpoint: 'expenses' },
  { id: 'liabilities', label: '5. Liabilities', icon: ShieldAlert, endpoint: 'liabilities' },
  { id: 'pnl', label: '6. P&L Statement', icon: FileSpreadsheet, endpoint: 'pnl' },
  { id: 'ledger', label: '7. Transactions & Ledger', icon: ListChecks, endpoint: 'ledger' },
  { id: 'reconciliation', label: '8. Reconciliation', icon: RefreshCw, endpoint: 'reconciliation' },
  { id: 'disputes', label: '9. Disputes & Refunds', icon: AlertTriangle, endpoint: 'disputes' },
  { id: 'reports', label: '10. Reports', icon: BarChart3, endpoint: 'reports' },
  { id: 'settings', label: '11. Settings (Rules & Audit)', icon: Settings, endpoint: 'settings' }
];

export default function AdminFinanceHubPage() {
  const { token } = useAuthStore();
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [tabData, setTabData] = useState({});

  const now = new Date();
  const defaultFy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const [dateFilter, setDateFilter] = useState('fy');
  const [fyYear, setFyYear] = useState(String(defaultFy));
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');

  const fyOptions = Array.from({ length: 6 }, (_, i) => {
    const s = defaultFy - i;
    return { label: `FY ${s}-${String(s + 1).slice(-2)}`, value: String(s) };
  });

  const fetchActiveTab = useCallback(async () => {
    if (!token) return;
    const nav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('dateFilter', dateFilter);
      if (dateFilter === 'fy') qs.set('fyYear', fyYear);
      else if (fromDate || toDate) {
        if (fromDate) qs.set('from', fromDate);
        if (toDate) qs.set('to', toDate);
      }
      if (sourceFilter !== 'all') qs.set('source', sourceFilter);
      if (categoryFilter.trim()) qs.set('category', categoryFilter.trim());
      if (stateFilter.trim()) qs.set('state', stateFilter.trim());
      if (cityFilter.trim()) qs.set('city', cityFilter.trim());

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/finance/${nav.endpoint}?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success) {
        setTabData((p) => ({ ...p, [activeTab]: json }));
      }
    } catch (e) {
      console.error('Finance tab fetch error:', e);
    } finally {
      setLoading(false);
    }
  }, [token, activeTab, dateFilter, fyYear, fromDate, toDate, sourceFilter, categoryFilter, stateFilter, cityFilter]);

  useEffect(() => {
    fetchActiveTab();
  }, [fetchActiveTab]);

  const currentData = tabData[activeTab];

  return (
    <AdminLayout title="Finance" subtitle="Unified Revenue, Partner Payouts, Expenses, Liabilities, P&L, Reconciliation & Audit">
      <PermissionGuard permission={['finance', 'expenses', 'reports']}>
        <div className="space-y-4">
          {/* Global Finance Filter Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-bold text-slate-600"><Calendar className="w-3.5 h-3.5 text-amber-600" /> Period:</span>
              <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="border border-slate-200 rounded-xl px-2.5 py-1.5 font-semibold bg-slate-50">
                <option value="fy">Financial Year</option>
                <option value="custom">Custom Range</option>
              </select>
              {dateFilter === 'fy' ? (
                <select value={fyYear} onChange={(e) => setFyYear(e.target.value)} className="border border-slate-200 rounded-xl px-2.5 py-1.5 font-semibold bg-slate-50">
                  {fyOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <>
                  <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="border border-slate-200 rounded-xl px-2.5 py-1.5 bg-slate-50" />
                  <span className="text-slate-400">to</span>
                  <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="border border-slate-200 rounded-xl px-2.5 py-1.5 bg-slate-50" />
                </>
              )}

              <span className="inline-flex items-center gap-1 font-bold text-slate-600 ml-2"><Filter className="w-3.5 h-3.5 text-amber-600" /> Source:</span>
              <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="border border-slate-200 rounded-xl px-2.5 py-1.5 font-semibold bg-slate-50">
                <option value="all">All Sources</option>
                <option value="cvp">CVP</option>
                <option value="ambassador">Ambassador</option>
                <option value="direct">Direct</option>
              </select>

              <input
                type="text"
                list="finance-category-list"
                placeholder="Category (All)"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="border border-slate-200 rounded-xl px-2.5 py-1.5 bg-slate-50 w-36"
              />
              <datalist id="finance-category-list">
                <option value="Banquet Hall" />
                <option value="Hotel" />
                <option value="Resort" />
                <option value="Conference Room" />
                <option value="Catering" />
                <option value="Photography" />
                <option value="Decoration" />
                <option value="CVP Partner" />
              </datalist>

              <input
                type="text"
                placeholder="State (e.g. Madhya Pradesh)"
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
                className="border border-slate-200 rounded-xl px-2.5 py-1.5 bg-slate-50 w-40"
              />

              <input
                type="text"
                placeholder="City (e.g. Bhopal)"
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                className="border border-slate-200 rounded-xl px-2.5 py-1.5 bg-slate-50 w-36"
              />
            </div>

            <button
              type="button"
              onClick={fetchActiveTab}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>

          {/* Left Sub-Navigation Drawer + Content Area */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <aside className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-2.5 shadow-sm">
              <p className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">Finance Navigation</p>
              <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`shrink-0 flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-left transition-all ${
                        active
                          ? 'bg-amber-50 text-amber-800 border border-amber-200 shadow-sm'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-600' : 'text-slate-400'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>

            <main className="lg:col-span-9 min-w-0">
              {activeTab === 'overview' && <FinanceOverviewTab data={currentData} loading={loading} />}
              {activeTab === 'revenue' && <FinanceRevenueTab data={currentData} loading={loading} token={token} onRefresh={fetchActiveTab} />}
              {activeTab === 'partner-payouts' && <FinancePartnerPayoutsTab data={currentData} loading={loading} token={token} onRefresh={fetchActiveTab} />}
              {activeTab === 'expenses' && <FinanceExpensesTab data={currentData} loading={loading} token={token} onRefresh={fetchActiveTab} />}
              {activeTab === 'liabilities' && <FinanceLiabilitiesTab data={currentData} loading={loading} token={token} onRefresh={fetchActiveTab} />}
              {activeTab === 'pnl' && <FinancePnLTab data={currentData} loading={loading} />}
              {activeTab === 'ledger' && <FinanceLedgerTab data={currentData} loading={loading} />}
              {activeTab === 'reconciliation' && <FinanceReconciliationTab data={currentData} loading={loading} token={token} onRefresh={fetchActiveTab} />}
              {activeTab === 'disputes' && <FinanceDisputesTab data={currentData} loading={loading} token={token} onRefresh={fetchActiveTab} />}
              {activeTab === 'reports' && <FinanceReportsTab data={currentData} loading={loading} />}
              {activeTab === 'settings' && <FinanceSettingsTab data={currentData} loading={loading} token={token} onRefresh={fetchActiveTab} />}
            </main>
          </div>
        </div>
      </PermissionGuard>
    </AdminLayout>
  );
}
