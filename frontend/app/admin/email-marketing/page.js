'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import {
  Mail, Send, Upload, Download, UserPlus, Users, Trash2, Search,
  CheckCircle2, Clock, Sparkles, FileSpreadsheet, Plus, RefreshCw, Paperclip, X
} from 'lucide-react';
import toast from 'react-hot-toast';
import { downloadCsv } from '@/lib/csvExport';

const API = process.env.NEXT_PUBLIC_API_URL;

const ROLE_OPTIONS = [
  { key: 'customer', label: 'Customers', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { key: 'owner', label: 'Venue Owners', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { key: 'vendor', label: 'Vendors', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  { key: 'ambassador', label: 'Ambassadors', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { key: 'employee', label: 'Employees', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { key: 'subadmin', label: 'Sub-Admins', color: 'bg-slate-100 text-slate-700 border-slate-300' },
];

export default function AdminEmailMarketingPage() {
  const { token } = useAuthStore();
  const [activeTab, setActiveTab] = useState('compose'); // 'compose' | 'contacts' | 'campaigns'
  const [summary, setSummary] = useState({ roles: {}, external: { total: 0, subscribed: 0 } });
  const [contacts, setContacts] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [roleUsers, setRoleUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Campaign Compose State
  const [selectedRoles, setSelectedRoles] = useState(['customer']);
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [useSpecificUsers, setUseSpecificUsers] = useState(false);
  const [includeAllExternal, setIncludeAllExternal] = useState(false);
  const [selectedExternalIds, setSelectedExternalIds] = useState([]);
  const [oneOffEmailsText, setOneOffEmailsText] = useState('');
  const [subject, setSubject] = useState('');
  const [htmlBody, setHtmlBody] = useState('<p>Hi <strong>{{name}}</strong>,</p>\n<p>We have exciting updates and exclusive offers waiting for you on RentalMeet!</p>\n<p>Best regards,<br/>Team RentalMeet</p>');
  const [attachments, setAttachments] = useState([]);
  const [sending, setSending] = useState(false);

  // External Contact Add / CSV Import State
  const [contactSearch, setContactSearch] = useState('');
  const [manualForm, setManualForm] = useState({ name: '', email: '', phone: '', roleLabel: 'customer', city: '', tag: 'manual' });
  const [addingManual, setAddingManual] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);

  const loadAll = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [sumRes, conRes, campRes] = await Promise.all([
        fetch(`${API}/admin/email-marketing/audience-summary`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
        fetch(`${API}/admin/email-marketing/contacts`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
        fetch(`${API}/admin/email-marketing/campaigns`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
      ]);
      if (sumRes.success) setSummary(sumRes);
      if (conRes.success) setContacts(conRes.contacts || []);
      if (campRes.success) setCampaigns(campRes.campaigns || []);
    } catch {
      toast.error('Failed to load email marketing data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadAll();
  }, [token]);

  useEffect(() => {
    if (!token || selectedRoles.length === 0) {
      setRoleUsers([]);
      return;
    }
    fetch(`${API}/admin/email-marketing/users?roles=${encodeURIComponent(selectedRoles.join(','))}&limit=300`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) setRoleUsers(d.users || []);
      })
      .catch(() => {});
  }, [token, selectedRoles]);

  const toggleRole = (roleKey) => {
    setSelectedRoles((prev) =>
      prev.includes(roleKey) ? prev.filter((r) => r !== roleKey) : [...prev, roleKey]
    );
    setSelectedUserIds([]);
  };

  const handleDownloadSampleCsv = async () => {
    try {
      const res = await fetch(`${API}/admin/email-marketing/sample-csv`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const csv = await res.text();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'rentalmeet-email-contacts-sample.csv';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Sample CSV downloaded');
    } catch {
      toast.error('Failed to download sample CSV');
    }
  };

  const handleCsvFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingCsv(true);
    try {
      const text = await file.text();
      const res = await fetch(`${API}/admin/email-marketing/contacts/import-csv`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ csvText: text })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || `Imported ${data.insertedCount} contacts`);
        loadAll();
      } else {
        toast.error(data.message || 'CSV import failed');
      }
    } catch {
      toast.error('Failed to read or import CSV');
    } finally {
      setImportingCsv(false);
      e.target.value = '';
    }
  };

  const handleAddManualContact = async (e) => {
    e.preventDefault();
    if (!manualForm.email.trim()) return toast.error('Email is required');
    setAddingManual(true);
    try {
      const res = await fetch(`${API}/admin/email-marketing/contacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(manualForm)
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Contact added');
        setManualForm({ name: '', email: '', phone: '', roleLabel: 'customer', city: '', tag: 'manual' });
        loadAll();
      } else {
        toast.error(data.message || 'Failed to add contact');
      }
    } catch {
      toast.error('Error adding contact');
    } finally {
      setAddingManual(false);
    }
  };

  const handleDeleteContact = async (id) => {
    if (!confirm('Delete this contact from email list?')) return;
    try {
      const res = await fetch(`${API}/admin/email-marketing/contacts/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Contact removed');
        loadAll();
      }
    } catch {
      toast.error('Failed to delete');
    }
  };

  const handleSendCampaign = async (e) => {
    e.preventDefault();
    if (!subject.trim() || !htmlBody.trim()) {
      return toast.error('Subject and email body are required');
    }
    const manualEmails = oneOffEmailsText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (
      selectedRoles.length === 0 &&
      selectedUserIds.length === 0 &&
      !includeAllExternal &&
      selectedExternalIds.length === 0 &&
      manualEmails.length === 0
    ) {
      return toast.error('Select at least one role, external contact, or manual email');
    }

    setSending(true);
    try {
      const formData = new FormData();
      formData.append('subject', subject.trim());
      formData.append('htmlBody', htmlBody);
      formData.append('roles', JSON.stringify(useSpecificUsers ? [] : selectedRoles));
      formData.append('selectedUserIds', JSON.stringify(useSpecificUsers ? selectedUserIds : []));
      formData.append('includeAllExternal', includeAllExternal ? 'true' : 'false');
      formData.append('selectedExternalIds', JSON.stringify(includeAllExternal ? [] : selectedExternalIds));
      formData.append('manualEmails', JSON.stringify(manualEmails));
      attachments.forEach((file) => {
        formData.append('attachments', file);
      });

      const res = await fetch(`${API}/admin/email-marketing/send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Campaign sent!');
        setSubject('');
        setOneOffEmailsText('');
        setAttachments([]);
        loadAll();
        setActiveTab('campaigns');
      } else {
        toast.error(data.message || 'Failed to send campaign');
      }
    } catch {
      toast.error('Error sending campaign');
    } finally {
      setSending(false);
    }
  };

  const filteredContacts = contacts.filter((c) => {
    if (!contactSearch.trim()) return true;
    const q = contactSearch.toLowerCase();
    return `${c.name || ''} ${c.email || ''} ${c.city || ''} ${c.tag || ''} ${c.roleLabel || ''}`.toLowerCase().includes(q);
  });

  const existingAudienceCount = useSpecificUsers
    ? selectedUserIds.length
    : selectedRoles.reduce((sum, r) => sum + (summary.roles?.[r]?.active || 0), 0);
  const externalAudienceCount = includeAllExternal
    ? (summary.external?.subscribed || 0)
    : selectedExternalIds.length;
  const adhocCount = oneOffEmailsText.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean).length;

  return (
    <AdminLayout title="Email Marketing" subtitle="Target existing users by role, upload CSV lists, or add external contacts manually">
      <PermissionGuard permission="emailMarketing">
        <div className="space-y-6">

          {/* Summary Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-gray-200 p-4">
              <p className="text-xs font-bold text-gray-500 uppercase">Registered Users</p>
              <p className="text-2xl font-black text-gray-900 mt-1">
                {Object.values(summary.roles || {}).reduce((s, x) => s + (x.active || 0), 0)}
              </p>
              <p className="text-[11px] text-gray-400 mt-0.5">Across all active platform roles</p>
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 p-4">
              <p className="text-xs font-bold text-gray-500 uppercase">External CSV / Manual Contacts</p>
              <p className="text-2xl font-black text-primary-600 mt-1">{summary.external?.total || 0}</p>
              <p className="text-[11px] text-gray-400 mt-0.5">Saved non-registered leads</p>
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 p-4">
              <p className="text-xs font-bold text-gray-500 uppercase">Campaigns Sent</p>
              <p className="text-2xl font-black text-emerald-600 mt-1">{campaigns.length}</p>
              <p className="text-[11px] text-gray-400 mt-0.5">Logged email broadcasts</p>
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 p-4">
              <p className="text-xs font-bold text-gray-500 uppercase">Total Emails Delivered</p>
              <p className="text-2xl font-black text-indigo-600 mt-1">
                {campaigns.reduce((s, c) => s + (c.sentCount || 0), 0)}
              </p>
              <p className="text-[11px] text-gray-400 mt-0.5">Verified sends via SMTP</p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5 bg-gray-100 p-1 rounded-xl">
              {[
                { id: 'compose', label: 'Compose & Send Campaign' },
                { id: 'contacts', label: `External Contacts & CSV (${contacts.length})` },
                { id: 'campaigns', label: `Campaign History (${campaigns.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                    activeTab === t.id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button onClick={loadAll} className="px-3 py-2 border border-gray-200 bg-white rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50 flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>

          {/* TAB 1: COMPOSE & SEND */}
          {activeTab === 'compose' && (
            <form onSubmit={handleSendCampaign} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-200 p-6 space-y-5">
                <div>
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2 mb-3">
                    <Users className="w-4 h-4 text-primary-600" />
                    1. Select Existing Users (Role-Wise)
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {ROLE_OPTIONS.map((r) => {
                      const active = selectedRoles.includes(r.key);
                      const count = summary.roles?.[r.key]?.active || 0;
                      return (
                        <button
                          key={r.key}
                          type="button"
                          onClick={() => toggleRole(r.key)}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            active
                              ? 'border-primary-500 bg-primary-50 ring-2 ring-primary-500/20'
                              : 'border-gray-200 hover:bg-gray-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-gray-900">{r.label}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${r.color}`}>
                              {count}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {roleUsers.length > 0 && (
                    <div className="mt-3 p-3 bg-gray-50 rounded-xl border border-gray-200 space-y-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useSpecificUsers}
                          onChange={(e) => {
                            setUseSpecificUsers(e.target.checked);
                            if (!e.target.checked) setSelectedUserIds([]);
                          }}
                          className="rounded text-primary-600"
                        />
                        Pick specific users manually instead of all {roleUsers.length} active users in selected role(s)
                      </label>
                      {useSpecificUsers && (
                        <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                          {roleUsers.map((u) => (
                            <label key={u._id} className="flex items-center gap-2 text-xs bg-white px-2.5 py-1.5 rounded-lg border border-gray-100 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedUserIds.includes(u._id)}
                                onChange={(e) => {
                                  setSelectedUserIds((prev) =>
                                    e.target.checked ? [...prev, u._id] : prev.filter((id) => id !== u._id)
                                  );
                                }}
                              />
                              <span className="truncate font-medium">{u.name}</span>
                              <span className="text-[10px] text-gray-400 truncate">({u.email})</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* External / Non-registered audience */}
                <div className="border-t pt-4">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      2. Include Non-Registered Contacts (CSV / Manual List)
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('contacts')}
                      className="text-xs font-bold text-primary-600 hover:underline"
                    >
                      + Upload CSV / Add Manually
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeAllExternal}
                      onChange={(e) => setIncludeAllExternal(e.target.checked)}
                    />
                    Include all saved external / CSV contacts ({summary.external?.subscribed || 0} subscribed contacts)
                  </label>
                </div>

                {/* One-off manual emails */}
                <div className="border-t pt-4">
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    3. Or Type Extra Recipient Emails Directly (Optional, comma or new-line separated)
                  </label>
                  <textarea
                    rows={2}
                    value={oneOffEmailsText}
                    onChange={(e) => setOneOffEmailsText(e.target.value)}
                    placeholder="ceo@company.com, partner@hotel.in"
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-primary-500 outline-none"
                  />
                </div>

                {/* Subject & Body */}
                <div className="border-t pt-4 space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Email Subject *</label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="e.g. Special Venue Partner Offer — RentalMeet"
                      className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-primary-500 outline-none"
                      required
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-gray-700">
                        Email Content (HTML Supported • Use <code className="bg-gray-100 px-1 rounded">{'{{name}}'}</code> for personalization) *
                      </label>
                    </div>
                    <textarea
                      rows={8}
                      value={htmlBody}
                      onChange={(e) => setHtmlBody(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-xs font-mono focus:ring-2 focus:ring-primary-500 outline-none"
                      required
                    />
                  </div>

                  {/* File Attachments (Optional) */}
                  <div className="p-3.5 bg-slate-50 border border-dashed border-slate-300 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                        <Paperclip className="w-3.5 h-3.5 text-primary-600" />
                        Attachments (Optional • PDF, Images, Docs • Max 5 files, 10MB each)
                      </label>
                      <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-gray-100 border border-gray-300 rounded-lg text-xs font-bold text-gray-700 shadow-xs">
                        <Upload className="w-3.5 h-3.5 text-primary-600" />
                        Add Attachment
                        <input
                          type="file"
                          multiple
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
                          className="hidden"
                          onChange={(e) => {
                            const picked = Array.from(e.target.files || []);
                            if (picked.length === 0) return;
                            setAttachments((prev) => {
                              const combined = [...prev, ...picked].slice(0, 5);
                              if (prev.length + picked.length > 5) {
                                toast.error('Maximum 5 attachments allowed per email campaign');
                              }
                              return combined;
                            });
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {attachments.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {attachments.map((file, idx) => (
                          <span
                            key={`${file.name}-${idx}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-xs font-semibold text-gray-800 shadow-xs"
                          >
                            <Paperclip className="w-3 h-3 text-primary-600" />
                            <span className="max-w-[200px] truncate">{file.name}</span>
                            <span className="text-[10px] text-gray-400">
                              ({(file.size / 1024).toFixed(0)} KB)
                            </span>
                            <button
                              type="button"
                              onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-red-500 hover:text-red-700 p-0.5"
                              title="Remove attachment"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-gray-400">
                        Attach brochures, rate cards, offers, or PDF flyers to send directly with this email campaign.
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={sending}
                  className="w-full py-3 bg-gradient-to-r from-primary-600 to-amber-500 hover:brightness-105 text-white rounded-xl font-bold text-sm shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  {sending ? 'Sending Campaign...' : 'Send Email Campaign Now'}
                </button>
              </div>

              {/* Right Sidebar: Summary & Preview */}
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">Campaign Reach Preview</h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1.5 border-b border-gray-100">
                      <span className="text-gray-600">Existing Users ({selectedRoles.length} roles):</span>
                      <span className="font-bold text-gray-900">{existingAudienceCount}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-gray-100">
                      <span className="text-gray-600">External CSV/Manual List:</span>
                      <span className="font-bold text-emerald-700">{externalAudienceCount}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-gray-100">
                      <span className="text-gray-600">One-off Manual Emails:</span>
                      <span className="font-bold text-indigo-700">{adhocCount}</span>
                    </div>
                    <div className="flex justify-between pt-1 text-sm font-black text-primary-700">
                      <span>Est. Recipients:</span>
                      <span>{existingAudienceCount + externalAudienceCount + adhocCount}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">Ready-to-Use Email Templates</h4>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">5 Finalized</span>
                  </div>
                  {[
                    {
                      label: 'Venue Owner — Trusted Partner Upgrade',
                      sub: 'Unlock the Official Trusted Badge & Priority Bookings on RentalMeet',
                      body: '<p>Dear <strong>{{name}}</strong>,</p>\n<p>Stand out to thousands of corporate and event organizers searching on <strong>RentalMeet</strong>!</p>\n<p>Upgrade to our <strong>Pro</strong> or <strong>Business Premium</strong> plan to receive:</p>\n<ul>\n  <li>Official <strong>Trusted by RentalMeet</strong> verified badge &amp; A4 Partner Certificate</li>\n  <li>Priority ranking across city &amp; category searches</li>\n  <li>Higher photo &amp; reel upload limits to showcase your venue</li>\n</ul>\n<p><a href="https://rentalmeet.com/owner/subscription" style="display:inline-block;padding:10px 18px;background:#ea580c;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">Upgrade Your Plan Now</a></p>\n<p>Warm regards,<br/>Team RentalMeet</p>'
                    },
                    {
                      label: 'Customer — Corporate & Festive Booking Offer',
                      sub: 'Book Verified Venues & Event Services with Exclusive Savings on RentalMeet',
                      body: '<p>Hi <strong>{{name}}</strong>,</p>\n<p>Planning a conference, off-site, wedding function, or celebration? Explore verified banquet halls, meeting rooms, lawns, and trusted event vendors across India.</p>\n<p><strong>Why book on RentalMeet?</strong></p>\n<ul>\n  <li>100% transparent pricing with instant GST quotation PDFs</li>\n  <li>Verified venues with real photos, capacities &amp; slot availability</li>\n  <li>Direct catering, decor, photography &amp; AV vendors in one place</li>\n</ul>\n<p><a href="https://rentalmeet.com/venues" style="display:inline-block;padding:10px 18px;background:#ea580c;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">Explore Verified Venues</a></p>\n<p>Best regards,<br/>Team RentalMeet</p>'
                    },
                    {
                      label: 'Service Partner — Onboarding Invitation',
                      sub: 'Grow Your Event Business — List Your Services Free on RentalMeet',
                      body: '<p>Hello <strong>{{name}}</strong>,</p>\n<p>Join <strong>RentalMeet</strong> as an official Event Service Partner for Catering, Photography, Decor, Sound &amp; AV, and Hospitality.</p>\n<p>Showcase your packages, receive direct booking requests, and get fast payouts right into your partner wallet.</p>\n<p><a href="https://rentalmeet.com/register" style="display:inline-block;padding:10px 18px;background:#ea580c;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">List Your Service Today</a></p>\n<p>Warm regards,<br/>Partner Onboarding Team • RentalMeet</p>'
                    },
                    {
                      label: 'Venue / Service Lead — Complete Your Listing',
                      sub: 'Your RentalMeet Listing is Almost Ready — Complete Verification Today',
                      body: '<p>Hi <strong>{{name}}</strong>,</p>\n<p>Thank you for starting your partner journey with <strong>RentalMeet</strong>! Complete your venue photos, pricing slots, and KYC documents to go live and start receiving bookings.</p>\n<p>Need help? Reply to this email or call our onboarding support team.</p>\n<p><a href="https://rentalmeet.com/login" style="display:inline-block;padding:10px 18px;background:#ea580c;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">Continue Onboarding</a></p>\n<p>Best regards,<br/>RentalMeet Support</p>'
                    },
                    {
                      label: 'Ambassador Partner — Referral & Commission',
                      sub: 'Earn Per-Venue Rewards as a RentalMeet Venue Ambassador',
                      body: '<p>Hello <strong>{{name}}</strong>,</p>\n<p>Help venues in your city go digital and earn rewards on every approved listing and booking through your <strong>RentalMeet Ambassador</strong> code.</p>\n<p><a href="https://rentalmeet.com/ambassador-program" style="display:inline-block;padding:10px 18px;background:#ea580c;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">Open Ambassador Portal</a></p>\n<p>Best regards,<br/>RentalMeet Growth Team</p>'
                    }
                  ].map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => { setSubject(tpl.sub); setHtmlBody(tpl.body); toast.success(`Loaded: ${tpl.label}`); }}
                      className="w-full text-left p-2.5 rounded-xl border border-gray-200 hover:border-primary-300 hover:bg-amber-50/40 text-xs font-semibold text-gray-700 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 inline mr-1.5 text-amber-500" />
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {/* TAB 2: EXTERNAL CONTACTS (SAMPLE CSV, UPLOAD CSV, MANUAL ONE-BY-ONE) */}
          {activeTab === 'contacts' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Manual Add One-by-One */}
                <form onSubmit={handleAddManualContact} className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-primary-600" />
                    Add Contact Manually (One-by-One)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input type="text" placeholder="Full Name" value={manualForm.name} onChange={(e) => setManualForm(p => ({ ...p, name: e.target.value }))} className="px-3 py-2 border border-gray-200 rounded-xl text-xs" />
                    <input type="email" placeholder="Email Address *" required value={manualForm.email} onChange={(e) => setManualForm(p => ({ ...p, email: e.target.value }))} className="px-3 py-2 border border-gray-200 rounded-xl text-xs" />
                    <input type="tel" placeholder="Phone (optional)" value={manualForm.phone} onChange={(e) => setManualForm(p => ({ ...p, phone: e.target.value }))} className="px-3 py-2 border border-gray-200 rounded-xl text-xs" />
                    <select value={manualForm.roleLabel} onChange={(e) => setManualForm(p => ({ ...p, roleLabel: e.target.value }))} className="px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white">
                      <option value="customer">Lead / Customer</option>
                      <option value="owner">Venue Prospect</option>
                      <option value="vendor">Vendor Prospect</option>
                      <option value="corporate">Corporate Client</option>
                      <option value="external">External Contact</option>
                    </select>
                    <input type="text" placeholder="City (optional)" value={manualForm.city} onChange={(e) => setManualForm(p => ({ ...p, city: e.target.value }))} className="px-3 py-2 border border-gray-200 rounded-xl text-xs" />
                    <input type="text" placeholder="Tag (e.g. diwali-lead)" value={manualForm.tag} onChange={(e) => setManualForm(p => ({ ...p, tag: e.target.value }))} className="px-3 py-2 border border-gray-200 rounded-xl text-xs" />
                  </div>
                  <button type="submit" disabled={addingManual} className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" /> {addingManual ? 'Adding...' : 'Add Contact'}
                  </button>
                </form>

                {/* CSV Sample Download & Bulk Upload */}
                <div className="bg-white rounded-2xl border border-gray-200 p-5 flex flex-col justify-between space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2 mb-1">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      Bulk CSV Contact Upload
                    </h3>
                    <p className="text-xs text-gray-500">
                      Download the sample CSV format, fill contacts (<code className="bg-gray-100 px-1 rounded">name,email,phone,role,city,tag</code>), and upload directly. Duplicate emails are skipped automatically.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleDownloadSampleCsv}
                      className="px-4 py-2.5 border border-gray-300 bg-gray-50 hover:bg-gray-100 text-gray-800 rounded-xl text-xs font-bold flex items-center gap-2"
                    >
                      <Download className="w-4 h-4 text-primary-600" /> Download Sample CSV
                    </button>
                    <label className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm">
                      <Upload className="w-4 h-4" />
                      {importingCsv ? 'Importing CSV...' : 'Upload CSV File'}
                      <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="hidden" disabled={importingCsv} />
                    </label>
                  </div>
                </div>
              </div>

              {/* Contacts Table */}
              <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative w-72">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={contactSearch}
                      onChange={(e) => setContactSearch(e.target.value)}
                      placeholder="Search contacts by name, email, city, tag..."
                      className="w-full pl-8 pr-3 py-1.5 border border-gray-200 rounded-xl text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={filteredContacts.length === 0}
                    onClick={() => downloadCsv(
                      'email-marketing-contacts',
                      ['Sr. No.', 'Name', 'Email', 'Phone', 'Role', 'City', 'Tag', 'Source', 'Added At'],
                      filteredContacts.map((c, i) => [i + 1, c.name, c.email, c.phone, c.roleLabel, c.city, c.tag, c.source, new Date(c.createdAt).toLocaleDateString('en-IN')])
                    )}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" /> Export Contacts CSV
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 text-gray-500 uppercase border-b">
                      <tr>
                        <th className="px-3 py-2.5 text-left">#</th>
                        <th className="px-3 py-2.5 text-left">Name</th>
                        <th className="px-3 py-2.5 text-left">Email</th>
                        <th className="px-3 py-2.5 text-left">Phone</th>
                        <th className="px-3 py-2.5 text-left">Role / Type</th>
                        <th className="px-3 py-2.5 text-left">City</th>
                        <th className="px-3 py-2.5 text-left">Tag &amp; Source</th>
                        <th className="px-3 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filteredContacts.length === 0 ? (
                        <tr><td colSpan={8} className="px-3 py-8 text-center text-gray-400">No external contacts added yet. Upload a CSV or add one manually above!</td></tr>
                      ) : filteredContacts.map((c, i) => (
                        <tr key={c._id} className="hover:bg-gray-50">
                          <td className="px-3 py-2.5 text-gray-500">{i + 1}</td>
                          <td className="px-3 py-2.5 font-semibold text-gray-900">{c.name || '—'}</td>
                          <td className="px-3 py-2.5 font-mono text-primary-700">{c.email}</td>
                          <td className="px-3 py-2.5 text-gray-600">{c.phone || '—'}</td>
                          <td className="px-3 py-2.5 capitalize">{c.roleLabel || 'external'}</td>
                          <td className="px-3 py-2.5 text-gray-600">{c.city || '—'}</td>
                          <td className="px-3 py-2.5">
                            <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-semibold text-[10px]">{c.tag || 'general'}</span>
                            <span className="ml-1 text-[10px] text-gray-400">({c.source})</span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button onClick={() => handleDeleteContact(c._id)} className="p-1 text-red-600 hover:bg-red-50 rounded">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: CAMPAIGN HISTORY */}
          {activeTab === 'campaigns' && (
            <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900">Sent Email Campaigns</h3>
                <button
                  type="button"
                  disabled={campaigns.length === 0}
                  onClick={() => downloadCsv(
                    'email-campaigns-history',
                    ['Sr. No.', 'Subject', 'Target Roles', 'External Included', 'Total Recipients', 'Sent', 'Failed', 'Sent At'],
                    campaigns.map((c, i) => [i + 1, c.subject, (c.targetRoles || []).join(', '), c.includedExternal ? 'Yes' : 'No', c.totalRecipients, c.sentCount, c.failedCount, new Date(c.createdAt).toLocaleString('en-IN')])
                  )}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 text-gray-500 uppercase border-b">
                    <tr>
                      <th className="px-3 py-2.5 text-left">#</th>
                      <th className="px-3 py-2.5 text-left">Subject</th>
                      <th className="px-3 py-2.5 text-left">Target Audience</th>
                      <th className="px-3 py-2.5 text-left">Delivered / Total</th>
                      <th className="px-3 py-2.5 text-left">Sent By</th>
                      <th className="px-3 py-2.5 text-left">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {campaigns.length === 0 ? (
                      <tr><td colSpan={6} className="px-3 py-8 text-center text-gray-400">No email campaigns sent yet.</td></tr>
                    ) : campaigns.map((c, i) => (
                      <tr key={c._id} className="hover:bg-gray-50">
                        <td className="px-3 py-2.5 text-gray-500">{i + 1}</td>
                        <td className="px-3 py-2.5 font-bold text-gray-900">
                          <div>{c.subject}</div>
                          {Array.isArray(c.attachmentNames) && c.attachmentNames.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {c.attachmentNames.map((fn, idx) => (
                                <span key={idx} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-normal text-[10px]">
                                  <Paperclip className="w-2.5 h-2.5" /> {fn}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {(c.targetRoles || []).map(r => (
                            <span key={r} className="inline-block mr-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold capitalize text-[10px]">{r}</span>
                          ))}
                          {c.includedExternal && (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[10px]">+ External List</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-bold text-emerald-700">{c.sentCount}</span> / {c.totalRecipients}
                          {c.failedCount > 0 && <span className="ml-1 text-red-600">({c.failedCount} failed)</span>}
                        </td>
                        <td className="px-3 py-2.5 text-gray-600">{c.sentBy?.name || 'Admin'}</td>
                        <td className="px-3 py-2.5 text-gray-500">{new Date(c.createdAt).toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>
      </PermissionGuard>
    </AdminLayout>
  );
}
