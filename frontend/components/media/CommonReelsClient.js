'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { useAuthStore } from '@/lib/store';
import { shareItem } from '@/lib/share';
import { getPostVideoStreamUrl, getSafeImageThumbnailUrl } from '@/components/common/LazyMedia';
import toast from 'react-hot-toast';
import {
  Film,
  Heart,
  MessageCircle,
  Share2,
  Bookmark,
  Volume2,
  VolumeX,
  Play,
  ChevronUp,
  ChevronDown,
  MapPin,
  Send,
  ExternalLink,
  ShieldCheck,
  Building2,
  Briefcase,
  Search,
  UserPlus,
  UserCheck,
  CornerDownRight,
  Loader2,
  X
} from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

export default function CommonReelsClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPostId = searchParams?.get('postId') || '';
  const initialType = searchParams?.get('type') || 'all';
  const { token, user } = useAuthStore();

  const [reels, setReels] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [filterType, setFilterType] = useState(
    ['venue', 'service'].includes(initialType) ? initialType : 'all'
  );
  const [citySearch, setCitySearch] = useState('');
  const [appliedCity, setAppliedCity] = useState('');

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [showHeartAnim, setShowHeartAnim] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [replyingToId, setReplyingToId] = useState(null);
  const [replyInput, setReplyInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef(null);
  const viewedIdsRef = useRef(new Set());
  const touchStartYRef = useRef(null);

  const fetchReels = useCallback(async ({ pageNum = 1, append = false, type = filterType, city = appliedCity } = {}) => {
    try {
      if (append) setLoadingMore(true);
      else setLoading(true);

      const params = new URLSearchParams({
        page: String(pageNum),
        limit: '12',
        targetType: type
      });
      if (city.trim()) params.set('city', city.trim());
      if (pageNum === 1 && initialPostId) params.set('postId', initialPostId);

      const res = await fetch(`${API_URL}/media-profile/reels?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json();
      if (data.success) {
        const fetched = Array.isArray(data.reels) ? data.reels : [];
        setReels((prev) => (append ? [...prev, ...fetched.filter((f) => !prev.some((p) => p._id === f._id))] : fetched));
        setTotal(data.total || fetched.length);
        setPage(data.page || pageNum);
        setPages(data.pages || 1);
        if (!append) {
          setActiveIndex(0);
          setShowComments(false);
        }
      }
    } catch (err) {
      console.error('Failed to fetch common reels:', err);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [filterType, appliedCity, initialPostId, token]);

  useEffect(() => {
    fetchReels({ pageNum: 1, append: false });
  }, [fetchReels]);

  const currentReel = reels[activeIndex] || null;

  // Record view and reset player state when active reel changes
  useEffect(() => {
    if (!currentReel?._id) return;
    setIsPlaying(true);
    setReplyingToId(null);
    setReplyInput('');
    setIsBuffering(currentReel.mediaType === 'video');

    if (!viewedIdsRef.current.has(currentReel._id)) {
      viewedIdsRef.current.add(currentReel._id);
      fetch(`${API_URL}/media-profile/posts/${currentReel._id}/view`, { method: 'POST' }).catch(() => {});
    }

    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {
        setIsMuted(true);
        if (videoRef.current) videoRef.current.muted = true;
        videoRef.current?.play().catch(() => {});
      });
    }

    // Auto-load next page when approaching end
    if (activeIndex >= reels.length - 3 && page < pages && !loadingMore) {
      fetchReels({ pageNum: page + 1, append: true });
    }
  }, [currentReel?._id, activeIndex, reels.length, page, pages, loadingMore, fetchReels]);

  const goPrev = useCallback(() => {
    setActiveIndex((i) => Math.max(0, i - 1));
    setShowComments(false);
  }, []);

  const goNext = useCallback(() => {
    setActiveIndex((i) => Math.min(reels.length - 1, i + 1));
    setShowComments(false);
  }, [reels.length]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrev, goNext]);

  const updateCurrentReel = (patch) => {
    if (!currentReel?._id) return;
    setReels((prev) => prev.map((r) => (r._id === currentReel._id ? { ...r, ...patch } : r)));
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = (e) => {
    e.stopPropagation();
    if (!videoRef.current) return;
    videoRef.current.muted = !videoRef.current.muted;
    setIsMuted(videoRef.current.muted);
  };

  const handleLike = async (e) => {
    e?.stopPropagation?.();
    if (!currentReel) return;
    if (!token) {
      toast.error('Please log in to like reels');
      router.push(`/login?redirect=${encodeURIComponent('/reels')}`);
      return;
    }
    try {
      const res = await fetch(`${API_URL}/media-profile/posts/${currentReel._id}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        updateCurrentReel({ isLiked: data.isLiked, likesCount: data.likesCount });
      }
    } catch {
      toast.error('Unable to like reel');
    }
  };

  const handleSave = async (e) => {
    e?.stopPropagation?.();
    if (!currentReel) return;
    if (!token) {
      toast.error('Please log in to save reels');
      router.push(`/login?redirect=${encodeURIComponent('/reels')}`);
      return;
    }
    try {
      const res = await fetch(`${API_URL}/media-profile/posts/${currentReel._id}/save`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        updateCurrentReel({ isSaved: data.isSaved, savesCount: data.savesCount });
      }
    } catch {
      toast.error('Unable to save reel');
    }
  };

  const handleFollowEntity = async (e) => {
    e?.stopPropagation?.();
    if (!currentReel?.entityId) return;
    if (!token) {
      toast.error('Please log in to follow partners');
      router.push(`/login?redirect=${encodeURIComponent('/reels')}`);
      return;
    }
    try {
      const endpoint = currentReel.entityType === 'service'
        ? `${API_URL}/media-profile/service/${currentReel.entityId}/follow`
        : `${API_URL}/media-profile/venue/${currentReel.entityId}/follow`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setReels((prev) =>
          prev.map((r) =>
            String(r.entityId) === String(currentReel.entityId) && r.entityType === currentReel.entityType
              ? { ...r, isFollowing: data.isFollowing }
              : r
          )
        );
      }
    } catch {
      toast.error('Failed to update follow status');
    }
  };

  const handleDoubleTap = (e) => {
    e.stopPropagation();
    setShowHeartAnim(true);
    setTimeout(() => setShowHeartAnim(false), 900);
    if (currentReel && !currentReel.isLiked && token) {
      handleLike();
    }
  };

  const handleShare = (e) => {
    e.stopPropagation();
    if (!currentReel) return;
    const url = typeof window !== 'undefined'
      ? `${window.location.origin}/reels?postId=${currentReel._id}`
      : '';
    shareItem({
      title: currentReel.title || currentReel.entityTitle || 'RentalMeet Reel',
      text: `Watch ${currentReel.entityTitle} on RentalMeet Reels! ${currentReel.title || ''}`.trim(),
      url
    });
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    const text = commentInput.trim();
    if (!text || !currentReel) return;
    if (!token) {
      toast.error('Please log in to write a comment');
      return;
    }
    try {
      setSubmitting(true);
      const res = await fetch(`${API_URL}/media-profile/posts/${currentReel._id}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ comment: text })
      });
      const data = await res.json();
      if (data.success && data.comment) {
        updateCurrentReel({
          comments: [...(currentReel.comments || []), data.comment],
          commentsCount: data.commentsCount ?? (currentReel.commentsCount || 0) + 1
        });
        setCommentInput('');
      } else {
        toast.error(data.message || 'Could not post comment');
      }
    } catch {
      toast.error('Failed to post comment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCommentLike = async (commentId) => {
    if (!token || !currentReel) {
      toast.error('Please log in to like comments');
      return;
    }
    try {
      const res = await fetch(`${API_URL}/media-profile/posts/${currentReel._id}/comments/${commentId}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        updateCurrentReel({
          comments: (currentReel.comments || []).map((c) =>
            String(c._id) === String(commentId)
              ? { ...c, isLiked: data.isLiked, likesCount: data.likesCount }
              : c
          )
        });
      }
    } catch {
      toast.error('Failed to like comment');
    }
  };

  const handleReplySubmit = async (e, commentId) => {
    e.preventDefault();
    const text = replyInput.trim();
    if (!text || !currentReel) return;
    if (!token) {
      toast.error('Please log in to reply');
      return;
    }
    try {
      setSubmitting(true);
      const res = await fetch(`${API_URL}/media-profile/posts/${currentReel._id}/comments/${commentId}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ comment: text })
      });
      const data = await res.json();
      if (data.success && data.reply) {
        updateCurrentReel({
          comments: (currentReel.comments || []).map((c) =>
            String(c._id) === String(commentId)
              ? { ...c, replies: [...(c.replies || []), data.reply] }
              : c
          )
        });
        setReplyInput('');
        setReplyingToId(null);
      } else {
        toast.error(data.message || 'Could not post reply');
      }
    } catch {
      toast.error('Failed to add reply');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCitySubmit = (e) => {
    e.preventDefault();
    setAppliedCity(citySearch);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <Navbar />

      <main className="flex-1 pt-[100px] pb-6 px-3 sm:px-6 max-w-6xl w-full mx-auto flex flex-col">
        {/* Top Filter & City Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 border-b border-white/10 mb-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            <div className="flex items-center gap-1.5 mr-2 text-amber-400 font-black text-sm flex-shrink-0">
              <Film className="w-4 h-4" />
              <span>Reels</span>
              {total > 0 && (
                <span className="text-[11px] bg-white/10 text-white/80 px-2 py-0.5 rounded-full font-bold">
                  {total}
                </span>
              )}
            </div>
            {[
              { id: 'all', label: 'All Reels', icon: Film },
              { id: 'venue', label: 'Venues', icon: Building2 },
              { id: 'service', label: 'Services', icon: Briefcase }
            ].map((tab) => {
              const Icon = tab.icon;
              const active = filterType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all flex-shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#F59F0A] text-slate-950 shadow-md'
                      : 'bg-white/10 text-slate-300 hover:bg-white/20'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleCitySubmit} className="flex items-center gap-2">
            <div className="flex items-center bg-white/10 border border-white/15 rounded-full px-3 py-1.5 flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-amber-400 mr-2 flex-shrink-0" />
              <input
                type="text"
                value={citySearch}
                onChange={(e) => setCitySearch(e.target.value)}
                placeholder="Filter by city (e.g. Bhopal)..."
                className="bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none w-full"
              />
              {citySearch && (
                <button
                  type="button"
                  onClick={() => {
                    setCitySearch('');
                    setAppliedCity('');
                  }}
                  className="text-slate-400 hover:text-white ml-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold transition-colors cursor-pointer"
            >
              Go
            </button>
          </form>
        </div>

        {/* Main Content */}
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center py-24">
            <Loader2 className="w-10 h-10 animate-spin text-amber-400 mb-3" />
            <p className="text-sm text-slate-400">Loading RentalMeet Reels...</p>
          </div>
        ) : !currentReel ? (
          <div className="flex-1 flex flex-col items-center justify-center py-20 text-center bg-white/5 border border-white/10 rounded-3xl p-8">
            <Film className="w-14 h-14 text-amber-400/70 mb-3" />
            <h2 className="text-xl font-bold mb-1">No Reels Found</h2>
            <p className="text-sm text-slate-400 max-w-md mb-6">
              {appliedCity
                ? `No video reels available in "${appliedCity}" right now.`
                : 'No video reels have been published yet. Explore verified venues and vendor services!'}
            </p>
            <div className="flex flex-wrap gap-3 justify-center">
              {appliedCity && (
                <button
                  onClick={() => { setCitySearch(''); setAppliedCity(''); setFilterType('all'); }}
                  className="px-5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold"
                >
                  Clear Filters
                </button>
              )}
              <Link
                href="/venues"
                className="px-5 py-2.5 rounded-xl bg-[#F59F0A] hover:bg-amber-600 text-slate-950 text-xs font-black"
              >
                Explore Venues
              </Link>
              <Link
                href="/other-services"
                className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
              >
                Explore Services
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center gap-6">
            {/* Desktop Up/Down Sidebar Navigation + Playlist Thumbnails */}
            <div className="hidden lg:flex flex-col gap-3 w-64 max-h-[78vh] overflow-y-auto pr-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Up Next ({activeIndex + 1}/{reels.length})
              </p>
              {reels.map((r, idx) => (
                <button
                  key={r._id}
                  type="button"
                  onClick={() => { setActiveIndex(idx); setShowComments(false); }}
                  className={`flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all cursor-pointer ${
                    idx === activeIndex
                      ? 'bg-amber-500/15 border-amber-400 text-white'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="w-11 h-14 rounded-lg overflow-hidden bg-slate-900 flex-shrink-0 relative flex items-center justify-center">
                    {getSafeImageThumbnailUrl(r) ? (
                      <img src={getSafeImageThumbnailUrl(r)} alt="" className="w-full h-full object-cover" />
                    ) : r.entityAvatar ? (
                      <img src={r.entityAvatar} alt="" className="w-full h-full object-cover opacity-75" />
                    ) : (
                      <Film className="w-4 h-4 text-slate-500" />
                    )}
                    <Play className="w-3.5 h-3.5 text-white drop-shadow absolute" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate">{r.title || r.entityTitle}</p>
                    <p className="text-[10px] text-amber-300 truncate">{r.entityTitle}</p>
                    {r.entityLocation && (
                      <p className="text-[10px] text-slate-400 truncate">{r.entityLocation}</p>
                    )}
                  </div>
                </button>
              ))}
            </div>

            {/* Center 9:16 Vertical Reel Player */}
            <div
              className="relative w-full max-w-[400px] h-[calc(100dvh-185px)] min-h-[520px] max-h-[760px] bg-black rounded-3xl overflow-hidden shadow-2xl border border-white/15 flex flex-col justify-between select-none"
              onClick={togglePlay}
              onDoubleClick={handleDoubleTap}
              onTouchStart={(e) => { touchStartYRef.current = e.touches?.[0]?.clientY ?? null; }}
              onTouchEnd={(e) => {
                if (touchStartYRef.current === null) return;
                const endY = e.changedTouches?.[0]?.clientY ?? touchStartYRef.current;
                const diff = touchStartYRef.current - endY;
                if (diff > 55 && activeIndex < reels.length - 1) goNext();
                else if (diff < -55 && activeIndex > 0) goPrev();
                touchStartYRef.current = null;
              }}
            >
              {/* Video */}
              <div className="absolute inset-0 bg-black flex items-center justify-center">
                {currentReel.mediaType === 'video' ? (
                  <video
                    ref={videoRef}
                    key={currentReel._id || currentReel.mediaUrl}
                    src={getPostVideoStreamUrl(currentReel)}
                    poster={getSafeImageThumbnailUrl(currentReel) || undefined}
                    loop
                    playsInline
                    autoPlay
                    preload="auto"
                    muted={isMuted}
                    onWaiting={() => setIsBuffering(true)}
                    onLoadStart={() => setIsBuffering(true)}
                    onCanPlay={() => setIsBuffering(false)}
                    onLoadedData={() => setIsBuffering(false)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={currentReel.mediaUrl}
                    alt={currentReel.title || 'RentalMeet'}
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/90 via-black/45 to-transparent pointer-events-none" />
                <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/65 to-transparent pointer-events-none" />

                {isBuffering && currentReel.mediaType === 'video' && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                    <div className="p-3 rounded-full bg-black/60 backdrop-blur-md">
                      <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
                    </div>
                  </div>
                )}

                {!isPlaying && currentReel.mediaType === 'video' && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                    <div className="p-4 rounded-full bg-black/60 backdrop-blur-md">
                      <Play className="w-10 h-10 fill-white text-white" />
                    </div>
                  </div>
                )}

                {showHeartAnim && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                    <Heart className="w-24 h-24 text-rose-500 fill-rose-500 animate-ping" />
                  </div>
                )}
              </div>

              {/* Top Overlay: Partner Profile + Follow + Mute */}
              <div className="relative z-20 flex items-center justify-between p-4 gap-2" onClick={(e) => e.stopPropagation()}>
                <Link href={currentReel.mediaProfileUrl || '/reels'} className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-white/20 border border-white/40 flex-shrink-0">
                    <img
                      src={currentReel.entityAvatar || '/logo.png'}
                      alt=""
                      className="w-full h-full object-cover"
                      onError={(e) => { e.target.src = '/logo.png'; }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-bold truncate drop-shadow">{currentReel.entityTitle}</span>
                      {currentReel.entityVerified && (
                        <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                      )}
                    </div>
                    {currentReel.entityLocation && (
                      <p className="text-[11px] text-white/80 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-emerald-400 flex-shrink-0" />
                        <span className="truncate">{currentReel.entityLocation}</span>
                      </p>
                    )}
                  </div>
                </Link>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {currentReel.entityId && (
                    <button
                      type="button"
                      onClick={handleFollowEntity}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                        currentReel.isFollowing
                          ? 'bg-white/20 text-white'
                          : 'bg-[#F59F0A] text-slate-950 hover:bg-amber-400'
                      }`}
                    >
                      {currentReel.isFollowing ? <UserCheck className="w-3 h-3" /> : <UserPlus className="w-3 h-3" />}
                      <span>{currentReel.isFollowing ? 'Following' : 'Follow'}</span>
                    </button>
                  )}
                  {currentReel.mediaType === 'video' && (
                    <button
                      type="button"
                      onClick={toggleMute}
                      className="p-2 rounded-full bg-black/50 text-white hover:bg-black/70"
                      title={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              </div>

              {/* Right Action Rail */}
              <div className="relative z-20 self-end pr-3 pb-4 flex flex-col items-center gap-4" onClick={(e) => e.stopPropagation()}>
                <button type="button" onClick={handleLike} className="flex flex-col items-center gap-1 active:scale-90 transition-transform cursor-pointer">
                  <div className={`p-2.5 rounded-full backdrop-blur-md ${currentReel.isLiked ? 'bg-rose-500/25 text-rose-500' : 'bg-black/45 text-white hover:bg-black/65'}`}>
                    <Heart className={`w-6 h-6 ${currentReel.isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
                  </div>
                  <span className="text-[11px] font-bold">
                    {currentReel.canViewStats ? (currentReel.likesCount || 0).toLocaleString() : (currentReel.isLiked ? 'Liked' : 'Like')}
                  </span>
                </button>

                <button type="button" onClick={() => setShowComments((s) => !s)} className="flex flex-col items-center gap-1 active:scale-90 transition-transform cursor-pointer">
                  <div className="p-2.5 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md">
                    <MessageCircle className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold">{(currentReel.commentsCount || currentReel.comments?.length || 0).toLocaleString()}</span>
                </button>

                <button type="button" onClick={handleShare} className="flex flex-col items-center gap-1 active:scale-90 transition-transform cursor-pointer">
                  <div className="p-2.5 rounded-full bg-black/45 hover:bg-emerald-600 backdrop-blur-md">
                    <Share2 className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold">Share</span>
                </button>

                <button type="button" onClick={handleSave} className="flex flex-col items-center gap-1 active:scale-90 transition-transform cursor-pointer">
                  <div className={`p-2.5 rounded-full backdrop-blur-md ${currentReel.isSaved ? 'bg-amber-500/25 text-amber-400' : 'bg-black/45 text-white hover:bg-black/65'}`}>
                    <Bookmark className={`w-6 h-6 ${currentReel.isSaved ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </div>
                  <span className="text-[11px] font-bold">{currentReel.isSaved ? 'Saved' : 'Save'}</span>
                </button>
              </div>

              {/* Bottom Caption & CTA */}
              <div className="relative z-20 p-4 space-y-2.5" onClick={(e) => e.stopPropagation()}>
                <div className="max-w-[82%] space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-white/15 text-amber-300">
                    {currentReel.entityType === 'service' ? 'Vendor Service' : 'Venue'} &bull; {currentReel.entitySubtitle}
                  </span>
                  {currentReel.title && (
                    <h2 className="text-sm font-bold text-white line-clamp-1">{currentReel.title}</h2>
                  )}
                  {currentReel.caption && (
                    <p className="text-xs text-white/90 line-clamp-2 leading-relaxed">{currentReel.caption}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Link
                    href={currentReel.bookingUrl || '/venues'}
                    className="flex-1 py-2.5 px-4 bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white font-black text-xs rounded-xl shadow-lg flex items-center justify-center gap-1.5"
                  >
                    <span>{currentReel.entityType === 'service' ? 'Book This Service' : 'Book This Venue'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    disabled={activeIndex <= 0}
                    onClick={goPrev}
                    className="p-2.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-30 lg:hidden"
                    aria-label="Previous Reel"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex >= reels.length - 1}
                    onClick={goNext}
                    className="p-2.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-30 lg:hidden"
                    aria-label="Next Reel"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Comments Slide-up Drawer */}
              {showComments && (
                <div
                  className="absolute inset-x-0 bottom-0 h-[72%] bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-t-3xl shadow-2xl flex flex-col z-40 border-t border-slate-200 dark:border-slate-800"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MessageCircle className="w-4 h-4 text-primary-600" />
                      <h4 className="text-xs font-black uppercase tracking-wider">
                        Comments ({currentReel.commentsCount || currentReel.comments?.length || 0})
                      </h4>
                    </div>
                    <button onClick={() => setShowComments(false)} className="p-1 text-slate-400 hover:text-slate-600">
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {(!currentReel.comments || currentReel.comments.length === 0) ? (
                      <div className="text-center py-10 text-slate-400 text-xs">
                        No comments yet. Be the first to comment!
                      </div>
                    ) : (
                      currentReel.comments.map((c, i) => (
                        <div key={c._id || i} className="space-y-2 text-xs">
                          <div className="flex gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-primary-100 text-primary-700 font-bold flex items-center justify-center flex-shrink-0 text-[10px]">
                              {(c.name || 'U')[0].toUpperCase()}
                            </div>
                            <div className="flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold">{c.name || 'User'}</span>
                                {c.isOwnerComment && (
                                  <span className="px-1.5 py-0.5 rounded bg-primary-100 text-primary-700 text-[9px] font-extrabold uppercase">Owner</span>
                                )}
                              </div>
                              <p className="text-slate-600 dark:text-slate-300 text-[11px]">{c.comment}</p>
                              {c._id && (
                                <div className="flex items-center gap-4 text-[11px] font-semibold">
                                  <button type="button" onClick={() => handleToggleCommentLike(c._id)} className={c.isLiked ? 'text-rose-500' : 'text-slate-400'}>
                                    {c.isLiked ? 'Liked' : 'Like'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { setReplyingToId(replyingToId === c._id ? null : c._id); setReplyInput(''); }}
                                    className="inline-flex items-center gap-1 text-slate-400 hover:text-primary-600"
                                  >
                                    <CornerDownRight className="w-3 h-3" /> Reply
                                  </button>
                                </div>
                              )}
                              {replyingToId === c._id && (
                                <form onSubmit={(e) => handleReplySubmit(e, c._id)} className="flex gap-1.5 pt-1">
                                  <input
                                    type="text"
                                    value={replyInput}
                                    onChange={(e) => setReplyInput(e.target.value)}
                                    placeholder={token ? 'Write a reply...' : 'Login to reply...'}
                                    className="flex-1 px-2.5 py-1.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded-lg focus:outline-none"
                                  />
                                  <button type="submit" disabled={!replyInput.trim() || submitting} className="px-2.5 py-1.5 bg-primary-600 text-white rounded-lg text-[11px] font-bold">
                                    Reply
                                  </button>
                                </form>
                              )}
                              {Array.isArray(c.replies) && c.replies.length > 0 && (
                                <div className="pl-3 border-l-2 border-slate-200 dark:border-slate-700 space-y-1.5 mt-1.5">
                                  {c.replies.map((r, rIdx) => (
                                    <div key={r._id || rIdx} className="text-[11px]">
                                      <span className="font-bold mr-1.5">{r.name}</span>
                                      <span className="text-slate-600 dark:text-slate-300">{r.comment}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleCommentSubmit} className="p-3 border-t border-slate-100 dark:border-slate-800 flex gap-2">
                    <input
                      type="text"
                      placeholder={token ? 'Write a comment...' : 'Login to write a comment...'}
                      value={commentInput}
                      onChange={(e) => setCommentInput(e.target.value)}
                      className="flex-1 px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-xl focus:outline-none"
                    />
                    <button type="submit" disabled={!commentInput.trim() || submitting} className="px-3.5 py-2 bg-primary-600 text-white rounded-xl">
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Desktop Vertical Controls */}
            <div className="hidden lg:flex flex-col gap-3 items-center">
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={goPrev}
                className="p-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white disabled:opacity-30 transition-all cursor-pointer"
                title="Previous Reel (Arrow Up)"
              >
                <ChevronUp className="w-6 h-6" />
              </button>
              <span className="text-xs font-bold text-slate-400">
                {activeIndex + 1} / {reels.length}
              </span>
              <button
                type="button"
                disabled={activeIndex >= reels.length - 1}
                onClick={goNext}
                className="p-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white disabled:opacity-30 transition-all cursor-pointer"
                title="Next Reel (Arrow Down)"
              >
                <ChevronDown className="w-6 h-6" />
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
