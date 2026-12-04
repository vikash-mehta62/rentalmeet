'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';

/**
 * Optimized card/list image powered by Next.js Image Optimization (`/_next/image` + sharp):
 * - Uses `absolute inset-0` when `fill` is set so `aspect-[...]` parents never collapse to 0px
 * - Defers offscreen image requests via IntersectionObserver (`rootMargin: 350px`)
 * - Serves resized WebP/AVIF thumbnails (~10-35KB instead of 2-5MB S3 originals)
 * - Falls back automatically to raw `<img>` on error or data/blob URLs
 */
export default function OptimizedImage({
  src,
  alt = '',
  fallbackSrc = '/her-img2.jpg',
  fill = false,
  width,
  height,
  sizes = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw',
  quality = 65,
  priority = false,
  className = '',
  containerClassName = '',
  onClick,
}) {
  const cleanSrc = src || fallbackSrc;
  const isDataOrBlob = typeof cleanSrc === 'string' && (cleanSrc.startsWith('data:') || cleanSrc.startsWith('blob:'));
  const containerRef = useRef(null);
  const [inView, setInView] = useState(Boolean(priority));
  const [useNativeFallback, setUseNativeFallback] = useState(false);
  const [nativeSrc, setNativeSrc] = useState(cleanSrc);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setNativeSrc(cleanSrc);
    setUseNativeFallback(false);
    setLoaded(false);
  }, [cleanSrc]);

  useEffect(() => {
    if (priority || inView) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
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
      { rootMargin: '350px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [priority, inView]);

  const handleError = () => {
    if (!useNativeFallback && !isDataOrBlob) {
      setNativeSrc(cleanSrc);
      setUseNativeFallback(true);
    } else if (nativeSrc !== fallbackSrc) {
      setNativeSrc(fallbackSrc);
    }
    setLoaded(true);
  };

  const wrapperPosClass = fill ? 'absolute inset-0 overflow-hidden' : 'relative overflow-hidden';

  return (
    <div
      ref={containerRef}
      className={`${wrapperPosClass} ${containerClassName}`}
      onClick={onClick}
    >
      {!loaded && (
        <div className="absolute inset-0 bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
      )}
      {inView && (
        isDataOrBlob || useNativeFallback ? (
          <img
            src={nativeSrc}
            alt={alt}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => {
              if (nativeSrc !== fallbackSrc) setNativeSrc(fallbackSrc);
              setLoaded(true);
            }}
            className={`${fill ? 'w-full h-full object-cover ' : ''}${className}`}
          />
        ) : (
          <Image
            src={cleanSrc}
            alt={alt}
            {...(fill ? { fill: true } : { width: width || 480, height: height || 320 })}
            sizes={sizes}
            quality={quality}
            priority={priority}
            loading={priority ? undefined : 'lazy'}
            onLoad={() => setLoaded(true)}
            onError={handleError}
            className={className}
          />
        )
      )}
    </div>
  );
}
