'use client';

import { useEffect, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import OptimizedImage from '@/components/common/OptimizedImage';

/**
 * Returns the chunked HTTP 206 streaming endpoint URL for a MediaPost video.
 */
export function getPostVideoStreamUrl(post) {
  if (!post) return '';
  if (post._id && process.env.NEXT_PUBLIC_API_URL) {
    return `${process.env.NEXT_PUBLIC_API_URL}/media-profile/posts/${post._id}/stream`;
  }
  return post.mediaUrl || '';
}

/**
 * Lazy-loaded optimized image with async decoding, Next.js WebP/AVIF resizing, and shimmer placeholder.
 */
export function LazyImage({ src, alt = '', className = '' }) {
  return (
    <OptimizedImage
      src={src}
      alt={alt}
      fill
      quality={60}
      sizes="(max-width: 640px) 33vw, 280px"
      className={className}
    />
  );
}

export function isVideoMediaUrl(url = '') {
  if (!url || typeof url !== 'string') return false;
  const clean = url.split(/[?#]/)[0].toLowerCase().trim();
  return /\.(mp4|mov|webm|mkv|avi|m4v)$/.test(clean);
}

export function getSafeImageThumbnailUrl(post) {
  const thumb = post?.thumbnailUrl;
  if (!thumb || typeof thumb !== 'string') return '';
  if (post?.mediaType === 'video' && (isVideoMediaUrl(thumb) || thumb === post?.mediaUrl)) {
    return '';
  }
  return thumb;
}

/**
 * Instagram-style lazy video thumbnail:
 * - Defers network requests completely until tile approaches viewport (IntersectionObserver).
 * - Uses real image thumbnail if available, else streams metadata/first frame in 1MB chunk.
 */
export function LazyVideoThumbnail({ post, className = 'w-full h-full object-cover' }) {
  const containerRef = useRef(null);
  const [inView, setInView] = useState(false);
  const [ready, setReady] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
    setReady(false);
  }, [post?._id, post?.thumbnailUrl, post?.mediaUrl]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const streamUrl = getPostVideoStreamUrl(post);
  const safeThumb = !thumbFailed ? getSafeImageThumbnailUrl(post) : '';

  return (
    <div ref={containerRef} className="relative w-full h-full bg-slate-900 overflow-hidden">
      {!ready && (
        <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-700 to-slate-800 animate-pulse flex items-center justify-center">
          <Film className="w-6 h-6 text-slate-400/70" />
        </div>
      )}

      {inView && (
        safeThumb ? (
          <img
            src={safeThumb}
            alt={post?.title || 'Reel preview'}
            loading="lazy"
            decoding="async"
            onLoad={() => setReady(true)}
            onError={() => {
              setThumbFailed(true);
              setReady(false);
            }}
            className={`${className} transition-opacity duration-300 ${ready ? 'opacity-100' : 'opacity-0'}`}
          />
        ) : (
          <video
            src={streamUrl ? `${streamUrl}#t=0.1` : post?.mediaUrl}
            className={`${className} transition-opacity duration-300 ${ready ? 'opacity-100' : 'opacity-0'}`}
            muted
            playsInline
            preload="metadata"
            onLoadedData={() => setReady(true)}
            onError={() => setReady(true)}
          />
        )
      )}
    </div>
  );
}
