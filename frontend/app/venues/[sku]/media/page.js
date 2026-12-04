'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/store';
import Link from 'next/link';
import ReelModal from '@/components/media/ReelModal';
import { shareItem } from '@/lib/share';
import { LazyVideoThumbnail, LazyImage } from '@/components/common/LazyMedia';
import {
  ArrowLeft,
  Share2,
  MoreVertical,
  ShieldCheck,
  MapPin,
  Heart,
  MessageCircle,
  Eye,
  Bookmark,
  Calendar,
  Grid,
  Film,
  Image as ImageIcon,
  Check,
  Copy,
  Send,
  Sparkles,
  ExternalLink,
  Flag,
  BadgeCheck,
  X
} from 'lucide-react';

export default function PublicVenueMediaProfilePage() {
  const params = useParams();
  const router = useRouter();
  const { sku } = params;
  const { token, user } = useAuthStore();

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [activeTab, setActiveTab] = useState('posts');
  const [loading, setLoading] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);

  // Selected post for modal/detailed view
  const [activePost, setActivePost] = useState(null);
  const [commentText, setCommentText] = useState('');
  const [copied, setCopied] = useState(false);

  // Followers / Following Modal (Owner / Admin only)
  const [followModalType, setFollowModalType] = useState(null); // 'followers' | 'following' | null
  const [followModalList, setFollowModalList] = useState([]);
  const [followModalLoading, setFollowModalLoading] = useState(false);

  const currentUid = user?._id || user?.id;
  const canViewPrivateStats = Boolean(
    profile?.canViewStats ||
      (user &&
        (['admin', 'subadmin'].includes(user.role) ||
          (profile?.owner?.id && currentUid && String(currentUid) === String(profile.owner.id))))
  );

  const openFollowListModal = async (type) => {
    if (!sku || !canViewPrivateStats) return;
    setFollowModalType(type);
    setFollowModalLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/media-profile/venue/${sku}/${type}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json();
      if (data.success) {
        setFollowModalList(data.followers || data.following || []);
      } else {
        setFollowModalList([]);
      }
    } catch {
      setFollowModalList([]);
    } finally {
      setFollowModalLoading(false);
    }
  };

  const formatTimeAgo = (dateStr) => {
    if (!dateStr) return 'Recently';
    const diff = Date.now() - new Date(dateStr).getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return 'Today';
    if (days === 1) return '1 day ago';
    if (days < 30) return `${days} days ago`;
    return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  };

  const handleReportPost = async (post) => {
    const reason = window.prompt('Please specify reason for reporting this post (e.g. Inappropriate content, copyright violation):');
    if (!reason) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/media-profile/posts/${post._id}/report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ reason })
      });
      const data = await res.json();
      alert(data.message || 'Report submitted.');
    } catch {
      alert('Error submitting report.');
    }
  };

  const sharePost = (post) => {
    shareItem({
      title: post?.title || profile?.businessName || 'RentalMeet',
      text: `Take a look at this venue setup on RentalMeet! ${post?.title || ''}`.trim(),
      url: typeof window !== 'undefined' ? window.location.href : ''
    });
  };

  const fetchProfileAndPosts = async () => {
    if (!sku) return;
    try {
      setLoading(true);
      const [resProfile, resPosts] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/media-profile/venue/${sku}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/media-profile/venue/${sku}/posts?tab=${activeTab}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        })
      ]);

      const dataProfile = await resProfile.json();
      const dataPosts = await resPosts.json();

      if (dataProfile.success) {
        setProfile(dataProfile.profile);
        setIsFollowing(dataProfile.profile.isFollowing || false);
        setFollowersCount(dataProfile.profile.stats?.followers || 0);
      }
      if (dataPosts.success) {
        setPosts(dataPosts.posts);
      }
    } catch (err) {
      console.error('Fetch public media profile error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfileAndPosts();
  }, [sku, activeTab, token]);

  // Toggle Follow
  const handleToggleFollow = async () => {
    if (!token) {
      router.push(`/login?redirect=/venues/${sku}/media`);
      return;
    }
    if (!profile?.venueId) return;

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/media-profile/venue/${profile.venueId}/follow`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setIsFollowing(data.isFollowing);
        setFollowersCount(data.followersCount);
      }
    } catch (err) {
      console.error('Follow error:', err);
    }
  };

  // Toggle Like Post
  const handleToggleLike = async (post) => {
    if (!token) {
      router.push(`/login?redirect=/venues/${sku}/media`);
      return;
    }

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/media-profile/posts/${post._id}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setPosts((prev) =>
          prev.map((p) =>
            p._id === post._id
              ? { ...p, isLiked: data.isLiked, likesCount: data.likesCount }
              : p
          )
        );
        if (activePost?._id === post._id) {
          setActivePost((p) => ({ ...p, isLiked: data.isLiked, likesCount: data.likesCount }));
        }
      }
    } catch (err) {
      console.error('Like error:', err);
    }
  };

  // Toggle Save Post
  const handleToggleSave = async (post) => {
    if (!token) {
      router.push(`/login?redirect=/venues/${sku}/media`);
      return;
    }

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/media-profile/posts/${post._id}/save`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setPosts((prev) =>
          prev.map((p) =>
            p._id === post._id
              ? { ...p, isSaved: data.isSaved, savesCount: data.savesCount }
              : p
          )
        );
        if (activePost?._id === post._id) {
          setActivePost((p) => ({ ...p, isSaved: data.isSaved, savesCount: data.savesCount }));
        }
      }
    } catch (err) {
      console.error('Save error:', err);
    }
  };

  // Add Comment
  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!token) {
      router.push(`/login?redirect=/venues/${sku}/media`);
      return;
    }
    if (!activePost || !commentText.trim()) return;

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/media-profile/posts/${activePost._id}/comment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ comment: commentText.trim() })
      });
      const data = await res.json();
      if (data.success) {
        const updatedComments = [...(activePost.comments || []), data.comment];
        setActivePost((p) => ({ ...p, comments: updatedComments, commentsCount: data.commentsCount }));
        setPosts((prev) =>
          prev.map((p) =>
            p._id === activePost._id
              ? { ...p, comments: updatedComments, commentsCount: data.commentsCount }
              : p
          )
        );
        setCommentText('');
      }
    } catch (err) {
      console.error('Add comment error:', err);
    }
  };

  // Record View
  const handleOpenPost = (post) => {
    setActivePost(post);
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/media-profile/posts/${post._id}/view`, {
      method: 'POST'
    }).catch(() => {});
  };

  const copyProfileLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareProfile = () => {
    shareItem({
      title: profile?.businessName || 'RentalMeet Venue',
      text: `Take a look at ${profile?.businessName || 'this venue'} on RentalMeet! Explore photos, videos and book online:`,
      url: typeof window !== 'undefined' ? window.location.href : ''
    });
  };

  if (loading && !profile) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20">
      {/* Top White Instagram-style Sticky Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 py-3 shadow-xs">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <Link
            href={`/venues/${sku}`}
            className="px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl transition-colors flex items-center gap-1.5 text-xs font-bold shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-primary-600" />
            <span>Venue Details</span>
          </Link>

          <div className="flex items-center justify-center gap-1 min-w-0">
            <span className="text-sm font-black tracking-tight text-slate-900 dark:text-white truncate max-w-[190px] sm:max-w-xs">
              {profile?.businessName || 'Venue Profile'}
            </span>
            {profile?.isVerified && (
              <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={copyProfileLink}
              title="Copy Profile Link"
              className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-600 dark:text-slate-300 transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
            <button
              onClick={handleShareProfile}
              title="Share Profile"
              className="p-2 hover:bg-primary-50 dark:hover:bg-slate-800 rounded-xl text-primary-600 transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-3xl mx-auto space-y-5 pt-5 px-3 sm:px-4">
        {/* 1. INSTAGRAM-STYLE WHITE PROFILE HEADER CARD */}
        <section className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-800 overflow-hidden">
          {/* Subtle RentalMeet Brand Gradient Top Accent */}
          <div className="h-1.5 w-full bg-gradient-to-r from-primary-500 via-orange-500 to-emerald-500" />

          <div className="p-5 sm:p-8 space-y-5">
            {/* Avatar + Name + Stats (Instagram Header Row) */}
            <div className="flex items-center gap-4 sm:gap-8">
              {/* Circular Avatar with Instagram Gradient Story Ring */}
              <div className="shrink-0">
                <div className="p-[3px] rounded-full bg-gradient-to-tr from-primary-500 via-orange-500 to-emerald-500 shadow-sm">
                  <div className="p-[3px] rounded-full bg-white dark:bg-slate-900">
                    <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                      {profile?.profilePhoto ? (
                        <img
                          src={profile.profilePhoto}
                          alt={profile.businessName}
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

              {/* Right Column: Title, Badges & Inline Stats */}
              <div className="flex-1 min-w-0 space-y-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-lg sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white leading-tight">
                      {profile?.businessName}
                    </h1>
                    {profile?.isVerified && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-2 py-0.5 rounded-full">
                        <BadgeCheck className="w-3.5 h-3.5 text-sky-500" />
                        Verified
                      </span>
                    )}
                    {profile?.subscriptionPlan && (
                      <span className="inline-flex items-center text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 rounded-full">
                        {profile.subscriptionPlan}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-primary-600 shrink-0" />
                      <span>
                        {[profile?.location?.city, profile?.location?.state].filter(Boolean).join(', ') || 'India'}
                      </span>
                    </span>
                    {Array.isArray(profile?.venueType) && profile.venueType.length > 0 && (
                      <span className="text-slate-400 hidden sm:inline">•</span>
                    )}
                    {Array.isArray(profile?.venueType) && profile.venueType.length > 0 && (
                      <span className="text-slate-600 dark:text-slate-300 font-semibold truncate max-w-[220px]">
                        {profile.venueType.slice(0, 2).join(', ')}
                      </span>
                    )}
                  </div>
                </div>

                {/* Instagram Inline Stats Row (Desktop) */}
                {canViewPrivateStats ? (
                  <div className="hidden sm:grid grid-cols-3 gap-3 bg-slate-50/80 dark:bg-slate-800/60 px-4 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 text-center">
                    <div>
                      <p className="text-base font-black text-slate-900 dark:text-white leading-none">
                        {profile?.stats?.posts || 0}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-1">Posts</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openFollowListModal('followers')}
                      className="rounded-xl hover:bg-white dark:hover:bg-slate-800 py-0.5 transition-colors cursor-pointer"
                    >
                      <p className="text-base font-black text-slate-900 dark:text-white leading-none">
                        {followersCount}
                      </p>
                      <p className="text-[11px] text-primary-600 dark:text-primary-400 font-semibold mt-1">Followers</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => openFollowListModal('following')}
                      className="rounded-xl hover:bg-white dark:hover:bg-slate-800 py-0.5 transition-colors cursor-pointer"
                    >
                      <p className="text-base font-black text-slate-900 dark:text-white leading-none">
                        {profile?.stats?.following || 0}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold mt-1">Following</p>
                    </button>
                  </div>
                ) : (
                  <div className="hidden sm:inline-flex items-center gap-2 bg-slate-50/90 dark:bg-slate-800/60 px-4 py-2 rounded-2xl border border-slate-100 dark:border-slate-800">
                    <span className="text-base font-black text-slate-900 dark:text-white leading-none">
                      {profile?.stats?.posts || 0}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                      {(profile?.stats?.posts || 0) === 1 ? 'Post' : 'Posts'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Bio & Category Tags */}
            <div className="space-y-2.5">
              {profile?.bio && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {profile.bio}
                </p>
              )}

              {Array.isArray(profile?.venueType) && profile.venueType.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {profile.venueType.slice(0, 4).map((tag, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 border border-primary-100 dark:border-primary-800/50"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Mobile Stats Strip (Instagram Mobile Style) */}
            {canViewPrivateStats ? (
              <div className="grid sm:hidden grid-cols-3 gap-2 py-2.5 border-y border-slate-100 dark:border-slate-800 text-center">
                <div>
                  <p className="text-base font-black text-slate-900 dark:text-white">{profile?.stats?.posts || 0}</p>
                  <p className="text-[11px] text-slate-500 font-medium">Posts</p>
                </div>
                <button
                  type="button"
                  onClick={() => openFollowListModal('followers')}
                  className="rounded-lg active:bg-slate-50 dark:active:bg-slate-800"
                >
                  <p className="text-base font-black text-slate-900 dark:text-white">{followersCount}</p>
                  <p className="text-[11px] text-primary-600 font-semibold">Followers</p>
                </button>
                <button
                  type="button"
                  onClick={() => openFollowListModal('following')}
                  className="rounded-lg active:bg-slate-50 dark:active:bg-slate-800"
                >
                  <p className="text-base font-black text-slate-900 dark:text-white">{profile?.stats?.following || 0}</p>
                  <p className="text-[11px] text-slate-500 font-medium">Following</p>
                </button>
              </div>
            ) : (
              <div className="flex sm:hidden items-center justify-center gap-2 py-2 border-y border-slate-100 dark:border-slate-800">
                <span className="text-sm font-black text-slate-900 dark:text-white">{profile?.stats?.posts || 0}</span>
                <span className="text-xs text-slate-500 font-semibold">
                  {(profile?.stats?.posts || 0) === 1 ? 'Post' : 'Posts'}
                </span>
              </div>
            )}

            {/* Action Buttons Row */}
            <div className="flex items-center gap-2.5">
              <button
                onClick={handleToggleFollow}
                className={`flex-1 py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all active:scale-[0.99] flex items-center justify-center gap-1.5 ${
                  isFollowing
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-200'
                    : 'bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white shadow-sm shadow-primary-500/20'
                }`}
              >
                {isFollowing ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Following</span>
                  </>
                ) : (
                  <span>+ Follow</span>
                )}
              </button>

              <Link
                href={`/venues/${sku}`}
                className="flex-1 py-2.5 px-4 bg-[#00ba51] hover:bg-[#00a347] text-white rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-600/20 active:scale-[0.99] transition-all"
              >
                <Calendar className="w-4 h-4" />
                <span>Book Venue</span>
              </Link>

              <button
                type="button"
                onClick={handleShareProfile}
                title="Share Venue Profile"
                className="p-2.5 sm:px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 transition-all"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* 2. ENGAGEMENT SUMMARY STRIP (OWNER / ADMIN ONLY) */}
        {canViewPrivateStats && (
          <section className="grid grid-cols-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-x divide-slate-100 dark:divide-slate-800 shadow-sm py-3.5 text-center">
            <div className="flex flex-col items-center justify-center px-2">
              <div className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-[11px] font-semibold">
                <span className="p-1 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-600">
                  <Eye className="w-3.5 h-3.5" />
                </span>
                <span>Views</span>
              </div>
              <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
                {(profile?.stats?.views || 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="flex flex-col items-center justify-center px-2">
              <div className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-[11px] font-semibold">
                <span className="p-1 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-600">
                  <Heart className="w-3.5 h-3.5" />
                </span>
                <span>Likes</span>
              </div>
              <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
                {(profile?.stats?.likes || 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="flex flex-col items-center justify-center px-2">
              <div className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-[11px] font-semibold">
                <span className="p-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600">
                  <Calendar className="w-3.5 h-3.5" />
                </span>
                <span>Enquiries</span>
              </div>
              <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
                {(profile?.stats?.enquiries || 0).toLocaleString('en-IN')}
              </p>
            </div>
          </section>
        )}

        {/* 3. INSTAGRAM-STYLE TABS & MEDIA GRID */}
        <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="flex items-center border-b border-slate-100 dark:border-slate-800 text-xs font-bold">
            <button
              onClick={() => setActiveTab('posts')}
              className={`flex-1 py-3.5 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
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
              className={`flex-1 py-3.5 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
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
              className={`flex-1 py-3.5 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
                activeTab === 'photos'
                  ? 'border-primary-600 text-primary-600 dark:text-primary-400 bg-primary-50/40 dark:bg-primary-950/20'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              <span>Photos</span>
            </button>

            <button
              onClick={() => setActiveTab('saved')}
              className={`flex-1 py-3.5 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
                activeTab === 'saved'
                  ? 'border-primary-600 text-primary-600 dark:text-primary-400 bg-primary-50/40 dark:bg-primary-950/20'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>Saved</span>
            </button>
          </div>

          {/* GRID */}
          <div className="p-2.5 sm:p-4">
            {loading ? (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-3 animate-pulse">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="aspect-[4/5] bg-slate-100 dark:bg-slate-800 rounded-xl sm:rounded-2xl" />
                ))}
              </div>
            ) : posts.length === 0 ? (
              <div className="text-center py-14 px-4 space-y-3">
                <div className="w-14 h-14 rounded-full bg-primary-50 dark:bg-primary-950/40 border border-primary-100 dark:border-primary-800/50 text-primary-600 flex items-center justify-center mx-auto">
                  {activeTab === 'videos' ? (
                    <Film className="w-6 h-6" />
                  ) : activeTab === 'photos' ? (
                    <ImageIcon className="w-6 h-6" />
                  ) : activeTab === 'saved' ? (
                    <Bookmark className="w-6 h-6" />
                  ) : (
                    <Grid className="w-6 h-6" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    {activeTab === 'saved'
                      ? 'No saved posts yet'
                      : activeTab === 'videos'
                      ? 'No reels uploaded yet'
                      : activeTab === 'photos'
                      ? 'No photos uploaded yet'
                      : 'No posts yet'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                    {activeTab === 'saved'
                      ? token
                        ? 'Bookmark reels and photos from this venue to revisit them easily.'
                        : 'Log in to save reels and photos from this venue.'
                      : 'Follow this venue to get updates when real event setups and reels are shared.'}
                  </p>
                </div>
                <div className="pt-1 flex items-center justify-center gap-2">
                  <Link
                    href={`/venues/${sku}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Explore Venue Photos &amp; Pricing</span>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
                {posts.map((post) => (
                  <div
                    key={post._id}
                    onClick={() => handleOpenPost(post)}
                    className="group relative aspect-[4/5] rounded-xl sm:rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 cursor-pointer border border-slate-200/70 dark:border-slate-800 shadow-xs transition-all hover:shadow-lg"
                  >
                    {post.mediaType === 'video' ? (
                      <div className="relative w-full h-full">
                        <LazyVideoThumbnail
                          post={post}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="absolute top-2 right-2 p-1.5 bg-black/55 backdrop-blur-md rounded-lg text-white">
                          <Film className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    ) : (
                      <div className="relative w-full h-full">
                        <LazyImage
                          src={post.mediaUrl}
                          alt={post.title || 'Venue Post'}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="absolute top-2 right-2 p-1.5 bg-black/55 backdrop-blur-md rounded-lg text-white">
                          <ImageIcon className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    )}

                    {/* Gradient Overlay at Bottom */}
                    <div className="absolute inset-x-0 bottom-0 p-2 sm:p-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent text-white">
                      {post.title && (
                        <p className="text-[11px] sm:text-xs font-bold line-clamp-1 drop-shadow mb-1">{post.title}</p>
                      )}
                      {canViewPrivateStats ? (
                        <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-white/95 font-semibold">
                          <span className="flex items-center gap-1">
                            <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                            {post.likesCount || 0}
                          </span>
                          <span className="flex items-center gap-1">
                            <MessageCircle className="w-3 h-3" />
                            {post.commentsCount || 0}
                          </span>
                          <span className="hidden sm:flex items-center gap-1">
                            <Eye className="w-3 h-3" />
                            {post.viewsCount || 0}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-white/90 font-semibold">
                          <span className="flex items-center gap-1">
                            <MessageCircle className="w-3 h-3" />
                            {post.commentsCount || 0}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 4. INTERACTIVE 9:16 VERTICAL REEL / POST VIEWER */}
        {activePost && (
          <ReelModal
            post={activePost}
            posts={posts}
            profile={profile}
            token={token}
            canViewStats={canViewPrivateStats}
            onClose={() => setActivePost(null)}
            onSelectPost={(p) => handleOpenPost(p)}
            onPostUpdated={(updatedPost) => {
              setActivePost(updatedPost);
              setPosts((prev) => prev.map((item) => (item._id === updatedPost._id ? updatedPost : item)));
            }}
          />
        )}

        {/* 5. FOLLOWERS / FOLLOWING DIRECTORY MODAL (OWNER / ADMIN ONLY) */}
        {followModalType && canViewPrivateStats && (
          <div
            className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setFollowModalType(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[80vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  {followModalType === 'followers' ? 'Followers' : 'Following'} ({followModalList.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setFollowModalType(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {followModalLoading ? (
                  <p className="text-xs text-slate-400 text-center py-8">Loading...</p>
                ) : followModalList.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">
                    {followModalType === 'followers'
                      ? 'No followers yet.'
                      : 'Not following any venue profiles yet.'}
                  </p>
                ) : followModalType === 'followers' ? (
                  followModalList.map((f) => (
                    <div
                      key={f._id}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800"
                    >
                      <img
                        src={f.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(f.name || 'User')}&background=random`}
                        alt={f.name}
                        className="w-9 h-9 rounded-full object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{f.name}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate capitalize">
                          {f.city || f.role || 'RentalMeet User'}
                        </p>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {f.followedAt ? new Date(f.followedAt).toLocaleDateString('en-IN') : ''}
                      </span>
                    </div>
                  ))
                ) : (
                  followModalList.map((f) => (
                    <Link
                      key={f._id}
                      href={f.sku ? `/venues/${f.sku}/media` : '/venues'}
                      onClick={() => setFollowModalType(null)}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 hover:border-primary-300 transition-colors"
                    >
                      <img
                        src={f.image || '/logo.png'}
                        alt={f.businessName}
                        className="w-9 h-9 rounded-full object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{f.businessName}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{f.city}</p>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-primary-600 shrink-0" />
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
