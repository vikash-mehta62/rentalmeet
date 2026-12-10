'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import OwnerLayout from '@/components/owner/OwnerLayout';
import { Shield, Plus, Edit2, Trash2, Eye, EyeOff, X, Download, Search, Users, CheckCircle2, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { downloadCsv } from '@/lib/csvExport';

const INITIAL_PERMISSIONS = {
  dashboard: false,
  venues: false,
  addVenue: false,
  mediaProfile: false,
  subscription: false,
  bookings: false,
  offlineBookings: false,
  customers: false,
  notifications: false,
  enquiries: false,
  payments: false,
  quotations: false,
  coupons: false,
  profile: false,
};

const PERMISSION_GROUPS = [
  {
    section: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'profile', label: 'Profile' },
    ],
  },
  {
    section: 'Venues & Bookings',
    items: [
      { key: 'venues', label: 'My Venues' },
      { key: 'addVenue', label: '+ Add New Venue' },
      { key: 'mediaProfile', label: 'Media Profile' },
      { key: 'subscription', label: 'Subscription Plans' },
      { key: 'bookings', label: 'Online Bookings' },
      { key: 'offlineBookings', label: 'Offline Bookings' },
    ],
  },
  {
    section: 'Customers, Finance & Marketing',
    items: [
      { key: 'customers', label: 'Customers' },
      { key: 'enquiries', label: 'Enquiries' },
      { key: 'payments', label: 'Payments & Wallet' },
      { key: 'quotations', label: 'Quotations' },
      { key: 'coupons', label: 'Coupons' },
      { key: 'notifications', label: 'Push Notifications' },
    ],
  },
];

const ALL_PERM_KEYS = Object.keys(INITIAL_PERMISSIONS);

export default function OwnerStaffPage() {
  const { token, user } = useAuthStore();
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    staffDesignation: '',
    email: '',
    phone: '',
    password: '',
    permissions: { ...INITIAL_PERMISSIONS },
  });

  useEffect(() => {
    if (token && user?.role === 'owner') {
      fetchStaff();
    } else if (token) {
      setLoading(false);
    }
  }, [token, user]);

  const fetchStaff = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/staff`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        setStaffList(data.data || []);
      } else {
        toast.error(data.message || 'Failed to load staff');
      }
    } catch {
      toast.error('Failed to load staff members');
    } finally {
      setLoading(false);
    }
  };

  const openAddModal = () => {
    setEditingStaff(null);
    setShowPassword(false);
    setFormData({
      name: '',
      staffDesignation: '',
      email: '',
      phone: '',
      password: '',
      permissions: { ...INITIAL_PERMISSIONS },
    });
    setShowModal(true);
  };

  const openEditModal = (staff) => {
    setEditingStaff(staff);
    setShowPassword(false);
    const mergedPerms = { ...INITIAL_PERMISSIONS };
    ALL_PERM_KEYS.forEach((k) => {
      mergedPerms[k] = Boolean(staff.permissions?.[k]);
    });
    setFormData({
      name: staff.name || '',
      staffDesignation: staff.staffDesignation || '',
      email: staff.email || '',
      phone: staff.phone || '',
      password: '',
      permissions: mergedPerms,
    });
    setShowModal(true);
  };

  const handlePermissionToggle = (key) => {
    setFormData((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [key]: !prev.permissions[key],
      },
    }));
  };

  const setAllPermissions = (val) => {
    const next = {};
    ALL_PERM_KEYS.forEach((k) => {
      next[k] = val;
    });
    setFormData((prev) => ({ ...prev, permissions: next }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim() || !formData.phone.trim()) {
      return toast.error('Name, Email, and Phone are required');
    }
    if (!editingStaff && (!formData.password || formData.password.length < 6)) {
      return toast.error('Password must be at least 6 characters');
    }
    if (editingStaff && formData.password && formData.password.length < 6) {
      return toast.error('New password must be at least 6 characters');
    }

    setSaving(true);
    try {
      const url = editingStaff
        ? `${process.env.NEXT_PUBLIC_API_URL}/owner/staff/${editingStaff._id}`
        : `${process.env.NEXT_PUBLIC_API_URL}/owner/staff`;
      const payload = {
        name: formData.name.trim(),
        staffDesignation: formData.staffDesignation.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        permissions: formData.permissions,
        ...(formData.password ? { password: formData.password } : {}),
      };
      const res = await fetch(url, {
        method: editingStaff ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || (editingStaff ? 'Staff updated' : 'Staff created'));
        setShowModal(false);
        fetchStaff();
      } else {
        toast.error(data.message || 'Operation failed');
      }
    } catch {
      toast.error('Error saving staff member');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (staff) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/staff/${staff._id}/toggle-status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message);
        setStaffList((prev) => prev.map((s) => (s._id === staff._id ? data.data : s)));
      } else {
        toast.error(data.message || 'Failed to update status');
      }
    } catch {
      toast.error('Error updating status');
    }
  };

  const handleDelete = async (staff) => {
    if (!confirm(`Delete staff account for ${staff.name}? They will immediately lose portal access.`)) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/owner/staff/${staff._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Staff removed');
        setStaffList((prev) => prev.filter((s) => s._id !== staff._id));
      } else {
        toast.error(data.message || 'Failed to remove staff');
      }
    } catch {
      toast.error('Error removing staff');
    }
  };

  const filteredStaff = staffList.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (s.name || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q) ||
      (s.phone || '').toLowerCase().includes(q) ||
      (s.staffDesignation || '').toLowerCase().includes(q) ||
      (s.userId || '').toLowerCase().includes(q)
    );
  });

  const activeCount = staffList.filter((s) => s.isActive !== false).length;
  const inactiveCount = staffList.length - activeCount;

  if (user && user.role !== 'owner') {
    return (
      <OwnerLayout title="Staff & Access Rights" subtitle="Owner access required">
        <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-sm text-gray-600">
          Only the primary Venue Owner account can manage staff members and page rights.
        </div>
      </OwnerLayout>
    );
  }

  return (
    <OwnerLayout title="Staff & Access Rights" subtitle="Create staff logins and assign page-level access permissions (like Sub-Admin)">
      <div className="space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase">Total Staff</p>
              <p className="text-2xl font-black text-gray-900 mt-1">{staffList.length}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase">Active Staff</p>
              <p className="text-2xl font-black text-emerald-600 mt-1">{activeCount}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase">Inactive Staff</p>
              <p className="text-2xl font-black text-rose-600 mt-1">{inactiveCount}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <XCircle className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search staff by name, designation, email, phone..."
              className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-primary-500 outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={filteredStaff.length === 0}
              onClick={() =>
                downloadCsv(
                  'owner-staff',
                  ['Staff ID', 'Name', 'Designation', 'Email', 'Phone', 'Status', 'Granted Pages'],
                  filteredStaff.map((s) => [
                    s.userId || s._id,
                    s.name,
                    s.staffDesignation || 'Staff',
                    s.email,
                    s.phone,
                    s.isActive !== false ? 'Active' : 'Inactive',
                    ALL_PERM_KEYS.filter((k) => s.permissions?.[k]).join(', ') || 'None',
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-gray-300 bg-white hover:bg-gray-50 rounded-xl text-xs font-bold text-gray-700 disabled:opacity-50"
            >
              <Download className="w-4 h-4" /> Export CSV
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold shadow-sm"
            >
              <Plus className="w-4 h-4" /> Add Staff
            </button>
          </div>
        </div>

        {/* Staff Table */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 uppercase font-bold">
                <tr>
                  <th className="px-4 py-3">Staff Member</th>
                  <th className="px-4 py-3">Contact (Login ID)</th>
                  <th className="px-4 py-3">Page Access Rights</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-gray-400">Loading staff accounts...</td>
                  </tr>
                ) : filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-gray-500">
                      No staff members added yet. Click <strong>+ Add Staff</strong> to create staff logins with custom page rights.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((s) => {
                    const granted = ALL_PERM_KEYS.filter((k) => s.permissions?.[k]);
                    return (
                      <tr key={s._id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 font-black flex items-center justify-center text-xs shrink-0">
                              {(s.name || 'S').charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-bold text-gray-900">{s.name}</p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                {s.staffDesignation && (
                                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold text-[10px] border border-blue-200">
                                    {s.staffDesignation}
                                  </span>
                                )}
                                {s.userId && (
                                  <span className="font-mono text-[10px] text-gray-400">{s.userId}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-gray-800">{s.email}</p>
                          <p className="text-gray-500">{s.phone}</p>
                        </td>
                        <td className="px-4 py-3 max-w-md">
                          {granted.length === 0 ? (
                            <span className="text-gray-400 italic">No pages granted</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {granted.map((perm) => (
                                <span
                                  key={perm}
                                  className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold"
                                >
                                  {PERMISSION_GROUPS.flatMap((g) => g.items).find((it) => it.key === perm)?.label || perm}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(s)}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                              s.isActive !== false
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-gray-100 text-gray-600 border-gray-300 hover:bg-gray-200'
                            }`}
                          >
                            {s.isActive !== false ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(s)}
                              className="p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100"
                              title="Edit Staff & Rights"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(s)}
                              className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                              title="Delete Staff"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add / Edit Staff Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-gray-200 overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">
                    {editingStaff ? 'Edit Staff Member & Access Rights' : 'Add New Staff Member'}
                  </h3>
                  <p className="text-xs text-gray-500">
                    Staff can sign in on the Owner tab and access only the pages you enable below.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
              <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Rahul Verma"
                    className="w-full px-3.5 py-2 border border-gray-300 rounded-xl outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Designation / Role Label</label>
                  <input
                    type="text"
                    value={formData.staffDesignation}
                    onChange={(e) => setFormData((p) => ({ ...p, staffDesignation: e.target.value }))}
                    placeholder="e.g. Venue Manager, Front Desk, Accountant"
                    className="w-full px-3.5 py-2 border border-gray-300 rounded-xl outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                    placeholder="staff@venue.com"
                    className="w-full px-3.5 py-2 border border-gray-300 rounded-xl outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Phone Number *</label>
                  <input
                    type="text"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="10-digit mobile"
                    className="w-full px-3.5 py-2 border border-gray-300 rounded-xl outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-gray-700 mb-1">
                    {editingStaff ? 'Reset Password (Optional — leave blank to keep existing)' : 'Login Password *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={!editingStaff}
                      minLength={6}
                      value={formData.password}
                      onChange={(e) => setFormData((p) => ({ ...p, password: e.target.value }))}
                      placeholder={editingStaff ? 'Enter new password to change...' : 'Min 6 characters'}
                      className="w-full px-3.5 py-2 pr-10 border border-gray-300 rounded-xl outline-none focus:ring-2 focus:ring-primary-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Granular Page Access Rights */}
              <div className="border-t pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-black text-gray-900">Page Access Rights</h4>
                    <p className="text-[11px] text-gray-500">Select the Owner Portal pages this staff member can view &amp; manage.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAllPermissions(true)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold hover:bg-emerald-100"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllPermissions(false)}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-700 border border-gray-200 font-bold hover:bg-gray-200"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {PERMISSION_GROUPS.map((group) => (
                    <div key={group.section} className="p-3.5 bg-gray-50 rounded-2xl border border-gray-200">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500 mb-2.5">
                        {group.section}
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {group.items.map((item) => {
                          const checked = Boolean(formData.permissions[item.key]);
                          return (
                            <label
                              key={item.key}
                              className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-amber-50 border-amber-300 text-amber-900 font-bold'
                                  : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50 font-medium'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handlePermissionToggle(item.key)}
                                className="rounded text-primary-600 focus:ring-primary-500"
                              />
                              <span className="truncate">{item.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              </div>

              <div className="flex justify-end gap-2 px-6 py-4 border-t border-gray-200 bg-gray-50 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-gray-300 font-bold text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-bold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingStaff ? 'Save Changes' : 'Create Staff Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </OwnerLayout>
  );
}
