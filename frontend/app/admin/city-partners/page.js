'use client';

import { useState, useEffect, useCallback } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import { useAuthStore } from '@/lib/store';
import {
  MapPin, Users, Building2, IndianRupee, CheckCircle2, Clock,
  XCircle, Eye, ShieldCheck, Search, RefreshCw, Sparkles, X,
  Wallet, Briefcase, CreditCard
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

const CVP_DOC_SLOTS = [
  ['applicantPhoto', 'Applicant Photograph'],
  ['panCard', 'PAN Card (Applicant / Org)'],
  ['identityProof', 'Aadhaar / Identity Proof'],
  ['businessRegistration', 'Business Registration Certificate'],
  ['gstCertificate', 'GST Registration Certificate'],
  ['addressProof', 'Address Proof (Applicant / Office)'],
  ['companyProfile', 'Company Profile / Resume'],
  ['officePhoto', 'Office Photograph']
];

function ApplicationDetailsGrid({ app }) {
  if (!app) return null;
  const docs = app.documents || {};
  const handleEnquiryStatusChange = async (enquiryDocId, nextStatus) => {
    try {
      const res = await fetch(`${API}/cvp/admin/enquiries/${enquiryDocId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: `Enquiry updated to ${nextStatus}`, error: '' });
        fetchAll();
      } else {
        setFeedback({ error: data.message || 'Update failed', success: '' });
      }
    } catch {
      setFeedback({ error: 'Failed to update enquiry status', success: '' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Section 2 & 4: Applicant + Proposed Territory */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
          <h4 className="font-black text-slate-900 uppercase text-[11px] tracking-wider">Applicant &amp; Contact Details</h4>
          <div className="grid grid-cols-2 gap-2">
            <div><span className="text-slate-500 block">Applicant Type</span><strong>{app.applicantType || '—'}</strong></div>
            <div><span className="text-slate-500 block">Organization / Firm</span><strong>{app.organizationName || 'Individual'}</strong></div>
            <div><span className="text-slate-500 block">Mobile</span><strong>{app.mobile || '—'}</strong></div>
            <div><span className="text-slate-500 block">WhatsApp</span><strong>{app.whatsapp || app.mobile || '—'}</strong></div>
            <div className="col-span-2"><span className="text-slate-500 block">Email</span><strong>{app.email || '—'}</strong></div>
            <div className="col-span-2"><span className="text-slate-500 block">Communication Address</span><strong>{app.address || '—'}</strong></div>
            <div><span className="text-slate-500 block">City / State</span><strong>{[app.city, app.state].filter(Boolean).join(', ') || '—'}</strong></div>
            <div><span className="text-slate-500 block">PIN Code</span><strong>{app.pincode || '—'}</strong></div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
          <h4 className="font-black text-slate-900 uppercase text-[11px] tracking-wider">Territory, Investment &amp; Operations</h4>
          <div className="grid grid-cols-2 gap-2">
            <div><span className="text-slate-500 block">Partnership Tier</span><strong className="uppercase">{app.tier?.replace('_', '-')}</strong></div>
            <div><span className="text-slate-500 block">Proposed Territory</span><strong>{[app.preferredCity, app.preferredState].filter(Boolean).join(', ')}</strong></div>
            <div><span className="text-slate-500 block">Operating Areas / PINs</span><strong>{app.operatingAreas || 'Full City'}</strong></div>
            <div><span className="text-slate-500 block">Estimated Venues</span><strong>{app.estimatedVenues || '—'}</strong></div>
            <div><span className="text-slate-500 block">Local Owner Contacts</span><strong>{app.hasLocalContacts ? 'Yes' : 'No'}</strong></div>
            <div><span className="text-slate-500 block">Office / Commercial Space</span><strong>{app.officeSpace || '—'}</strong></div>
            <div><span className="text-slate-500 block">Investment Readiness</span><strong>{app.investmentTimeline || '—'}</strong></div>
            <div><span className="text-slate-500 block">Source of Investment</span><strong>{app.investmentSource || '—'}</strong></div>
            <div><span className="text-slate-500 block">Proposed Field Team</span><strong>{app.proposedTeamSize || '—'}</strong></div>
            <div><span className="text-slate-500 block">Start Operations</span><strong>{app.startTimeline || '—'}</strong></div>
          </div>
        </div>
      </div>

      {/* Section 3: Background & Motivation */}
      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
        <h4 className="font-black text-slate-900 uppercase text-[11px] tracking-wider">Business &amp; Professional Background</h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div><span className="text-slate-500 block">Current Occupation</span><strong>{app.currentOccupation || '—'}</strong></div>
          <div><span className="text-slate-500 block">Experience</span><strong>{app.experienceYears || '—'}</strong></div>
          <div><span className="text-slate-500 block">Sectors</span><strong>{Array.isArray(app.sectors) && app.sectors.length ? app.sectors.join(', ') : '—'}</strong></div>
        </div>
        <div>
          <span className="text-slate-500 block">Business Plan &amp; Motivation</span>
          <p className="font-semibold text-slate-800 mt-0.5">{app.motivation || '—'}</p>
        </div>
        <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-500">
          <span>Declaration: <strong className="text-emerald-700">{app.declarationAccepted !== false ? 'Accepted ✓' : 'Pending'}</strong></span>
          {app.createdAt && <span>Submitted: <strong>{new Date(app.createdAt).toLocaleString('en-IN')}</strong></span>}
          {app.loiSentAt && <span>LOI Sent: <strong>{new Date(app.loiSentAt).toLocaleDateString('en-IN')}</strong></span>}
        </div>
      </div>

      {/* Section 7: Submitted KYC & Business Documents */}
      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
        <h4 className="font-black text-slate-900 uppercase text-[11px] tracking-wider">Submitted KYC &amp; Business Documents (8 Slots)</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {CVP_DOC_SLOTS.map(([key, label]) => {
            const doc = docs[key];
            const hasUrl = Boolean(doc?.url);
            const handleEnquiryStatusChange = async (enquiryDocId, nextStatus) => {
    try {
      const res = await fetch(`${API}/cvp/admin/enquiries/${enquiryDocId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: `Enquiry updated to ${nextStatus}`, error: '' });
        fetchAll();
      } else {
        setFeedback({ error: data.message || 'Update failed', success: '' });
      }
    } catch {
      setFeedback({ error: 'Failed to update enquiry status', success: '' });
    }
  };

  return (
              <div key={key} className={`p-2.5 rounded-xl border text-[11px] ${hasUrl ? 'bg-white border-emerald-200' : 'bg-white/60 border-slate-200'}`}>
                <p className="font-bold text-slate-800 leading-tight">{label}</p>
                {hasUrl ? (
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 mt-1.5 text-sky-700 hover:underline font-bold"
                  >
                    <Eye className="w-3 h-3" /> {doc.fileName ? doc.fileName.slice(0, 18) : 'View Document'}
                  </a>
                ) : (
                  <p className="mt-1 text-slate-400">Not uploaded</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function AdminCityPartnersPage() {
  const { token } = useAuthStore();
  const [tab, setTab] = useState('partners'); // 'partners' | 'applications' | 'enquiries' | 'payouts'
  const [partners, setPartners] = useState([]);
  const [applications, setApplications] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [enquiryCounts, setEnquiryCounts] = useState({ total: 0, new: 0 });
  const [enquiryFilter, setEnquiryFilter] = useState('all');
  const [payouts, setPayouts] = useState([]);
  const [payoutSummary, setPayoutSummary] = useState({ requestedCount: 0, requestedAmount: 0, paidCount: 0, paidAmount: 0 });
  const [payoutFilter, setPayoutFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [feedback, setFeedback] = useState({ error: '', success: '' });

  const [selectedApp, setSelectedApp] = useState(null);
  const [activateModal, setActivateModal] = useState(null);
  const [activateForm, setActivateForm] = useState({ paymentReference: '', notes: '', depositReceived: true, partnerFeeReceived: true, partnerFeeIncludeInRevenue: true, bondYears: 3, bondStartDate: new Date().toISOString().slice(0, 10) });
  const [commercialModal, setCommercialModal] = useState(null);
  const [commercialForm, setCommercialForm] = useState({ bondYears: 3, bondStartDate: '', bondEndDate: '', depositAmount: 0, depositStatus: 'received', depositRefundRef: '', depositRefundNote: '', partnerFeeAmount: 0, partnerFeeStatus: 'received', partnerFeeIncludeInRevenue: true, paymentReference: '' });
  const [activatedCreds, setActivatedCreds] = useState(null);
  const [acting, setActing] = useState(false);

  // Partner Full Details Modal State
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [detailSubTab, setDetailSubTab] = useState('team'); // 'team' | 'venues' | 'vendors' | 'ledger'

  // Settle / Reject Payout Modal State
  const [settleModal, setSettleModal] = useState(null);
  const [utrRef, setUtrRef] = useState('');
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const fetchAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [pRes, aRes, eRes, payRes] = await Promise.all([
        fetch(`${API}/cvp/admin/partners?search=${encodeURIComponent(search)}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API}/cvp/admin/applications?status=${statusFilter}&search=${encodeURIComponent(search)}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API}/cvp/admin/enquiries?status=${enquiryFilter}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API}/cvp/admin/payouts?status=${payoutFilter}`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      const [pData, aData, eData, payData] = await Promise.all([pRes.json(), aRes.json(), eRes.json(), payRes.json()]);
      if (pData.success) setPartners(pData.partners || []);
      if (aData.success) setApplications(aData.applications || []);
      if (eData.success) {
        setEnquiries(eData.enquiries || []);
        setEnquiryCounts(eData.counts || { total: 0, new: 0 });
      }
      if (payData.success) {
        setPayouts(payData.payouts || []);
        setPayoutSummary(payData.summary || { requestedCount: 0, requestedAmount: 0, paidCount: 0, paidAmount: 0 });
      }
    } catch {
      setFeedback({ error: 'Failed to load City Venue Partners data', success: '' });
    } finally {
      setLoading(false);
    }
  }, [token, search, statusFilter, enquiryFilter, payoutFilter]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const openPartnerDetails = async (partner) => {
    setDetailModalOpen(true);
    setDetailLoading(true);
    setDetailSubTab('team');
    setDetailData(null);
    try {
      const res = await fetch(`${API}/cvp/admin/partners/${partner._id}/details`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) setDetailData(data);
      else setFeedback({ error: data.message || 'Failed to load partner details', success: '' });
    } catch {
      setFeedback({ error: 'Network error loading partner details', success: '' });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStatusChange = async (appId, status) => {
    setActing(true);
    try {
      const res = await fetch(`${API}/cvp/admin/applications/${appId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        setSelectedApp(null);
        fetchAll();
      } else {
        setFeedback({ error: data.message || 'Update failed', success: '' });
      }
    } catch {
      setFeedback({ error: 'Error updating status', success: '' });
    } finally {
      setActing(false);
    }
  };

  const handleUpdateCommercials = async (e) => {
    e.preventDefault();
    if (!commercialModal) return;
    setActing(true);
    setFeedback({ error: '', success: '' });
    try {
      const res = await fetch(`${API}/cvp/admin/partners/${commercialModal._id}/commercials`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(commercialForm)
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        setCommercialModal(null);
        fetchAll();
        if (detailData?.partner?._id === commercialModal._id) {
          openPartnerDetail(commercialModal);
        }
      } else {
        setFeedback({ error: data.message || 'Update failed', success: '' });
      }
    } catch {
      setFeedback({ error: 'Error updating commercials', success: '' });
    } finally {
      setActing(false);
    }
  };

  const handleActivate = async (e) => {
    e.preventDefault();
    if (!activateModal) return;
    setActing(true);
    setFeedback({ error: '', success: '' });
    try {
      const res = await fetch(`${API}/cvp/admin/applications/${activateModal._id}/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(activateForm)
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        setActivatedCreds({ partner: data.partner, credentials: data.credentials });
        setActivateModal(null);
        fetchAll();
      } else {
        setFeedback({ error: data.message || 'Activation failed', success: '' });
      }
    } catch {
      setFeedback({ error: 'Activation error', success: '' });
    } finally {
      setActing(false);
    }
  };

  const togglePartnerStatus = async (partner) => {
    const nextStatus = partner.status === 'active' ? 'suspended' : 'active';
    try {
      const res = await fetch(`${API}/cvp/admin/partners/${partner._id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: `Partner ${partner.partnerId} marked ${nextStatus}`, error: '' });
        fetchAll();
      }
    } catch {}
  };

  const handleSettlePayout = async (e) => {
    e.preventDefault();
    if (!settleModal) return;
    setActing(true);
    setFeedback({ error: '', success: '' });
    try {
      const res = await fetch(`${API}/cvp/admin/payouts/${settleModal._id}/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ transactionRef: utrRef })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: `Payout ₹${(settleModal.amount || 0).toLocaleString('en-IN')} settled (UTR: ${data.entry?.payoutTransactionRef})`, error: '' });
        setSettleModal(null);
        setUtrRef('');
        fetchAll();
      } else {
        setFeedback({ error: data.message || 'Failed to settle payout', success: '' });
      }
    } catch {
      setFeedback({ error: 'Error settling payout', success: '' });
    } finally {
      setActing(false);
    }
  };

  const handleRejectPayout = async (e) => {
    e.preventDefault();
    if (!rejectModal) return;
    setActing(true);
    setFeedback({ error: '', success: '' });
    try {
      const res = await fetch(`${API}/cvp/admin/payouts/${rejectModal._id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: rejectReason || 'Rejected by Admin' })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        setRejectModal(null);
        setRejectReason('');
        fetchAll();
      } else {
        setFeedback({ error: data.message || 'Failed to reject payout', success: '' });
      }
    } catch {
      setFeedback({ error: 'Error rejecting payout', success: '' });
    } finally {
      setActing(false);
    }
  };

  const handleEnquiryStatusChange = async (enquiryDocId, nextStatus) => {
    try {
      const res = await fetch(`${API}/cvp/admin/enquiries/${enquiryDocId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: `Enquiry updated to ${nextStatus}`, error: '' });
        fetchAll();
      } else {
        setFeedback({ error: data.message || 'Update failed', success: '' });
      }
    } catch {
      setFeedback({ error: 'Failed to update enquiry status', success: '' });
    }
  };

  return (
    <AdminLayout title="City Venue Partners (CVP)" subtitle="Manage exclusive city territories, partner applications, teams, payouts & 30%+20% revenue attribution">
      <PermissionGuard permission="cityPartners">
        <div className="space-y-6 pb-10">
          {feedback.error && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{feedback.error}</div>}
          {feedback.success && <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">{feedback.success}</div>}

          {activatedCreds && (
            <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-2">
              <div className="flex justify-between items-start">
                <h3 className="text-sm font-black text-emerald-900">Partner Activated: {activatedCreds.partner?.partnerId} ({activatedCreds.partner?.city})</h3>
                <button onClick={() => setActivatedCreds(null)} className="text-emerald-700"><X className="w-4 h-4" /></button>
              </div>
              <p className="text-xs text-emerald-800">
                Login URL: <strong>/login?role=city_partner</strong> • Email: <strong>{activatedCreds.credentials?.email}</strong>
                {activatedCreds.credentials?.temporaryPassword && (
                  <> • Password: <strong className="font-mono bg-white px-2 py-0.5 rounded">{activatedCreds.credentials.temporaryPassword}</strong></>
                )}
              </p>
            </div>
          )}

          {/* Tab Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setTab('partners')}
                className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'partners' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                Active City Partners ({partners.length})
              </button>
              <button
                onClick={() => setTab('applications')}
                className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'applications' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                Partner Applications ({applications.length})
              </button>
              <button
                onClick={() => setTab('enquiries')}
                className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${tab === 'enquiries' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                Partner Enquiries ({enquiryCounts.total || enquiries.length})
                {(enquiryCounts.new || 0) > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${tab === 'enquiries' ? 'bg-white text-amber-700' : 'bg-sky-600 text-white'}`}>
                    {enquiryCounts.new} New
                  </span>
                )}
              </button>
              <button
                onClick={() => setTab('payouts')}
                className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${tab === 'payouts' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                <Wallet className="w-3.5 h-3.5" />
                Payout Requests
                {payoutSummary.requestedCount > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${tab === 'payouts' ? 'bg-white text-amber-700' : 'bg-rose-600 text-white'}`}>
                    {payoutSummary.requestedCount} Pending
                  </span>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search city, partner ID, name..."
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none w-56"
              />
              <button onClick={fetchAll} className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700">
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {tab === 'partners' ? (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Partner ID &amp; Territory</th>
                      <th className="px-4 py-3">Principal</th>
                      <th className="px-4 py-3">Team</th>
                      <th className="px-4 py-3">Onboarded (V / S)</th>
                      <th className="px-4 py-3">Earnings / Paid Out / Balance</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr><td colSpan={7} className="text-center py-10 text-slate-400">Loading City Partners...</td></tr>
                    ) : partners.length === 0 ? (
                      <tr><td colSpan={7} className="text-center py-10 text-slate-400">No active City Venue Partners yet. Approve an application to activate one.</td></tr>
                    ) : partners.map((p) => (
                      <tr key={p._id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <span className="font-mono font-black text-rose-700">{p.partnerId}</span>
                          <p className="font-bold text-slate-900">{p.city}, {p.state}</p>
                          <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">{p.tier?.replace('_', '-')}</span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{p.user?.name}</p>
                          <p className="text-slate-500">{p.user?.email} • {p.user?.phone}</p>
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-700">{p.stats?.teamCount || 0} executives</td>
                        <td className="px-4 py-3 font-bold text-slate-800">{p.stats?.venuesCount || 0} Venues • {p.stats?.vendorsCount || 0} Vendors</td>
                        <td className="px-4 py-3 space-y-0.5">
                          <p className="font-black text-emerald-700">Earned: ₹{(p.stats?.totalEarned || 0).toLocaleString('en-IN')}</p>
                          <p className="text-[11px] font-semibold text-sky-700">Paid Out: ₹{(p.stats?.totalPaidOut || 0).toLocaleString('en-IN')}</p>
                          <p className="text-[11px] text-slate-500">
                            Avail: ₹{(p.stats?.availableBalance || 0).toLocaleString('en-IN')}
                            {(p.stats?.pendingPayouts || 0) > 0 && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                                Req: ₹{p.stats.pendingPayouts.toLocaleString('en-IN')}
                              </span>
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${p.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                            {p.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => openPartnerDetails(p)}
                              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11px] inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" /> View Details
                            </button>
                            <button
                              onClick={() => togglePartnerStatus(p)}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px]"
                            >
                              {p.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'applications' ? (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="p-3 border-b border-slate-100 flex flex-wrap gap-2">
                {['all', 'submitted', 'under_review', 'docs_verified', 'loi_sent', 'approved', 'rejected'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold capitalize ${statusFilter === st ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">App ID</th>
                      <th className="px-4 py-3">Applicant</th>
                      <th className="px-4 py-3">Proposed Territory &amp; Tier</th>
                      <th className="px-4 py-3">Investment / Team</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {applications.map((a) => (
                      <tr key={a._id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-bold text-rose-700">
                          {a.applicationId}
                          {a.activatedPartner?.partnerId && (
                            <p className="text-[11px] font-black text-emerald-700 mt-0.5">Final: {a.activatedPartner.partnerId}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{a.fullName}</p>
                          <p className="text-slate-500">{a.email} • {a.mobile}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{a.preferredCity}, {a.preferredState}</p>
                          <span className="text-[10px] uppercase font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">{a.tier?.replace('_', '-')}</span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          <p>{a.investmentTimeline}</p>
                          <p className="text-[11px]">{a.proposedTeamSize}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">{a.status?.replace('_', ' ')}</span>
                        </td>
                        <td className="px-4 py-3 text-right space-x-1.5">
                          <button onClick={() => setSelectedApp(a)} className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px]">View</button>
                          {a.status !== 'approved' && (
                            <button
                              onClick={() => { setActivateModal(a); setActivateForm({ paymentReference: '', notes: '', depositReceived: true, partnerFeeReceived: true }); }}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                            >
                              Approve &amp; Activate
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'enquiries' ? (
            /* Tab 3: Partner Enquiries */
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {['all', 'new', 'contacted', 'applied', 'converted', 'closed'].map((ef) => (
                  <button
                    key={ef}
                    onClick={() => setEnquiryFilter(ef)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize ${enquiryFilter === ef ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
                  >
                    {ef === 'all' ? `All (${enquiryCounts.total || 0})` : `${ef} (${enquiryCounts[ef] || 0})`}
                  </button>
                ))}
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Enquiry ID &amp; Date</th>
                        <th className="px-4 py-3">Applicant Details</th>
                        <th className="px-4 py-3">State &amp; City</th>
                        <th className="px-4 py-3">Source Action</th>
                        <th className="px-4 py-3">Temp / Final CVP ID</th>
                        <th className="px-4 py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {loading ? (
                        <tr><td colSpan={6} className="text-center py-10 text-slate-400">Loading partner enquiries...</td></tr>
                      ) : enquiries.filter((eq) => {
                        if (!search.trim()) return true;
                        const s = search.trim().toLowerCase();
                        return [eq.enquiryId, eq.fullName, eq.email, eq.mobile, eq.city, eq.state].some((v) => String(v || '').toLowerCase().includes(s));
                      }).length === 0 ? (
                        <tr><td colSpan={6} className="text-center py-10 text-slate-400">No CVP enquiries recorded yet.</td></tr>
                      ) : enquiries.filter((eq) => {
                        if (!search.trim()) return true;
                        const s = search.trim().toLowerCase();
                        return [eq.enquiryId, eq.fullName, eq.email, eq.mobile, eq.city, eq.state].some((v) => String(v || '').toLowerCase().includes(s));
                      }).map((eq) => (
                        <tr key={eq._id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <span className="font-mono font-black text-amber-700">{eq.enquiryId}</span>
                            <p className="text-[11px] text-slate-500">{new Date(eq.createdAt).toLocaleString('en-IN')}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900">{eq.fullName}</p>
                            <p className="text-slate-500">{eq.mobile} • {eq.email}</p>
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-800">{eq.city}, {eq.state}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                              eq.sourceAction === 'apply_now' ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800'
                            }`}>
                              {eq.sourceAction === 'apply_now' ? 'Apply Now' : 'Get Details'}
                            </span>
                          </td>
                          <td className="px-4 py-3 space-y-0.5">
                            {eq.linkedApplication ? (
                              <>
                                <p className="font-mono font-bold text-rose-700">{eq.linkedApplication.applicationId}</p>
                                {eq.linkedApplication.activatedPartner?.partnerId && (
                                  <p className="font-mono font-black text-emerald-700">
                                    Final: {eq.linkedApplication.activatedPartner.partnerId}
                                  </p>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-400">Form not submitted yet</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <select
                              value={eq.status}
                              onChange={(e) => handleEnquiryStatusChange(eq._id, e.target.value)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 capitalize"
                            >
                              {['new', 'contacted', 'applied', 'converted', 'closed'].map((st) => (
                                <option key={st} value={st}>{st}</option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* Tab 4: Payout Requests */
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-2xl p-4 bg-amber-50 border border-amber-200">
                  <p className="text-xs font-bold text-amber-800">Pending Requests</p>
                  <p className="text-2xl font-black text-slate-900 mt-1">{payoutSummary.requestedCount || 0} (₹{(payoutSummary.requestedAmount || 0).toLocaleString('en-IN')})</p>
                </div>
                <div className="rounded-2xl p-4 bg-emerald-50 border border-emerald-200">
                  <p className="text-xs font-bold text-emerald-800">Total Paid Out to CVPs</p>
                  <p className="text-2xl font-black text-emerald-700 mt-1">₹{(payoutSummary.paidAmount || 0).toLocaleString('en-IN')} ({payoutSummary.paidCount || 0} payouts)</p>
                </div>
                <div className="rounded-2xl p-4 bg-slate-50 border border-slate-200 flex items-center gap-2 flex-wrap">
                  {['all', 'requested', 'paid', 'cancelled'].map((pf) => (
                    <button
                      key={pf}
                      onClick={() => setPayoutFilter(pf)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize ${payoutFilter === pf ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
                    >
                      {pf === 'all' ? 'All' : pf}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">City Partner</th>
                        <th className="px-4 py-3">Bank / UPI Details</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Status &amp; UTR</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {loading ? (
                        <tr><td colSpan={6} className="text-center py-10 text-slate-400">Loading payout requests...</td></tr>
                      ) : payouts.length === 0 ? (
                        <tr><td colSpan={6} className="text-center py-10 text-slate-400">No CVP payout withdrawal requests found.</td></tr>
                      ) : payouts.map((entry) => (
                        <tr key={entry._id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-slate-600">{new Date(entry.createdAt).toLocaleDateString('en-IN')}</td>
                          <td className="px-4 py-3">
                            <span className="font-mono font-black text-rose-700">{entry.cityPartner?.partnerId}</span>
                            <p className="font-bold text-slate-900">{entry.partnerUser?.name} • {entry.cityPartner?.city}</p>
                            <p className="text-[11px] text-slate-500">{entry.partnerUser?.phone} • {entry.partnerUser?.email}</p>
                          </td>
                          <td className="px-4 py-3 text-[11px] text-slate-700">
                            {entry.bankDetails?.accountNumber ? (
                              <>
                                <p className="font-bold">{entry.bankDetails.accountHolderName} ({entry.bankDetails.bankName})</p>
                                <p className="font-mono">A/C: {entry.bankDetails.accountNumber} • IFSC: {entry.bankDetails.ifscCode}</p>
                                {entry.bankDetails.upiId && <p className="text-slate-500">UPI: {entry.bankDetails.upiId}</p>}
                              </>
                            ) : (
                              <span className="text-rose-600 font-semibold">Bank details not added</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-black text-slate-900 text-sm">₹{(entry.amount || 0).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              entry.status === 'paid'
                                ? 'bg-emerald-100 text-emerald-700'
                                : entry.status === 'requested'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-700'
                            }`}>
                              {entry.status}
                            </span>
                            {entry.payoutTransactionRef && (
                              <p className="text-[10px] font-mono text-slate-500 mt-1">UTR: {entry.payoutTransactionRef}</p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {entry.status === 'requested' ? (
                              <div className="inline-flex gap-1.5">
                                <button
                                  onClick={() => { setSettleModal(entry); setUtrRef(''); }}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                                >
                                  Pay &amp; Mark Settled
                                </button>
                                <button
                                  onClick={() => { setRejectModal(entry); setRejectReason(''); }}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px]"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {entry.payoutPaidAt ? `Paid ${new Date(entry.payoutPaidAt).toLocaleDateString('en-IN')}` : 'Processed'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* View Full City Partner Details Modal */}
          {detailModalOpen && (
            <div className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-5xl w-full p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-start border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-lg font-black text-slate-900">
                      {detailData?.partner ? `${detailData.partner.partnerId} — ${detailData.partner.user?.name}` : 'Loading Partner Details...'}
                    </h3>
                    {detailData?.partner && (
                      <p className="text-xs text-slate-500">
                        {detailData.partner.city}, {detailData.partner.state} • {detailData.partner.tier?.replace('_', '-').toUpperCase()} • {detailData.partner.user?.email} • {detailData.partner.user?.phone}
                      </p>
                    )}
                  </div>
                  <button onClick={() => setDetailModalOpen(false)} className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {detailLoading || !detailData ? (
                  <div className="py-12 text-center text-xs text-slate-400">Loading complete team, listings &amp; ledger details...</div>
                ) : (
                  <>
                    {/* Financial Summary */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                        <p className="font-bold text-emerald-800">Total Earned</p>
                        <p className="text-xl font-black text-slate-900 mt-0.5">₹{(detailData.summary?.totalEarned || 0).toLocaleString('en-IN')}</p>
                        <p className="text-[10px] text-emerald-700">30% Bk: ₹{(detailData.summary?.bookingShareTotal || 0).toLocaleString('en-IN')} • 20% Sub: ₹{(detailData.summary?.subscriptionShareTotal || 0).toLocaleString('en-IN')}</p>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200">
                        <p className="font-bold text-sky-800">Total Paid Out</p>
                        <p className="text-xl font-black text-slate-900 mt-0.5">₹{(detailData.summary?.totalPaidOut || 0).toLocaleString('en-IN')}</p>
                        <p className="text-[10px] text-sky-700">Settled &amp; transferred</p>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                        <p className="font-bold text-amber-800">Pending Requests</p>
                        <p className="text-xl font-black text-slate-900 mt-0.5">₹{(detailData.summary?.pendingPayouts || 0).toLocaleString('en-IN')}</p>
                        <p className="text-[10px] text-amber-700">Awaiting Admin payout</p>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200">
                        <p className="font-bold text-purple-800">Available Balance</p>
                        <p className="text-xl font-black text-purple-800 mt-0.5">₹{(detailData.summary?.availableBalance || 0).toLocaleString('en-IN')}</p>
                        <p className="text-[10px] text-purple-700">Withdrawable right now</p>
                      </div>
                    </div>

                    {/* Bank Details Strip */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-slate-600" />
                        <span className="font-bold text-slate-800">Partner Payout Bank Details:</span>
                      </div>
                      {detailData.partner.bankDetails?.accountNumber ? (
                        <div className="text-slate-700 font-medium">
                          <strong>{detailData.partner.bankDetails.accountHolderName}</strong> • {detailData.partner.bankDetails.bankName} ({detailData.partner.bankDetails.accountType}) • A/C: <strong className="font-mono">{detailData.partner.bankDetails.accountNumber}</strong> • IFSC: <strong className="font-mono">{detailData.partner.bankDetails.ifscCode}</strong>
                          {detailData.partner.bankDetails.upiId && ` • UPI: ${detailData.partner.bankDetails.upiId}`}
                        </div>
                      ) : (
                        <span className="text-rose-600 font-semibold">Partner has not updated bank details yet.</span>
                      )}
                    </div>

                    {/* Inner Sub-Tabs */}
                    <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
                      {[
                        ['team', `Team Work (${detailData.teamMembers?.length || 0})`],
                        ['venues', `Venues Listed (${detailData.venues?.length || 0})`],
                        ['vendors', `Vendors Listed (${detailData.vendors?.length || 0})`],
                        ['ledger', `Earnings & Payout History (${detailData.ledgerEntries?.length || 0})`],
                        ['profile', 'Profile, KYC & Agreement']
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          onClick={() => setDetailSubTab(key)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${detailSubTab === key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {detailSubTab === 'team' && (
                      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-500 uppercase font-bold border-b border-slate-200">
                            <tr>
                              <th className="px-3.5 py-2.5">Team Member</th>
                              <th className="px-3.5 py-2.5">Role</th>
                              <th className="px-3.5 py-2.5">Venues (Verified)</th>
                              <th className="px-3.5 py-2.5">Vendors (Verified)</th>
                              <th className="px-3.5 py-2.5">Bookings</th>
                              <th className="px-3.5 py-2.5 text-right">Earnings Generated</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(detailData.teamMembers || []).map((m) => (
                              <tr key={m._id}>
                                <td className="px-3.5 py-2.5">
                                  <p className="font-bold text-slate-900">{m.name}</p>
                                  <p className="text-[11px] text-slate-500">{m.email} • {m.phone}</p>
                                </td>
                                <td className="px-3.5 py-2.5">
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                                    {m.role === 'city_partner' ? 'Principal Partner' : (m.cvpTeamRole?.replace('_', ' ') || m.role)}
                                  </span>
                                </td>
                                <td className="px-3.5 py-2.5 font-bold">{m.venuesCount} ({m.venuesVerified} verified)</td>
                                <td className="px-3.5 py-2.5 font-bold">{m.vendorsCount} ({m.vendorsVerified} verified)</td>
                                <td className="px-3.5 py-2.5 font-bold">{m.bookingsCount}</td>
                                <td className="px-3.5 py-2.5 text-right font-black text-emerald-700">₹{(m.revenueGenerated || 0).toLocaleString('en-IN')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {detailSubTab === 'venues' && (
                      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-500 uppercase font-bold border-b border-slate-200">
                            <tr>
                              <th className="px-3.5 py-2.5">Venue</th>
                              <th className="px-3.5 py-2.5">Owner</th>
                              <th className="px-3.5 py-2.5">Added By (Team)</th>
                              <th className="px-3.5 py-2.5">Status</th>
                              <th className="px-3.5 py-2.5">Plan</th>
                              <th className="px-3.5 py-2.5 text-right">Paid Bookings</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(detailData.venues || []).length === 0 ? (
                              <tr><td colSpan={6} className="text-center py-6 text-slate-400">No venues onboarded yet.</td></tr>
                            ) : detailData.venues.map((v) => (
                              <tr key={v._id}>
                                <td className="px-3.5 py-2.5">
                                  <p className="font-bold text-slate-900">{v.businessName}</p>
                                  <p className="text-[11px] text-slate-500">{[v.location?.area, v.location?.city].filter(Boolean).join(', ')} • {v.sku}</p>
                                </td>
                                <td className="px-3.5 py-2.5">{v.owner?.name}<p className="text-[11px] text-slate-500">{v.owner?.phone}</p></td>
                                <td className="px-3.5 py-2.5 font-semibold">{v.cityPartnerExecutive?.name || 'Principal'}</td>
                                <td className="px-3.5 py-2.5 uppercase font-bold text-[10px]">{v.status}</td>
                                <td className="px-3.5 py-2.5 uppercase font-bold text-[10px]">{v.subscriptionPlan}</td>
                                <td className="px-3.5 py-2.5 text-right font-black">{v.bookingsCount}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {detailSubTab === 'vendors' && (
                      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-500 uppercase font-bold border-b border-slate-200">
                            <tr>
                              <th className="px-3.5 py-2.5">Service Vendor</th>
                              <th className="px-3.5 py-2.5">Category</th>
                              <th className="px-3.5 py-2.5">Owner</th>
                              <th className="px-3.5 py-2.5">Added By (Team)</th>
                              <th className="px-3.5 py-2.5">Status / Plan</th>
                              <th className="px-3.5 py-2.5 text-right">Paid Bookings</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(detailData.vendors || []).length === 0 ? (
                              <tr><td colSpan={6} className="text-center py-6 text-slate-400">No service vendors onboarded yet.</td></tr>
                            ) : detailData.vendors.map((s) => (
                              <tr key={s._id}>
                                <td className="px-3.5 py-2.5">
                                  <p className="font-bold text-slate-900">{s.title}</p>
                                  <p className="text-[11px] text-slate-500">{[s.city, s.state].filter(Boolean).join(', ')}</p>
                                </td>
                                <td className="px-3.5 py-2.5"><span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-bold">{s.category}</span></td>
                                <td className="px-3.5 py-2.5">{s.vendor?.name}<p className="text-[11px] text-slate-500">{s.vendor?.phone}</p></td>
                                <td className="px-3.5 py-2.5 font-semibold">{s.cityPartnerExecutive?.name || 'Principal'}</td>
                                <td className="px-3.5 py-2.5 uppercase font-bold text-[10px]">{s.status} • {s.subscriptionPlan}</td>
                                <td className="px-3.5 py-2.5 text-right font-black">{s.bookingsCount}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {detailSubTab === 'ledger' && (
                      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-500 uppercase font-bold border-b border-slate-200">
                            <tr>
                              <th className="px-3.5 py-2.5">Date</th>
                              <th className="px-3.5 py-2.5">Type</th>
                              <th className="px-3.5 py-2.5">Details / Team Member</th>
                              <th className="px-3.5 py-2.5">Status / UTR</th>
                              <th className="px-3.5 py-2.5 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(detailData.ledgerEntries || []).map((l) => (
                              <tr key={l._id}>
                                <td className="px-3.5 py-2.5 text-slate-500">{new Date(l.createdAt).toLocaleDateString('en-IN')}</td>
                                <td className="px-3.5 py-2.5 font-bold uppercase text-[10px]">{l.sourceType?.replace(/_/g, ' ')}</td>
                                <td className="px-3.5 py-2.5">{l.description}{l.executiveUser ? ` • Exec: ${l.executiveUser.name}` : ''}</td>
                                <td className="px-3.5 py-2.5 uppercase text-[10px] font-bold">
                                  {l.status}
                                  {l.payoutTransactionRef ? ` (${l.payoutTransactionRef})` : ''}
                                </td>
                                <td className={`px-3.5 py-2.5 text-right font-black ${l.direction === 'debit' ? 'text-rose-600' : 'text-emerald-700'}`}>
                                  {l.direction === 'debit' ? '-' : '+'}₹{(l.amount || 0).toLocaleString('en-IN')}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {detailSubTab === 'profile' && (
                      <div className="space-y-4 text-xs">
                        {/* Commercials & Targets */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                          <div><span className="text-slate-500 block">Organization / Type</span><strong>{detailData.partner.organizationName || detailData.partner.applicantType || '—'}</strong></div>
                          <div><span className="text-slate-500 block">3-Year Bond Tenure</span><strong>{detailData.partner.bondYears || 3} Years ({detailData.partner.bondStartDate ? new Date(detailData.partner.bondStartDate).toLocaleDateString('en-IN') : new Date(detailData.partner.activatedAt || detailData.partner.createdAt).toLocaleDateString('en-IN')} → {detailData.partner.bondEndDate ? new Date(detailData.partner.bondEndDate).toLocaleDateString('en-IN') : 'Auto +3Y'})</strong></div>
                          <div><span className="text-slate-500 block">Refundable Security Deposit</span><strong>₹{(detailData.partner.depositAmount || 0).toLocaleString('en-IN')} ({detailData.partner.depositStatus})</strong></div>
                          <div><span className="text-slate-500 block">Non-Refundable Partner Fee</span><strong>₹{(detailData.partner.partnerFeeAmount || 0).toLocaleString('en-IN')} ({detailData.partner.partnerFeeStatus}) • {detailData.partner.partnerFeeIncludeInRevenue !== false ? 'In Revenue' : 'Excluded'}</strong></div>
                          <div><span className="text-slate-500 block">Fee / Payment Ref</span><strong className="font-mono">{detailData.partner.paymentReference || '—'}</strong></div>
                          <div><span className="text-slate-500 block">Commission Policy</span><strong>{detailData.partner.bookingSharePercent || 30}% Booking Fee Only • ₹0 Listing Fee</strong></div>
                          <div><span className="text-slate-500 block">Exclusive Territory</span><strong>{detailData.partner.isExclusive !== false ? 'Yes (Exclusive)' : 'Non-Exclusive'}</strong></div>
                          <div><span className="text-slate-500 block">Monthly Targets</span><strong>{detailData.partner.monthlyTargets?.verifiedVenues || 0}V / {detailData.partner.monthlyTargets?.verifiedVendors || 0}S • {detailData.partner.monthlyTargets?.venueSubscriptions || 0}+{detailData.partner.monthlyTargets?.vendorSubscriptions || 0} Subs</strong></div>
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              const p = detailData.partner;
                              const bStart = (p.bondStartDate || p.activatedAt || p.createdAt) ? new Date(p.bondStartDate || p.activatedAt || p.createdAt).toISOString().slice(0, 10) : '';
                              const bEnd = p.bondEndDate ? new Date(p.bondEndDate).toISOString().slice(0, 10) : '';
                              setCommercialModal(p);
                              setCommercialForm({
                                bondYears: p.bondYears || 3,
                                bondStartDate: bStart,
                                bondEndDate: bEnd,
                                depositAmount: p.depositAmount || 0,
                                depositStatus: p.depositStatus || 'pending',
                                depositRefundRef: p.depositRefundRef || '',
                                depositRefundNote: p.depositRefundNote || '',
                                partnerFeeAmount: p.partnerFeeAmount || 0,
                                partnerFeeStatus: p.partnerFeeStatus || 'pending',
                                partnerFeeIncludeInRevenue: p.partnerFeeIncludeInRevenue !== false,
                                paymentReference: p.paymentReference || ''
                              });
                            }}
                            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                          >
                            Edit 3-Year Bond, Deposit Refund &amp; Partner Fee
                          </button>
                        </div>

                        {/* Checklist Badges */}
                        {detailData.partner.checklist && (
                          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                            <h4 className="font-black text-slate-900 uppercase text-[11px] tracking-wider">Activation &amp; Onboarding Checklist</h4>
                            <div className="flex flex-wrap gap-2">
                              {Object.entries(detailData.partner.checklist).map(([k, val]) => (
                                <span key={k} className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${val ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                                  {val ? '✓ ' : '○ '}
                                  {k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {detailData.partner.application ? (
                          <ApplicationDetailsGrid app={detailData.partner.application} />
                        ) : (
                          <p className="text-slate-500 p-4 rounded-2xl bg-slate-50 border border-slate-200">No linked application record found for this partner.</p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Settle Payout Modal */}
          {settleModal && (
            <div className="fixed inset-0 z-[130] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
              <form onSubmit={handleSettlePayout} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
                <h3 className="text-base font-black text-slate-900">Mark CVP Payout as Paid</h3>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <p>Partner: <strong>{settleModal.cityPartner?.partnerId} ({settleModal.partnerUser?.name})</strong></p>
                  <p>Amount: <strong className="text-emerald-700 text-sm">₹{(settleModal.amount || 0).toLocaleString('en-IN')}</strong></p>
                  {settleModal.bankDetails?.accountNumber && (
                    <p className="font-mono text-[11px] text-slate-600">
                      {settleModal.bankDetails.bankName} • {settleModal.bankDetails.accountNumber} ({settleModal.bankDetails.ifscCode})
                    </p>
                  )}
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Bank UTR / Transaction Reference *</label>
                  <input
                    required
                    value={utrRef}
                    onChange={(e) => setUtrRef(e.target.value)}
                    placeholder="e.g. UTR62348901234"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setSettleModal(null)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                  <button type="submit" disabled={acting} className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
                    {acting ? 'Settling...' : 'Confirm & Mark Paid'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Reject Payout Modal */}
          {rejectModal && (
            <div className="fixed inset-0 z-[130] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
              <form onSubmit={handleRejectPayout} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
                <h3 className="text-base font-black text-rose-700">Reject Payout Request (₹{(rejectModal.amount || 0).toLocaleString('en-IN')})</h3>
                <p className="text-xs text-slate-600">Rejecting will cancel this withdrawal request and restore ₹{(rejectModal.amount || 0).toLocaleString('en-IN')} back to the partner&apos;s available balance.</p>
                <input
                  required
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Reason (e.g. Incorrect IFSC code / KYC pending)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setRejectModal(null)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                  <button type="submit" disabled={acting} className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold">
                    {acting ? 'Rejecting...' : 'Reject & Restore Balance'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* View Application Modal */}
          {selectedApp && (
            <div className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-4xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-start border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-black text-slate-900">{selectedApp.applicationId} — {selectedApp.fullName}</h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                        {selectedApp.status?.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {selectedApp.preferredCity}, {selectedApp.preferredState} • {selectedApp.tier?.replace('_', '-').toUpperCase()} • {selectedApp.applicantType}
                    </p>
                  </div>
                  <button onClick={() => setSelectedApp(null)} className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200"><X className="w-4 h-4" /></button>
                </div>

                <ApplicationDetailsGrid app={selectedApp} />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap gap-2">
                    {['under_review', 'docs_verified', 'interview_scheduled', 'loi_sent', 'payment_pending', 'rejected'].map((st) => (
                      <button key={st} disabled={acting} onClick={() => handleStatusChange(selectedApp._id, st)} className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold capitalize">
                        Mark {st.replace(/_/g, ' ')}
                      </button>
                    ))}
                  </div>
                  {selectedApp.status !== 'approved' && (
                    <button
                      onClick={() => {
                        const target = selectedApp;
                        setSelectedApp(null);
                        setActivateModal(target);
                        setActivateForm({ paymentReference: '', notes: '', depositReceived: true, partnerFeeReceived: true });
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      Approve &amp; Activate Territory
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Activate Modal */}
          {activateModal && (
            <div className="fixed inset-0 z-[125] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
              <form onSubmit={handleActivate} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
                <h3 className="text-base font-black text-slate-900">Activate Partner: {activateModal.fullName}</h3>
                <p className="text-xs text-slate-500">Territory: <strong>{activateModal.preferredCity}, {activateModal.preferredState}</strong> ({activateModal.tier})</p>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <input type="checkbox" checked={activateForm.depositReceived} onChange={(e) => setActivateForm({ ...activateForm, depositReceived: e.target.checked })} />
                  Refundable Security Deposit Received (Liability)
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <input type="checkbox" checked={activateForm.partnerFeeReceived} onChange={(e) => setActivateForm({ ...activateForm, partnerFeeReceived: e.target.checked, partnerFeeIncludeInRevenue: e.target.checked })} />
                  Non-Refundable Partner Fee Received
                </label>
                {activateForm.partnerFeeReceived && (
                  <label className="flex items-center gap-2 text-xs font-bold text-amber-800 bg-amber-50 p-2 rounded-xl border border-amber-200">
                    <input type="checkbox" checked={activateForm.partnerFeeIncludeInRevenue} onChange={(e) => setActivateForm({ ...activateForm, partnerFeeIncludeInRevenue: e.target.checked })} />
                    Add Non-Refundable Partner Fee to Finance Revenue
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Bond Start Date</label>
                    <input type="date" className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs" value={activateForm.bondStartDate} onChange={(e) => setActivateForm({ ...activateForm, bondStartDate: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Bond Years (Default 3)</label>
                    <input type="number" min={1} max={10} className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs" value={activateForm.bondYears} onChange={(e) => setActivateForm({ ...activateForm, bondYears: Number(e.target.value) })} />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Payment / UTR Reference</label>
                  <input className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs" value={activateForm.paymentReference} onChange={(e) => setActivateForm({ ...activateForm, paymentReference: e.target.value })} placeholder="UTR / Razorpay / Cheque ref" />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setActivateModal(null)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                  <button type="submit" disabled={acting} className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
                    {acting ? 'Activating...' : 'Approve & Create Partner ID'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Commercial & Bond Edit Modal */}
          {commercialModal && (
            <div className="fixed inset-0 z-[135] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
              <form onSubmit={handleUpdateCommercials} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-3 shadow-2xl">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <h3 className="text-base font-black text-slate-900">CVP 3-Year Bond &amp; Commercials — {commercialModal.partnerId}</h3>
                  <button type="button" onClick={() => setCommercialModal(null)} className="p-1 text-slate-400"><X className="w-4 h-4" /></button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Bond Years</label>
                    <input type="number" min={1} className="w-full px-2.5 py-2 rounded-xl border border-slate-300" value={commercialForm.bondYears} onChange={(e) => setCommercialForm({ ...commercialForm, bondYears: Number(e.target.value) })} />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Bond Start Date</label>
                    <input type="date" className="w-full px-2.5 py-2 rounded-xl border border-slate-300" value={commercialForm.bondStartDate} onChange={(e) => setCommercialForm({ ...commercialForm, bondStartDate: e.target.value })} />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Bond End Date</label>
                    <input type="date" className="w-full px-2.5 py-2 rounded-xl border border-slate-300" value={commercialForm.bondEndDate} onChange={(e) => setCommercialForm({ ...commercialForm, bondEndDate: e.target.value })} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Refundable Deposit (₹)</label>
                    <input type="number" className="w-full px-2.5 py-2 rounded-xl border border-slate-300" value={commercialForm.depositAmount} onChange={(e) => setCommercialForm({ ...commercialForm, depositAmount: Number(e.target.value) })} />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Deposit Status</label>
                    <select className="w-full px-2.5 py-2 rounded-xl border border-slate-300" value={commercialForm.depositStatus} onChange={(e) => setCommercialForm({ ...commercialForm, depositStatus: e.target.value })}>
                      <option value="pending">Pending</option>
                      <option value="received">Received (Held Liability)</option>
                      <option value="refunded">Refunded to Partner</option>
                    </select>
                  </div>
                </div>
                {commercialForm.depositStatus === 'refunded' && (
                  <div className="grid grid-cols-2 gap-2 text-xs bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
                    <input placeholder="Refund UTR Reference *" className="px-2.5 py-2 rounded-lg border border-emerald-300 bg-white" value={commercialForm.depositRefundRef} onChange={(e) => setCommercialForm({ ...commercialForm, depositRefundRef: e.target.value })} />
                    <input placeholder="Refund Note" className="px-2.5 py-2 rounded-lg border border-emerald-300 bg-white" value={commercialForm.depositRefundNote} onChange={(e) => setCommercialForm({ ...commercialForm, depositRefundNote: e.target.value })} />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Partner Fee (Non-Refundable ₹)</label>
                    <input type="number" className="w-full px-2.5 py-2 rounded-xl border border-slate-300" value={commercialForm.partnerFeeAmount} onChange={(e) => setCommercialForm({ ...commercialForm, partnerFeeAmount: Number(e.target.value) })} />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Partner Fee Status</label>
                    <select className="w-full px-2.5 py-2 rounded-xl border border-slate-300" value={commercialForm.partnerFeeStatus} onChange={(e) => setCommercialForm({ ...commercialForm, partnerFeeStatus: e.target.value })}>
                      <option value="pending">Pending</option>
                      <option value="received">Received (Non-Refundable)</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-amber-800 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                  <input type="checkbox" checked={commercialForm.partnerFeeIncludeInRevenue} onChange={(e) => setCommercialForm({ ...commercialForm, partnerFeeIncludeInRevenue: e.target.checked })} />
                  Include Non-Refundable Partner Fee in Finance Revenue (Yes / No)
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setCommercialModal(null)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                  <button type="submit" disabled={acting} className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold">
                    {acting ? 'Saving...' : 'Save Commercials'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </PermissionGuard>
    </AdminLayout>
  );
}
