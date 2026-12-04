'use client';

import { useEffect, useState, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Download } from 'lucide-react';

export default function ImageLightboxModal({
  isOpen = false,
  images = [],
  initialIndex = 0,
  title = '',
  onClose
}) {
  const normalizedImages = (Array.isArray(images) ? images : [images])
    .filter(Boolean)
    .map((item) => {
      if (typeof item === 'string') return { url: item, caption: '' };
      return {
        url: item.url || item.src || '',
        caption: item.caption || item.label || item.title || ''
      };
    })
    .filter((item) => Boolean(item.url));

  const [currentIndex, setCurrentIndex] = useState(initialIndex || 0);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const safeIndex = Math.max(0, Math.min(initialIndex || 0, Math.max(0, normalizedImages.length - 1)));
      setCurrentIndex(safeIndex);
      setZoomed(false);
    }
  }, [isOpen, initialIndex, normalizedImages.length]);

  const handlePrev = useCallback(() => {
    if (normalizedImages.length <= 1) return;
    setZoomed(false);
    setCurrentIndex((prev) => (prev - 1 + normalizedImages.length) % normalizedImages.length);
  }, [normalizedImages.length]);

  const handleNext = useCallback(() => {
    if (normalizedImages.length <= 1) return;
    setZoomed(false);
    setCurrentIndex((prev) => (prev + 1) % normalizedImages.length);
  }, [normalizedImages.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
      else if (e.key === 'ArrowLeft') handlePrev();
      else if (e.key === 'ArrowRight') handleNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, handlePrev, handleNext]);

  if (!isOpen || normalizedImages.length === 0) return null;

  const current = normalizedImages[currentIndex] || normalizedImages[0];
  const hasMultiple = normalizedImages.length > 1;

  return (
    <div
      className="fixed inset-0 z-[220] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-3 sm:p-6 select-none"
      onClick={() => onClose?.()}
    >
      {/* Top Bar */}
      <div
        className="w-full max-w-5xl flex items-center justify-between text-white pb-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="text-sm sm:text-base font-bold truncate">
            {current.caption || title || 'Image Preview'}
          </p>
          {hasMultiple && (
            <p className="text-xs text-gray-300">
              {currentIndex + 1} of {normalizedImages.length}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            title={zoomed ? 'Zoom Out' : 'Zoom In'}
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>
          <a
            href={current.url}
            download
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            title="Download / Open Original"
          >
            <Download className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="p-2 rounded-lg bg-white/15 hover:bg-red-500 text-white transition-colors"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div
        className="relative w-full max-w-5xl flex-1 flex items-center justify-center overflow-hidden rounded-2xl bg-black/40 border border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-3 z-10 p-2.5 sm:p-3 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/20 transition-all shadow-lg"
            title="Previous Image"
          >
            <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}

        <div className={`w-full h-full flex items-center justify-center p-2 sm:p-6 ${zoomed ? 'overflow-auto' : 'overflow-hidden'}`}>
          <img
            src={current.url}
            alt={current.caption || title || 'Preview'}
            onClick={() => setZoomed((z) => !z)}
            className={`transition-transform duration-200 rounded-lg object-contain cursor-zoom-in ${
              zoomed ? 'max-w-none max-h-none scale-150 cursor-zoom-out' : 'max-w-full max-h-[72vh]'
            }`}
          />
        </div>

        {hasMultiple && (
          <button
            type="button"
            onClick={handleNext}
            className="absolute right-3 z-10 p-2.5 sm:p-3 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/20 transition-all shadow-lg"
            title="Next Image"
          >
            <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}
      </div>

      {/* Thumbnail Strip */}
      {hasMultiple && (
        <div
          className="w-full max-w-5xl mt-3 flex items-center gap-2 overflow-x-auto pb-1 justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {normalizedImages.map((img, idx) => (
            <button
              key={`${img.url}-${idx}`}
              type="button"
              onClick={() => {
                setZoomed(false);
                setCurrentIndex(idx);
              }}
              className={`w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                idx === currentIndex
                  ? 'border-primary-500 ring-2 ring-primary-400 scale-105'
                  : 'border-white/20 opacity-60 hover:opacity-100'
              }`}
            >
              <img src={img.url} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
