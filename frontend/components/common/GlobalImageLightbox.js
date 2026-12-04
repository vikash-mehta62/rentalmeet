'use client';

import { useEffect, useState } from 'react';
import ImageLightboxModal from './ImageLightboxModal';

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|avif|bmp|svg)(\?.*)?$/i;
const PDF_EXT_REGEX = /\.pdf(\?.*)?$/i;

export function openImageLightbox(images, index = 0, title = '') {
  if (typeof window === 'undefined') return;
  const list = Array.isArray(images) ? images : [images];
  window.dispatchEvent(
    new CustomEvent('rm:open-lightbox', {
      detail: { images: list.filter(Boolean), index, title }
    })
  );
}

export default function GlobalImageLightbox() {
  const [state, setState] = useState({ open: false, images: [], index: 0, title: '' });

  useEffect(() => {
    const onOpenEvent = (e) => {
      const detail = e.detail || {};
      const imgs = Array.isArray(detail.images) ? detail.images.filter(Boolean) : [];
      if (imgs.length > 0) {
        setState({
          open: true,
          images: imgs,
          index: detail.index || 0,
          title: detail.title || ''
        });
      }
    };

    const onDocumentClick = (e) => {
      // Allow Ctrl/Cmd/Shift new-tab clicks intentionally
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = e.target?.closest?.('a[target="_blank"]');
      if (!anchor) return;
      if (anchor.hasAttribute('download')) return;

      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('#')) return;
      if (PDF_EXT_REGEX.test(href)) return;

      // Ignore external route/social/map links unless it points to an uploaded image / image file
      const containsImg = Boolean(anchor.querySelector('img'));
      const isImageUrl = IMAGE_EXT_REGEX.test(href);
      const isUploadedAsset =
        href.includes('amazonaws.com') ||
        href.includes('cloudinary.com') ||
        href.includes('/uploads/');
      const anchorText = (anchor.textContent || '').toLowerCase();
      const isExplicitPdfLabel = anchorText.includes('pdf') || anchorText.includes('invoice') || anchorText.includes('receipt');
      if (isExplicitPdfLabel) return;
      if (!isImageUrl && !isUploadedAsset && !containsImg) return;
      if (href.startsWith('/') && !isImageUrl && !href.startsWith('/uploads/')) return;
      if (/wa\.me|whatsapp|google\.com\/maps|maps\.app\.goo\.gl|instagram\.com|facebook\.com|youtube\.com|twitter\.com|linkedin\.com/i.test(href)) return;

      e.preventDefault();
      e.stopPropagation();

      // Collect sibling image anchors inside the same grid/group container for Prev/Next slides!
      const parentGroup = anchor.closest('.grid, .flex, [data-lightbox-group]') || anchor.parentElement;
      const siblingAnchors = parentGroup
        ? Array.from(parentGroup.querySelectorAll('a[target="_blank"]')).filter((a) => {
            const h = a.getAttribute('href') || '';
            if (!h || PDF_EXT_REGEX.test(h)) return false;
            if (/wa\.me|whatsapp|google\.com\/maps|maps\.app\.goo\.gl|instagram\.com|facebook\.com|youtube\.com/i.test(h)) return false;
            return IMAGE_EXT_REGEX.test(h) || h.includes('amazonaws.com') || h.includes('cloudinary.com') || h.includes('/uploads/') || Boolean(a.querySelector('img'));
          })
        : [anchor];

      const uniqueUrls = [];
      const seen = new Set();
      siblingAnchors.forEach((a) => {
        const u = a.getAttribute('href');
        if (u && !seen.has(u)) {
          seen.add(u);
          uniqueUrls.push({
            url: u,
            caption: a.getAttribute('title') || a.querySelector('img')?.getAttribute('alt') || ''
          });
        }
      });

      const clickedIdx = Math.max(0, uniqueUrls.findIndex((item) => item.url === href));
      setState({
        open: true,
        images: uniqueUrls.length > 0 ? uniqueUrls : [{ url: href, caption: anchor.getAttribute('title') || '' }],
        index: clickedIdx,
        title: anchor.getAttribute('title') || 'Image Preview'
      });
    };

    window.addEventListener('rm:open-lightbox', onOpenEvent);
    document.addEventListener('click', onDocumentClick, true);
    return () => {
      window.removeEventListener('rm:open-lightbox', onOpenEvent);
      document.removeEventListener('click', onDocumentClick, true);
    };
  }, []);

  return (
    <ImageLightboxModal
      isOpen={state.open}
      images={state.images}
      initialIndex={state.index}
      title={state.title}
      onClose={() => setState({ open: false, images: [], index: 0, title: '' })}
    />
  );
}
