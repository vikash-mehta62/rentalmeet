'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import VendorLayout from '@/components/vendor/VendorLayout';
import VendorPermissionGuard from '@/components/vendor/VendorPermissionGuard';
import ReelModal from '@/components/media/ReelModal';
import { shareItem } from '@/lib/share';
import { LazyVideoThumbnail, LazyImage } from '@/components/common/LazyMedia';
import {
  Grid,
  Film,
  Camera,
  Image as ImageIcon,
  Share2,
  Edit3,
  Plus,
  Eye,
  Heart,
  MessageCircle,
  Calendar,
  MapPin,
  ExternalLink,
  X,
  Upload,
  CheckCircle2,
  AlertCircle,
  BarChart3,
  Copy,
  Check,
  BadgeCheck,
  Crown
} from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

export default function VendorMediaProfilePage() {
  const { token } = useAuthStore();
  const [services, setServices] = useState([]);
  const [selectedService, setSelectedService] = useState(null);
  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [activeTab, setActiveTab] = useState('posts'); // posts | videos | photos | analytics
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState(null);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditBioModal, setShowEditBioModal] = useState(false);
  const [activePost, setActivePost] = useState(null);
  const [copied, setCopied] = useState(false);
  const [followModalType, setFollowModalType] = useState(null); // 'followers' | 'following' | null
  const [followModalList, setFollowModalList] = useState([]);
  const [followModalLoading, setFollowModalLoading] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', success: '' });

  // Create Post Form States
  const [uploadMode, setUploadMode] = useState('file'); // 'file' | 'url'
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [modalError, setModalError] = useState('');
  const [limitUpgradePrompt, setLimitUpgradePrompt] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [submittingPost, setSubmittingPost] = useState(false);

  const [postForm, setPostForm] = useState({
    mediaType: 'photo',
    mediaUrl: '',
    title: '',
    caption: '',
    hashtags: '',
    locationTag: '',
    bookingUrl: ''
  });

  // Bio Form
  const [bioText, setBioText] = useState('');
  const [savingBio, setSavingBio] = useState(false);

  const openFollowListModal = async (type) => {
    setFollowModalType(type);
    setFollowModalLoading(true);
    setFollowModalList([]);
    try {
      const res = await fetch(`${API_BASE}/media-profile/owner/${type}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setFollowModalList(type === 'followers' ? (data.followers || []) : (data.following || []));
      }
    } catch (_) {
    } finally {
      setFollowModalLoading(false);
    }
  };

  // 1. Fetch Vendor's Services
  useEffect(() => {
    const fetchServices = async () => {
      try {
        const res = await fetch(`${API_BASE}/vendor/services`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success && data.services?.length > 0) {
          setServices(data.services);
          setSelectedService(data.services[0]);
        } else {
          setLoading(false);
        }
      } catch (err) {
        console.error('Fetch vendor services error:', err);
        setLoading(false);
      }
    };
    if (token) fetchServices();
  }, [token]);

  // 2. Fetch Profile & Posts for selected service
  const fetchProfileAndPosts = useCallback(async () => {
    if (!selectedService || !token) return;
    try {
      setLoading(true);
      const identifier = selectedService.slug || selectedService._id;
      const [resProfile, resPosts, resAnalytics] = await Promise.all([
        fetch(`${API_BASE}/media-profile/service/${identifier}`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/media-profile/service/${identifier}/posts?tab=${activeTab}`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/media-profile/vendor/analytics`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      const [dataProfile, dataPosts, dataAnalytics] = await Promise.all([
        resProfile.json(),
        resPosts.json(),
        resAnalytics.json()
      ]);

      if (dataProfile.success) {
        setProfile(dataProfile.profile);
        setBioText(dataProfile.profile.bio || '');
      }
      if (dataPosts.success) {
        setPosts(dataPosts.posts || []);
      }
      if (dataAnalytics.success) {
        setAnalytics(dataAnalytics.analytics);
      }
    } catch (err) {
      console.error('Error fetching vendor media profile:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedService, activeTab, token]);

  useEffect(() => {
    if (selectedService) fetchProfileAndPosts();
  }, [selectedService, activeTab, fetchProfileAndPosts]);

  const handleOpenCreateModal = () => {
    setModalError('');
    setLimitUpgradePrompt(false);
    setSelectedFile(null);
    setPreviewUrl('');
    setUploadSuccess(false);
    setUploadMode('file');
    const svcSlugOrId = selectedService?.slug || selectedService?._id || '';
    setPostForm({
      mediaType: 'photo',
      mediaUrl: '',
      title: '',
      caption: '',
      hashtags: '',
      locationTag: [selectedService?.city, selectedService?.state].filter(Boolean).join(', '),
      bookingUrl: svcSlugOrId ? `/other-services/${svcSlugOrId}` : ''
    });
    setShowCreateModal(true);
  };

  const handleFileChange = async (file) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      setModalError('File size exceeds 50MB limit.');
      return;
    }

    const isVideo = file.type.startsWith('video') || /\.(mp4|mov|webm)$/i.test(file.name);
    const detectedType = isVideo ? 'video' : 'photo';

    setSelectedFile(file);
    setModalError('');
    setUploadSuccess(false);

    if (previewUrl && previewUrl.startsWith('blob:')) {
      try { URL.revokeObjectURL(previewUrl); } catch (_) {}
    }
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setPostForm((prev) => ({ ...prev, mediaType: detectedType, mediaUrl: '' }));

    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', 'vendor-media');
      const res = await fetch(`${API_BASE}/vendor/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();
      const uploadedUrl = data?.url || data?.secure_url;
      if (data.success && uploadedUrl) {
        setPostForm((prev) => ({ ...prev, mediaUrl: uploadedUrl, mediaType: detectedType }));
        setUploadSuccess(true);
      } else {
        setModalError(data.message || 'File upload failed. You can retry when clicking Publish.');
      }
    } catch {
      setModalError('Failed to upload file to storage. Please check connection.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleCreatePost = async (e) => {
    e.preventDefault();
    setModalError('');
    setLimitUpgradePrompt(false);

    if (!selectedService) {
      setModalError('Please select a service before creating a post');
      return;
    }
    if (uploadingFile) {
      setModalError('Please wait, file is still uploading to cloud...');
      return;
    }

    let finalMediaUrl = postForm.mediaUrl;
    if (uploadMode === 'file' && !finalMediaUrl) {
      if (!selectedFile) {
        setModalError('Please choose a photo or video file from your device');
        return;
      }
      setUploadingFile(true);
      try {
        const fd = new FormData();
        fd.append('file', selectedFile);
        fd.append('folder', 'vendor-media');
        const upRes = await fetch(`${API_BASE}/vendor/upload`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: fd
        });
        const upData = await upRes.json();
        const uploadedUrl = upData?.url || upData?.secure_url;
        if (upData.success && uploadedUrl) {
          finalMediaUrl = uploadedUrl;
          setPostForm((p) => ({ ...p, mediaUrl: uploadedUrl }));
          setUploadSuccess(true);
        } else {
          setModalError(upData.message || 'File upload failed.');
          setUploadingFile(false);
          return;
        }
      } catch {
        setModalError('Network error uploading file.');
        setUploadingFile(false);
        return;
      }
      setUploadingFile(false);
    }

    if (!finalMediaUrl) {
      setModalError(uploadMode === 'file' ? 'Please choose a photo or video file to publish' : 'Please enter a valid media URL');
      return;
    }

    setSubmittingPost(true);
    try {
      const svcSlugOrId = selectedService.slug || selectedService._id;
      const res = await fetch(`${API_BASE}/media-profile/posts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          serviceId: selectedService._id,
          ...postForm,
          mediaUrl: finalMediaUrl,
          bookingUrl: postForm.bookingUrl || `/other-services/${svcSlugOrId}`
        })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: 'New service media post published successfully!', error: '' });
        setShowCreateModal(false);
        if (previewUrl && previewUrl.startsWith('blob:')) {
          try { URL.revokeObjectURL(previewUrl); } catch (_) {}
        }
        setSelectedFile(null);
        setPreviewUrl('');
        setUploadSuccess(false);
        setPostForm({
          mediaType: 'photo',
          mediaUrl: '',
          title: '',
          caption: '',
          hashtags: '',
          locationTag: '',
          bookingUrl: ''
        });
        fetchProfileAndPosts();
      } else {
        setModalError(data.message || 'Failed to create post');
        if (data.limitReached || data.requiresUpgrade) setLimitUpgradePrompt(true);
      }
    } catch {
      setModalError('Failed to create post. Please try again.');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleSaveBio = async (e) => {
    e.preventDefault();
    if (!selectedService) return;
    setSavingBio(true);
    try {
      const res = await fetch(`${API_BASE}/media-profile/service/${selectedService._id}/bio`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ description: bioText })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ success: 'Service bio updated successfully!', error: '' });
        setShowEditBioModal(false);
        fetchProfileAndPosts();
      } else {
        setFeedback({ error: data.message || 'Failed to update bio', success: '' });
      }
    } catch {
      setFeedback({ error: 'Network error saving bio', success: '' });
    } finally {
      setSavingBio(false);
    }
  };

  const publicHref = selectedService ? `/other-services/${selectedService.slug || selectedService._id}` : '';
  const publicUrl = typeof window !== 'undefined' && publicHref ? `${window.location.origin}${publicHref}` : '';

  const copyShareLink = () => {
    if (publicUrl) {
      navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShareProfile = () => {
    if (selectedService && publicUrl) {
      shareItem({
        title: selectedService.title || 'RentalMeet Service',
        text: `Check out our service media profile on RentalMeet! Photos, reels, and bookings for ${selectedService.title}:`,
        url: publicUrl
      });
    }
  };

  const maxTrendVal = Math.max(
    10,
    ...(analytics?.monthlyViewsTrend || []).map((i) => Number(i.views || 0))
  );

  return (
    <VendorLayout title="Service Media Profile" subtitle="Showcase your service with photos, videos, and social engagement">
      <VendorPermissionGuard permission="mediaProfile">
        <div className="max-w-5xl mx-auto space-y-6 pb-12">
          {/* Service Switcher */}
          {services.length > 1 && (
            <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider pl-2">Select Service:</span>
              <div className="flex flex-wrap gap-2">
                {services.map((s) => (
                  <button
                    key={s._id}
                    onClick={() => setSelectedService(s)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      selectedService?._id === s._id
                        ? 'bg-primary-600 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {s.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!loading && services.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
              <Camera className="w-10 h-10 text-slate-400 mx-auto" />
              <h3 className="text-base font-black text-slate-900 dark:text-white">No Services Found</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Add your first service listing to unlock your Service Media Profile and upload portfolio photos &amp; reels.
              </p>
              <Link href="/vendor/services/new" className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl text-xs font-bold">
                <Plus className="w-4 h-4" /> Add New Service
              </Link>
            </div>
          ) : (
            <>
              {/* Feedback Alert */}
              {feedback.error && (
                <div className="p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-2xl flex items-center gap-3 text-red-700 dark:text-red-300 text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{feedback.error}</span>
                </div>
              )}
              {feedback.success && (
                <div className="p-4 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 rounded-2xl flex items-center gap-3 text-green-700 dark:text-green-300 text-xs">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span>{feedback.success}</span>
                </div>
              )}

              {/* 1. INSTAGRAM-STYLE WHITE PROFILE HEADER */}
              <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                <div className="h-1.5 w-full bg-gradient-to-r from-primary-500 via-orange-500 to-emerald-500" />

                <div className="p-5 sm:p-8 space-y-6">
                  {/* Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Service Media Profile</span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                        {profile?.subscriptionPlan || 'Starter Free'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleOpenCreateModal}
                        className="px-3.5 py-2 bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-primary-500/20 active:scale-95 transition-all"
                      >
                        <Plus className="w-4 h-4" />
                        Upload Media
                      </button>

                      <button
                        onClick={handleShareProfile}
                        title="Share Profile"
                        className="p-2 bg-primary-50 hover:bg-primary-100 dark:bg-primary-950/50 dark:hover:bg-primary-900/50 text-primary-600 border border-primary-200/80 dark:border-primary-800/60 rounded-xl text-xs transition-all"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Profile Identity Row */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 sm:gap-8">
                    <div className="shrink-0">
                      <div className="p-[3px] rounded-full bg-gradient-to-tr from-primary-500 via-orange-500 to-emerald-500 shadow-sm">
                        <div className="p-[3px] rounded-full bg-white dark:bg-slate-900">
                          <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                            {profile?.profilePhoto || selectedService?.featuredImage || selectedService?.images?.[0] ? (
                              <img
                                src={profile?.profilePhoto || selectedService?.featuredImage || selectedService?.images?.[0]}
                                alt={profile?.title || selectedService?.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-400">
                                <ImageIcon className="w-8 h-8" />
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 flex-1 w-full min-w-0">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                            {profile?.title || selectedService?.title}
                          </h1>
                          {profile?.isVerified && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-2 py-0.5 rounded-full">
                              <BadgeCheck className="w-3.5 h-3.5 text-sky-500" />
                              Verified Service
                            </span>
                          )}
                          {(profile?.category || selectedService?.category) && (
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {profile?.category || selectedService?.category}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                          <MapPin className="w-3.5 h-3.5 text-primary-600" />
                          <span>
                            {profile?.location?.city || selectedService?.city || 'India'}
                            {(profile?.location?.state || selectedService?.state) ? `, ${profile?.location?.state || selectedService?.state}` : ''}
                          </span>
                        </div>
                      </div>

                      {/* Primary Stats: Posts | Followers | Following */}
                      <div className="grid grid-cols-3 gap-2 bg-slate-50/80 dark:bg-slate-800/60 p-3 rounded-2xl border border-slate-100 dark:border-slate-800 text-center">
                        <div>
                          <p className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">{profile?.stats?.posts || 0}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">Posts</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openFollowListModal('followers')}
                          className="rounded-xl hover:bg-white dark:hover:bg-slate-800 py-0.5 transition-colors cursor-pointer"
                        >
                          <p className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">{profile?.stats?.followers || 0}</p>
                          <p className="text-[11px] text-primary-600 dark:text-primary-400 font-semibold">Followers</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => openFollowListModal('following')}
                          className="rounded-xl hover:bg-white dark:hover:bg-slate-800 py-0.5 transition-colors cursor-pointer"
                        >
                          <p className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">{profile?.stats?.following || 0}</p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold">Following</p>
                        </button>
                      </div>

                      {/* Bio */}
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                        {profile?.bio || 'Add a bio to showcase your expertise and attract service bookings!'}
                      </p>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <button
                      onClick={() => setShowEditBioModal(true)}
                      className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border border-slate-200/80 dark:border-slate-700 transition-all"
                    >
                      <Edit3 className="w-4 h-4 text-primary-600" />
                      Edit Bio &amp; Profile
                    </button>

                    <button
                      onClick={copyShareLink}
                      className="py-2.5 px-4 bg-primary-50 hover:bg-primary-100 dark:bg-primary-950/40 dark:hover:bg-primary-900/40 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800/60 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      {copied ? 'Link Copied!' : 'Share Profile Link'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. ENGAGEMENT METRICS STRIP */}
              <div className="grid grid-cols-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-x divide-slate-100 dark:divide-slate-800 shadow-sm py-4 text-center">
                <div className="space-y-1 px-2">
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
                    <span className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600">
                      <Eye className="w-3.5 h-3.5" />
                    </span>
                    <span>Total Views</span>
                  </div>
                  <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white">
                    {(profile?.stats?.views || 0).toLocaleString('en-IN')}
                  </p>
                </div>

                <div className="space-y-1 px-2">
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
                    <span className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600">
                      <Heart className="w-3.5 h-3.5" />
                    </span>
                    <span>Total Likes</span>
                  </div>
                  <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white">
                    {(profile?.stats?.likes || 0).toLocaleString('en-IN')}
                  </p>
                </div>

                <div className="space-y-1 px-2">
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
                    <span className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600">
                      <Calendar className="w-3.5 h-3.5" />
                    </span>
                    <span>Enquiries Generated</span>
                  </div>
                  <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white">
                    {(profile?.stats?.enquiries || 0).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>

              {/* Section Header: My Media & Public Profile Pill */}
              <div className="flex items-center justify-between px-1 pt-1">
                <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">My Media</h3>
                {publicHref && (
                  <Link
                    href={publicHref}
                    target="_blank"
                    className="px-4 py-1.5 bg-[#00ba51] hover:bg-[#00a347] text-white text-xs font-bold rounded-full shadow-sm flex items-center gap-1.5 transition-all"
                  >
                    <span>Public Profile</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>

              {/* 3. TABS: Posts | Reels | Photos | Analytics */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="flex items-center justify-around border-b border-slate-100 dark:border-slate-800 text-xs font-bold">
                  <button
                    onClick={() => setActiveTab('posts')}
                    className={`flex-1 py-4 flex items-center justify-center gap-2 border-b-2 transition-all ${
                      activeTab === 'posts'
                        ? 'border-primary-600 text-primary-600 dark:text-primary-400 bg-primary-50/40 dark:bg-primary-950/20'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Grid className="w-4 h-4" />
                    <span>Posts</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('videos')}
                    className={`flex-1 py-4 flex items-center justify-center gap-2 border-b-2 transition-all ${
                      activeTab === 'videos'
                        ? 'border-primary-600 text-primary-600 dark:text-primary-400 bg-primary-50/40 dark:bg-primary-950/20'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Film className="w-4 h-4" />
                    <span>Reels</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('photos')}
                    className={`flex-1 py-4 flex items-center justify-center gap-2 border-b-2 transition-all ${
                      activeTab === 'photos'
                        ? 'border-primary-600 text-primary-600 dark:text-primary-400 bg-primary-50/40 dark:bg-primary-950/20'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>Photos</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('analytics')}
                    className={`flex-1 py-4 flex items-center justify-center gap-2 border-b-2 transition-all ${
                      activeTab === 'analytics'
                        ? 'border-primary-600 text-primary-600 dark:text-primary-400 bg-primary-50/40 dark:bg-primary-950/20'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <BarChart3 className="w-4 h-4" />
                    <span>Analytics</span>
                  </button>
                </div>

                {/* TAB CONTENT */}
                <div className="p-6">
                  {activeTab === 'analytics' ? (
                    <div className="space-y-8 animate-fade-in">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-lg font-black text-slate-900 dark:text-white">Profile Performance</h3>
                          <p className="text-xs text-slate-500">Monthly statistics &amp; viewer trend</p>
                        </div>
                        <span className="px-3 py-1 bg-primary-50 text-primary-600 text-xs font-bold rounded-full">
                          {analytics?.isAdvanced ? 'Advanced Analytics' : 'Basic Analytics'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                          <p className="text-2xl font-black text-emerald-600">
                            {(analytics?.totalViews ?? 0).toLocaleString('en-IN')}
                          </p>
                          <p className="text-xs text-slate-500 font-medium mt-1">Profile &amp; media views</p>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                          <p className="text-2xl font-black text-slate-900 dark:text-white">
                            {(analytics?.newFollowers ?? 0).toLocaleString('en-IN')}
                          </p>
                          <p className="text-xs text-slate-500 font-medium mt-1">New followers</p>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                          <p className="text-2xl font-black text-slate-900 dark:text-white">
                            {(analytics?.totalLikes ?? 0).toLocaleString('en-IN')}
                          </p>
                          <p className="text-xs text-slate-500 font-medium mt-1">Likes received</p>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                          <p className="text-2xl font-black text-slate-900 dark:text-white">
                            {(analytics?.bookingEnquiries ?? 0).toLocaleString('en-IN')}
                          </p>
                          <p className="text-xs text-slate-500 font-medium mt-1">Service bookings</p>
                        </div>
                      </div>

                      <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">Monthly Profile Views</h4>
                          <span className="text-[11px] text-slate-400 font-medium">Day ranges (1–30)</span>
                        </div>
                        <div className="h-44 flex items-end justify-between gap-3 pt-6 px-2">
                          {(analytics?.monthlyViewsTrend || [
                            { range: '1–5', views: 0 },
                            { range: '6–10', views: 0 },
                            { range: '11–15', views: 0 },
                            { range: '16–20', views: 0 },
                            { range: '21–25', views: 0 },
                            { range: '26–30', views: 0 }
                          ]).map((item, idx) => {
                            const pct = Math.min(100, Math.round((Number(item.views || 0) / maxTrendVal) * 100));
                            return (
                              <div key={idx} className="flex-1 flex flex-col items-center gap-2 group">
                                <span className="text-[10px] font-bold text-primary-600 opacity-0 group-hover:opacity-100 transition-opacity">
                                  {item.views}
                                </span>
                                <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-t-xl h-36 flex items-end overflow-hidden">
                                  <div
                                    style={{ height: `${pct}%` }}
                                    className="w-full bg-gradient-to-t from-primary-600 to-sky-400 rounded-t-xl transition-all duration-500 group-hover:brightness-110"
                                  />
                                </div>
                                <span className="text-[10px] text-slate-500 font-semibold">{item.range}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div>
                      {loading ? (
                        <div className="grid grid-cols-3 gap-1.5 sm:gap-3 animate-pulse">
                          {[1, 2, 3, 4, 5, 6].map((i) => (
                            <div key={i} className="aspect-[4/5] bg-slate-100 dark:bg-slate-800 rounded-xl sm:rounded-2xl" />
                          ))}
                        </div>
                      ) : posts.length === 0 ? (
                        <div className="text-center py-14 space-y-3">
                          <div className="w-14 h-14 rounded-full bg-primary-50 dark:bg-primary-950/40 border border-primary-100 dark:border-primary-800/50 text-primary-600 flex items-center justify-center mx-auto">
                            <Camera className="w-6 h-6" />
                          </div>
                          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">No media posts yet</p>
                          <p className="text-xs text-slate-500 max-w-xs mx-auto">
                            Click &quot;+ Upload Media&quot; to showcase your service portfolio, work highlights, and events!
                          </p>
                          <button
                            onClick={handleOpenCreateModal}
                            className="px-4 py-2 bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white font-bold text-xs rounded-xl shadow-sm"
                          >
                            Upload First Post
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
                          {posts.map((post) => (
                            <div
                              key={post._id}
                              onClick={() => setActivePost(post)}
                              className="group relative aspect-[4/5] rounded-xl sm:rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800 shadow-xs cursor-pointer transition-all hover:shadow-lg"
                            >
                              {post.mediaType === 'video' ? (
                                <div className="relative w-full h-full">
                                  <LazyVideoThumbnail
                                    post={post}
                                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                  />
                                  <div className="absolute top-2.5 right-2.5 p-1.5 bg-black/60 backdrop-blur-md rounded-lg text-white">
                                    <Film className="w-3.5 h-3.5" />
                                  </div>
                                </div>
                              ) : (
                                <div className="relative w-full h-full">
                                  <LazyImage
                                    src={post.mediaUrl}
                                    alt={post.title || 'Service post'}
                                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                  />
                                  <div className="absolute top-2.5 right-2.5 p-1.5 bg-black/60 backdrop-blur-md rounded-lg text-white">
                                    <ImageIcon className="w-3.5 h-3.5" />
                                  </div>
                                </div>
                              )}

                              <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-white">
                                <p className="text-xs font-bold line-clamp-1 drop-shadow">{post.title || 'Post'}</p>
                                <div className="flex items-center justify-between text-[11px] text-white/90 mt-1 font-semibold">
                                  <span className="flex items-center gap-1">
                                    <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
                                    {post.likesCount || 0}
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    {post.commentsCount || 0}
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <Eye className="w-3.5 h-3.5" />
                                    {post.viewsCount || 0}
                                  </span>
                                </div>
                                <p className="text-[10px] text-emerald-400 font-bold mt-1 text-center">Click to View</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* 4. CREATE NEW POST MODAL */}
          {showCreateModal && (
            <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-xl w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto animate-scale-up">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">Create New Media Post</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Posting to: <strong className="text-primary-600">{selectedService?.title || 'Service'}</strong>
                    </p>
                  </div>
                  <button
                    onClick={() => setShowCreateModal(false)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {modalError && (
                  <div className="p-3.5 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-2xl space-y-2 text-xs text-red-700 dark:text-red-300">
                    <div className="flex items-center gap-2.5">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-500" />
                      <span className="font-semibold">{modalError}</span>
                    </div>
                    {limitUpgradePrompt && (
                      <Link
                        href="/vendor/subscription"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px]"
                      >
                        <Crown className="w-3.5 h-3.5" /> Upgrade Service Plan
                      </Link>
                    )}
                  </div>
                )}

                <form onSubmit={handleCreatePost} className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">Choose Media Source</label>
                    <div className="grid grid-cols-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl gap-1">
                      <button
                        type="button"
                        onClick={() => setUploadMode('file')}
                        className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          uploadMode === 'file' ? 'bg-white dark:bg-slate-900 text-primary-600 shadow-sm' : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Upload className="w-4 h-4" /> Upload from Device
                      </button>
                      <button
                        type="button"
                        onClick={() => setUploadMode('url')}
                        className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          uploadMode === 'url' ? 'bg-white dark:bg-slate-900 text-primary-600 shadow-sm' : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <ExternalLink className="w-4 h-4" /> Direct Media URL
                      </button>
                    </div>
                  </div>

                  {uploadMode === 'file' && (
                    <div>
                      {!previewUrl ? (
                        <div>
                          <div
                            onClick={() => document.getElementById('vendor-media-file-input')?.click()}
                            className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-primary-500 rounded-2xl p-6 flex flex-col items-center justify-center gap-3 cursor-pointer bg-slate-50/60 dark:bg-slate-800/40 transition-all group"
                          >
                            <div className="w-12 h-12 rounded-2xl bg-primary-50 dark:bg-primary-950/40 text-primary-600 flex items-center justify-center">
                              <Upload className="w-6 h-6" />
                            </div>
                            <div className="text-center">
                              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">Choose Photo or Video from your Device</p>
                              <p className="text-[11px] text-slate-500 mt-1">Supports JPG, PNG, WEBP, MP4, MOV (up to 50MB)</p>
                            </div>
                            <button type="button" className="px-4 py-2 bg-primary-600 text-white rounded-xl text-xs font-bold pointer-events-none">
                              Browse Files
                            </button>
                          </div>
                          <input
                            type="file"
                            id="vendor-media-file-input"
                            className="hidden"
                            accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                            onChange={(e) => handleFileChange(e.target.files?.[0])}
                          />
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-950">
                          <div className="relative aspect-video flex items-center justify-center bg-black">
                            {postForm.mediaType === 'video' ? (
                              <video src={previewUrl} controls playsInline className="max-h-56 w-full object-contain" />
                            ) : (
                              <img src={previewUrl} alt="Preview" className="max-h-56 w-full object-contain" />
                            )}
                            <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase bg-black/75 text-white flex items-center gap-1">
                              {postForm.mediaType === 'video' ? <Film className="w-3.5 h-3.5 text-purple-400" /> : <ImageIcon className="w-3.5 h-3.5 text-blue-400" />}
                              {postForm.mediaType}
                            </div>
                          </div>
                          <div className="p-3.5 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate max-w-xs">{selectedFile?.name || 'Selected media'}</p>
                              <div className="flex items-center gap-2.5 mt-0.5">
                                {uploadingFile && <span className="text-[10px] text-blue-600 font-bold">Uploading to cloud...</span>}
                                {(uploadSuccess || postForm.mediaUrl) && !uploadingFile && (
                                  <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Uploaded &amp; Ready
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (previewUrl?.startsWith('blob:')) { try { URL.revokeObjectURL(previewUrl); } catch (_) {} }
                                setSelectedFile(null);
                                setPreviewUrl('');
                                setUploadSuccess(false);
                                setPostForm((p) => ({ ...p, mediaUrl: '' }));
                              }}
                              className="px-2.5 py-1 text-xs text-red-500 hover:bg-red-50 rounded-lg font-bold"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {uploadMode === 'url' && (
                    <div className="space-y-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setPostForm((p) => ({ ...p, mediaType: 'photo' }))}
                          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 ${
                            postForm.mediaType === 'photo' ? 'border-primary-600 bg-primary-50 text-primary-600' : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          <ImageIcon className="w-4 h-4" /> Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => setPostForm((p) => ({ ...p, mediaType: 'video' }))}
                          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 ${
                            postForm.mediaType === 'video' ? 'border-primary-600 bg-primary-50 text-primary-600' : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          <Film className="w-4 h-4" /> Video
                        </button>
                      </div>
                      <input
                        type="url"
                        placeholder="https://example.com/image.jpg"
                        value={postForm.mediaUrl}
                        onChange={(e) => setPostForm((p) => ({ ...p, mediaUrl: e.target.value }))}
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none font-mono"
                      />
                    </div>
                  )}

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block">Post Title / Heading</label>
                    <input
                      type="text"
                      placeholder="e.g. Royal Wedding Stage & Security Setup"
                      value={postForm.title}
                      onChange={(e) => setPostForm((p) => ({ ...p, title: e.target.value }))}
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block">Caption / Description</label>
                    <textarea
                      rows={3}
                      placeholder="Describe your service showcase, setup, or event..."
                      value={postForm.caption}
                      onChange={(e) => setPostForm((p) => ({ ...p, caption: e.target.value }))}
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="#catering #eventservices"
                      value={postForm.hashtags}
                      onChange={(e) => setPostForm((p) => ({ ...p, hashtags: e.target.value }))}
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Location Tag (e.g. Bhopal, MP)"
                      value={postForm.locationTag}
                      onChange={(e) => setPostForm((p) => ({ ...p, locationTag: e.target.value }))}
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none"
                    />
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
                    <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 text-xs font-bold text-slate-500">
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingPost || uploadingFile}
                      className="px-6 py-2.5 bg-primary-600 hover:bg-primary-500 text-white rounded-xl text-xs font-bold shadow-md flex items-center gap-2 disabled:opacity-50"
                    >
                      <Upload className="w-4 h-4" />
                      {submittingPost ? 'Publishing...' : uploadingFile ? 'Uploading File...' : 'Publish Post'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 5. EDIT BIO MODAL */}
          {showEditBioModal && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">Edit Service Bio</h3>
                  <button onClick={() => setShowEditBioModal(false)} className="text-slate-400 hover:text-slate-600">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <form onSubmit={handleSaveBio} className="space-y-4">
                  <textarea
                    rows={4}
                    value={bioText}
                    onChange={(e) => setBioText(e.target.value)}
                    placeholder="Short description of your service..."
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowEditBioModal(false)} className="px-4 py-2 text-xs font-bold text-slate-500">Cancel</button>
                    <button type="submit" disabled={savingBio} className="px-5 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-xl text-xs font-bold">
                      {savingBio ? 'Saving...' : 'Save Bio'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 6. REEL / POST VIEWER MODAL */}
          {activePost && (
            <ReelModal
              post={activePost}
              posts={posts}
              profile={{
                businessName: selectedService?.title || profile?.title,
                profilePhoto: profile?.profilePhoto || selectedService?.featuredImage || selectedService?.images?.[0],
                location: profile?.location || { city: selectedService?.city, state: selectedService?.state },
                sku: selectedService?.slug || selectedService?._id
              }}
              token={token}
              canViewStats={true}
              onClose={() => setActivePost(null)}
              onSelectPost={(p) => setActivePost(p)}
              onPostUpdated={(updatedPost) => {
                setActivePost(updatedPost);
                setPosts((prev) => prev.map((item) => (item._id === updatedPost._id ? updatedPost : item)));
              }}
            />
          )}

          {/* 7. FOLLOWERS / FOLLOWING DIRECTORY MODAL */}
          {followModalType && (
            <div className="fixed inset-0 z-[130] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setFollowModalType(null)}>
              <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                    {followModalType === 'followers' ? 'Service Followers' : 'Accounts Following'} ({followModalList.length})
                  </h3>
                  <button type="button" onClick={() => setFollowModalType(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
                </div>
                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                  {followModalLoading ? (
                    <p className="text-xs text-slate-400 text-center py-8">Loading...</p>
                  ) : followModalList.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">No {followModalType} yet.</p>
                  ) : (
                    followModalList.map((f) => (
                      <div key={f._id} className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                        <img src={f.avatar || f.image || '/logo.png'} alt={f.name || f.businessName} className="w-9 h-9 rounded-full object-cover" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{f.name || f.businessName}</p>
                          <p className="text-[11px] text-slate-400 truncate">{f.venueName || f.city || f.role}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </VendorPermissionGuard>
    </VendorLayout>
  );
}
