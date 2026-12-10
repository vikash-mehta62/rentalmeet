'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/lib/store';
import VendorLayout from '@/components/vendor/VendorLayout';
import ListFilterBar from '@/components/common/ListFilterBar';
import { buildStateFilterOptions, buildCityFilterOptions } from '@/components/common/StateCityFilter';
import { downloadCsv, matchesDateRange } from '@/lib/csvExport';
import { Users, UserCheck, IndianRupee, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';

function VendorCustomersContent() {
  const { token } = useAuthStore();
  const searchParams = useSearchParams();
  const initialFilter = searchParams.get('filter') === 'repeat' ? 'repeat' : 'all';

  const [customers, setCustomers] = useState([]);
  const [stats, setStats] = useState({ totalCustomers: 0, repeatCustomers: 0 });
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState(initialFilter);
  const [stateFilter, setStateFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    setFilterType(searchParams.get('filter') === 'repeat' ? 'repeat' : 'all');
  }, [searchParams]);

  const fetchCustomers = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor/customers?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setCustomers(data.customers || []);
        if (data.stats) setStats(data.stats);
      }
    } catch (err) {
      toast.error('Failed to load customers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) fetchCustomers();
  }, [token, startDate, endDate]);

  const filtered = customers.filter((c) => {
    if (filterType === 'repeat' && c.totalBookings <= 1) return false;
    if (stateFilter !== 'all' && !(c.state || '').toLowerCase().includes(stateFilter.toLowerCase())) return false;
    if (cityFilter !== 'all' && !(c.city || '').toLowerCase().includes(cityFilter.toLowerCase())) return false;
    if (serviceFilter !== 'all' && !(c.services || []).some(s => String(s).toLowerCase() === serviceFilter.toLowerCase())) return false;
    if (!matchesDateRange(c.lastBookingDate, startDate, endDate)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        c.name?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q) ||
        c.customerId?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleExportCsv = () => {
    downloadCsv(
      `vendor-customers-${new Date().toISOString().split('T')[0]}.csv`,
      ['Sr. No.', 'Customer ID', 'Name', 'Phone', 'Email', 'City', 'Total Bookings', 'Services Booked', 'Total Spent (INR)', 'Last Booking Date'],
      filtered.map((c, idx) => [
        idx + 1,
        c.customerId,
        c.name,
        c.phone,
        c.email,
        c.city,
        c.totalBookings,
        (c.services || []).join('; '),
        Math.round(c.totalSpent || 0),
        c.lastBookingDate ? new Date(c.lastBookingDate).toLocaleDateString('en-IN') : ''
      ])
    );
    toast.success('Customer list exported');
  };

  return (
    <VendorLayout title="Customers" subtitle="View unique and repeat service clients">
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`text-left rounded-2xl border p-5 transition-all ${
              filterType === 'all' ? 'bg-primary-50 border-primary-300 shadow-sm' : 'bg-white border-gray-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-500 uppercase">Total Customers</span>
              <Users className="w-5 h-5 text-primary-600" />
            </div>
            <p className="text-3xl font-extrabold text-gray-900 mt-2">{stats.totalCustomers}</p>
          </button>

          <button
            type="button"
            onClick={() => setFilterType('repeat')}
            className={`text-left rounded-2xl border p-5 transition-all ${
              filterType === 'repeat' ? 'bg-emerald-50 border-emerald-300 shadow-sm' : 'bg-white border-gray-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-500 uppercase">Repeat Customers (&gt;1 Booking)</span>
              <RefreshCw className="w-5 h-5 text-emerald-600" />
            </div>
            <p className="text-3xl font-extrabold text-emerald-700 mt-2">{stats.repeatCustomers}</p>
          </button>

          <div className="bg-white rounded-2xl border border-gray-100 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-500 uppercase">Total Customer Spend</span>
              <IndianRupee className="w-5 h-5 text-purple-600" />
            </div>
            <p className="text-3xl font-extrabold text-purple-700 mt-2">
              ₹{Math.round(filtered.reduce((s, c) => s + (c.totalSpent || 0), 0)).toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        <ListFilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by name, ID, phone or email..."
          filters={[
            {
              key: 'segment',
              label: 'Customer Segment',
              value: filterType,
              onChange: setFilterType,
              options: [
                { value: 'all', label: 'All Customers' },
                { value: 'repeat', label: 'Repeat Customers (>1)' }
              ]
            },
            {
              key: 'service',
              label: 'Service',
              value: serviceFilter,
              onChange: setServiceFilter,
              options: [
                { value: 'all', label: 'All Services' },
                ...Array.from(new Set(customers.flatMap(c => c.services || []).filter(Boolean))).sort().map(s => ({ value: s, label: s }))
              ]
            },
            {
              key: 'state',
              label: 'State',
              value: stateFilter,
              onChange: (v) => { setStateFilter(v); setCityFilter('all'); },
              options: buildStateFilterOptions(customers.map(c => c.state).filter(s => s && s !== 'N/A'))
            },
            {
              key: 'city',
              label: 'City',
              value: cityFilter,
              onChange: setCityFilter,
              options: buildCityFilterOptions(stateFilter, customers.map(c => ({ state: c.state, city: c.city })).filter(x => x.city && x.city !== 'N/A'))
            }
          ]}
          startDate={startDate}
          endDate={endDate}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
          onReset={() => {
            setSearch('');
            setFilterType('all');
            setServiceFilter('all');
            setStateFilter('all');
            setCityFilter('all');
            setStartDate('');
            setEndDate('');
          }}
          onExportCsv={handleExportCsv}
          totalCount={filtered.length}
        />

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          {loading ? (
            <div className="py-12 text-center text-sm text-gray-400">Loading customers...</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center">
              <UserCheck className="w-12 h-12 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-gray-600">No customers match these filters</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 text-xs font-bold text-gray-600 uppercase border-b border-gray-100">
                  <tr>
                    <th className="px-4 py-3">Sr. No.</th>
                    <th className="px-4 py-3">Customer ID</th>
                    <th className="px-4 py-3">Name &amp; Contact</th>
                    <th className="px-4 py-3">Services Booked</th>
                    <th className="px-4 py-3 text-center">Bookings</th>
                    <th className="px-4 py-3 text-right">Total Spent</th>
                    <th className="px-4 py-3">Last Booking</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map((c, idx) => (
                    <tr key={`${c.customerId}-${idx}`} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-semibold text-gray-500">{idx + 1}</td>
                      <td className="px-4 py-3 font-mono text-xs text-primary-600 font-bold">{c.customerId}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-800">{c.name}</p>
                        <p className="text-xs text-gray-500">{c.phone} • {c.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600 max-w-xs truncate">
                        {(c.services || []).join(', ') || '—'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          c.totalBookings > 1 ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-700'
                        }`}>
                          {c.totalBookings} {c.totalBookings > 1 ? '(Repeat)' : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-gray-800">
                        ₹{Math.round(c.totalSpent || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {c.lastBookingDate ? new Date(c.lastBookingDate).toLocaleDateString('en-IN') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </VendorLayout>
  );
}

export default function VendorCustomersPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Loading...</div>}>
      <VendorCustomersContent />
    </Suspense>
  );
}
