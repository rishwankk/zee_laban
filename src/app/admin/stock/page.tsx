'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  api,
  Store,
  CategoryStock,
  CategoryStockLog
} from '@/lib/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import {
  Layers,
  Store as StoreIcon,
  MapPin,
  Save,
  History,
  CheckCircle,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  Package,
  Minus,
  Plus,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  FileDown,
  AlertCircle,
  ArrowRight
} from 'lucide-react';

type StatusFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';

interface StoreStockSnapshot {
  store: Store;
  categories: CategoryStock[];
  logs: CategoryStockLog[];
}

function getStatusBadge(status: CategoryStock['status']) {
  switch (status) {
    case 'in_stock':
      return { bg: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', label: 'In Stock' };
    case 'low_stock':
      return { bg: 'bg-amber-50 text-amber-700 border-amber-200/80', label: 'Low Stock' };
    case 'out_of_stock':
      return { bg: 'bg-rose-50 text-rose-700 border-rose-200/80', label: 'Out of Stock' };
    default:
      return { bg: 'bg-slate-50 text-slate-600 border-slate-200', label: status };
  }
}

function deriveStockStatus(qty: number): CategoryStock['status'] {
  if (qty <= 0) return 'out_of_stock';
  if (qty < 10) return 'low_stock';
  return 'in_stock';
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AdminStockPage() {
  const { user } = useAuthStore();

  // Core multi-store stock data
  const [stores, setStores] = useState<Store[]>([]);
  const [stockByStore, setStockByStore] = useState<Record<string, CategoryStock[]>>({});
  const [logsByStore, setLogsByStore] = useState<Record<string, CategoryStockLog[]>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string>('');

  // Store & UI filtering
  const [selectedStoreId, setSelectedStoreId] = useState<string>('all');
  const [comparisonViewMode, setComparisonViewMode] = useState<'cards' | 'table'>('cards');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Local editable quantities keyed by `${storeId}::${category}`
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});

  // Save & feedback states
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [successKey, setSuccessKey] = useState<string | null>(null);
  const [isSavingBulk, setIsSavingBulk] = useState<boolean>(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadRequestIdRef = useRef<number>(0);
  const isInternalSaveRef = useRef<boolean>(false);
  const savedQuantitiesRef = useRef<Record<string, number>>({});

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const fetchAllStoresStock = useCallback(async () => {
    const storesList = await api.getStores();
    const activeStores = storesList.filter((s) => s.is_active !== false);
    const targetStores = activeStores.length > 0 ? activeStores : storesList;

    const snapshots: StoreStockSnapshot[] = await Promise.all(
      targetStores.map(async (st) => {
        const [categories, logs] = await Promise.all([
          api.getCategoryStockByStore(st.id).catch(() => [] as CategoryStock[]),
          api.getCategoryStockLogs(st.id).catch(() => [] as CategoryStockLog[])
        ]);
        return { store: st, categories, logs };
      })
    );

    const nextStockMap: Record<string, CategoryStock[]> = {};
    const nextLogsMap: Record<string, CategoryStockLog[]> = {};
    const nextQuantities: Record<string, number> = {};

    snapshots.forEach((snap) => {
      nextStockMap[snap.store.id] = snap.categories;
      nextLogsMap[snap.store.id] = snap.logs;
      snap.categories.forEach((cat) => {
        nextQuantities[`${snap.store.id}::${cat.category}`] = cat.quantity;
      });
    });

    return {
      stores: targetStores,
      stockByStore: nextStockMap,
      logsByStore: nextLogsMap,
      quantities: nextQuantities
    };
  }, []);

  const reloadData = useCallback(
    async (silent = false, forceResetKeys?: string[]) => {
      const reqId = ++loadRequestIdRef.current;
      if (!silent) setIsRefreshing(true);
      try {
        const data = await fetchAllStoresStock();
        if (reqId !== loadRequestIdRef.current) return;

        const prevSaved = savedQuantitiesRef.current;
        const resetSet = new Set(forceResetKeys || []);

        setStores(data.stores);
        setStockByStore(data.stockByStore);
        setLogsByStore(data.logsByStore);
        setQuantities((prev) => {
          const next: Record<string, number> = { ...data.quantities };
          Object.keys(prev).forEach((k) => {
            if (!resetSet.has(k) && prevSaved[k] !== undefined && prev[k] !== prevSaved[k]) {
              next[k] = prev[k];
            }
          });
          return next;
        });
        savedQuantitiesRef.current = data.quantities;
        setLoadError('');
      } catch (err) {
        if (reqId !== loadRequestIdRef.current) return;
        console.error('Failed to reload admin store stock:', err);
        setLoadError('Unable to refresh store category stock right now.');
      } finally {
        if (reqId === loadRequestIdRef.current) {
          setIsRefreshing(false);
          setLoading(false);
        }
      }
    },
    [fetchAllStoresStock]
  );

  // Initial mount load (also checks ?store=<id> query param)
  useEffect(() => {
    let ignore = false;
    const reqId = ++loadRequestIdRef.current;

    const init = async () => {
      try {
        const data = await fetchAllStoresStock();
        if (ignore || reqId !== loadRequestIdRef.current) return;

        setStores(data.stores);
        setStockByStore(data.stockByStore);
        setLogsByStore(data.logsByStore);
        setQuantities(data.quantities);
        savedQuantitiesRef.current = data.quantities;
        setLoadError('');

        if (typeof window !== 'undefined') {
          const queryStore = new URLSearchParams(window.location.search).get('store');
          if (queryStore && data.stores.some((s) => s.id === queryStore)) {
            setSelectedStoreId(queryStore);
          }
        }
      } catch (err) {
        if (!ignore && reqId === loadRequestIdRef.current) {
          console.error('Failed to load admin stock control:', err);
          setLoadError('Failed to load store category stocks.');
        }
      } finally {
        if (!ignore && reqId === loadRequestIdRef.current) {
          setLoading(false);
        }
      }
    };

    init();
    return () => {
      ignore = true;
    };
  }, [fetchAllStoresStock]);

  // Listen to stock updates across external tabs/components
  useEffect(() => {
    const handleSync = () => {
      if (isInternalSaveRef.current) return;
      void reloadData(true);
    };
    window.addEventListener('lbn_realtime_category_stock', handleSync);
    window.addEventListener('lbn_realtime_stock', handleSync);
    return () => {
      window.removeEventListener('lbn_realtime_category_stock', handleSync);
      window.removeEventListener('lbn_realtime_stock', handleSync);
    };
  }, [reloadData]);

  const storeMap = useMemo(() => {
    const map = new Map<string, Store>();
    stores.forEach((s) => map.set(s.id, s));
    return map;
  }, [stores]);

  const activeStoreObj = selectedStoreId === 'all' ? null : storeMap.get(selectedStoreId) || null;

  // Store-wise overview metrics
  const storeSummaries = useMemo(() => {
    return stores.map((st) => {
      const cats = stockByStore[st.id] || [];
      const inStock = cats.filter((c) => c.status === 'in_stock').length;
      const lowStock = cats.filter((c) => c.status === 'low_stock').length;
      const outOfStock = cats.filter((c) => c.status === 'out_of_stock').length;
      const totalUnits = cats.reduce((sum, c) => sum + (Number(c.quantity) || 0), 0);
      const alertCategories = cats.filter((c) => c.status !== 'in_stock');

      return {
        store: st,
        totalCategories: cats.length,
        inStock,
        lowStock,
        outOfStock,
        totalUnits,
        alertCategories
      };
    });
  }, [stores, stockByStore]);

  // Global metrics across all outlets or selected outlet
  const scopedCategories = useMemo(() => {
    if (selectedStoreId === 'all') {
      return stores.flatMap((st) => stockByStore[st.id] || []);
    }
    return stockByStore[selectedStoreId] || [];
  }, [selectedStoreId, stores, stockByStore]);

  const metrics = useMemo(() => {
    return {
      total: scopedCategories.length,
      inStock: scopedCategories.filter((c) => c.status === 'in_stock').length,
      lowStock: scopedCategories.filter((c) => c.status === 'low_stock').length,
      outOfStock: scopedCategories.filter((c) => c.status === 'out_of_stock').length
    };
  }, [scopedCategories]);

  // Selected store's filtered category list
  const selectedStoreCategories = useMemo(() => {
    if (selectedStoreId === 'all') return [];
    const list = stockByStore[selectedStoreId] || [];
    const q = searchQuery.trim().toLowerCase();

    return list.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      const catMatch = item.category.toLowerCase().includes(q);
      const prodMatch =
        item.products?.some((p) => p.name.toLowerCase().includes(q)) || false;
      return catMatch || prodMatch;
    });
  }, [selectedStoreId, stockByStore, searchQuery, statusFilter]);

  // Categories with unsaved local edits in the currently selected store
  const dirtyCategories = useMemo(() => {
    if (selectedStoreId === 'all') return [];
    const list = stockByStore[selectedStoreId] || [];
    return list.filter((item) => {
      const editedQty = quantities[`${selectedStoreId}::${item.category}`];
      return editedQty !== undefined && editedQty !== item.quantity;
    });
  }, [selectedStoreId, stockByStore, quantities]);

  // Consolidated logs (all stores or selected store)
  const displayedLogs = useMemo(() => {
    if (selectedStoreId !== 'all') {
      return logsByStore[selectedStoreId] || [];
    }
    const all = stores.flatMap((st) => logsByStore[st.id] || []);
    return all
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      .slice(0, 60);
  }, [selectedStoreId, stores, logsByStore]);

  // Quantity handlers
  const handleQtyChange = (storeId: string, categoryName: string, rawVal: string) => {
    const parsed = parseInt(rawVal, 10);
    const nextQty = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    setQuantities((prev) => ({
      ...prev,
      [`${storeId}::${categoryName}`]: nextQty
    }));
  };

  const handleStepQty = (storeId: string, categoryName: string, delta: number) => {
    const key = `${storeId}::${categoryName}`;
    setQuantities((prev) => ({
      ...prev,
      [key]: Math.max(0, (prev[key] ?? 0) + delta)
    }));
  };

  const toggleExpand = (categoryName: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [categoryName]: !prev[categoryName]
    }));
  };

  // Save a single category's stock for a store
  const handleSaveStock = async (
    storeId: string,
    categoryName: string,
    qty: number,
    explicitStatus?: CategoryStock['status']
  ) => {
    const key = `${storeId}::${categoryName}`;
    setUpdatingKey(key);
    isInternalSaveRef.current = true;
    try {
      const nextStatus = explicitStatus || deriveStockStatus(qty);
      const actorId = user?.id || 'admin';
      const actorName = user?.name ? `${user.name} (Admin)` : 'Super Admin';

      await api.updateCategoryStockQuantity(
        storeId,
        categoryName,
        qty,
        nextStatus,
        actorId,
        actorName
      );

      setSuccessKey(key);
      window.setTimeout(() => {
        setSuccessKey((prev) => (prev === key ? null : prev));
      }, 1500);

      showToast(
        'success',
        `Updated ${categoryName} (${storeMap.get(storeId)?.name || 'Outlet'}) to ${qty} units.`
      );
      await reloadData(true, [key]);
    } catch (err) {
      console.error('Failed to update category stock:', err);
      showToast('error', `Could not update stock for ${categoryName}.`);
    } finally {
      isInternalSaveRef.current = false;
      setUpdatingKey(null);
    }
  };

  // Quick toggle between In Stock and Out of Stock
  const handleToggleAvailability = async (
    storeId: string,
    categoryName: string,
    currentStatus: CategoryStock['status'],
    currentQty: number
  ) => {
    if (currentStatus === 'in_stock' || currentStatus === 'low_stock') {
      await handleSaveStock(storeId, categoryName, 0, 'out_of_stock');
    } else {
      const restockQty = Math.max(50, currentQty);
      await handleSaveStock(storeId, categoryName, restockQty, 'in_stock');
    }
  };

  // Save all edited categories for the active store in one go
  const handleSaveAllDirty = async () => {
    if (selectedStoreId === 'all' || dirtyCategories.length === 0) return;

    setIsSavingBulk(true);
    isInternalSaveRef.current = true;
    const savedKeys: string[] = [];
    try {
      const actorId = user?.id || 'admin';
      const actorName = user?.name ? `${user.name} (Admin)` : 'Super Admin';

      for (const item of dirtyCategories) {
        const key = `${selectedStoreId}::${item.category}`;
        const nextQty = quantities[key] ?? item.quantity;
        await api.updateCategoryStockQuantity(
          selectedStoreId,
          item.category,
          nextQty,
          deriveStockStatus(nextQty),
          actorId,
          actorName
        );
        savedKeys.push(key);
      }

      showToast(
        'success',
        `Saved ${dirtyCategories.length} updated categor${dirtyCategories.length === 1 ? 'y' : 'ies'} for ${activeStoreObj?.name || 'outlet'}.`
      );
      await reloadData(true, savedKeys);
    } catch (err) {
      console.error('Bulk category stock update failed:', err);
      showToast('error', 'Failed while saving multiple stock updates.');
    } finally {
      isInternalSaveRef.current = false;
      setIsSavingBulk(false);
    }
  };

  const handleExportCsv = () => {
    const rows: string[][] = [
      ['Outlet', 'Location', 'Category', 'Quantity', 'Status', 'Linked Products', 'Last Updated By', 'Last Updated At']
    ];

    const targetStores =
      selectedStoreId === 'all' ? stores : stores.filter((s) => s.id === selectedStoreId);

    targetStores.forEach((st) => {
      const cats = stockByStore[st.id] || [];
      cats.forEach((c) => {
        rows.push([
          st.name,
          st.location || '',
          c.category,
          String(c.quantity),
          c.status,
          String(c.product_count),
          c.updated_by || '',
          c.updated_at || ''
        ]);
      });
    });

    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `store-category-stock-${selectedStoreId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-sm font-bold text-text-muted animate-pulse">
          Loading store-wise category inventory stock...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-14 animate-fade-in max-w-7xl mx-auto">
      {/* Floating Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center space-x-2.5 rounded-2xl px-4 py-3 text-xs font-bold shadow-xl border ${
            toast.type === 'success'
              ? 'bg-emerald-900 text-white border-emerald-700'
              : 'bg-rose-900 text-white border-rose-700'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-300 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* ─── HEADER ─── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start space-x-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Layers className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-black text-text-primary tracking-tight">
                Store-Wise Category Stock Control
              </h1>
              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-primary/10 text-primary uppercase tracking-wider">
                Admin Controlled
              </span>
            </div>
            <p className="text-xs sm:text-sm font-medium text-text-muted mt-0.5">
              Select a shop outlet to update all category stock pools and POS availability. Store-side stock editing is disabled.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void reloadData(false)}
            disabled={isRefreshing}
            className="flex items-center space-x-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-primary' : 'text-slate-400'}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center space-x-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition-all active:scale-95 cursor-pointer"
          >
            <FileDown className="h-4 w-4 text-slate-500" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 flex items-center space-x-3 text-xs font-bold text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* ─── SHOPWISE OUTLET SELECTOR ─── */}
      <div className="rounded-3xl bg-white border border-slate-100 p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <StoreIcon className="h-4 w-4 text-primary" />
            <span className="text-xs font-black uppercase tracking-wider text-text-primary">
              Select Store to Update Category Stock
            </span>
          </div>
          <span className="text-[11px] font-bold text-text-muted truncate">
            {selectedStoreId === 'all'
              ? `All Outlets Overview (${stores.length} Shops)`
              : `Managing Stock for: ${activeStoreObj?.name || 'Selected Outlet'}`}
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none w-full">
          <button
            type="button"
            onClick={() => {
              setSelectedStoreId('all');
              setStatusFilter('all');
            }}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shrink-0 ${
              selectedStoreId === 'all'
                ? 'bg-primary text-white shadow-md shadow-primary/25 border border-primary'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
            }`}
          >
            <StoreIcon className="h-4 w-4" />
            <span>All Outlets Overview</span>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                selectedStoreId === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {stores.length}
            </span>
          </button>

          {storeSummaries.map((sum) => {
            const isSelected = selectedStoreId === sum.store.id;
            const alertCount = sum.lowStock + sum.outOfStock;

            return (
              <button
                key={sum.store.id}
                type="button"
                onClick={() => setSelectedStoreId(sum.store.id)}
                className={`flex items-center space-x-2 px-4 py-2.5 rounded-2xl text-xs font-black tracking-wide transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-primary text-white shadow-md shadow-primary/25 border border-primary'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
                }`}
              >
                <MapPin className={`h-3.5 w-3.5 ${isSelected ? 'text-primary-light' : 'text-slate-400'}`} />
                <span>{sum.store.name}</span>
                {alertCount > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                      isSelected
                        ? 'bg-amber-300 text-slate-900'
                        : sum.outOfStock > 0
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                    title={`${sum.outOfStock} empty, ${sum.lowStock} low stock`}
                  >
                    {alertCount} alert{alertCount > 1 ? 's' : ''}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── METRIC CARDS BAR ─── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`rounded-2xl sm:rounded-3xl bg-white border p-3.5 sm:p-5 shadow-sm hover:shadow-md transition-all flex items-center justify-between group cursor-pointer ${
            statusFilter === 'all' && selectedStoreId !== 'all'
              ? 'border-primary ring-2 ring-primary/10'
              : 'border-slate-100'
          }`}
        >
          <div className="text-left">
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-slate-400 group-hover:text-primary transition-colors">
              {selectedStoreId === 'all' ? 'Total Pools' : 'Categories'}
            </span>
            <h3 className="font-display text-lg sm:text-2xl font-black text-slate-800 mt-0.5 font-mono">
              {metrics.total}
            </h3>
          </div>
          <div className="flex h-9 w-9 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-blue-50 text-primary border border-blue-100/50">
            <Layers className="h-4 w-4 sm:h-6 sm:w-6 stroke-[2.5px]" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('in_stock')}
          className={`rounded-2xl sm:rounded-3xl bg-white border p-3.5 sm:p-5 shadow-sm hover:shadow-md transition-all flex items-center justify-between group cursor-pointer ${
            statusFilter === 'in_stock' && selectedStoreId !== 'all'
              ? 'border-emerald-400 ring-2 ring-emerald-400/10'
              : 'border-emerald-50'
          }`}
        >
          <div className="text-left">
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-emerald-500">
              In Stock
            </span>
            <h3 className="font-display text-lg sm:text-2xl font-black text-emerald-700 mt-0.5 font-mono">
              {metrics.inStock}
            </h3>
          </div>
          <div className="flex h-9 w-9 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-emerald-50 text-emerald-500 border border-emerald-100/50">
            <CheckCircle className="h-4 w-4 sm:h-6 sm:w-6 stroke-[2.5px]" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('low_stock')}
          className={`rounded-2xl sm:rounded-3xl bg-white border p-3.5 sm:p-5 shadow-sm hover:shadow-md transition-all flex items-center justify-between group cursor-pointer ${
            statusFilter === 'low_stock' && selectedStoreId !== 'all'
              ? 'border-amber-400 ring-2 ring-amber-400/10'
              : 'border-amber-50'
          }`}
        >
          <div className="text-left">
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-amber-500">
              Low Stock
            </span>
            <h3 className="font-display text-lg sm:text-2xl font-black text-amber-700 mt-0.5 font-mono">
              {metrics.lowStock}
            </h3>
          </div>
          <div className="flex h-9 w-9 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-amber-50 text-amber-500 border border-amber-100/50">
            <AlertTriangle className="h-4 w-4 sm:h-6 sm:w-6 stroke-[2.5px]" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('out_of_stock')}
          className={`rounded-2xl sm:rounded-3xl bg-white border p-3.5 sm:p-5 shadow-sm hover:shadow-md transition-all flex items-center justify-between group cursor-pointer ${
            statusFilter === 'out_of_stock' && selectedStoreId !== 'all'
              ? 'border-red-400 ring-2 ring-red-400/10'
              : 'border-red-50'
          }`}
        >
          <div className="text-left">
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-red-500">
              Out of Stock
            </span>
            <h3 className="font-display text-lg sm:text-2xl font-black text-red-700 mt-0.5 font-mono">
              {metrics.outOfStock}
            </h3>
          </div>
          <div className="flex h-9 w-9 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-red-50 text-red-500 border border-red-100/50">
            <XCircle className="h-4 w-4 sm:h-6 sm:w-6 stroke-[2.5px]" />
          </div>
        </button>
      </div>

      {/* ─── ALL OUTLETS OVERVIEW MODE ─── */}
      {selectedStoreId === 'all' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 cols: Outlet-Wise Stock Comparison */}
          <div className="lg:col-span-2 rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-lg font-black text-slate-900">
                  Outlet-Wise Category Stock Status
                </h2>
                <p className="text-xs font-semibold text-slate-500 mt-0.5">
                  Click any outlet below to open and update its category stock quantities.
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setComparisonViewMode('cards')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    comparisonViewMode === 'cards'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Cards
                </button>
                <button
                  type="button"
                  onClick={() => setComparisonViewMode('table')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    comparisonViewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Table
                </button>
              </div>
            </div>

            {stores.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <Package className="h-10 w-10 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-400">No store outlets registered yet.</p>
              </div>
            ) : comparisonViewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {storeSummaries.map((sum) => (
                  <div
                    key={sum.store.id}
                    className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm hover:shadow-md hover:border-primary/40 transition-all flex flex-col justify-between space-y-4 relative overflow-hidden"
                  >
                    <div
                      className={`absolute top-0 inset-x-0 h-1.5 ${
                        sum.outOfStock > 0
                          ? 'bg-rose-500'
                          : sum.lowStock > 0
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                    />

                    <div className="flex items-start justify-between gap-2 pt-1">
                      <div className="flex items-start space-x-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                          <StoreIcon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display font-black text-base text-slate-900 truncate">
                            {sum.store.name}
                          </h3>
                          <p className="text-xs font-semibold text-slate-500 flex items-center space-x-1 mt-0.5">
                            <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="truncate">{sum.store.location || 'Outlet'}</span>
                          </p>
                        </div>
                      </div>

                      <span className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-1 font-mono text-[10px] font-black text-slate-700">
                        {sum.totalCategories} Cats
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-2xl bg-emerald-50 border border-emerald-100 p-2.5">
                        <span className="text-[9px] font-black uppercase text-emerald-700 block">
                          In Stock
                        </span>
                        <span className="font-mono text-base font-black text-emerald-700">
                          {sum.inStock}
                        </span>
                      </div>
                      <div className="rounded-2xl bg-amber-50 border border-amber-100 p-2.5">
                        <span className="text-[9px] font-black uppercase text-amber-700 block">
                          Low
                        </span>
                        <span className="font-mono text-base font-black text-amber-700">
                          {sum.lowStock}
                        </span>
                      </div>
                      <div className="rounded-2xl bg-rose-50 border border-rose-100 p-2.5">
                        <span className="text-[9px] font-black uppercase text-rose-700 block">
                          Empty
                        </span>
                        <span className="font-mono text-base font-black text-rose-700">
                          {sum.outOfStock}
                        </span>
                      </div>
                    </div>

                    {sum.alertCategories.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {sum.alertCategories.slice(0, 4).map((cat) => (
                          <span
                            key={cat.category}
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold border ${
                              cat.status === 'out_of_stock'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {cat.category}: {cat.quantity}
                          </span>
                        ))}
                        {sum.alertCategories.length > 4 && (
                          <span className="text-[10px] font-bold text-slate-400 self-center">
                            +{sum.alertCategories.length - 4} more
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] font-bold text-emerald-600">
                        All {sum.totalCategories} categories stocked ({sum.totalUnits} total units)
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedStoreId(sum.store.id)}
                      className="w-full flex items-center justify-center space-x-2 rounded-2xl bg-primary hover:bg-primary-dark py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-sm transition-all cursor-pointer"
                    >
                      <span>Select &amp; Update Stock</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-3">Store Outlet</th>
                      <th className="py-3 px-3 text-center">Categories</th>
                      <th className="py-3 px-3 text-center">In Stock</th>
                      <th className="py-3 px-3 text-center">Low</th>
                      <th className="py-3 px-3 text-center">Empty</th>
                      <th className="py-3 px-3 text-right">Total Units</th>
                      <th className="py-3 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {storeSummaries.map((sum) => (
                      <tr key={sum.store.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3 font-bold text-slate-900">
                          <div>{sum.store.name}</div>
                          <div className="text-[10px] text-slate-400 font-semibold">
                            {sum.store.location || 'Outlet'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-700">
                          {sum.totalCategories}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-black text-emerald-700">
                          {sum.inStock}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-black text-amber-600">
                          {sum.lowStock}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-black text-rose-600">
                          {sum.outOfStock}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-700">
                          {sum.totalUnits}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedStoreId(sum.store.id)}
                            className="rounded-xl bg-primary/10 hover:bg-primary hover:text-white px-3 py-1.5 text-[11px] font-black text-primary transition-all cursor-pointer"
                          >
                            Update Stock
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right Col: Consolidated Stock Update Log */}
          <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm flex flex-col max-h-[750px]">
            <div className="flex items-center space-x-2 mb-4 pb-3 border-b border-slate-100">
              <History className="h-5 w-5 text-primary" />
              <div>
                <h3 className="font-display text-sm font-black text-slate-800">
                  Recent Stock Updates (All Stores)
                </h3>
                <p className="text-[10px] font-semibold text-slate-400">
                  Latest category stock adjustments across outlets
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1 scrollbar-thin">
              {displayedLogs.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-12 italic">
                  No stock update logs recorded yet.
                </p>
              ) : (
                displayedLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-xs text-slate-800 truncate">
                        {log.category}
                      </span>
                      <span className="font-mono text-[9px] font-bold text-slate-400 shrink-0">
                        {new Date(log.updated_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short'
                        })}{' '}
                        {new Date(log.updated_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                      <span className="inline-flex items-center space-x-1 text-primary">
                        <MapPin className="h-3 w-3" />
                        <span>{storeMap.get(log.store_id)?.name || log.store_id}</span>
                      </span>
                      <span className="truncate max-w-[130px]">By {log.updated_by || 'Admin'}</span>
                    </div>

                    <div className="flex items-center justify-between pt-1.5 border-t border-dashed border-slate-200 text-[11px] font-mono">
                      <div className="flex items-center space-x-1 font-bold text-slate-700">
                        <span>{log.old_quantity ?? '—'}</span>
                        <span>→</span>
                        <span className="font-black text-primary-dark">{log.new_quantity}</span>
                      </div>
                      <span
                        className={`text-[9px] font-sans font-black px-2 py-0.5 rounded-full uppercase ${
                          log.new_status === 'in_stock'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                            : log.new_status === 'low_stock'
                            ? 'bg-amber-50 text-amber-700 border border-amber-100'
                            : 'bg-rose-50 text-rose-700 border border-rose-100'
                        }`}
                      >
                        {log.new_status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        /* ─── SELECTED STORE STOCK UPDATION WORKSPACE ─── */
        <div className="space-y-5">
          {/* Selected Store Banner + Save All Dirty Bar */}
          <div className="rounded-3xl bg-gradient-to-r from-slate-900 to-slate-800 text-white p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center space-x-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-primary-light">
                <StoreIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base sm:text-lg font-black truncate">
                    {activeStoreObj?.name || 'Selected Store'}
                  </h2>
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                    {activeStoreObj?.location || 'Outlet'}
                  </span>
                </div>
                <p className="text-xs text-slate-300 font-medium mt-0.5">
                  All products inside a category share that category&apos;s stock pool during POS billing.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {dirtyCategories.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSaveAllDirty()}
                  disabled={isSavingBulk}
                  className="flex items-center space-x-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-4 py-2 text-xs font-black uppercase tracking-wider transition-all cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>
                    {isSavingBulk
                      ? 'Saving All...'
                      : `Save All Changes (${dirtyCategories.length})`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedStoreId('all')}
                className="rounded-xl bg-white/10 hover:bg-white/20 px-3.5 py-2 text-xs font-bold text-slate-200 transition-all cursor-pointer"
              >
                All Outlets Overview
              </button>
            </div>
          </div>

          {/* Left Categories + Right Store Logs Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              {/* Search & Status Filter Bar */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search category or contained product..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200/80 bg-white py-3 pl-11 pr-4 text-xs font-bold text-slate-800 placeholder-slate-400 shadow-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/5 transition-all"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs font-bold text-slate-700 shadow-sm outline-none focus:border-primary cursor-pointer"
                >
                  <option value="all">All Statuses</option>
                  <option value="in_stock">In Stock</option>
                  <option value="low_stock">Low Stock (&lt; 10)</option>
                  <option value="out_of_stock">Out of Stock (0)</option>
                </select>
              </div>

              {/* Category Cards */}
              <div className="space-y-3">
                {selectedStoreCategories.length === 0 ? (
                  <div className="rounded-3xl bg-white border border-slate-100 p-12 text-center shadow-sm">
                    <Package className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                    <h4 className="font-display text-sm font-black text-slate-700">
                      No matching categories found
                    </h4>
                    <p className="text-xs text-slate-400 font-semibold mt-1">
                      Try refining your search or status filter, or add categories in Master Menu.
                    </p>
                  </div>
                ) : (
                  selectedStoreCategories.map((item) => {
                    const key = `${selectedStoreId}::${item.category}`;
                    const badge = getStatusBadge(item.status);
                    const isExpanded = Boolean(expandedCategories[item.category]);
                    const currentQty = quantities[key] ?? item.quantity;
                    const isDirty = currentQty !== item.quantity;
                    const isCurrentlyUpdating = updatingKey === key;
                    const isRecentlySuccess = successKey === key;

                    return (
                      <div
                        key={key}
                        className={`rounded-2xl sm:rounded-3xl bg-white border p-4 sm:p-5 shadow-sm hover:shadow-md transition-all space-y-4 ${
                          isDirty ? 'border-primary/50 ring-2 ring-primary/10' : 'border-slate-100'
                        }`}
                      >
                        {/* Top Row */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-base font-black text-slate-800">
                                {item.category}
                              </h3>
                              <span
                                className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${badge.bg}`}
                              >
                                {badge.label}
                              </span>
                              {isDirty && (
                                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                                  Unsaved ({item.quantity} → {currentQty})
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                              Controls pool of {item.product_count} linked item
                              {item.product_count === 1 ? '' : 's'}
                              {item.updated_by ? ` • Last updated by ${item.updated_by}` : ''}
                            </p>
                          </div>

                          <div className="flex items-center space-x-2">
                            <button
                              type="button"
                              disabled={isCurrentlyUpdating}
                              onClick={() =>
                                void handleToggleAvailability(
                                  selectedStoreId,
                                  item.category,
                                  item.status,
                                  currentQty
                                )
                              }
                              className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer border disabled:opacity-60 ${
                                item.status === 'out_of_stock'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                              }`}
                            >
                              {item.status === 'out_of_stock'
                                ? 'Mark Available'
                                : 'Mark Out of Stock'}
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleExpand(item.category)}
                              className="p-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-500 transition-all cursor-pointer"
                              title="View Category Products"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Quantity Stepper & Save Button */}
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100">
                          <div className="flex items-center space-x-2 w-full sm:w-auto">
                            <button
                              type="button"
                              onClick={() => handleStepQty(selectedStoreId, item.category, -1)}
                              className="h-10 w-10 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 active:scale-95 transition-all cursor-pointer shrink-0"
                            >
                              <Minus className="h-4 w-4" />
                            </button>

                            <div className="relative flex-1 sm:w-28">
                              <input
                                type="number"
                                min="0"
                                value={currentQty}
                                onWheel={(e) => e.currentTarget.blur()}
                                onChange={(e) =>
                                  handleQtyChange(selectedStoreId, item.category, e.target.value)
                                }
                                className="w-full text-center font-mono text-base font-black text-slate-800 rounded-xl border border-slate-200 py-2 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all"
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => handleStepQty(selectedStoreId, item.category, 1)}
                              className="h-10 w-10 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 active:scale-95 transition-all cursor-pointer shrink-0"
                            >
                              <Plus className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleStepQty(selectedStoreId, item.category, 10)}
                              className="h-10 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-mono font-black text-slate-600 cursor-pointer shrink-0"
                              title="Add 10 units"
                            >
                              +10
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              void handleSaveStock(selectedStoreId, item.category, currentQty)
                            }
                            disabled={isCurrentlyUpdating}
                            className={`w-full sm:w-auto px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center space-x-2 transition-all cursor-pointer active:scale-95 shadow-sm disabled:opacity-60 ${
                              isRecentlySuccess
                                ? 'bg-emerald-600 text-white'
                                : 'bg-primary hover:bg-primary-dark text-white shadow-primary/20'
                            }`}
                          >
                            {isRecentlySuccess ? (
                              <>
                                <CheckCircle className="h-4 w-4" />
                                <span>Updated!</span>
                              </>
                            ) : (
                              <>
                                <Save className="h-4 w-4" />
                                <span>
                                  {isCurrentlyUpdating ? 'Saving...' : 'Update Stock'}
                                </span>
                              </>
                            )}
                          </button>
                        </div>

                        {/* Expandable Product List */}
                        {isExpanded && item.products && (
                          <div className="pt-3 border-t border-slate-100 space-y-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                              Products sharing this category stock pool:
                            </span>
                            {item.products.length === 0 ? (
                              <p className="text-xs text-slate-400 italic">
                                No active products linked to this category.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {item.products.map((prod) => (
                                  <div
                                    key={prod.id}
                                    className="rounded-xl border border-slate-100 bg-slate-50/60 p-2.5 flex items-center justify-between text-xs"
                                  >
                                    <span className="font-bold text-slate-700 truncate pr-2">
                                      {prod.name}
                                    </span>
                                    <span className="font-mono font-black text-slate-900 shrink-0">
                                      ₹{prod.price}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Column: Selected Store Stock Logs */}
            <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm flex flex-col max-h-[750px]">
              <div className="flex items-center space-x-2 mb-4 pb-3 border-b border-slate-100">
                <History className="h-5 w-5 text-primary" />
                <div>
                  <h3 className="font-display text-sm font-black text-slate-800">
                    {activeStoreObj?.name || 'Store'} Update Log
                  </h3>
                  <p className="text-[10px] font-semibold text-slate-400">
                    History of category stock changes for this outlet
                  </p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-1 scrollbar-thin">
                {displayedLogs.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-12 italic">
                    No stock update logs recorded for this outlet yet.
                  </p>
                ) : (
                  displayedLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3.5 space-y-2 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-xs text-slate-800 truncate">
                          {log.category}
                        </span>
                        <span className="font-mono text-[9px] font-bold text-slate-400 shrink-0">
                          {new Date(log.updated_at).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short'
                          })}{' '}
                          {new Date(log.updated_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-slate-500 font-bold">Qty Change:</span>
                        <div className="flex items-center space-x-1 font-bold text-slate-700">
                          <span>{log.old_quantity ?? '—'}</span>
                          <span>→</span>
                          <span className="font-black text-primary-dark">{log.new_quantity}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1.5 border-t border-dashed border-slate-200">
                        <span className="text-[10px] font-bold text-slate-400 truncate max-w-[140px]">
                          By {log.updated_by || 'Admin'}
                        </span>
                        <span
                          className={`text-[9px] font-black px-2 py-0.5 rounded-full uppercase ${
                            log.new_status === 'in_stock'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                              : log.new_status === 'low_stock'
                              ? 'bg-amber-50 text-amber-700 border border-amber-100'
                              : 'bg-rose-50 text-rose-700 border border-rose-100'
                          }`}
                        >
                          {log.new_status.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
