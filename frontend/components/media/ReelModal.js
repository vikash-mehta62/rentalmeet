'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { shareItem } from '@/lib/share';
import { getPostVideoStreamUrl, getSafeImageThumbnailUrl } from '@/components/common/LazyMedia';
import {
  X,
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
  CornerDownRight,
  Loader2
} from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

export default function ReelModal({
  post,
  posts = [],
  onClose,
  onSelectPost,
  onToggleLike,
  onToggleSave,
  onAddComment,
  onPostUpdated,
  profile,
  token,
  canViewStats = false
}) {
  const showPrivateStats = Boolean(canViewStats || profile?.canViewStats);
  const [localPost, setLocalPost] = useState(post);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [replyingToId, setReplyingToId] = useState(null);
  const [replyInput, setReplyInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showHeartAnim, setShowHeartAnim] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const videoRef = useRef(null);

  useEffect(() => {
    setLocalPost(post);
    setReplyingToId(null);
    setReplyInput('');
    setIsBuffering(post?.mediaType === 'video');
  }, [post]);

  const currentIndex = posts.findIndex((p) => p._id === localPost?._id);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex !== -1 && currentIndex < posts.length - 1;

  // Auto-play when post changes
  useEffect(() => {
    setIsPlaying(true);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {
        setIsMuted(true);
        if (videoRef.current) videoRef.current.muted = true;
        videoRef.current?.play().catch(() => {});
      });
    }
  }, [localPost?._id]);

  // Keyboard navigation (Escape, Up, Down)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'ArrowUp' && hasPrev) onSelectPost?.(posts[currentIndex - 1]);
      if (e.key === 'ArrowDown' && hasNext) onSelectPost?.(posts[currentIndex + 1]);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, hasPrev, hasNext, posts, onClose, onSelectPost]);

  if (!localPost) return null;

  const syncPost = (updated) => {
    setLocalPost(updated);
    onPostUpdated?.(updated);
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play();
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

  const handleLikePost = async () => {
    if (!token) {
      toast.error('Please log in to like posts');
      return;
    }
    try {
      const res = await fetch(`${API_URL}/media-profile/posts/${localPost._id}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        const updated = { ...localPost, isLiked: data.isLiked, likesCount: data.likesCount };
        syncPost(updated);
        onToggleLike?.(updated);
      }
    } catch {
      toast.error('Unable to like post');
    }
  };

  const handleSavePost = async () => {
    if (!token) {
      toast.error('Please log in to save posts');
      return;
    }
    try {
      const res = await fetch(`${API_URL}/media-profile/posts/${localPost._id}/save`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        const updated = { ...localPost, isSaved: data.isSaved, savesCount: data.savesCount };
        syncPost(updated);
        onToggleSave?.(updated);
      }
    } catch {
      toast.error('Unable to save post');
    }
  };

  const handleDoubleTap = (e) => {
    e.stopPropagation();
    setShowHeartAnim(true);
    setTimeout(() => setShowHeartAnim(false), 900);
    if (!localPost.isLiked) {
      handleLikePost();
    }
  };

  const handleShare = (e) => {
    e.stopPropagation();
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const venueLabel = profile?.businessName || localPost.venue?.businessName || 'RentalMeet';
    shareItem({
      title: localPost.title || venueLabel,
      text: `Check out this reel from ${venueLabel} on RentalMeet! ${localPost.title || ''}`.trim(),
      url
    });
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    const text = commentInput.trim();
    if (!text) return;
    if (!token) {
      toast.error('Please log in to write a comment');
      return;
    }
    try {
      setSubmitting(true);
      const res = await fetch(`${API_URL}/media-profile/posts/${localPost._id}/comment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ comment: text })
      });
      const data = await res.json();
      if (data.success && data.comment) {
        const updated = {
          ...localPost,
          comments: [...(localPost.comments || []), data.comment],
          commentsCount: data.commentsCount ?? ((localPost.commentsCount || 0) + 1)
        };
        syncPost(updated);
        setCommentInput('');
        onAddComment?.(text, data.comment);
      } else {
        toast.error(data.message || 'Could not post comment');
      }
    } catch {
      toast.error('Error adding comment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCommentLike = async (commentId) => {
    if (!token) {
      toast.error('Please log in to like comments');
      return;
    }
    try {
      const res = await fetch(`${API_URL}/media-profile/posts/${localPost._id}/comments/${commentId}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        const updated = {
          ...localPost,
          comments: (localPost.comments || []).map((c) =>
            String(c._id) === String(commentId)
              ? { ...c, isLiked: data.isLiked, likesCount: data.likesCount }
              : c
          )
        };
        syncPost(updated);
      }
    } catch {
      toast.error('Failed to like comment');
    }
  };

  const handleReplySubmit = async (e, commentId) => {
    e.preventDefault();
    const text = replyInput.trim();
    if (!text) return;
    if (!token) {
      toast.error('Please log in to reply');
      return;
    }
    try {
      setSubmitting(true);
      const res = await fetch(`${API_URL}/media-profile/posts/${localPost._id}/comments/${commentId}/reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ comment: text })
      });
      const data = await res.json();
      if (data.success && data.reply) {
        const updated = {
          ...localPost,
          comments: (localPost.comments || []).map((c) =>
            String(c._id) === String(commentId)
              ? { ...c, replies: [...(c.replies || []), data.reply] }
              : c
          )
        };
        syncPost(updated);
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

  const handleToggleReplyLike = async (commentId, replyId) => {
    if (!token) {
      toast.error('Please log in to like replies');
      return;
    }
    try {
      const res = await fetch(
        `${API_URL}/media-profile/posts/${localPost._id}/comments/${commentId}/replies/${replyId}/like`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      const data = await res.json();
      if (data.success) {
        const updated = {
          ...localPost,
          comments: (localPost.comments || []).map((c) =>
            String(c._id) === String(commentId)
              ? {
                  ...c,
                  replies: (c.replies || []).map((r) =>
                    String(r._id) === String(replyId)
                      ? { ...r, isLiked: data.isLiked, likesCount: data.likesCount }
                      : r
                  )
                }
              : c
          )
        };
        syncPost(updated);
      }
    } catch {
      toast.error('Failed to like reply');
    }
  };

  const venueName = profile?.businessName || localPost.venue?.businessName || 'Venue';
  const venueLocation = profile?.location?.city || localPost.venue?.location?.city || localPost.locationTag || '';
  const venueSku = profile?.sku || localPost.venue?.sku || '';
  const bookingLink = localPost.bookingUrl || (venueSku ? `/venues/${venueSku}` : '/venues');
  const avatarSrc =
    typeof profile?.profilePhoto === 'string'
      ? profile.profilePhoto
      : profile?.profilePhoto?.url || '/logo.png';

  return (
    <div className="fixed inset-0 z-[150] bg-black/90 backdrop-blur-md flex items-center justify-center p-0 sm:p-4 select-none">
      {/* Close button top-right on desktop */}
      <button
        onClick={onClose}
        className="absolute top-4 right-4 z-50 p-2.5 rounded-full bg-black/60 text-white/90 hover:text-white hover:bg-black/90 transition-all backdrop-blur-md"
        title="Close (Esc)"
      >
        <X className="w-6 h-6" />
      </button>

      {/* Up / Down Navigation buttons (Desktop) */}
      <div className="hidden lg:flex flex-col gap-3 absolute right-8 top-1/2 -translate-y-1/2 z-40">
        <button
          disabled={!hasPrev}
          onClick={() => onSelectPost?.(posts[currentIndex - 1])}
          className={`p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all backdrop-blur-md ${
            !hasPrev ? 'opacity-30 cursor-not-allowed' : 'active:scale-95'
          }`}
          title="Previous Reel (Arrow Up)"
        >
          <ChevronUp className="w-6 h-6" />
        </button>
        <button
          disabled={!hasNext}
          onClick={() => onSelectPost?.(posts[currentIndex + 1])}
          className={`p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all backdrop-blur-md ${
            !hasNext ? 'opacity-30 cursor-not-allowed' : 'active:scale-95'
          }`}
          title="Next Reel (Arrow Down)"
        >
          <ChevronDown className="w-6 h-6" />
        </button>
      </div>

      {/* Main 9:16 Vertical Reel Container */}
      <div
        className="relative w-full sm:w-[420px] sm:max-w-md h-full sm:h-[90vh] sm:max-h-[840px] aspect-[9/16] bg-black sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col justify-between border border-white/10"
        onClick={togglePlay}
        onDoubleClick={handleDoubleTap}
      >
        {/* Media Render */}
        <div className="absolute inset-0 w-full h-full bg-black flex items-center justify-center overflow-hidden">
          {localPost.mediaType === 'video' ? (
            <video
              ref={videoRef}
              key={localPost._id || localPost.mediaUrl}
              src={getPostVideoStreamUrl(localPost)}
              poster={getSafeImageThumbnailUrl(localPost) || undefined}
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
              src={localPost.mediaUrl}
              alt={localPost.title || 'Venue Photo'}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
            />
          )}

          <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />
          <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/60 to-transparent pointer-events-none" />

          {isBuffering && localPost.mediaType === 'video' && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
              <div className="p-3.5 rounded-full bg-black/60 text-white backdrop-blur-md">
                <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
              </div>
            </div>
          )}

          {!isPlaying && localPost.mediaType === 'video' && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="p-5 rounded-full bg-black/60 text-white backdrop-blur-md">
                <Play className="w-12 h-12 fill-white" />
              </div>
            </div>
          )}

          {showHeartAnim && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
              <Heart className="w-24 h-24 text-rose-500 fill-rose-500 drop-shadow-2xl animate-ping" />
            </div>
          )}
        </div>

        {/* Top Header Overlay */}
        <div className="relative z-20 flex items-center justify-between p-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full overflow-hidden bg-white/20 border border-white/40 p-0.5">
              <img
                src={avatarSrc}
                alt=""
                className="w-full h-full object-cover rounded-full"
                onError={(e) => { e.target.src = '/logo.png'; }}
              />
            </div>
            <div>
              <div className="flex items-center gap-1">
                <span className="text-sm font-bold drop-shadow">{venueName}</span>
                <ShieldCheck className="w-4 h-4 text-emerald-400 fill-emerald-400" />
              </div>
              {venueLocation && (
                <p className="text-[11px] text-white/80 flex items-center gap-1 drop-shadow">
                  <MapPin className="w-3 h-3 text-emerald-400" /> {venueLocation}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {localPost.mediaType === 'video' && (
              <button
                onClick={toggleMute}
                className="p-2 rounded-full bg-black/50 text-white backdrop-blur-md hover:bg-black/70 transition-all"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose?.();
              }}
              className="sm:hidden p-2 rounded-full bg-black/50 text-white backdrop-blur-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right-Side Floating Action Column */}
        <div className="relative z-20 self-end pr-3.5 pb-20 flex flex-col items-center gap-5 text-white">
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleLikePost();
            }}
            className="flex flex-col items-center gap-1 group active:scale-90 transition-transform"
          >
            <div className={`p-3 rounded-full backdrop-blur-md transition-all ${
              localPost.isLiked ? 'bg-rose-500/20 text-rose-500' : 'bg-black/40 text-white hover:bg-black/60'
            }`}>
              <Heart className={`w-7 h-7 ${localPost.isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
            </div>
            <span className="text-xs font-bold drop-shadow">
              {showPrivateStats
                ? (localPost.likesCount || 0).toLocaleString()
                : (localPost.isLiked ? 'Liked' : 'Like')}
            </span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowComments(!showComments);
            }}
            className="flex flex-col items-center gap-1 group active:scale-90 transition-transform"
          >
            <div className="p-3 rounded-full bg-black/40 text-white hover:bg-black/60 backdrop-blur-md transition-all">
              <MessageCircle className="w-7 h-7" />
            </div>
            <span className="text-xs font-bold drop-shadow">{(localPost.commentsCount || localPost.comments?.length || 0).toLocaleString()}</span>
          </button>

          <button
            onClick={handleShare}
            className="flex flex-col items-center gap-1 group active:scale-90 transition-transform"
            title="Share"
          >
            <div className="p-3 rounded-full bg-black/40 text-white hover:bg-emerald-600 backdrop-blur-md transition-all">
              <Share2 className="w-7 h-7" />
            </div>
            <span className="text-xs font-bold drop-shadow">Share</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              handleSavePost();
            }}
            className="flex flex-col items-center gap-1 group active:scale-90 transition-transform"
          >
            <div className={`p-3 rounded-full backdrop-blur-md transition-all ${
              localPost.isSaved ? 'bg-amber-500/20 text-amber-400' : 'bg-black/40 text-white hover:bg-black/60'
            }`}>
              <Bookmark className={`w-7 h-7 ${localPost.isSaved ? 'fill-amber-400 text-amber-400' : ''}`} />
            </div>
            <span className="text-xs font-bold drop-shadow">Save</span>
          </button>
        </div>

        {/* Bottom Caption & Book Venue CTA */}
        <div className="relative z-20 p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
          <div className="space-y-1.5 max-w-[85%]">
            <h3 className="text-sm font-bold text-white drop-shadow line-clamp-1">{localPost.title}</h3>
            {localPost.caption && (
              <p className="text-xs text-white/90 drop-shadow line-clamp-2 leading-relaxed">
                {localPost.caption}
              </p>
            )}
            {localPost.hashtags && localPost.hashtags.length > 0 && (
              <p className="text-[11px] text-amber-300 font-semibold drop-shadow truncate">
                {localPost.hashtags.map(h => h.startsWith('#') ? h : `#${h}`).join(' ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Link
              href={bookingLink}
              className="flex-1 py-2.5 px-4 bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white font-black text-xs rounded-xl shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <span>Book This Venue</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>

            {hasNext && (
              <button
                onClick={() => onSelectPost?.(posts[currentIndex + 1])}
                className="lg:hidden p-2.5 rounded-xl bg-white/20 text-white backdrop-blur-md hover:bg-white/30"
                title="Next"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Slide-Up Comments + Replies Panel */}
        {showComments && (
          <div
            className="absolute inset-x-0 bottom-0 h-[72%] bg-white dark:bg-slate-900 rounded-t-3xl shadow-2xl flex flex-col z-40 border-t border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-primary-600" />
                <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  Comments ({localPost.commentsCount || localPost.comments?.length || 0})
                </h4>
              </div>
              <button
                onClick={() => setShowComments(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {(!localPost.comments || localPost.comments.length === 0) ? (
                <div className="text-center py-10 text-slate-400 text-xs">
                  No comments yet. Be the first to comment!
                </div>
              ) : (
                localPost.comments.map((c, i) => {
                  const commentId = c._id || i;
                  const commentLikesCount = c.likesCount ?? (c.likes?.length || 0);
                  return (
                    <div key={commentId} className="space-y-2">
                      <div className="flex gap-2.5 text-xs">
                        <div className="w-7 h-7 rounded-full bg-primary-100 text-primary-700 font-bold flex items-center justify-center flex-shrink-0 text-[10px]">
                          {(c.name || c.userName || c.user?.name || 'U')[0].toUpperCase()}
                        </div>
                        <div className="flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {c.name || c.userName || c.user?.name || 'Customer'}
                            </span>
                            {c.isOwnerComment && (
                              <span className="px-1.5 py-0.5 rounded bg-primary-100 text-primary-700 text-[9px] font-extrabold uppercase">
                                Owner
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400">
                              {c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Recently'}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-[11px]">
                            {c.comment || c.text}
                          </p>

                          {/* Comment actions: Like & Reply */}
                          {c._id && (
                            <div className="flex items-center gap-4 pt-0.5 text-[11px] font-semibold">
                              <button
                                type="button"
                                onClick={() => handleToggleCommentLike(c._id)}
                                className={`inline-flex items-center gap-1 transition-colors ${
                                  c.isLiked ? 'text-rose-500' : 'text-slate-400 hover:text-rose-500'
                                }`}
                              >
                                <Heart className={`w-3 h-3 ${c.isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
                                <span>
                                  {showPrivateStats && commentLikesCount > 0
                                    ? commentLikesCount
                                    : (c.isLiked ? 'Liked' : 'Like')}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyingToId(replyingToId === c._id ? null : c._id);
                                  setReplyInput('');
                                }}
                                className="inline-flex items-center gap-1 text-slate-400 hover:text-primary-600 transition-colors"
                              >
                                <CornerDownRight className="w-3 h-3" />
                                <span>Reply</span>
                              </button>
                            </div>
                          )}

                          {/* Inline Reply Input */}
                          {replyingToId === c._id && (
                            <form
                              onSubmit={(e) => handleReplySubmit(e, c._id)}
                              className="flex gap-1.5 pt-1.5"
                            >
                              <input
                                type="text"
                                value={replyInput}
                                onChange={(e) => setReplyInput(e.target.value)}
                                placeholder={token ? 'Write a reply...' : 'Login to reply...'}
                                className="flex-1 px-2.5 py-1.5 text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary-500"
                                autoFocus
                              />
                              <button
                                type="submit"
                                disabled={!replyInput.trim() || submitting}
                                className="px-2.5 py-1.5 bg-primary-600 text-white rounded-lg text-[11px] font-bold disabled:opacity-40"
                              >
                                Reply
                              </button>
                            </form>
                          )}

                          {/* Nested Replies */}
                          {Array.isArray(c.replies) && c.replies.length > 0 && (
                            <div className="mt-2 pl-3 border-l-2 border-slate-100 dark:border-slate-800 space-y-2">
                              {c.replies.map((r, rIdx) => {
                                const replyLikesCount = r.likesCount ?? (r.likes?.length || 0);
                                return (
                                  <div key={r._id || rIdx} className="flex gap-2 text-[11px]">
                                    <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center flex-shrink-0 text-[9px]">
                                      {(r.name || 'U')[0].toUpperCase()}
                                    </div>
                                    <div className="flex-1">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-bold text-slate-800 dark:text-slate-100">
                                          {r.name}
                                        </span>
                                        {r.isOwnerReply && (
                                          <span className="px-1.5 py-0.5 rounded bg-primary-100 text-primary-700 text-[9px] font-extrabold uppercase">
                                            Owner
                                          </span>
                                        )}
                                        <span className="text-[9px] text-slate-400">
                                          {r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Now'}
                                        </span>
                                      </div>
                                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">{r.comment}</p>
                                      {c._id && r._id && (
                                        <button
                                          type="button"
                                          onClick={() => handleToggleReplyLike(c._id, r._id)}
                                          className={`mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold ${
                                            r.isLiked ? 'text-rose-500' : 'text-slate-400 hover:text-rose-500'
                                          }`}
                                        >
                                          <Heart className={`w-2.5 h-2.5 ${r.isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
                                          <span>
                                            {showPrivateStats && replyLikesCount > 0
                                              ? replyLikesCount
                                              : (r.isLiked ? 'Liked' : 'Like')}
                                          </span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleCommentSubmit} className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex gap-2">
              <input
                type="text"
                placeholder={token ? 'Write a comment...' : 'Login to write a comment...'}
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
              <button
                type="submit"
                disabled={!commentInput.trim() || submitting}
                className="px-3.5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
