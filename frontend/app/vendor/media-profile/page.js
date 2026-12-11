'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import VendorLayout from '@/components/vendor/VendorLayout';
import VendorPermissionGuard from '@/components/vendor/VendorPermissionGuard';
import { Film, Camera, Video, Upload, Plus, Crown, Eye, Heart, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

export default function VendorMediaProfilePage() {
  const { token } = useAuthStore();
  const [services, setServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [posts, setPosts] = useState([]);
  const [subStatus, setSubStatus] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [mediaType, setMediaType] = useState('photo');
  const [mediaUrl, setMediaUrl] = useState('');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');

  const loadServicesAndSub = useCallback(async (svcIdOverride = '') => {
    if (!token) return;
    setLoading(true);
    try {
      const [sRes, subRes, anaRes] = await Promise.all([
        fetch(`${API_BASE}/vendor/services`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/subscription/my-status${svcIdOverride ? `?serviceId=${encodeURIComponent(svcIdOverride)}` : ''}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_BASE}/media-profile/vendor/analytics`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const [sData, subData, anaData] = await Promise.all([sRes.json(), subRes.json(), anaRes.json()]);
      if (sData?.success) {
        const list = sData.services || [];
        setServices(list);
        const chosen = svcIdOverride || selectedServiceId || list[0]?._id || '';
        if (chosen) {
          setSelectedServiceId(chosen);
          const pRes = await fetch(`${API_BASE}/media-profile/service/${chosen}/posts`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const pData = await pRes.json();
          if (pData?.success) setPosts(pData.posts || []);
        }
      }
      if (subData?.success) setSubStatus(subData);
      if (anaData?.success) setAnalytics(anaData.analytics);
    } catch {
      toast.error('Failed to load media profile');
    } finally {
      setLoading(false);
    }
  }, [token, selectedServiceId]);

  useEffect(() => {
    loadServicesAndSub();
  }, [token]);

  const handleUploadFile = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'vendor-media');
      const res = await fetch(`${API_BASE}/vendor/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      const url = data?.url || data?.secure_url;
      if (data?.success && url) {
        setMediaUrl(url);
        toast.success('File uploaded!');
      } else {
        toast.error(data?.message || 'Upload failed');
      }
    } catch {
      toast.error('Upload error');
    } finally {
      setUploading(false);
    }
  };

  const handlePublishPost = async (e) => {
    e.preventDefault();
    if (!selectedServiceId || !mediaUrl) {
      toast.error('Select a service and upload/paste media URL first');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/media-profile/posts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          serviceId: selectedServiceId,
          mediaType,
          mediaUrl,
          title,
          caption,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success('Social post published!');
        setMediaUrl('');
        setTitle('');
        setCaption('');
        loadServicesAndSub(selectedServiceId);
      } else {
        toast.error(data?.message || 'Limit reached or publish failed');
      }
    } catch {
      toast.error('Failed to publish');
    }
  };

  const usage = subStatus?.usage || {};

  return (
    <VendorLayout title="Service Media Profile" subtitle="Share portfolio photos & reels for your services">
      <VendorPermissionGuard permission="mediaProfile">
        <div className="space-y-6">
          {/* Top Quota & Selector */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Active Service</label>
                <select
                  value={selectedServiceId}
                  onChange={(e) => {
                    setSelectedServiceId(e.target.value);
                    loadServicesAndSub(e.target.value);
                  }}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold bg-white min-w-[220px]"
                >
                  {services.map((s) => <option key={s._id} value={s._id}>{s.title}</option>)}
                </select>
              </div>
              <div className="flex gap-3 text-xs">
                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Videos ({usage.mediaIsMonthly ? 'Monthly' : 'Total Free'})</span>
                  <strong className="text-slate-900">{usage.videosUsed ?? 0} / {usage.videosPerVenueLimit ?? 3}</strong>
                </div>
                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Photos ({usage.mediaIsMonthly ? 'Monthly' : 'Total Free'})</span>
                  <strong className="text-slate-900">{usage.mediaPhotosUsed ?? 0} / {usage.mediaPhotosLimit ?? 3}</strong>
                </div>
                {analytics && (
                  <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200">
                    <span className="text-rose-700 block">Views / Likes</span>
                    <strong className="text-rose-900">{analytics.totalViews || 0} / {analytics.totalLikes || 0}</strong>
                  </div>
                )}
              </div>
            </div>
            <Link
              href="/vendor/subscription"
              className="px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-black inline-flex items-center gap-1.5 self-start md:self-auto"
            >
              <Crown className="w-4 h-4" /> Upgrade Media Quota
            </Link>
          </div>

          {/* Publish New Media Post */}
          <form onSubmit={handlePublishPost} className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-rose-600" /> Publish Photo / Reel to Service Feed
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Media Type</label>
                <div className="flex gap-2">
                  {['photo', 'video'].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMediaType(t)}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold capitalize border ${
                        mediaType === t ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Royal Wedding Decor Setup" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Upload File or URL *</label>
                <div className="flex gap-2">
                  <input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="https://..." className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs" />
                  <label className="cursor-pointer px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0">
                    <Upload className="w-3.5 h-3.5" /> {uploading ? '...' : 'File'}
                    <input type="file" accept={mediaType === 'video' ? 'video/*' : 'image/*'} className="hidden" onChange={(e) => handleUploadFile(e.target.files?.[0])} />
                  </label>
                </div>
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Caption</label>
              <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Describe your service showcase..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            </div>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black">
              Publish Media Post
            </button>
          </form>

          {/* Feed Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {posts.map((p) => (
              <div key={p._id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="aspect-video bg-slate-900 relative flex items-center justify-center">
                  {p.mediaType === 'video' ? (
                    <video src={p.mediaUrl} controls className="w-full h-full object-cover" />
                  ) : (
                    <img src={p.mediaUrl} alt={p.title} className="w-full h-full object-cover" />
                  )}
                </div>
                <div className="p-3.5 space-y-1">
                  <div className="font-bold text-xs text-slate-900">{p.title}</div>
                  <div className="text-[11px] text-slate-500 line-clamp-2">{p.caption}</div>
                  <div className="flex items-center gap-3 pt-1 text-[11px] text-slate-400">
                    <span className="flex items-center gap-1"><Eye className="w-3.5 h-3.5" /> {p.viewsCount || 0}</span>
                    <span className="flex items-center gap-1"><Heart className="w-3.5 h-3.5" /> {p.likesCount || 0}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </VendorPermissionGuard>
    </VendorLayout>
  );
}
