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

/**
 * Instagram-style lazy video thumbnail:
 * - Defers network requests completely until tile approaches viewport (IntersectionObserver).
 * - Uses thumbnail image if available (0 video bytes fetched), else streams metadata/first frame in 1MB chunk.
 */
export function LazyVideoThumbnail({ post, className = 'w-full h-full object-cover' }) {
  const containerRef = useRef(null);
  const [inView, setInView] = useState(false);
  const [ready, setReady] = useState(false);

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

  return (
    <div ref={containerRef} className="relative w-full h-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
      {!ready && (
        <div className="absolute inset-0 bg-gradient-to-br from-slate-200 via-slate-100 to-slate-200 dark:from-slate-800 dark:via-slate-700 dark:to-slate-800 animate-pulse flex items-center justify-center">
          <Film className="w-6 h-6 text-slate-400/70" />
        </div>
      )}

      {inView && (
        post?.thumbnailUrl ? (
          <img
            src={post.thumbnailUrl}
            alt={post.title || 'Reel preview'}
            loading="lazy"
            decoding="async"
            onLoad={() => setReady(true)}
            onError={() => setReady(true)}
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
