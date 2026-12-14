'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import {
  Users, UserPlus, Shield, CheckCircle2, XCircle, Edit2, Trash2,
  Eye, EyeOff, Power, KeyRound, Lock, Phone, Mail, CreditCard,
  MapPin, Calendar, IndianRupee, Upload, Download, AlertCircle, X, FileText
} from 'lucide-react';
import toast from 'react-hot-toast';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

const OWNER_PERMISSIONS = [
  { key: 'dashboard', label: 'Dashboard Overview' },
  { key: 'venues', label: 'My Venues' },
  { key: 'addVenue', label: 'Add New Venue' },
  { key: 'mediaProfile', label: 'Social Media Profile' },
  { key: 'subscription', label: 'Subscription & Plans' },
  { key: 'bookings', label: 'Online Bookings' },
  { key: 'offlineBookings', label: 'Offline Bookings' },
  { key: 'customers', label: 'Customer Database' },
  { key: 'notifications', label: 'Push Notifications' },
  { key: 'enquiries', label: 'Enquiries' },
  { key: 'payments', label: 'Payments & Settlements' },
  { key: 'quotations', label: 'Quotation Downloads' },
  { key: 'coupons', label: 'Coupons & Discounts' },
  { key: 'profile', label: 'Owner Profile' },
];

const VENDOR_PERMISSIONS = [
  { key: 'dashboard', label: 'Dashboard Overview' },
  { key: 'services', label: 'My Services' },
  { key: 'addService', label: 'Add New Service' },
  { key: 'mediaProfile', label: 'Social Media Profile' },
  { key: 'subscription', label: 'Subscription & Plans' },
  { key: 'bookings', label: 'Online Bookings' },
  { key: 'customers', label: 'Customer Database' },
  { key: 'notifications', label: 'Push Notifications' },
  { key: 'enquiries', label: 'Service Enquiries' },
  { key: 'payments', label: 'Payments' },
  { key: 'quotations', label: 'Quotation Downloads' },
  { key: 'coupons', label: 'Discount Coupons' },
  { key: 'profile', label: 'Vendor Profile' },
];

const emptyForm = (permList) => {
  const perms = {};
  permList.forEach((p) => { perms[p.key] = p.key === 'dashboard'; });
  return {
    name: '',
    email: '',
    phone: '',
    password: '',
    staffDesignation: '',
    permissions: perms,
    staffProfile: {
      fatherOrHusbandName: '',
      dob: '',
      contactNumber: '',
      emergencyContactName: '',
      emergencyContactPhone: '',
      emergencyContactRelation: '',
      address: '',
      photoUrl: '',
      aadhaarNumber: '',
      aadhaarDocUrl: '',
      salary: '',
      joiningDate: '',
    },
  };
};

function maskAadhaar(num) {
  const digits = String(num || '').replace(/\D/g, '');
  if (digits.length < 4) return digits || '—';
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

function formatDateInput(val) {
  if (!val) return '';
  try {
    return new Date(val).toISOString().split('T')[0];
  } catch {
    return '';
  }
}

export default function StaffManagementPortal({ portalRole = 'owner' }) {
  const { token } = useAuthStore();
  const isVendor = portalRole === 'vendor';
  const apiPrefix = isVendor ? '/vendor' : '/owner';
  const permList = isVendor ? VENDOR_PERMISSIONS : OWNER_PERMISSIONS;
  const subPath = isVendor ? '/vendor/subscription' : '/owner/subscription';

  const [loading, setLoading] = useState(true);
  const [staffList, setStaffList] = useState([]);
  const [hasPaidUnlock, setHasPaidUnlock] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [viewStaff, setViewStaff] = useState(null);
  const [form, setForm] = useState(() => emptyForm(permList));
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingAadhaar, setUploadingAadhaar] = useState(false);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [staffRes, subRes] = await Promise.all([
        fetch(`${API_BASE}${apiPrefix}/staff`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/subscription/my-status`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const [staffJson, subJson] = await Promise.all([staffRes.json(), subRes.json()]);
      if (staffJson?.success) setStaffList(staffJson.data || []);
      if (subJson?.success) {
        setHasPaidUnlock(Boolean(subJson.hasPaidAccountUnlock || subJson.limits?.allowMultiStaff));
      }
    } catch (err) {
      toast.error('Failed to load staff list');
    } finally {
      setLoading(false);
    }
  }, [token, apiPrefix]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingStaff(null);
    setForm(emptyForm(permList));
    setShowPassword(false);
    setShowModal(true);
  };

  const openEditModal = (staff) => {
    const base = emptyForm(permList);
    const mergedPerms = { ...base.permissions };
    permList.forEach((p) => { mergedPerms[p.key] = Boolean(staff.permissions?.[p.key]); });
    const sp = staff.staffProfile || {};
    setEditingStaff(staff);
    setForm({
      name: staff.name || '',
      email: staff.email || '',
      phone: staff.phone || '',
      password: '',
      staffDesignation: staff.staffDesignation || '',
      permissions: mergedPerms,
      staffProfile: {
        fatherOrHusbandName: sp.fatherOrHusbandName || '',
        dob: formatDateInput(sp.dob),
        contactNumber: sp.contactNumber || staff.phone || '',
        emergencyContactName: sp.emergencyContactName || '',
        emergencyContactPhone: sp.emergencyContactPhone || '',
        emergencyContactRelation: sp.emergencyContactRelation || '',
        address: sp.address || staff.address || '',
        photoUrl: sp.photoUrl || staff.profilePicture || '',
        aadhaarNumber: sp.aadhaarNumber || '',
        aadhaarDocUrl: sp.aadhaarDocUrl || '',
        salary: sp.salary !== undefined && sp.salary !== null ? String(sp.salary) : '',
        joiningDate: formatDateInput(sp.joiningDate),
      },
    });
    setShowPassword(false);
    setShowModal(true);
  };

  const handleFileUpload = async (file, targetField) => {
    if (!file) return;
    const isPhoto = targetField === 'photoUrl';
    isPhoto ? setUploadingPhoto(true) : setUploadingAadhaar(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'staff-kyc');
      const uploadUrl = isVendor ? `${API_BASE}/vendor/upload` : `${API_BASE}/upload/single`;
      const res = await fetch(uploadUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      const url = data?.url || data?.secure_url || data?.data?.url;
      if (data?.success && url) {
        setForm((prev) => ({
          ...prev,
          staffProfile: { ...prev.staffProfile, [targetField]: url },
        }));
        toast.success(isPhoto ? 'Staff photo uploaded' : 'Aadhaar document uploaded');
      } else {
        toast.error(data?.message || 'Upload failed');
      }
    } catch {
      toast.error('File upload failed');
    } finally {
      isPhoto ? setUploadingPhoto(false) : setUploadingAadhaar(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.phone.trim()) {
      toast.error('Name, email and contact number are required');
      return;
    }
    if (!editingStaff && (!form.password || form.password.length < 6)) {
      toast.error('Password (minimum 6 characters) is required');
      return;
    }
    setSaving(true);
    try {
      const url = editingStaff
        ? `${API_BASE}${apiPrefix}/staff/${editingStaff._id}`
        : `${API_BASE}${apiPrefix}/staff`;
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        staffDesignation: form.staffDesignation.trim(),
        permissions: form.permissions,
        staffProfile: {
          ...form.staffProfile,
          contactNumber: form.staffProfile.contactNumber || form.phone.trim(),
          salary: form.staffProfile.salary !== '' ? Number(form.staffProfile.salary) : null,
          dob: form.staffProfile.dob || null,
          joiningDate: form.staffProfile.joiningDate || null,
        },
        ...(form.password.trim() ? { password: form.password.trim() } : {}),
      };
      const res = await fetch(url, {
        method: editingStaff ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(data.message || 'Staff saved!');
        setShowModal(false);
        loadData();
      } else {
        toast.error(data?.message || 'Failed to save staff');
      }
    } catch {
      toast.error('Error saving staff member');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (staff) => {
    try {
      const res = await fetch(`${API_BASE}${apiPrefix}/staff/${staff._id}/toggle-status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(data.message);
        loadData();
      }
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleDelete = async (staff) => {
    if (!window.confirm(`Permanently delete staff account "${staff.name}"?`)) return;
    try {
      const res = await fetch(`${API_BASE}${apiPrefix}/staff/${staff._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success) {
        toast.success('Staff deleted');
        loadData();
      }
    } catch {
      toast.error('Failed to delete staff');
    }
  };

  const handleExportCsv = () => {
    const headers = ['Staff ID', 'Name', 'Designation', 'Father/Husband Name', 'DOB', 'Contact No', 'Emergency Contact', 'Address', 'Aadhaar', 'Monthly Salary (INR)', 'Email', 'Status'];
    const rows = staffList.map((s) => {
      const sp = s.staffProfile || {};
      return [
        s.userId || '',
        s.name || '',
        s.staffDesignation || '',
        sp.fatherOrHusbandName || '',
        formatDateInput(sp.dob),
        sp.contactNumber || s.phone || '',
        [sp.emergencyContactName, sp.emergencyContactPhone, sp.emergencyContactRelation].filter(Boolean).join(' / '),
        (sp.address || s.address || '').replace(/[\r\n,]+/g, ' '),
        maskAadhaar(sp.aadhaarNumber),
        sp.salary ?? '',
        s.email || '',
        s.isActive === false ? 'Inactive' : 'Active',
      ];
    });
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `RentalMeet-Staff-Directory-${portalRole}.csv`;
    a.click();
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-rose-600" />
            Staff Management &amp; Role-Based Access
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Add sub-admins / managers with HR details, KYC (Aadhaar, Photo, Salary, Emergency Contact) and granular module permissions.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {staffList.length > 0 && (
            <button
              onClick={handleExportCsv}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" /> Export CSV
            </button>
          )}
          <button
            onClick={openCreateModal}
            disabled={!hasPaidUnlock}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition"
          >
            <UserPlus className="w-4 h-4" /> Add Staff Member
          </button>
        </div>
      </div>

      {/* Paid Plan Lock Gate (full lock card when free plan and no staff exist yet) */}
      {!loading && !hasPaidUnlock && staffList.length === 0 ? (
        <div className="max-w-2xl mx-auto bg-white rounded-3xl p-8 border border-amber-200 shadow-sm text-center space-y-5 mt-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-rose-500 text-white flex items-center justify-center mx-auto shadow-lg">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 uppercase">
              Paid Plan Feature
            </span>
            <h2 className="text-2xl font-black text-slate-900">Unlock Multi Staff &amp; Role-Based Access</h2>
            <p className="text-sm text-slate-600">
              Upgrade any {isVendor ? 'service' : 'venue'} to a Paid Plan to add team members with granular permissions and HR/KYC profiles.
            </p>
          </div>
          <Link
            href={subPath}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm"
          >
            Upgrade {isVendor ? 'Service' : 'Venue'} Plan →
          </Link>
        </div>
      ) : (
      <>
      {!hasPaidUnlock && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-50 to-rose-50 border border-amber-300 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900">Multi Staff &amp; Role Access Locked on Free Plan</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Upgrade any {isVendor ? 'service' : 'venue'} to a Paid Plan to add team members with granular permissions and HR/KYC profiles.
              </p>
            </div>
          </div>
          <Link
            href={subPath}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shrink-0 text-center"
          >
            Upgrade Plan →
          </Link>
        </div>
      )}

      {/* Staff Directory */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading staff accounts...</div>
        ) : staffList.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">No Staff Members Added Yet</p>
            <p className="text-xs text-slate-500">Create dedicated logins for managers, accountants, or reception staff with custom page rights.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-black">Staff Member</th>
                  <th className="py-3 px-4 font-black">Contact &amp; Emergency</th>
                  <th className="py-3 px-4 font-black">KYC / Aadhaar &amp; Salary</th>
                  <th className="py-3 px-4 font-black">Assigned Rights</th>
                  <th className="py-3 px-4 font-black">Status</th>
                  <th className="py-3 px-4 font-black text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffList.map((s) => {
                  const sp = s.staffProfile || {};
                  const photo = sp.photoUrl || s.profilePicture;
                  const activePerms = permList.filter((p) => s.permissions?.[p.key]);
                  return (
                    <tr key={s._id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {photo ? (
                            <img src={photo} alt={s.name} className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0" />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 font-black flex items-center justify-center shrink-0">
                              {(s.name || 'S').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-slate-900">{s.name}</div>
                            <div className="text-[11px] text-slate-500">{s.staffDesignation || 'Staff'} • {s.userId}</div>
                            {sp.fatherOrHusbandName && (
                              <div className="text-[10px] text-slate-400">S/o, W/o: {sp.fatherOrHusbandName}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{sp.contactNumber || s.phone}</div>
                        <div className="text-[11px] text-slate-500">{s.email}</div>
                        {sp.emergencyContactPhone && (
                          <div className="text-[10px] text-amber-700 mt-0.5">
                            SOS: {sp.emergencyContactPhone} ({sp.emergencyContactName || sp.emergencyContactRelation || 'Emergency'})
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-slate-700">{maskAadhaar(sp.aadhaarNumber)}</div>
                        <div className="text-[11px] font-bold text-emerald-700">
                          {sp.salary ? `₹${Number(sp.salary).toLocaleString('en-IN')}/mo` : 'Salary not set'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">
                          <Shield className="w-3 h-3" /> {activePerms.length} / {permList.length} Modules
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          s.isActive === false ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {s.isActive === false ? 'Inactive' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                        <button onClick={() => setViewStaff(s)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600" title="View Details">
                          <Eye className="w-4 h-4" />
                        </button>
                        <button onClick={() => openEditModal(s)} className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600" title="Edit Staff">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleToggleStatus(s)} className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600" title="Toggle Active/Inactive">
                          <Power className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDelete(s)} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600" title="Delete Staff">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Staff Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black">{editingStaff ? 'Edit Staff Member' : 'Add New Staff Member'}</h2>
                <p className="text-xs text-slate-300">Complete KYC, emergency contact, salary &amp; role permissions</p>
              </div>
              <button type="button" onClick={() => setShowModal(false)} className="p-2 rounded-xl bg-white/10 hover:bg-white/20">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {/* Section 1: Basic & Login */}
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-3">1. Account &amp; Login Credentials</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Full Name *</label>
                    <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="e.g. Rajesh Verma" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Designation / Role Title</label>
                    <input value={form.staffDesignation} onChange={(e) => setForm({ ...form, staffDesignation: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="e.g. Venue Manager" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Contact No. *</label>
                    <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value, staffProfile: { ...form.staffProfile, contactNumber: e.target.value } })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="10-digit mobile" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Login Email *</label>
                    <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="staff@example.com" />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      {editingStaff ? 'New Password (optional)' : 'Password * (min 6 chars)'}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required={!editingStaff}
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 pr-9 text-sm"
                        placeholder={editingStaff ? 'Leave blank to keep existing' : 'Enter password'}
                      />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-2.5 top-2.5 text-slate-400">
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Personal, KYC & Payroll */}
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-3">2. Personal, KYC &amp; Payroll Details</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Father / Husband Name</label>
                    <input value={form.staffProfile.fatherOrHusbandName} onChange={(e) => setForm({ ...form, staffProfile: { ...form.staffProfile, fatherOrHusbandName: e.target.value } })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="Father or Husband name" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Date of Birth (DoB)</label>
                    <input type="date" value={form.staffProfile.dob} onChange={(e) => setForm({ ...form, staffProfile: { ...form.staffProfile, dob: e.target.value } })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Joining Date</label>
                    <input type="date" value={form.staffProfile.joiningDate} onChange={(e) => setForm({ ...form, staffProfile: { ...form.staffProfile, joiningDate: e.target.value } })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Emergency Contact Name</label>
                    <input value={form.staffProfile.emergencyContactName} onChange={(e) => setForm({ ...form, staffProfile: { ...form.staffProfile, emergencyContactName: e.target.value } })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="e.g. Sunita Verma" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Emergency Contact No.</label>
                    <input value={form.staffProfile.emergencyContactPhone} onChange={(e) => setForm({ ...form, staffProfile: { ...form.staffProfile, emergencyContactPhone: e.target.value } })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="10-digit emergency number" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Emergency Relation</label>
                    <input value={form.staffProfile.emergencyContactRelation} onChange={(e) => setForm({ ...form, staffProfile: { ...form.staffProfile, emergencyContactRelation: e.target.value } })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="e.g. Father / Spouse" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Aadhaar No. (12 Digits)</label>
                    <input
                      maxLength={12}
                      value={form.staffProfile.aadhaarNumber}
                      onChange={(e) => setForm({ ...form, staffProfile: { ...form.staffProfile, aadhaarNumber: e.target.value.replace(/\D/g, '').slice(0, 12) } })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                      placeholder="123456789012"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Monthly Salary (₹ INR)</label>
                    <input type="number" min="0" value={form.staffProfile.salary} onChange={(e) => setForm({ ...form, staffProfile: { ...form.staffProfile, salary: e.target.value } })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="e.g. 18000" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Staff Photo</label>
                    <div className="flex items-center gap-2">
                      {form.staffProfile.photoUrl && (
                        <img src={form.staffProfile.photoUrl} alt="Staff" className="w-9 h-9 rounded-lg object-cover border" />
                      )}
                      <label className="flex-1 cursor-pointer rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1">
                        <Upload className="w-3.5 h-3.5" /> {uploadingPhoto ? 'Uploading...' : 'Upload Photo'}
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileUpload(e.target.files?.[0], 'photoUrl')} />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Aadhaar Copy (Optional)</label>
                    <label className="cursor-pointer rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1">
                      <Upload className="w-3.5 h-3.5" /> {uploadingAadhaar ? 'Uploading...' : (form.staffProfile.aadhaarDocUrl ? 'Uploaded ✓ (Replace)' : 'Upload Aadhaar')}
                      <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => handleFileUpload(e.target.files?.[0], 'aadhaarDocUrl')} />
                    </label>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-700 block mb-1">Residential Address</label>
                    <input value={form.staffProfile.address} onChange={(e) => setForm({ ...form, staffProfile: { ...form.staffProfile, address: e.target.value } })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="House No, Street, City, State, Pincode" />
                  </div>
                </div>
              </div>

              {/* Section 3: Page Access Permissions */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">3. Role-Based Page Access Rights</h3>
                  <div className="space-x-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        const all = {};
                        permList.forEach((p) => { all[p.key] = true; });
                        setForm({ ...form, permissions: all });
                      }}
                      className="text-rose-600 font-bold hover:underline"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const min = {};
                        permList.forEach((p) => { min[p.key] = p.key === 'dashboard'; });
                        setForm({ ...form, permissions: min });
                      }}
                      className="text-slate-500 font-bold hover:underline"
                    >
                      Minimal
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                  {permList.map((perm) => (
                    <label
                      key={perm.key}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                        form.permissions[perm.key]
                          ? 'bg-rose-50 border-rose-300 text-rose-900'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(form.permissions[perm.key])}
                        onChange={(e) => setForm({
                          ...form,
                          permissions: { ...form.permissions, [perm.key]: e.target.checked },
                        })}
                        className="accent-rose-600 rounded"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black disabled:opacity-60">
                {saving ? 'Saving...' : (editingStaff ? 'Update Staff Member' : 'Create Staff Account')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Staff Detail View Modal */}
      {viewStaff && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                {(viewStaff.staffProfile?.photoUrl || viewStaff.profilePicture) && (
                  <img src={viewStaff.staffProfile?.photoUrl || viewStaff.profilePicture} alt={viewStaff.name} className="w-11 h-11 rounded-full object-cover border border-white/30" />
                )}
                <div>
                  <h3 className="font-black">{viewStaff.name}</h3>
                  <p className="text-xs text-slate-300">{viewStaff.staffDesignation || 'Staff'} • {viewStaff.userId}</p>
                </div>
              </div>
              <button onClick={() => setViewStaff(null)} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-6 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-slate-400 block">Father / Husband Name</span><strong className="text-slate-900">{viewStaff.staffProfile?.fatherOrHusbandName || '—'}</strong></div>
                <div><span className="text-slate-400 block">Date of Birth</span><strong className="text-slate-900">{formatDateInput(viewStaff.staffProfile?.dob) || '—'}</strong></div>
                <div><span className="text-slate-400 block">Contact No.</span><strong className="text-slate-900">{viewStaff.staffProfile?.contactNumber || viewStaff.phone || '—'}</strong></div>
                <div><span className="text-slate-400 block">Email</span><strong className="text-slate-900">{viewStaff.email || '—'}</strong></div>
                <div><span className="text-slate-400 block">Emergency Contact</span><strong className="text-slate-900">{viewStaff.staffProfile?.emergencyContactName || '—'} ({viewStaff.staffProfile?.emergencyContactPhone || '—'})</strong></div>
                <div><span className="text-slate-400 block">Aadhaar No.</span><strong className="font-mono text-slate-900">{maskAadhaar(viewStaff.staffProfile?.aadhaarNumber)}</strong></div>
                <div><span className="text-slate-400 block">Monthly Salary</span><strong className="text-emerald-700">{viewStaff.staffProfile?.salary ? `₹${Number(viewStaff.staffProfile.salary).toLocaleString('en-IN')}` : '—'}</strong></div>
                <div><span className="text-slate-400 block">Joining Date</span><strong className="text-slate-900">{formatDateInput(viewStaff.staffProfile?.joiningDate) || '—'}</strong></div>
              </div>
              <div>
                <span className="text-slate-400 block">Address</span>
                <strong className="text-slate-900">{viewStaff.staffProfile?.address || viewStaff.address || '—'}</strong>
              </div>
              <div>
                <span className="text-slate-400 block mb-1">Active Page Permissions</span>
                <div className="flex flex-wrap gap-1.5">
                  {permList.filter((p) => viewStaff.permissions?.[p.key]).map((p) => (
                    <span key={p.key} className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold border border-rose-200">{p.label}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}
