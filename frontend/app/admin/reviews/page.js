'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import {
  Plus, Edit2, Trash2, Save, X, Star, MessageSquare, Search, Download, Building2
} from 'lucide-react';
import toast from 'react-hot-toast';
import { downloadCsv, matchesDateRange } from '@/lib/csvExport';

export default function AdminReviews() {
  const { token } = useAuthStore();
  const [activeTab, setActiveTab] = useState('testimonials'); // 'testimonials' | 'venueReviews'
  const [loading, setLoading] = useState(false);
  const [reviews, setReviews] = useState([]);
  const [venueReviews, setVenueReviews] = useState([]);
  const [loadingVenueReviews, setLoadingVenueReviews] = useState(false);

  // Filters for Homepage Testimonials
  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Filters for Venue Customer Reviews
  const [vrSearch, setVrSearch] = useState('');
  const [vrRatingFilter, setVrRatingFilter] = useState('all');
  const [vrStatusFilter, setVrStatusFilter] = useState('all');
  const [vrVenueFilter, setVrVenueFilter] = useState('all');
  const [vrStartDate, setVrStartDate] = useState('');
  const [vrEndDate, setVrEndDate] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editingReview, setEditingReview] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    role: '',
    rating: 5,
    description: '',
    order: 0
  });
  const [profileImage, setProfileImage] = useState(null);
  const [profileImagePreview, setProfileImagePreview] = useState(null);

  useEffect(() => {
    if (token) {
      fetchReviews();
      fetchVenueReviews();
    }
  }, [token]);

  const fetchVenueReviews = async () => {
    setLoadingVenueReviews(true);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venue-reviews`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (data.success) {
        setVenueReviews(data.reviews || []);
      }
    } catch {
      toast.error('Failed to load venue reviews');
    } finally {
      setLoadingVenueReviews(false);
    }
  };

  const handleVenueReviewStatus = async (id, nextStatus) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venue-reviews/${id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Review marked ${nextStatus}`);
        fetchVenueReviews();
      } else toast.error(data.message || 'Update failed');
    } catch { toast.error('Failed to update'); }
  };

  const handleDeleteVenueReview = async (id) => {
    if (!confirm('Delete this venue review permanently?')) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/venue-reviews/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Venue review deleted');
        fetchVenueReviews();
      } else toast.error(data.message || 'Delete failed');
    } catch { toast.error('Failed to delete'); }
  };

  const fetchReviews = async () => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/reviews/admin`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (data.success) {
        setReviews(data.reviews);
      }
    } catch (error) {
      console.error('Error fetching reviews:', error);
      toast.error('Failed to load reviews');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const url = editingReview
        ? `${process.env.NEXT_PUBLIC_API_URL}/reviews/admin/${editingReview._id}`
        : `${process.env.NEXT_PUBLIC_API_URL}/reviews/admin`;
      
      // Use FormData for file upload
      const formDataToSend = new FormData();
      formDataToSend.append('name', formData.name);
      formDataToSend.append('role', formData.role);
      formDataToSend.append('rating', formData.rating);
      formDataToSend.append('description', formData.description);
      formDataToSend.append('order', formData.order);
      
      if (profileImage) {
        formDataToSend.append('profileImage', profileImage);
      }
      
      const response = await fetch(url, {
        method: editingReview ? 'PUT' : 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formDataToSend
      });

      const data = await response.json();
      if (data.success) {
        toast.success(data.message);
        fetchReviews();
        handleCloseModal();
      } else {
        toast.error(data.message);
      }
    } catch (error) {
      toast.error('Failed to save review');
    } finally {
      setLoading(false);
    }
  };

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setProfileImage(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setProfileImagePreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Are you sure you want to delete this review?')) return;

    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/reviews/admin/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const data = await response.json();
      if (data.success) {
        toast.success('Review deleted successfully');
        fetchReviews();
      } else {
        toast.error(data.message);
      }
    } catch (error) {
      toast.error('Failed to delete review');
    }
  };

  const handleEdit = (review) => {
    setEditingReview(review);
    setFormData({
      name: review.name,
      role: review.role,
      rating: review.rating,
      description: review.description,
      order: review.order || 0
    });
    setProfileImagePreview(review.profileImage || null);
    setProfileImage(null);
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingReview(null);
    setFormData({
      name: '',
      role: '',
      rating: 5,
      description: '',
      order: 0
    });
    setProfileImage(null);
    setProfileImagePreview(null);
  };

  const toggleActive = async (review) => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/reviews/admin/${review._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...review,
          isActive: !review.isActive
        })
      });

      const data = await response.json();
      if (data.success) {
        toast.success(`Review ${review.isActive ? 'deactivated' : 'activated'}`);
        fetchReviews();
      }
    } catch (error) {
      toast.error('Failed to update status');
    }
  };

  const handleSeedReviews = async () => {
    if (!confirm('This will add 5 default reviews. Continue?')) return;
    
    setLoading(true);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/reviews/admin/seed`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (data.success) {
        toast.success(data.message);
        fetchReviews();
      } else {
        toast.error(data.message);
      }
    } catch (error) {
      toast.error('Failed to seed reviews');
    } finally {
      setLoading(false);
    }
  };

  const filteredReviews = reviews.filter((r) => {
    if (ratingFilter !== 'all' && Number(r.rating) !== Number(ratingFilter)) return false;
    if (statusFilter === 'active' && !r.isActive) return false;
    if (statusFilter === 'inactive' && r.isActive) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!`${r.name || ''} ${r.role || ''} ${r.description || ''}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const vrVenueOptions = Array.from(
    new Set(venueReviews.map((r) => r.venue?.businessName).filter(Boolean))
  ).sort();

  const filteredVenueReviews = venueReviews.filter((r) => {
    if (vrRatingFilter !== 'all' && Number(r.rating) !== Number(vrRatingFilter)) return false;
    if (vrStatusFilter !== 'all' && (r.status || 'approved') !== vrStatusFilter) return false;
    if (vrVenueFilter !== 'all' && (r.venue?.businessName || '') !== vrVenueFilter) return false;
    if (vrSearch) {
      const q = vrSearch.toLowerCase();
      const hay = `${r.title || ''} ${r.comment || ''} ${r.venue?.businessName || ''} ${r.user?.name || ''} ${r.user?.email || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return matchesDateRange(r.createdAt, vrStartDate, vrEndDate);
  });

  return (
    <AdminLayout title="Reviews" subtitle="Manage homepage testimonials & customer venue reviews">
      <PermissionGuard permission="reviews">
        <div className="w-full space-y-5">
        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
          <div className="flex gap-2 bg-gray-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('testimonials')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'testimonials' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Homepage Testimonials ({reviews.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('venueReviews')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'venueReviews' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Venue Customer Reviews ({venueReviews.length})
            </button>
          </div>

          {activeTab === 'testimonials' && (
            <div className="flex gap-2">
              {reviews.length === 0 && (
                <button
                  onClick={handleSeedReviews}
                  disabled={loading}
                  className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  Seed Default Reviews
                </button>
              )}
              <button
                onClick={() => setShowModal(true)}
                className="px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Add Review
              </button>
            </div>
          )}
        </div>

        {/* TAB 1: HOMEPAGE TESTIMONIALS */}
        {activeTab === 'testimonials' && (
          <>
            <div className="bg-white p-3.5 rounded-xl border border-gray-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative min-w-[200px] flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, role, review..."
                    className="w-full pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs outline-none focus:border-primary-500"
                  />
                </div>
                <select value={ratingFilter} onChange={(e) => setRatingFilter(e.target.value)} className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold bg-white">
                  <option value="all">All Ratings</option>
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Stars</option>)}
                </select>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold bg-white">
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
                {(search || ratingFilter !== 'all' || statusFilter !== 'all') && (
                  <button type="button" onClick={() => { setSearch(''); setRatingFilter('all'); setStatusFilter('all'); }} className="px-2.5 py-1.5 text-xs font-semibold text-red-600 bg-red-50 rounded-lg">
                    Reset
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={filteredReviews.length === 0}
                onClick={() => downloadCsv(
                  'homepage-testimonials',
                  ['Sr. No.', 'Name', 'Role', 'Rating', 'Status', 'Order', 'Description'],
                  filteredReviews.map((r, i) => [i + 1, r.name || '', r.role || '', r.rating || 5, r.isActive ? 'Active' : 'Inactive', r.order || 0, r.description || ''])
                )}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>

        {/* Reviews Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredReviews.map((review) => (
            <div
              key={review._id}
              className={`bg-white rounded-xl shadow-soft border p-6 transition-all ${
                review.isActive ? 'border-gray-200' : 'border-gray-300 opacity-60'
              }`}
            >
              <div className="flex items-start gap-4 mb-4">
                {/* Profile Image */}
                {review.profileImage ? (
                  <img
                    src={review.profileImage}
                    alt={review.name}
                    className="w-16 h-16 rounded-full object-cover border-2 border-gray-200 flex-shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center flex-shrink-0">
                    <span className="text-2xl font-bold text-primary-600">
                      {review.name.charAt(0).toUpperCase()}
                    </span>
                  </div>
                )}
                
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h3 className="font-bold text-dark-800">{review.name}</h3>
                      <p className="text-xs text-gray-500">{review.role}</p>
                      <div className="flex items-center gap-1 mt-2">
                        {[...Array(5)].map((_, i) => (
                          <Star
                            key={i}
                            className={`w-4 h-4 ${
                              i < review.rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleEdit(review)}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(review._id)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              
              <p className="text-sm text-gray-600 mb-4 line-clamp-3">{review.description}</p>

              <div className="flex items-center justify-between pt-4 border-t">
                <span className={`text-xs font-semibold ${review.isActive ? 'text-green-600' : 'text-gray-500'}`}>
                  {review.isActive ? 'Active' : 'Inactive'}
                </span>
                <button
                  onClick={() => toggleActive(review)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                    review.isActive
                      ? 'bg-green-100 text-green-700 hover:bg-green-200'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {review.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>
          ))}
        </div>

        {filteredReviews.length === 0 && (
          <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
            <MessageSquare className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-600 mb-4">{reviews.length === 0 ? 'No reviews found' : 'No reviews match your filters'}</p>
            <button
              onClick={() => setShowModal(true)}
              className="px-6 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg font-semibold"
            >
              Add Review
            </button>
          </div>
        )}
          </>
        )}

        {/* TAB 2: VENUE CUSTOMER REVIEWS */}
        {activeTab === 'venueReviews' && (
          <div className="space-y-4">
            <div className="bg-white p-3.5 rounded-xl border border-gray-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative min-w-[200px] flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={vrSearch}
                    onChange={(e) => setVrSearch(e.target.value)}
                    placeholder="Search venue, customer, title, comment..."
                    className="w-full pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs outline-none focus:border-primary-500"
                  />
                </div>
                <select value={vrVenueFilter} onChange={(e) => setVrVenueFilter(e.target.value)} className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold bg-white max-w-[180px]">
                  <option value="all">All Venues</option>
                  {vrVenueOptions.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <select value={vrRatingFilter} onChange={(e) => setVrRatingFilter(e.target.value)} className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold bg-white">
                  <option value="all">All Ratings</option>
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Stars</option>)}
                </select>
                <select value={vrStatusFilter} onChange={(e) => setVrStatusFilter(e.target.value)} className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold bg-white">
                  <option value="all">All Status</option>
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                </select>
                <input type="date" value={vrStartDate} onChange={(e) => setVrStartDate(e.target.value)} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs bg-white" />
                <input type="date" value={vrEndDate} onChange={(e) => setVrEndDate(e.target.value)} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs bg-white" />
                {(vrSearch || vrVenueFilter !== 'all' || vrRatingFilter !== 'all' || vrStatusFilter !== 'all' || vrStartDate || vrEndDate) && (
                  <button type="button" onClick={() => { setVrSearch(''); setVrVenueFilter('all'); setVrRatingFilter('all'); setVrStatusFilter('all'); setVrStartDate(''); setVrEndDate(''); }} className="px-2.5 py-1.5 text-xs font-semibold text-red-600 bg-red-50 rounded-lg">
                    Reset
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={filteredVenueReviews.length === 0}
                onClick={() => downloadCsv(
                  'venue-customer-reviews',
                  ['Sr. No.', 'Venue', 'City', 'Customer', 'Email', 'Rating', 'Title', 'Comment', 'Status', 'Date'],
                  filteredVenueReviews.map((r, i) => [
                    i + 1,
                    r.venue?.businessName || '',
                    r.venue?.location?.city || '',
                    r.user?.name || '',
                    r.user?.email || '',
                    r.rating || 0,
                    r.title || '',
                    r.comment || '',
                    r.status || 'approved',
                    r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN') : '',
                  ])
                )}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500 border-b">
                  <tr>
                    <th className="px-4 py-3 text-left">#</th>
                    <th className="px-4 py-3 text-left">Venue</th>
                    <th className="px-4 py-3 text-left">Customer</th>
                    <th className="px-4 py-3 text-left">Rating &amp; Review</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loadingVenueReviews ? (
                    <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Loading venue reviews...</td></tr>
                  ) : filteredVenueReviews.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No venue reviews match your filters</td></tr>
                  ) : (
                    filteredVenueReviews.map((r, idx) => (
                      <tr key={r._id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 text-xs text-gray-500">{idx + 1}</td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-bold text-gray-900 flex items-center gap-1"><Building2 className="w-3.5 h-3.5 text-primary-500" />{r.venue?.businessName || '—'}</div>
                          <div className="text-gray-400">{r.venue?.location?.city || ''}</div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-semibold text-gray-800">{r.user?.name || 'Customer'}</div>
                          <div className="text-gray-400">{r.user?.email || ''}</div>
                        </td>
                        <td className="px-4 py-3 text-xs max-w-md">
                          <div className="flex items-center gap-1 mb-0.5">
                            {[...Array(5)].map((_, i) => (
                              <Star key={i} className={`w-3.5 h-3.5 ${i < r.rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'}`} />
                            ))}
                            <span className="font-bold text-gray-900 ml-1">{r.title}</span>
                          </div>
                          <p className="text-gray-600 line-clamp-2">{r.comment}</p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <select
                            value={r.status || 'approved'}
                            onChange={(e) => handleVenueReviewStatus(r._id, e.target.value)}
                            className={`px-2 py-1 rounded-full text-[11px] font-bold border ${
                              r.status === 'rejected' ? 'bg-red-50 text-red-700 border-red-200' :
                              r.status === 'pending' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                              'bg-green-50 text-green-700 border-green-200'
                            }`}
                          >
                            <option value="approved">Approved</option>
                            <option value="pending">Pending</option>
                            <option value="rejected">Rejected</option>
                          </select>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                          {r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN') : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button onClick={() => handleDeleteVenueReview(r._id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg" title="Delete Review">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl my-8 max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between rounded-t-2xl z-10">
              <h2 className="text-xl font-bold text-dark-800">
                {editingReview ? 'Edit Review' : 'Add Review'}
              </h2>
              <button
                onClick={handleCloseModal}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {/* Profile Image Upload */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Profile Image
                </label>
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {profileImagePreview ? (
                    <img
                      src={profileImagePreview}
                      alt="Profile preview"
                      className="w-20 h-20 rounded-full object-cover border-2 border-gray-200"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-gray-200 flex items-center justify-center">
                      <span className="text-2xl text-gray-400">👤</span>
                    </div>
                  )}
                  <div className="flex-1 w-full">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      className="w-full text-sm text-gray-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
                    />
                    <p className="text-xs text-gray-500 mt-1">Upload a profile photo (optional)</p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Name *
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Role/Position *
                </label>
                <input
                  type="text"
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  placeholder="CEO, TechSolutions"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Rating *
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setFormData({ ...formData, rating: star })}
                      className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          star <= formData.rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Review Description *
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows="4"
                  maxLength="500"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 resize-none"
                  required
                />
                <p className="text-xs text-gray-500 mt-1">{formData.description.length}/500 characters</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Display Order
                </label>
                <input
                  type="number"
                  value={formData.order}
                  onChange={(e) => setFormData({ ...formData, order: parseInt(e.target.value) })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  min="0"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-4 sticky bottom-0 bg-white border-t border-gray-200 -mx-6 px-6 py-4 rounded-b-2xl">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      {editingReview ? 'Update' : 'Create'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </PermissionGuard>
    </AdminLayout>
  );
}
