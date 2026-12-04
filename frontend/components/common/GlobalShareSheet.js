'use client';

import { useEffect, useState } from 'react';
import { X, Copy, Check, Share2, Mail, MessageCircle, Send } from 'lucide-react';
import toast from 'react-hot-toast';

/**
 * Fallback multi-app Share Sheet shown only when native `navigator.share`
 * is unavailable or blocked on desktop browsers.
 */
export default function GlobalShareSheet() {
  const [payload, setPayload] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handler = (e) => {
      if (e?.detail?.url || e?.detail?.text) {
        setCopied(false);
        setPayload(e.detail);
      }
    };
    window.addEventListener('rm-open-share-sheet', handler);
    return () => window.removeEventListener('rm-open-share-sheet', handler);
  }, []);

  if (!payload) return null;

  const { title = 'RentalMeet', text = '', url = '' } = payload;
  const fullText = [text, url].filter(Boolean).join(' ');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url || fullText);
      setCopied(true);
      toast.success('Link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Unable to copy link');
    }
  };

  const channels = [
    {
      name: 'WhatsApp',
      href: `https://api.whatsapp.com/send?text=${encodeURIComponent(fullText)}`,
      bg: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
      icon: MessageCircle
    },
    {
      name: 'Telegram',
      href: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text || title)}`,
      bg: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100',
      icon: Send
    },
    {
      name: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
      bg: 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100',
      icon: Share2
    },
    {
      name: 'X / Twitter',
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text || title)}&url=${encodeURIComponent(url)}`,
      bg: 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200',
      icon: Share2
    },
    {
      name: 'Email',
      href: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(fullText)}`,
      bg: 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100',
      icon: Mail
    }
  ];

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => setPayload(null)}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-primary-50 text-primary-600">
              <Share2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">{title}</h3>
              <p className="text-[11px] text-slate-500">Choose how you want to share</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPayload(null)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* URL Copy Box */}
        <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/70 p-2 rounded-xl border border-slate-200/80 dark:border-slate-700">
          <input
            type="text"
            readOnly
            value={url}
            className="flex-1 bg-transparent text-xs text-slate-700 dark:text-slate-200 outline-none px-1.5 truncate"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        {/* Share Channels Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {channels.map((ch) => {
            const Icon = ch.icon;
            return (
              <a
                key={ch.name}
                href={ch.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPayload(null)}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors ${ch.bg}`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{ch.name}</span>
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}
