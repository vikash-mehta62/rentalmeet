'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Briefcase, Presentation, Landmark, PartyPopper, TreePine, BedDouble,
  Utensils, Laptop, Home, BookOpen, Flower2, Sparkles, Trophy, Building2
} from 'lucide-react';

// Empty defaults: all venue types come dynamically from /api/venue-types in MongoDB
export const DEFAULT_CATEGORY_ITEMS = [];
export const DEFAULT_VENUE_CATEGORIES = [];

const STYLE_BY_KEYWORD = [
  { match: 'meeting', icon: Briefcase, bg: '#E3F2FD', iconColor: '#1565C0', border: '#90CAF9' },
  { match: 'conference', icon: Presentation, bg: '#F3E5F5', iconColor: '#6A1B9A', border: '#CE93D8' },
  { match: 'auditorium', icon: Landmark, bg: '#FFEBEE', iconColor: '#B71C1C', border: '#EF9A9A' },
  { match: 'banquet', icon: PartyPopper, bg: '#FFF3E0', iconColor: '#E65100', border: '#FFB74D' },
  { match: 'farm', icon: TreePine, bg: '#E8F5E9', iconColor: '#2E7D32', border: '#A5D6A7' },
  { match: 'hotel', icon: BedDouble, bg: '#FFFDE7', iconColor: '#F57F17', border: '#FFF176' },
  { match: 'resort', icon: BedDouble, bg: '#FFFDE7', iconColor: '#F57F17', border: '#FFF176' },
  { match: 'restaurant', icon: Utensils, bg: '#FFF3E0', iconColor: '#E65100', border: '#FFCC80' },
  { match: 'cafe', icon: Utensils, bg: '#FFF3E0', iconColor: '#E65100', border: '#FFCC80' },
  { match: 'co-work', icon: Laptop, bg: '#E0F7FA', iconColor: '#00695C', border: '#80DEEA' },
  { match: 'cowork', icon: Laptop, bg: '#E0F7FA', iconColor: '#00695C', border: '#80DEEA' },
  { match: 'guest', icon: Home, bg: '#FCE4EC', iconColor: '#C2185B', border: '#F48FB1' },
  { match: 'training', icon: BookOpen, bg: '#E8EAF6', iconColor: '#283593', border: '#9FA8DA' },
  { match: 'marriage', icon: Flower2, bg: '#F1F8E9', iconColor: '#558B2F', border: '#C5E1A5' },
  { match: 'garden', icon: Flower2, bg: '#F1F8E9', iconColor: '#558B2F', border: '#C5E1A5' },
  { match: 'lawn', icon: Flower2, bg: '#F1F8E9', iconColor: '#558B2F', border: '#C5E1A5' },
  { match: 'turf', icon: Trophy, bg: '#ECFDF5', iconColor: '#047857', border: '#6EE7B7' },
  { match: 'sport', icon: Trophy, bg: '#ECFDF5', iconColor: '#047857', border: '#6EE7B7' },
  { match: 'play', icon: Sparkles, bg: '#EDE7F6', iconColor: '#4527A0', border: '#B39DDB' },
];

const FALLBACK_PALETTES = [
  { bg: '#E0F2FE', iconColor: '#0369A1', border: '#7DD3FC' },
  { bg: '#ECFDF5', iconColor: '#047857', border: '#6EE7B7' },
  { bg: '#FEF3C7', iconColor: '#B45309', border: '#FCD34D' },
  { bg: '#F3E8FF', iconColor: '#7E22CE', border: '#D8B4FE' },
  { bg: '#FFE4E6', iconColor: '#BE123C', border: '#FDA4AF' },
  { bg: '#CCFBF1', iconColor: '#0F766E', border: '#5EEAD4' },
];

let cachedVenueTypes = null;
let inflightPromise = null;

export function invalidateVenueTypesCache() {
  cachedVenueTypes = null;
  inflightPromise = null;
}

export function sortVenueTypesByOrder(list = []) {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const aIsObj = typeof a === 'object' && a !== null;
    const bIsObj = typeof b === 'object' && b !== null;
    if (!aIsObj && !bIsObj) return 0; // Strings (e.g. useVenueTypes().names) are already sequence-ordered
    const oa = aIsObj && Number.isFinite(Number(a.order)) ? Number(a.order) : Number.MAX_SAFE_INTEGER;
    const ob = bIsObj && Number.isFinite(Number(b.order)) ? Number(b.order) : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    const na = String(aIsObj ? (a.name || a.title || '') : a).toLowerCase();
    const nb = String(bIsObj ? (b.name || b.title || '') : b).toLowerCase();
    return na.localeCompare(nb);
  });
}

export async function fetchDynamicVenueTypes(force = false) {
  if (!force && Array.isArray(cachedVenueTypes) && cachedVenueTypes.length > 0) {
    return cachedVenueTypes;
  }
  if (!force && inflightPromise) return inflightPromise;

  const base = process.env.NEXT_PUBLIC_API_URL || '';
  inflightPromise = fetch(`${base}/venue-types`, { cache: 'no-store' })
    .then((r) => r.json())
    .then((d) => {
      const list = d?.success && Array.isArray(d.venueTypes) ? sortVenueTypesByOrder(d.venueTypes) : [];
      cachedVenueTypes = list;
      return list;
    })
    .catch(() => [])
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

export function useVenueTypes() {
  const [items, setItems] = useState(() => (Array.isArray(cachedVenueTypes) ? cachedVenueTypes : []));
  const [loading, setLoading] = useState(() => !(Array.isArray(cachedVenueTypes) && cachedVenueTypes.length > 0));

  const refetch = useCallback(async () => {
    setLoading(true);
    const list = await fetchDynamicVenueTypes(true);
    setItems(list);
    setLoading(false);
    return list;
  }, []);

  useEffect(() => {
    let active = true;
    fetchDynamicVenueTypes(true).then((list) => {
      if (!active) return;
      setItems(list);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  return {
    items,
    names: items.map((vt) => (typeof vt === 'string' ? vt : vt.name)).filter(Boolean),
    loading,
    refetch,
  };
}

export function getIconForCategory(name = '') {
  const n = String(name || '').toLowerCase();
  const matched = STYLE_BY_KEYWORD.find((k) => n.includes(k.match));
  if (matched) return matched.icon;
  if (n.includes('dining')) return Utensils;
  if (n.includes('class')) return BookOpen;
  if (n.includes('ground') || n.includes('court') || n.includes('stadium')) return Trophy;
  return Building2;
}

export function parseVenueTypes(venueOrType, preferredType = '') {
  const raw =
    venueOrType && typeof venueOrType === 'object' && !Array.isArray(venueOrType)
      ? venueOrType.venueType
      : venueOrType;

  let items = [];
  if (Array.isArray(raw)) {
    items = raw.flatMap((v) => String(v || '').split(/[;,]/));
  } else if (typeof raw === 'string') {
    items = raw.split(/[;,]/);
  }

  const seen = new Set();
  const list = [];
  for (const item of items) {
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(clean);
    }
  }

  let orderedList = list;
  const norm = (val) => String(val || '').trim().toLowerCase().replace(/[-_]+/g, ' ');
  const needle = norm(preferredType);
  if (needle && needle !== 'all' && list.length > 1) {
    let matchIdx = list.findIndex((t) => norm(t) === needle);
    if (matchIdx === -1) {
      matchIdx = list.findIndex((t) => norm(t).includes(needle) || needle.includes(norm(t)));
    }
    if (matchIdx > 0) {
      orderedList = [list[matchIdx], ...list.slice(0, matchIdx), ...list.slice(matchIdx + 1)];
    }
  }

  return {
    list: orderedList,
    primary: orderedList[0] || 'Venue',
    extraCount: Math.max(0, orderedList.length - 1),
  };
}

export function getUniqueVenueTypeOptions(items = [], getVenueOrType = (item) => item) {
  const map = new Map();
  (Array.isArray(items) ? items : []).forEach((item) => {
    const { list } = parseVenueTypes(getVenueOrType(item));
    list.forEach((name) => {
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, name);
    });
  });
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

export function getMergedVenueTypeOptions(dynamicNames = [], items = [], getVenueOrType = (item) => item) {
  const seen = new Set();
  const orderedDynamic = [];
  const dynamicInput = Array.isArray(dynamicNames) ? sortVenueTypesByOrder(dynamicNames) : [];

  dynamicInput.forEach((vt) => {
    const clean = (typeof vt === 'string' ? vt : (vt?.name || vt?.title || '')).trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      orderedDynamic.push(clean);
    }
  });

  const extraNames = [];
  (Array.isArray(items) ? items : []).forEach((item) => {
    const { list } = parseVenueTypes(getVenueOrType(item));
    list.forEach((name) => {
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        extraNames.push(name);
      }
    });
  });

  return [...orderedDynamic, ...extraNames.sort((a, b) => a.localeCompare(b))];
}

export function matchesVenueTypeFilter(venueOrType, filterValue = 'all') {
  if (!filterValue || filterValue === 'all') return true;
  const needle = String(filterValue).trim().toLowerCase();
  const { list } = parseVenueTypes(venueOrType);
  return list.some((name) => name.toLowerCase().includes(needle));
}

export function formatVenueCategoryItems(apiVenueTypes = []) {
  if (!Array.isArray(apiVenueTypes) || apiVenueTypes.length === 0) {
    return [];
  }

  return sortVenueTypesByOrder(apiVenueTypes)
    .map((vt, index) => {
      const name = (typeof vt === 'string' ? vt : (vt?.name || vt?.title || '')).trim();
      if (!name) return null;
      const lower = name.toLowerCase();
      const matchedStyle = STYLE_BY_KEYWORD.find((k) => lower.includes(k.match));
      const palette = FALLBACK_PALETTES[index % FALLBACK_PALETTES.length];
      return {
        id: name,
        label: name,
        icon: matchedStyle ? matchedStyle.icon : getIconForCategory(name),
        bg: matchedStyle ? matchedStyle.bg : palette.bg,
        iconColor: matchedStyle ? matchedStyle.iconColor : palette.iconColor,
        border: matchedStyle ? matchedStyle.border : palette.border,
      };
    })
    .filter(Boolean);
}
