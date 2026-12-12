'use client';

import { useState, useEffect, useCallback } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import { useAuthStore } from '@/lib/store';
import {
  MapPin, Users, Building2, IndianRupee, CheckCircle2, Clock,
  XCircle, Eye, ShieldCheck, Search, RefreshCw, Sparkles, X
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function AdminCityPartnersPage() {
  const { token } = useAuthStore();
  const [tab, setTab] = useState('partners'); // 'partners' | 'applications'
  const [partners, setPartners] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [feedback, setFeedback] = useState({ error: '', success: '' });

  const [selectedApp, setSelectedApp] = useState(null);
  const [activateModal, setActivateModal] = useState(null);
  const [activateForm, setActivateForm] = useState({ paymentReference: '', notes: '', depositReceived: true, partnerFeeReceived: true });
  const [activatedCreds, setActivatedCreds] = useState(null);
  const [acting, setActing] = useState(false);

  const fetchAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [pRes, aRes] = await Promise.all([
        fetch(`${API}/cvp/admin/partners?search=${encodeURIComponent(search)}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API}/cvp/admin/applications?status=${statusFilter}&search=${encodeURIComponent(search)}`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      const [pData, aData] = await Promise.all([pRes.json(), aRes.json()]);
      if (pData.success) setPartners(pData.partners || []);
      if (aData.success) setApplications(aData.applications || []);
    } catch {
      setFeedback({ error: 'Failed to load City Venue Partners data', success: '' });
    } finally {
      setLoading(false);
    }
  }, [token, search, statusFilter]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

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

  return (
    <AdminLayout title="City Venue Partners (CVP)" subtitle="Manage exclusive city territories, partner applications, teams & 30%+20% revenue attribution">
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
            <div className="flex gap-2">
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
                      <th className="px-4 py-3">Earnings / Balance</th>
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
                        <td className="px-4 py-3 font-bold text-slate-700">{p.stats?.teamCount || 0} members</td>
                        <td className="px-4 py-3 font-bold text-slate-800">{p.stats?.venuesCount || 0} Venues • {p.stats?.vendorsCount || 0} Vendors</td>
                        <td className="px-4 py-3">
                          <p className="font-black text-emerald-700">₹{(p.stats?.totalEarned || 0).toLocaleString('en-IN')}</p>
                          <p className="text-[11px] text-slate-500">Avail: ₹{(p.stats?.availableBalance || 0).toLocaleString('en-IN')}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${p.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                            {p.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => togglePartnerStatus(p)}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px]"
                          >
                            {p.status === 'active' ? 'Suspend' : 'Reactivate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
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
                        <td className="px-4 py-3 font-mono font-bold text-rose-700">{a.applicationId}</td>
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
          )}

          {/* View Application Modal */}
          {selectedApp && (
            <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="text-lg font-black text-slate-900">{selectedApp.applicationId} — {selectedApp.fullName}</h3>
                    <p className="text-xs text-slate-500">{selectedApp.preferredCity}, {selectedApp.preferredState} ({selectedApp.tier})</p>
                  </div>
                  <button onClick={() => setSelectedApp(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="w-4 h-4" /></button>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <div><span className="text-slate-500">Organization:</span> <strong>{selectedApp.organizationName || 'Individual'}</strong></div>
                  <div><span className="text-slate-500">Occupation:</span> <strong>{selectedApp.currentOccupation}</strong></div>
                  <div><span className="text-slate-500">Experience:</span> <strong>{selectedApp.experienceYears}</strong></div>
                  <div><span className="text-slate-500">Investment:</span> <strong>{selectedApp.investmentTimeline} ({selectedApp.investmentSource})</strong></div>
                  <div className="col-span-2"><span className="text-slate-500">Motivation:</span> <p className="font-semibold text-slate-800 mt-0.5">{selectedApp.motivation}</p></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {['under_review', 'docs_verified', 'loi_sent', 'rejected'].map((st) => (
                    <button key={st} disabled={acting} onClick={() => handleStatusChange(selectedApp._id, st)} className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold capitalize">
                      Mark {st.replace('_', ' ')}
                    </button>
                  ))}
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
                  Refundable Franchise Deposit Received
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <input type="checkbox" checked={activateForm.partnerFeeReceived} onChange={(e) => setActivateForm({ ...activateForm, partnerFeeReceived: e.target.checked })} />
                  One-Time Partner Fee Received
                </label>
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
        </div>
      </PermissionGuard>
    </AdminLayout>
  );
}
