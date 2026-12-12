'use client';

import { useState, useEffect, useCallback } from 'react';
import CvpLayout from '@/components/cvp/CvpLayout';
import { useAuthStore } from '@/lib/store';
import { Users, Plus, X, ShieldCheck } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function CvpTeamPage() {
  const { token, user } = useAuthStore();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', success: '' });
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', cvpTeamRole: 'venue_executive' });

  const loadTeam = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/cvp/team`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) setMembers(data.members || []);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadTeam(); }, [loadTeam]);

  const handleAddMember = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback({ error: '', success: '' });
    try {
      const res = await fetch(`${API}/cvp/team`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        setShowAdd(false);
        setForm({ name: '', email: '', phone: '', password: '', cvpTeamRole: 'venue_executive' });
        loadTeam();
      } else {
        setFeedback({ error: data.message || 'Failed to add member', success: '' });
      }
    } catch {
      setFeedback({ error: 'Network error adding member', success: '' });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (m) => {
    try {
      const res = await fetch(`${API}/cvp/team/${m._id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isActive: !m.isActive })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: data.message, error: '' });
        loadTeam();
      }
    } catch {}
  };

  const isPrincipal = user?.role === 'city_partner';

  return (
    <CvpLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-slate-900 flex items-center gap-2"><Users className="w-5 h-5 text-sky-600" /> My Field Team &amp; Executives</h2>
            <p className="text-xs text-slate-500">Track every Venue Executive, Vendor Executive &amp; City Ambassador working under your city territory.</p>
          </div>
          {isPrincipal && (
            <button onClick={() => setShowAdd(true)} className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm">
              <Plus className="w-4 h-4" /> Add Team Member
            </button>
          )}
        </div>

        {feedback.error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{feedback.error}</div>}
        {feedback.success && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">{feedback.success}</div>}

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Team Role</th>
                  <th className="px-4 py-3">Venues (Verified / Total)</th>
                  <th className="px-4 py-3">Vendors (Verified / Total)</th>
                  <th className="px-4 py-3">Revenue Share Generated</th>
                  <th className="px-4 py-3">Status</th>
                  {isPrincipal && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={7} className="text-center py-10 text-slate-400">Loading team...</td></tr>
                ) : members.length === 0 ? (
                  <tr><td colSpan={7} className="text-center py-10 text-slate-400">No team executives added yet.</td></tr>
                ) : members.map((m) => (
                  <tr key={m._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-bold text-slate-900">{m.name}<p className="text-[11px] font-normal text-slate-500">{m.email} • {m.phone}</p></td>
                    <td className="px-4 py-3 uppercase font-bold text-[10px]"><span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700">{(m.cvpTeamRole || m.role).replace('_', ' ')}</span></td>
                    <td className="px-4 py-3 font-bold text-slate-800">{m.venuesVerified} / {m.venuesAdded}</td>
                    <td className="px-4 py-3 font-bold text-slate-800">{m.vendorsVerified} / {m.vendorsAdded}</td>
                    <td className="px-4 py-3 font-black text-emerald-700">₹{(m.revenueGeneratedForCvp || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${m.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{m.isActive ? 'Active' : 'Inactive'}</span></td>
                    {isPrincipal && (
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => toggleStatus(m)} className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px]">
                          {m.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {showAdd && (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleAddMember} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-black text-slate-900">Add City Team Executive</h3>
                <button type="button" onClick={() => setShowAdd(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-3 text-xs">
                <input required placeholder="Full Name *" className="w-full px-3 py-2 border rounded-xl" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <input required type="email" placeholder="Login Email *" className="w-full px-3 py-2 border rounded-xl" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                <input required placeholder="Mobile Number *" className="w-full px-3 py-2 border rounded-xl" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                <input required type="password" placeholder="Initial Password *" className="w-full px-3 py-2 border rounded-xl" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                <select className="w-full px-3 py-2 border rounded-xl font-bold" value={form.cvpTeamRole} onChange={(e) => setForm({ ...form, cvpTeamRole: e.target.value })}>
                  <option value="venue_executive">Venue Acquisition Executive</option>
                  <option value="vendor_executive">Vendor Acquisition Executive</option>
                  <option value="coordinator">Team Coordinator / Operations</option>
                  <option value="ambassador">City Venue Ambassador</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold">
                  {submitting ? 'Creating...' : 'Create Team Account'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </CvpLayout>
  );
}
