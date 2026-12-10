'use client';

import { useState, useEffect, useCallback } from 'react';
import { SlidersHorizontal, GripVertical, Eye, EyeOff, ArrowUp, ArrowDown, RotateCcw, Check } from 'lucide-react';
import { getAuthHeaders } from '@/lib/api';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

/**
 * Hook for persisting widget visibility & ordering per dashboard panel
 */
export function useDashboardPreferences(panelKey, defaultSections = []) {
  const storageKey = `rm_dashboard_prefs_${panelKey}`;
  const defaultOrder = defaultSections.map((s) => s.id);

  const [prefs, setPrefs] = useState({
    order: defaultOrder,
    hidden: []
  });
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const normalizePrefs = useCallback(
    (raw) => {
      const rawOrder = Array.isArray(raw?.order) ? raw.order : [];
      const mergedOrder = rawOrder.filter((id) => defaultOrder.includes(id));
      defaultOrder.forEach((id, idx) => {
        if (mergedOrder.includes(id)) return;
        const prevId = idx > 0 ? defaultOrder[idx - 1] : null;
        const prevPos = prevId ? mergedOrder.indexOf(prevId) : -1;
        if (prevPos !== -1) mergedOrder.splice(prevPos + 1, 0, id);
        else mergedOrder.splice(idx, 0, id);
      });
      const hidden = Array.isArray(raw?.hidden)
        ? raw.hidden.filter((id) => defaultOrder.includes(id))
        : [];
      return { order: mergedOrder, hidden };
    },
    [defaultOrder.join(',')]
  );

  useEffect(() => {
    let loaded = null;
    try {
      const local = localStorage.getItem(storageKey);
      if (local) loaded = JSON.parse(local);
    } catch (_) {}

    if (loaded) {
      setPrefs(normalizePrefs(loaded));
    } else {
      setPrefs(normalizePrefs({ order: defaultOrder, hidden: [] }));
    }

    // Hydrate from server user profile if logged in
    (async () => {
      try {
        const headers = getAuthHeaders();
        if (!headers.Authorization) return;
        const res = await fetch(`${API_URL}/auth/me`, { headers });
        const data = await res.json();
        const serverPanel = data?.user?.dashboardPreferences?.[panelKey];
        if (serverPanel && (serverPanel.order || serverPanel.hidden)) {
          const normalized = normalizePrefs(serverPanel);
          setPrefs(normalized);
          try {
            localStorage.setItem(storageKey, JSON.stringify(normalized));
          } catch (_) {}
        }
      } catch (_) {}
    })();
  }, [panelKey, storageKey, normalizePrefs]);

  const persistPrefs = async (next) => {
    const normalized = normalizePrefs(next);
    setPrefs(normalized);
    try {
      localStorage.setItem(storageKey, JSON.stringify(normalized));
    } catch (_) {}

    setSaving(true);
    try {
      await fetch(`${API_URL}/auth/dashboard-preferences`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders()
        },
        body: JSON.stringify({ panel: panelKey, preferences: normalized })
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } catch (_) {
    } finally {
      setSaving(false);
    }
  };

  const toggleVisibility = (id) => {
    const isHidden = prefs.hidden.includes(id);
    const hidden = isHidden
      ? prefs.hidden.filter((item) => item !== id)
      : [...prefs.hidden, id];
    persistPrefs({ ...prefs, hidden });
  };

  const moveSection = (id, direction) => {
    const idx = prefs.order.indexOf(id);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= prefs.order.length) return;
    const nextOrder = [...prefs.order];
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(targetIdx, 0, moved);
    persistPrefs({ ...prefs, order: nextOrder });
  };

  const reorderSections = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    const fromIdx = prefs.order.indexOf(fromId);
    const toIdx = prefs.order.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const nextOrder = [...prefs.order];
    const [moved] = nextOrder.splice(fromIdx, 1);
    nextOrder.splice(toIdx, 0, moved);
    persistPrefs({ ...prefs, order: nextOrder });
  };

  const resetPreferences = () => {
    persistPrefs({ order: defaultOrder, hidden: [] });
  };

  const isVisible = (id) => !prefs.hidden.includes(id);

  return {
    prefs,
    isVisible,
    toggleVisibility,
    moveSection,
    reorderSections,
    resetPreferences,
    saving,
    savedNotice
  };
}

/**
 * Wrapper that makes any dashboard block draggable up/down in place
 */
export function DraggableDashboardSection({
  id,
  title,
  draggedId,
  setDraggedId,
  onDropReorder,
  onMoveUp,
  onMoveDown,
  isFirst = false,
  isLast = false,
  children
}) {
  const [dragOver, setDragOver] = useState(false);

  return (
    <section
      draggable
      onDragStart={(e) => {
        setDraggedId?.(id);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (draggedId && draggedId !== id) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const sourceId = draggedId || e.dataTransfer.getData('text/plain');
        if (sourceId && sourceId !== id) {
          onDropReorder?.(sourceId, id);
        }
        setDraggedId?.(null);
      }}
      onDragEnd={() => {
        setDragOver(false);
        setDraggedId?.(null);
      }}
      className={`group/drag relative transition-all rounded-2xl ${
        dragOver ? 'ring-2 ring-primary-500 ring-offset-2 dark:ring-offset-slate-950 bg-primary-50/20' : ''
      } ${draggedId === id ? 'opacity-60' : ''}`}
    >
      {/* Floating Drag & Reorder Toolbar */}
      <div className="flex items-center justify-between mb-2 px-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-400 dark:text-slate-500 cursor-grab active:cursor-grabbing select-none">
          <GripVertical className="w-3.5 h-3.5 text-gray-400 group-hover/drag:text-primary-500 transition-colors" />
          <span className="uppercase tracking-wider text-[11px]">{title}</span>
        </div>
        <div className="flex items-center gap-1 opacity-60 group-hover/drag:opacity-100 transition-opacity">
          {!isFirst && (
            <button
              type="button"
              onClick={() => onMoveUp?.(id)}
              className="p-1 rounded-md hover:bg-gray-200 dark:hover:bg-slate-800 text-gray-500"
              title="Move section up"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          )}
          {!isLast && (
            <button
              type="button"
              onClick={() => onMoveDown?.(id)}
              className="p-1 rounded-md hover:bg-gray-200 dark:hover:bg-slate-800 text-gray-500"
              title="Move section down"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {children}
    </section>
  );
}

/**
 * Bottom Dashboard Settings Panel for customizing visible cards & drag-drop section order
 */
export default function DashboardCustomizer({
  sections = [],
  prefs,
  onToggleVisibility,
  onMoveSection,
  onReorderSections,
  onReset,
  saving = false,
  savedNotice = false
}) {
  const [expanded, setExpanded] = useState(false);
  const [draggingId, setDraggingId] = useState(null);

  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const orderedSections = (prefs?.order || []).map((id) => sectionMap.get(id)).filter(Boolean);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 bg-gray-50/70 dark:bg-slate-800/40">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary-100 dark:bg-primary-900/30 text-primary-600 flex items-center justify-center">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-dark-800 dark:text-slate-100">
              Dashboard Settings &amp; Customization
            </h3>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              Show/hide dashboard cards or drag sections to arrange your layout
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-lg">
              <Check className="w-3.5 h-3.5" /> Saved
            </span>
          )}
          {saving && (
            <span className="text-xs text-gray-400">Saving...</span>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-primary-600 hover:bg-primary-700 text-white transition-colors"
          >
            {expanded ? 'Hide Settings' : 'Customize Dashboard'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-5 border-t border-gray-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-gray-500 dark:text-slate-400">
              Drag rows or use arrows to reorder sections. Toggle the eye icon to show/hide.
            </p>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Default
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {orderedSections.map((sec, idx) => {
              const hidden = prefs?.hidden?.includes(sec.id);
              return (
                <div
                  key={sec.id}
                  draggable
                  onDragStart={() => setDraggingId(sec.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggingId && draggingId !== sec.id) {
                      onReorderSections?.(draggingId, sec.id);
                    }
                    setDraggingId(null);
                  }}
                  onDragEnd={() => setDraggingId(null)}
                  className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-all cursor-grab active:cursor-grabbing ${
                    hidden
                      ? 'bg-gray-50 dark:bg-slate-900/40 border-gray-200 dark:border-slate-800 opacity-65'
                      : 'bg-white dark:bg-slate-800/60 border-gray-200 dark:border-slate-700 shadow-xs'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GripVertical className="w-4 h-4 text-gray-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-800 dark:text-slate-100 truncate">
                        {sec.label}
                      </p>
                      {sec.description && (
                        <p className="text-[11px] text-gray-400 truncate">{sec.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveSection?.(sec.id, 'up')}
                      className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 disabled:opacity-30"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedSections.length - 1}
                      onClick={() => onMoveSection?.(sec.id, 'down')}
                      className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 disabled:opacity-30"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleVisibility?.(sec.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        hidden
                          ? 'bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-300'
                          : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {hidden ? 'Hidden' : 'Visible'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
