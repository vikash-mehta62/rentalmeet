'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import VendorLayout from '@/components/vendor/VendorLayout';
import toast from 'react-hot-toast';
import { Download, Printer, FileText } from 'lucide-react';
import ListFilterBar from '@/components/common/ListFilterBar';
import { buildStateFilterOptions, buildCityFilterOptions } from '@/components/common/StateCityFilter';
import { downloadCsv, matchesDateRange } from '@/lib/csvExport';

export default function VendorQuotationDownloads() {
  const { token } = useAuthStore();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    if (!token) return;
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/service-quotation-downloads`, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(r => r.json()).then(d => {
      if (d.success) setRecords(d.records);
    }).catch(() => toast.error('Failed to load'))
    .finally(() => setLoading(false));
  }, [token]);

  if (loading) return (
    <VendorLayout title="Quotation Downloads" subtitle="Loading...">
      <div className="flex items-center justify-center py-16">
        <div className="w-12 h-12 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    </VendorLayout>
  );

  const categoryOptions = Array.from(
    new Set(records.map(r => r.serviceSnapshot?.category || r.service?.category).filter(Boolean))
  ).sort();

  const serviceOptions = Array.from(
    new Set(records.map(r => r.serviceSnapshot?.title || r.service?.title).filter(Boolean))
  ).sort();

  const stateOptions = buildStateFilterOptions(
    records.map(r => r.serviceSnapshot?.state || r.service?.state).filter(Boolean)
  );
  const cityOptions = buildCityFilterOptions(
    stateFilter,
    records.map(r => ({ state: r.serviceSnapshot?.state || r.service?.state, city: r.serviceSnapshot?.city || r.service?.city })).filter(x => x.city)
  );

  const filteredRecords = records.filter((r) => {
    const recCat = (r.serviceSnapshot?.category || r.service?.category || '').toLowerCase();
    const recSvc = (r.serviceSnapshot?.title || r.service?.title || '').toLowerCase();
    const recState = (r.serviceSnapshot?.state || r.service?.state || '').toLowerCase();
    const recCity = (r.serviceSnapshot?.city || r.service?.city || '').toLowerCase();

    if (actionFilter !== 'all' && r.action !== actionFilter) return false;
    if (categoryFilter !== 'all' && recCat !== categoryFilter.toLowerCase()) return false;
    if (serviceFilter !== 'all' && recSvc !== serviceFilter.toLowerCase()) return false;
    if (stateFilter !== 'all' && !recState.includes(stateFilter.toLowerCase())) return false;
    if (cityFilter !== 'all' && !recCity.includes(cityFilter.toLowerCase())) return false;
    if (search) {
      const q = search.toLowerCase();
      const hit =
        r.quotationNumber?.toLowerCase().includes(q) ||
        r.customerSnapshot?.name?.toLowerCase().includes(q) ||
        r.customerSnapshot?.email?.toLowerCase().includes(q) ||
        r.serviceSnapshot?.title?.toLowerCase().includes(q);
      if (!hit) return false;
    }
    if (!matchesDateRange(r.downloadedAt, startDate, endDate)) return false;
    return true;
  });

  return (
    <VendorLayout title="Quotation Downloads" subtitle={`${filteredRecords.length} records`}>

      <ListFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search quotation #, customer, service..."
        filters={[
          {
            key: 'category',
            label: 'Category',
            value: categoryFilter,
            onChange: setCategoryFilter,
            options: [
              { value: 'all', label: 'All Categories' },
              ...categoryOptions.map(c => ({ value: c, label: c })),
            ],
          },
          {
            key: 'service',
            label: 'Service',
            value: serviceFilter,
            onChange: setServiceFilter,
            options: [
              { value: 'all', label: 'All Services' },
              ...serviceOptions.map(s => ({ value: s, label: s })),
            ],
          },
          {
            key: 'state',
            label: 'State',
            value: stateFilter,
            onChange: (v) => { setStateFilter(v); setCityFilter('all'); },
            options: stateOptions,
          },
          {
            key: 'city',
            label: 'City',
            value: cityFilter,
            onChange: setCityFilter,
            options: cityOptions,
          },
          {
            key: 'action',
            label: 'Action',
            value: actionFilter,
            onChange: setActionFilter,
            options: [
              { value: 'all', label: 'All Actions' },
              { value: 'download', label: 'Download' },
              { value: 'print', label: 'Print' },
            ],
          },
        ]}
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        onReset={() => { setSearch(''); setCategoryFilter('all'); setServiceFilter('all'); setStateFilter('all'); setCityFilter('all'); setActionFilter('all'); setStartDate(''); setEndDate(''); }}
        onExportCsv={() => downloadCsv(
          'vendor-quotation-downloads',
          ['Sr. No.', 'Quotation No', 'Action', 'Customer', 'Phone', 'Email', 'Service', 'Event Date', 'Amount', 'Downloaded At'],
          filteredRecords.map((r, i) => [
            i + 1,
            r.quotationNumber || '',
            r.action || '',
            r.customerSnapshot?.name || '',
            r.customerSnapshot?.phone || '',
            r.customerSnapshot?.email || '',
            r.serviceSnapshot?.title || '',
            r.eventDate ? new Date(r.eventDate).toLocaleDateString('en-IN') : '',
            r.totalAmount || 0,
            r.downloadedAt ? new Date(r.downloadedAt).toLocaleString('en-IN') : '',
          ])
        )}
        totalCount={filteredRecords.length}
      />

      {filteredRecords.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 text-center">
          <FileText className="w-14 h-14 text-gray-300 mx-auto mb-3" />
          <h3 className="text-lg font-semibold text-gray-600 mb-2">No downloads yet</h3>
          <p className="text-sm text-gray-400">When customers download quotations, they'll appear here</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Sr. No.</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Quotation No</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Action</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Customer</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Service</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Event Date</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Amount</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Downloaded At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filteredRecords.map((r, i) => (
                <tr key={r._id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-xs text-gray-400">{i + 1}</td>
                  <td className="px-4 py-3">
                    <code className="text-xs font-mono text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded">{r.quotationNumber}</code>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full w-fit ${r.action === 'print' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                      {r.action === 'print' ? <Printer className="w-3 h-3" /> : <Download className="w-3 h-3" />}
                      {r.action}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-gray-800">{r.customerSnapshot?.name}</p>
                    <p className="text-xs text-gray-400">{r.customerSnapshot?.email}</p>
                    {r.customerSnapshot?.phone && <p className="text-xs text-gray-400">{r.customerSnapshot.phone}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-gray-800">{r.serviceSnapshot?.title}</p>
                    <p className="text-xs text-gray-400">{r.serviceSnapshot?.category}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">
                    {r.eventDate ? new Date(r.eventDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs font-bold text-primary-600">
                    {r.totalAmount ? `₹${r.totalAmount.toLocaleString()}` : '—'}
                    {r.priceSnapshot?.discount > 0 && (
                      <p className="text-[10px] text-green-600 font-normal">Coupon: -{r.priceSnapshot.couponCode}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {new Date(r.downloadedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </VendorLayout>
  );
}
