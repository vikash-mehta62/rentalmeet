'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import OwnerLayout from '@/components/owner/OwnerLayout';
import { downloadCsv, matchesDateRange } from '@/lib/csvExport';
import { FileText, Building2, Search, Download, Printer, RotateCcw } from 'lucide-react';
import StateCityFilter from '@/components/common/StateCityFilter';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function OwnerQuotationDownloads() {
  const { token } = useAuthStore();
  const [records, setRecords] = useState([]);
  const [venues, setVenues] = useState([]);
  const [venueTypes, setVenueTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [venueFilter, setVenueFilter] = useState('');
  const [venueTypeFilter, setVenueTypeFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    if (token) { fetchVenues(); fetchVenueTypes(); fetchRecords(); }
  }, [token]);

  useEffect(() => {
    if (token) fetchRecords();
  }, [venueFilter]);

  const fetchVenues = async () => {
    try {
      const res = await fetch(`${API}/owner/venues`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) setVenues(data.venues);
    } catch {}
  };

  const fetchVenueTypes = async () => {
    try {
      const res = await fetch(`${API}/venue-types`);
      const data = await res.json();
      if (data.success && Array.isArray(data.venueTypes)) setVenueTypes(data.venueTypes);
    } catch {}
  };

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const url = `${API}/owner/quotation-downloads${venueFilter ? `?venueId=${venueFilter}` : ''}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) setRecords(data.records);
    } catch {}
    setLoading(false);
  };

  const extraStates = [
    ...venues.map(v => v.location?.state),
    ...records.map(r => r.venueSnapshot?.state || r.venue?.location?.state),
  ].filter(Boolean);

  const extraCities = [
    ...venues.map(v => ({ state: v.location?.state, city: v.location?.city })),
    ...records.map(r => ({
      state: r.venueSnapshot?.state || r.venue?.location?.state,
      city: r.venueSnapshot?.city || r.venue?.location?.city,
    })),
  ].filter(x => x.city);

  const eventTypeOptions = Array.from(
    new Set(records.map(r => r.customerSnapshot?.eventType).filter(Boolean))
  ).sort();

  const matchingVenues = venues.filter(v => {
    if (stateFilter !== 'all' && !(v.location?.state || '').toLowerCase().includes(stateFilter.toLowerCase())) return false;
    if (cityFilter !== 'all' && !(v.location?.city || '').toLowerCase().includes(cityFilter.toLowerCase())) return false;
    if (venueTypeFilter !== 'all' && !(v.venueType || '').toLowerCase().includes(venueTypeFilter.toLowerCase())) return false;
    return true;
  });

  const filtered = records.filter(r => {
    const recState = (r.venueSnapshot?.state || r.venue?.location?.state || '').toLowerCase();
    const recCity = (r.venueSnapshot?.city || r.venue?.location?.city || '').toLowerCase();
    const recVenueType = (r.venue?.venueType || venues.find(v => String(v._id) === String(r.venue?._id || r.venue))?.venueType || '').toLowerCase();

    if (stateFilter !== 'all' && !recState.includes(stateFilter.toLowerCase())) return false;
    if (cityFilter !== 'all' && !recCity.includes(cityFilter.toLowerCase())) return false;
    if (venueTypeFilter !== 'all' && !recVenueType.includes(venueTypeFilter.toLowerCase())) return false;
    if (eventTypeFilter !== 'all' && (r.customerSnapshot?.eventType || '').toLowerCase() !== eventTypeFilter.toLowerCase()) return false;
    if (actionFilter && r.action !== actionFilter) return false;
    if (startDate || endDate) {
      if (!matchesDateRange(r.downloadedAt || r.createdAt, startDate, endDate)) return false;
    }
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      r.customerSnapshot?.name?.toLowerCase().includes(q) ||
      r.customerSnapshot?.email?.toLowerCase().includes(q) ||
      r.customerSnapshot?.phone?.includes(search) ||
      r.quotationNumber?.toLowerCase().includes(q) ||
      r.customerSnapshot?.eventType?.toLowerCase().includes(q) ||
      r.venueSnapshot?.businessName?.toLowerCase().includes(q)
    );
  });

  const resetAllFilters = () => {
    setSearch('');
    setVenueFilter('');
    setVenueTypeFilter('all');
    setStateFilter('all');
    setCityFilter('all');
    setEventTypeFilter('all');
    setActionFilter('');
    setStartDate('');
    setEndDate('');
  };

  return (
    <OwnerLayout title="Quotation Downloads" subtitle="Customers who downloaded or printed quotations for your venues">
      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6 space-y-3">
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name, email, phone, event or quotation no..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <StateCityFilter
            stateValue={stateFilter}
            cityValue={cityFilter}
            onStateChange={(val) => { setStateFilter(val); setVenueFilter(''); }}
            onCityChange={(val) => { setCityFilter(val); setVenueFilter(''); }}
            extraStates={extraStates}
            extraCities={extraCities}
          />

          <select
            value={venueTypeFilter}
            onChange={e => { setVenueTypeFilter(e.target.value); setVenueFilter(''); }}
            className="px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-primary-500 bg-white min-w-[160px]"
          >
            <option value="all">All Venue Types</option>
            {venueTypes.map(vt => <option key={vt._id || vt.name} value={vt.name}>{vt.name}</option>)}
          </select>
        </div>

        <div className="flex flex-wrap gap-3 items-center justify-between pt-2 border-t border-gray-100">
          <div className="flex flex-wrap gap-2.5 items-center">
            <select
              value={eventTypeFilter}
              onChange={e => setEventTypeFilter(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-primary-500 bg-white"
            >
              <option value="all">All Event Types</option>
              {eventTypeOptions.map(ev => <option key={ev} value={ev}>{ev}</option>)}
            </select>

            <select
              value={actionFilter}
              onChange={e => setActionFilter(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-primary-500 bg-white"
            >
              <option value="">All Actions</option>
              <option value="download">Download</option>
              <option value="print">Print</option>
            </select>

            <div className="flex items-center gap-1.5 px-2.5 py-1.5 border border-gray-300 rounded-xl bg-white">
              <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="bg-transparent text-xs outline-none" title="From Date" />
              <span className="text-xs text-gray-400">to</span>
              <input type="date" value={endDate} min={startDate || undefined} onChange={e => setEndDate(e.target.value)} className="bg-transparent text-xs outline-none" title="To Date" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={resetAllFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-300 text-xs font-semibold text-gray-600 hover:bg-gray-50">
              <RotateCcw size={13} /> Reset
            </button>
            <button
              type="button"
              onClick={() => {
                downloadCsv(
                  `owner-quotations-${new Date().toISOString().split('T')[0]}.csv`,
                  ['Sr. No.', 'Quotation #', 'Action', 'Customer', 'Phone', 'Venue', 'City', 'State', 'Event', 'Downloaded At'],
                  filtered.map((r, i) => [
                    i + 1,
                    r.quotationNumber || '',
                    r.action || 'pdf',
                    r.customerSnapshot?.name || r.customer?.name || '',
                    r.customerSnapshot?.phone || r.customer?.phone || '',
                    r.venue?.businessName || r.venueSnapshot?.businessName || '',
                    r.venue?.location?.city || r.venueSnapshot?.city || '',
                    r.venue?.location?.state || r.venueSnapshot?.state || '',
                    r.customerSnapshot?.eventType || '',
                    r.downloadedAt ? new Date(r.downloadedAt).toLocaleString('en-IN') : ''
                  ])
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-16 text-slate-400">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
          <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 font-medium">No quotation downloads yet</p>
          <p className="text-slate-400 text-sm mt-1">When customers download or print quotations for your venues, they'll appear here</p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-500">{filtered.length} record{filtered.length !== 1 ? 's' : ''}</p>
          {filtered.map((r, i) => (
            <div key={i} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              {/* Row summary */}
              <div
                className="flex flex-wrap items-center gap-4 px-5 py-4 cursor-pointer hover:bg-gray-50 transition-colors"
                onClick={() => setExpanded(expanded === i ? null : i)}
              >
                {/* Quotation number + action badge */}
                <div className="flex items-center gap-2 min-w-[180px]">
                  <span className="text-xs font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded">{i + 1}</span>
                  <span className="font-mono text-indigo-600 text-xs bg-indigo-50 px-2 py-1 rounded font-semibold">
                    {r.quotationNumber || '—'}
                  </span>
                  {r.action === 'print'
                    ? <span className="flex items-center gap-1 text-xs bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full"><Printer size={10} />Print</span>
                    : <span className="flex items-center gap-1 text-xs bg-green-100 text-green-600 px-2 py-0.5 rounded-full"><Download size={10} />PDF</span>
                  }
                </div>

                {/* Customer */}
                <div className="flex-1 min-w-[160px]">
                  <p className="font-semibold text-slate-800 text-sm">{r.customerSnapshot?.name || r.customer?.name || '—'}</p>
                  <p className="text-xs text-gray-400">{r.customerSnapshot?.phone || r.customer?.phone}</p>
                </div>

                {/* Event */}
                <div className="min-w-[120px]">
                  <p className="text-sm text-slate-700">{r.customerSnapshot?.eventType || '—'}</p>
                  {r.customerSnapshot?.guestCount && (
                    <p className="text-xs text-gray-400">{r.customerSnapshot.guestCount} guests</p>
                  )}
                </div>

                {/* Venue */}
                <div className="min-w-[140px]">
                  <p className="text-sm font-semibold text-slate-700">{r.venueSnapshot?.businessName || r.venue?.businessName || '—'}</p>
                  <p className="text-xs text-gray-400">{r.venueSnapshot?.city || r.venue?.location?.city}</p>
                </div>

                {/* Amount */}
                <div className="text-right min-w-[80px]">
                  <p className="font-bold text-green-700 text-sm">
                    {r.priceSnapshot?.grandTotal ? `₹${r.priceSnapshot.grandTotal.toLocaleString('en-IN')}` : r.totalAmount ? `₹${r.totalAmount.toLocaleString('en-IN')}` : '—'}
                  </p>
                  <p className="text-xs text-gray-400">{new Date(r.downloadedAt).toLocaleDateString('en-IN')}</p>
                </div>
              </div>

              {/* Expanded details */}
              {expanded === i && (
                <div className="border-t border-gray-100 bg-gray-50 px-5 py-4 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
                  {/* Customer details */}
                  <div>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Customer Details</p>
                    <div className="space-y-1">
                      <p><span className="text-gray-500">Name:</span> <span className="font-medium text-slate-800">{r.customerSnapshot?.name || '—'}</span></p>
                      <p><span className="text-gray-500">Email:</span> <span className="font-medium text-slate-800">{r.customerSnapshot?.email || '—'}</span></p>
                      <p><span className="text-gray-500">Phone:</span> <span className="font-medium text-slate-800">{r.customerSnapshot?.phone || '—'}</span></p>
                      <p><span className="text-gray-500">Event:</span> <span className="font-medium text-slate-800">{r.customerSnapshot?.eventType || '—'}</span></p>
                      <p><span className="text-gray-500">Guests:</span> <span className="font-medium text-slate-800">{r.customerSnapshot?.guestCount || '—'}</span></p>
                      {r.customerSnapshot?.specialRequirements && (
                        <p><span className="text-gray-500">Note:</span> <span className="font-medium text-slate-800">{r.customerSnapshot.specialRequirements}</span></p>
                      )}
                    </div>
                  </div>

                  {/* Booking details */}
                  <div>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Booking Details</p>
                    <div className="space-y-1">
                      <p><span className="text-gray-500">Date:</span> <span className="font-medium text-slate-800">{r.bookingSnapshot?.date ? new Date(r.bookingSnapshot.date).toLocaleDateString('en-IN') : '—'}</span></p>
                      <p><span className="text-gray-500">Time:</span> <span className="font-medium text-slate-800">{r.bookingSnapshot?.startTime} {r.bookingSnapshot?.endTime ? `- ${r.bookingSnapshot.endTime}` : ''}</span></p>
                      <p><span className="text-gray-500">Type:</span> <span className="font-medium text-slate-800 capitalize">{r.bookingSnapshot?.bookingType || '—'}</span></p>
                      <p><span className="text-gray-500">Venue:</span> <span className="font-medium text-slate-800">{r.venueSnapshot?.businessName || '—'}</span></p>
                      <p><span className="text-gray-500">Address:</span> <span className="font-medium text-slate-800">{r.venueSnapshot?.address || '—'}</span></p>
                      <p><span className="text-gray-500">Capacity:</span> <span className="font-medium text-slate-800">{r.venueSnapshot?.capacity || '—'}</span></p>
                    </div>
                  </div>

                  {/* Price breakdown */}
                  <div>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Price Breakdown</p>
                    {r.priceSnapshot ? (
                      <div className="space-y-1">
                        <p><span className="text-gray-500">Base Price:</span> <span className="font-medium">₹{(r.priceSnapshot.basePrice || 0).toLocaleString('en-IN')}</span></p>
                        {r.priceSnapshot.amenitiesTotal > 0 && (
                          <p><span className="text-gray-500">Amenities:</span> <span className="font-medium">₹{r.priceSnapshot.amenitiesTotal.toLocaleString('en-IN')}</span></p>
                        )}
                        <p><span className="text-gray-500">Subtotal:</span> <span className="font-medium">₹{(r.priceSnapshot.subtotal || 0).toLocaleString('en-IN')}</span></p>
                        {r.priceSnapshot.gst > 0 && (
                          <p><span className="text-gray-500">GST:</span> <span className="font-medium">₹{r.priceSnapshot.gst.toLocaleString('en-IN')}</span></p>
                        )}
                        {r.priceSnapshot.platformFee > 0 && (
                          <p><span className="text-gray-500">Platform Fee:</span> <span className="font-medium">₹{r.priceSnapshot.platformFee.toLocaleString('en-IN')}</span></p>
                        )}
                        {r.priceSnapshot.discount > 0 && (
                          <p><span className="text-gray-500">Discount:</span> <span className="font-medium text-green-600">-₹{r.priceSnapshot.discount.toLocaleString('en-IN')}</span></p>
                        )}
                        <p className="border-t border-gray-200 pt-1 mt-1">
                          <span className="text-gray-700 font-semibold">Grand Total:</span>
                          <span className="font-bold text-green-700 ml-1">₹{(r.priceSnapshot.grandTotal || 0).toLocaleString('en-IN')}</span>
                        </p>
                      </div>
                    ) : (
                      <p className="text-gray-400">₹{r.totalAmount?.toLocaleString('en-IN') || '—'}</p>
                    )}
                    <p className="mt-3 text-xs text-gray-400">
                      {r.action === 'print' ? '🖨️ Printed' : '⬇️ Downloaded'} at {new Date(r.downloadedAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </OwnerLayout>
  );
}
