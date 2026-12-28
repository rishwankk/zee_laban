'use client';

import { useState, useMemo } from 'react';
import { Bill, BillItem, Product, Store } from '@/lib/supabase';
import {
  Layers,
  Package,
  Coins,
  TrendingUp,
  Search,
  ChevronDown,
  ChevronUp,
  FileDown,
  ShoppingBag,
  Store as StoreIcon,
  MapPin,
  ChevronsUpDown
} from 'lucide-react';

type ProductSortBy = 'qty_desc' | 'revenue_desc' | 'name_asc';
type BreakdownViewMode = 'by_category' | 'flat_products';

export interface ProductSalesEntry {
  productId: string;
  name: string;
  category: string;
  quantity: number;
  revenue: number;
}

export interface CategorySalesGroup {
  category: string;
  quantity: number;
  revenue: number;
  productCount: number;
  qtySharePct: number;
  products: ProductSalesEntry[];
}

interface CategoryProductSalesPanelProps {
  bills: Bill[];
  billItems: BillItem[];
  products: Product[];
  stores?: Store[];
  periodLabel?: string;
  scopeName?: string;
  loading?: boolean;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function CategoryProductSalesPanel({
  bills,
  billItems,
  products,
  stores,
  periodLabel = 'Selected Period',
  scopeName = 'Store',
  loading = false
}: CategoryProductSalesPanelProps) {
  const isAdminMode = Boolean(stores && stores.length > 0);

  const [selectedStoreId, setSelectedStoreId] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<ProductSortBy>('qty_desc');
  const [viewMode, setViewMode] = useState<BreakdownViewMode>('by_category');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [flatLimit, setFlatLimit] = useState<number>(20);

  const productMapById = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const productMapByName = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => {
      if (p.name) map.set(p.name.trim().toLowerCase(), p);
    });
    return map;
  }, [products]);

  // Scoped bills (store-filtered when in Admin mode)
  const scopedBills = useMemo(() => {
    if (!isAdminMode || selectedStoreId === 'all') return bills;
    return bills.filter((b) => b.store_id === selectedStoreId);
  }, [bills, isAdminMode, selectedStoreId]);

  // Aggregate sold products from actual bill items
  const allProductSales: ProductSalesEntry[] = useMemo(() => {
    const billIdSet = new Set(scopedBills.map((b) => b.id));
    const relevantItems = billItems.filter((item) => billIdSet.has(item.bill_id));
    const map = new Map<string, ProductSalesEntry>();

    relevantItems.forEach((item) => {
      const prod =
        productMapById.get(item.product_id) ||
        productMapByName.get((item.product_name || '').trim().toLowerCase());
      const category = (prod?.category || 'General').trim();
      const key = item.product_id || item.product_name;

      const existing = map.get(key) || {
        productId: key,
        name: item.product_name || prod?.name || 'Unknown Product',
        category,
        quantity: 0,
        revenue: 0
      };

      existing.quantity += Number(item.quantity) || 0;
      existing.revenue += Number(item.total_price) || 0;
      map.set(key, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.quantity - a.quantity);
  }, [scopedBills, billItems, productMapById, productMapByName]);

  const totalSoldUnits = useMemo(
    () => allProductSales.reduce((sum, p) => sum + p.quantity, 0),
    [allProductSales]
  );

  // Build category groups with nested sorted products
  const allCategoryGroups: CategorySalesGroup[] = useMemo(() => {
    const map = new Map<string, ProductSalesEntry[]>();

    allProductSales.forEach((item) => {
      const list = map.get(item.category) || [];
      list.push(item);
      map.set(item.category, list);
    });

    const groups: CategorySalesGroup[] = Array.from(map.entries()).map(
      ([category, items]) => {
        const sortedProducts = [...items].sort((a, b) => {
          if (sortBy === 'revenue_desc') return b.revenue - a.revenue;
          if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
          return b.quantity - a.quantity;
        });

        const quantity = sortedProducts.reduce((sum, p) => sum + p.quantity, 0);
        const revenue = sortedProducts.reduce((sum, p) => sum + p.revenue, 0);

        return {
          category,
          quantity,
          revenue,
          productCount: sortedProducts.length,
          qtySharePct: totalSoldUnits > 0 ? (quantity / totalSoldUnits) * 100 : 0,
          products: sortedProducts
        };
      }
    );

    return groups.sort((a, b) => {
      if (sortBy === 'revenue_desc') return b.revenue - a.revenue;
      if (sortBy === 'name_asc') return a.category.localeCompare(b.category);
      return b.quantity - a.quantity;
    });
  }, [allProductSales, sortBy, totalSoldUnits]);

  // Filtered category groups (search + category filter)
  const filteredCategoryGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return allCategoryGroups
      .filter((group) => {
        if (
          selectedCategory !== 'all' &&
          group.category.toLowerCase() !== selectedCategory.toLowerCase()
        ) {
          return false;
        }
        if (!q) return true;
        const catMatches = group.category.toLowerCase().includes(q);
        const prodMatches = group.products.some((p) =>
          p.name.toLowerCase().includes(q)
        );
        return catMatches || prodMatches;
      })
      .map((group) => {
        if (!q || group.category.toLowerCase().includes(q)) return group;
        const matchingProducts = group.products.filter((p) =>
          p.name.toLowerCase().includes(q)
        );
        const quantity = matchingProducts.reduce((sum, p) => sum + p.quantity, 0);
        const revenue = matchingProducts.reduce((sum, p) => sum + p.revenue, 0);
        return {
          ...group,
          products: matchingProducts,
          productCount: matchingProducts.length,
          quantity,
          revenue
        };
      });
  }, [allCategoryGroups, selectedCategory, searchQuery]);

  // Flat filtered & sorted product list
  const filteredFlatProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allProductSales.filter((item) => {
      if (
        selectedCategory !== 'all' &&
        item.category.toLowerCase() !== selectedCategory.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'revenue_desc') return b.revenue - a.revenue;
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
      return b.quantity - a.quantity;
    });
  }, [allProductSales, selectedCategory, searchQuery, sortBy]);

  const filteredTotals = useMemo(() => {
    return {
      qty: filteredFlatProducts.reduce((s, p) => s + p.quantity, 0),
      revenue: filteredFlatProducts.reduce((s, p) => s + p.revenue, 0),
      categoryCount: filteredCategoryGroups.length,
      productCount: filteredFlatProducts.length
    };
  }, [filteredFlatProducts, filteredCategoryGroups.length]);

  const allExpanded = useMemo(() => {
    if (filteredCategoryGroups.length === 0) return false;
    return filteredCategoryGroups.every((g) => Boolean(expandedCategories[g.category]));
  }, [filteredCategoryGroups, expandedCategories]);

  const toggleCategoryExpand = (category: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [category]: !prev[category]
    }));
  };

  const handleToggleExpandAll = () => {
    const nextVal = !allExpanded;
    const nextState: Record<string, boolean> = {};
    filteredCategoryGroups.forEach((g) => {
      nextState[g.category] = nextVal;
    });
    setExpandedCategories(nextState);
  };

  const handleExportCsv = () => {
    const resolvedScope = isAdminMode
      ? selectedStoreId === 'all'
        ? 'All Outlets'
        : stores?.find((s) => s.id === selectedStoreId)?.name || selectedStoreId
      : scopeName;

    const rows: string[][] = [
      ['Zee Laban Category & Product Sales Report'],
      ['Scope', resolvedScope],
      ['Period', periodLabel],
      [],
      ['Category', 'Unique Products Sold', 'Category Sale Count (Qty)', 'Qty Share %', 'Category Revenue (INR)'],
      ...filteredCategoryGroups.map((c) => [
        c.category,
        String(c.productCount),
        String(c.quantity),
        `${c.qtySharePct.toFixed(1)}%`,
        c.revenue.toFixed(2)
      ]),
      [],
      ['Category', 'Product Name', 'Product Sold Count (Qty)', 'Avg Price (INR)', 'Revenue (INR)']
    ];

    filteredCategoryGroups.forEach((group) => {
      group.products.forEach((p) => {
        const avgPrice = p.quantity > 0 ? p.revenue / p.quantity : 0;
        rows.push([
          group.category,
          p.name,
          String(p.quantity),
          avgPrice.toFixed(2),
          p.revenue.toFixed(2)
        ]);
      });
    });

    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `category_product_sales_${resolvedScope.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleFlatProducts = filteredFlatProducts.slice(0, flatLimit);
  const hasMoreFlat = filteredFlatProducts.length > flatLimit;
  const searchActive = searchQuery.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* ─── FILTER TOOLBAR (STORE SELECTOR + SEARCH / CATEGORY / SORT) ─── */}
      <div className="rounded-3xl bg-white border border-slate-100 p-4 sm:p-5 shadow-sm space-y-4 print:hidden">
        {/* Store Selector Pills (Admin Mode) */}
        {isAdminMode && stores && (
          <div className="space-y-2 border-b border-slate-100 pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center space-x-1.5">
                <StoreIcon className="h-3.5 w-3.5 text-primary" />
                <span>Shopwise Filter</span>
              </span>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={allProductSales.length === 0}
                className="self-start sm:self-auto inline-flex items-center space-x-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm transition-all cursor-pointer disabled:opacity-40"
              >
                <FileDown className="h-4 w-4 text-emerald-600" />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedStoreId('all')}
                className={`flex items-center space-x-2 px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                  selectedStoreId === 'all'
                    ? 'bg-primary text-white shadow-md shadow-primary/20 border border-primary'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
                }`}
              >
                <StoreIcon className="h-3.5 w-3.5" />
                <span>All Outlets</span>
              </button>

              {stores.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStoreId(st.id)}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-2xl text-xs font-black tracking-wide transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                    selectedStoreId === st.id
                      ? 'bg-primary text-white shadow-md shadow-primary/20 border border-primary'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
                  }`}
                >
                  <MapPin
                    className={`h-3.5 w-3.5 ${
                      selectedStoreId === st.id ? 'text-primary-light' : 'text-slate-400'
                    }`}
                  />
                  <span>{st.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Search, Category Filter, Sort & Export Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className={`relative ${isAdminMode ? 'md:col-span-5' : 'md:col-span-4'}`}>
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search category or product name..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
            />
          </div>

          <div className="md:col-span-4">
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setFlatLimit(20);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-primary cursor-pointer"
            >
              <option value="all">All Categories ({allCategoryGroups.length})</option>
              {allCategoryGroups.map((cat) => (
                <option key={cat.category} value={cat.category}>
                  {cat.category} ({cat.quantity} sold)
                </option>
              ))}
            </select>
          </div>

          <div className={isAdminMode ? 'md:col-span-3' : 'md:col-span-2'}>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ProductSortBy)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-primary cursor-pointer"
            >
              <option value="qty_desc">Sort: Highest Sold Qty</option>
              <option value="revenue_desc">Sort: Highest Revenue</option>
              <option value="name_asc">Sort: Name (A–Z)</option>
            </select>
          </div>

          {!isAdminMode && (
            <div className="md:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={allProductSales.length === 0}
                className="w-full inline-flex items-center justify-center space-x-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition-all cursor-pointer disabled:opacity-40"
              >
                <FileDown className="h-4 w-4 text-emerald-600" />
                <span>Export CSV</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ─── 4 KPI SUMMARY CARDS ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <div className="rounded-3xl bg-white border border-slate-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Total Sale Quantity
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Package className="h-4 w-4" />
            </div>
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-black text-slate-900 mt-2 font-mono">
            {filteredTotals.qty.toLocaleString('en-IN')}
          </h3>
          <p className="text-[11px] font-semibold text-slate-400 mt-2">
            Total units sold in period
          </p>
        </div>

        <div className="rounded-3xl bg-white border border-emerald-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
              Product Sales Revenue
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Coins className="h-4 w-4" />
            </div>
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-black text-emerald-700 mt-2 font-mono">
            ₹{filteredTotals.revenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h3>
          <p className="text-[11px] font-semibold text-slate-400 mt-2">
            Across {filteredTotals.productCount} product{filteredTotals.productCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-3xl bg-white border border-blue-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-blue-700">
              Categories Sold
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Layers className="h-4 w-4" />
            </div>
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-black text-slate-900 mt-2 font-mono">
            {filteredTotals.categoryCount}
          </h3>
          <p className="text-[11px] font-semibold text-slate-500 mt-2 truncate">
            {allCategoryGroups[0]
              ? `Top: ${allCategoryGroups[0].category} (${allCategoryGroups[0].quantity} sold)`
              : 'No categories sold'}
          </p>
        </div>

        <div className="rounded-3xl bg-white border border-amber-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-700">
              Top Selling Item
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <h3 className="font-display text-base sm:text-lg font-black text-slate-900 mt-2 truncate">
            {allProductSales[0]?.name || '—'}
          </h3>
          <p className="text-[11px] font-semibold text-slate-500 mt-2">
            {allProductSales[0]
              ? `${allProductSales[0].quantity} sold • ₹${allProductSales[0].revenue.toFixed(0)}`
              : 'No sales in period'}
          </p>
        </div>
      </div>

      {/* ─── MAIN BREAKDOWN CONTAINER ─── */}
      <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-5">
        {/* Header + View Switcher + Expand All */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center space-x-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary shrink-0">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-black text-slate-900">
                {viewMode === 'by_category'
                  ? 'Category-Wise Sale Count & Products'
                  : 'All Products Sale Ranking'}
              </h3>
              <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                {viewMode === 'by_category'
                  ? 'Click any category to expand and see sold count for each product inside it'
                  : `Showing ${filteredFlatProducts.length} sold products ranked by performance`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {viewMode === 'by_category' && filteredCategoryGroups.length > 0 && (
              <button
                type="button"
                onClick={handleToggleExpandAll}
                className="inline-flex items-center space-x-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 transition-all cursor-pointer"
              >
                <ChevronsUpDown className="h-3.5 w-3.5 text-slate-500" />
                <span>{allExpanded ? 'Collapse All' : 'Expand All'}</span>
              </button>
            )}

            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewMode('by_category')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'by_category'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                By Category
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat_products')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'flat_products'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                All Products
              </button>
            </div>
          </div>
        </div>

        {loading && allProductSales.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center space-y-3">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            <span className="text-xs font-bold text-slate-400">
              Loading category &amp; product sales data...
            </span>
          </div>
        ) : filteredFlatProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <ShoppingBag className="h-9 w-9 text-slate-300 mb-2 stroke-[1.5px]" />
            <span className="text-xs font-bold text-slate-400">
              No product sales match the selected date range or filters.
            </span>
          </div>
        ) : viewMode === 'by_category' ? (
          /* ─── EXPANDABLE CATEGORY ACCORDION CARDS ─── */
          <div className="space-y-3.5">
            {filteredCategoryGroups.map((group, idx) => {
              const isExpanded = searchActive || Boolean(expandedCategories[group.category]);

              return (
                <div
                  key={group.category}
                  className={`rounded-2xl border transition-all overflow-hidden ${
                    isExpanded
                      ? 'border-primary/40 bg-sky-50/15 shadow-sm'
                      : 'border-slate-200/80 bg-white hover:border-slate-300'
                  }`}
                >
                  {/* Clickable Category Header */}
                  <button
                    type="button"
                    onClick={() => toggleCategoryExpand(group.category)}
                    className="w-full text-left p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/60 transition-colors"
                  >
                    <div className="flex items-start sm:items-center space-x-3 min-w-0 flex-1">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary font-display font-black text-xs">
                        #{idx + 1}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display text-sm sm:text-base font-black text-slate-900 truncate">
                            {group.category}
                          </h4>
                          {idx === 0 && (
                            <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[9px] font-black uppercase">
                              Top Category
                            </span>
                          )}
                          <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5 text-[10px] font-bold">
                            {group.productCount} product{group.productCount === 1 ? '' : 's'}
                          </span>
                        </div>

                        {/* Share progress bar */}
                        <div className="flex items-center space-x-2 max-w-xs">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary transition-all duration-300"
                              style={{ width: `${Math.max(4, group.qtySharePct)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-slate-400 shrink-0">
                            {group.qtySharePct.toFixed(1)}% share
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right Stats + Expand Indicator */}
                    <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-6 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                      <div className="text-left sm:text-right">
                        <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">
                          Sale Count
                        </span>
                        <span className="font-mono text-lg sm:text-xl font-black text-primary">
                          {group.quantity.toLocaleString('en-IN')}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">
                          Revenue
                        </span>
                        <span className="font-mono text-sm sm:text-base font-black text-slate-900">
                          ₹{group.revenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all ${
                          isExpanded
                            ? 'bg-primary text-white border-primary'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Expanded Product Sold Count Breakdown */}
                  {isExpanded && (
                    <div className="border-t border-slate-200/80 bg-white px-4 py-4 sm:px-5 space-y-3">
                      <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <span>Products Sold in {group.category}</span>
                        <span>{group.quantity} Total Sold</span>
                      </div>

                      {/* Mobile product rows */}
                      <div className="space-y-2 sm:hidden">
                        {group.products.map((prod, pIdx) => {
                          const catPct =
                            group.quantity > 0 ? (prod.quantity / group.quantity) * 100 : 0;
                          return (
                            <div
                              key={prod.productId}
                              className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center space-x-1.5">
                                  <span className="font-mono text-[10px] font-black text-slate-400">
                                    #{pIdx + 1}
                                  </span>
                                  <span className="text-xs font-bold text-slate-900 truncate">
                                    {prod.name}
                                  </span>
                                </div>
                                <span className="text-[10px] font-semibold text-slate-500">
                                  {catPct.toFixed(0)}% of category • ₹{prod.revenue.toFixed(2)}
                                </span>
                              </div>

                              <span className="shrink-0 rounded-lg bg-primary/10 px-2.5 py-1 font-mono text-xs font-black text-primary">
                                {prod.quantity} sold
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop product rows */}
                      <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-100">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50/90 border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-400">
                              <th className="py-2.5 px-3 w-10">#</th>
                              <th className="py-2.5 px-3">Product Name</th>
                              <th className="py-2.5 px-3 text-center">Sold Count (Qty)</th>
                              <th className="py-2.5 px-3 text-right">Avg Price</th>
                              <th className="py-2.5 px-3 text-right">Revenue</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {group.products.map((prod, pIdx) => {
                              const catPct =
                                group.quantity > 0 ? (prod.quantity / group.quantity) * 100 : 0;
                              const avgPrice = prod.quantity > 0 ? prod.revenue / prod.quantity : 0;

                              return (
                                <tr key={prod.productId} className="hover:bg-slate-50/60">
                                  <td className="py-2.5 px-3 font-mono font-bold text-slate-400">
                                    {pIdx + 1}
                                  </td>
                                  <td className="py-2.5 px-3 font-bold text-slate-800">
                                    {prod.name}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="flex flex-col items-center space-y-1">
                                      <span className="inline-flex items-center rounded-lg bg-primary/10 px-2.5 py-0.5 font-mono font-black text-primary">
                                        {prod.quantity}
                                      </span>
                                      <div className="w-16 h-1 rounded-full bg-slate-100 overflow-hidden">
                                        <div
                                          className="h-full rounded-full bg-primary"
                                          style={{ width: `${Math.max(6, catPct)}%` }}
                                        />
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                                    ₹{avgPrice.toFixed(2)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-black text-slate-900">
                                    ₹{prod.revenue.toFixed(2)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* ─── FLAT PRODUCTS RANKING VIEW ─── */
          <>
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {visibleFlatProducts.map((item, idx) => {
                const sharePct =
                  filteredTotals.qty > 0 ? (item.quantity / filteredTotals.qty) * 100 : 0;
                const avgPrice = item.quantity > 0 ? item.revenue / item.quantity : 0;

                return (
                  <div
                    key={item.productId}
                    className="rounded-2xl border border-slate-100 bg-slate-50/50 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center space-x-2">
                          <span className="rounded-lg bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-700">
                            #{idx + 1}
                          </span>
                          <h4 className="font-bold text-sm text-slate-900 truncate">
                            {item.name}
                          </h4>
                        </div>
                        <span className="mt-1 inline-flex rounded-full bg-blue-50 text-primary-dark px-2.5 py-0.5 text-[10px] font-bold uppercase">
                          {item.category}
                        </span>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-mono text-lg font-black text-primary block leading-none">
                          {item.quantity}
                        </span>
                        <span className="text-[9px] font-black uppercase text-slate-400">
                          Qty Sold
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-slate-200/70 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.max(4, sharePct)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-slate-500 font-semibold">
                        Avg ₹{avgPrice.toFixed(0)}/unit ({sharePct.toFixed(1)}%)
                      </span>
                      <span className="font-mono font-black text-slate-900">
                        ₹{item.revenue.toFixed(2)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto border border-slate-100 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs font-sans">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    <th className="py-3.5 px-4 w-12">#</th>
                    <th className="py-3.5 px-4">Product Name</th>
                    <th className="py-3.5 px-3">Category</th>
                    <th className="py-3.5 px-3 text-center">Sold Count (Qty)</th>
                    <th className="py-3.5 px-3 text-right">Avg Price</th>
                    <th className="py-3.5 px-4 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
                  {visibleFlatProducts.map((item, idx) => {
                    const sharePct =
                      filteredTotals.qty > 0 ? (item.quantity / filteredTotals.qty) * 100 : 0;
                    const avgPrice = item.quantity > 0 ? item.revenue / item.quantity : 0;

                    return (
                      <tr key={item.productId} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-black text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">{item.name}</td>
                        <td className="py-3.5 px-3">
                          <span className="inline-flex rounded-full bg-blue-50 text-primary-dark px-2.5 py-0.5 text-[10px] font-bold uppercase">
                            {item.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="flex flex-col items-center space-y-1">
                            <span className="inline-flex items-center rounded-lg bg-primary/10 px-2.5 py-0.5 font-mono font-black text-primary">
                              {item.quantity}
                            </span>
                            <div className="w-20 h-1 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full bg-primary rounded-full"
                                style={{ width: `${Math.max(5, sharePct)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-slate-500">
                          ₹{avgPrice.toFixed(2)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-black text-slate-900">
                          ₹{item.revenue.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}

                  <tr className="bg-slate-50/90 border-t-2 border-slate-200 font-black">
                    <td colSpan={3} className="py-3.5 px-4 text-slate-700 uppercase text-[11px] tracking-wider">
                      Filtered Total ({filteredFlatProducts.length} Products)
                    </td>
                    <td className="py-3.5 px-3 text-center font-mono text-primary text-sm">
                      {filteredTotals.qty}
                    </td>
                    <td className="py-3.5 px-3" />
                    <td className="py-3.5 px-4 text-right font-mono text-slate-900 text-sm">
                      ₹{filteredTotals.revenue.toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {hasMoreFlat && (
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFlatLimit((prev) => prev + 20)}
                  className="flex items-center space-x-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 px-5 py-2.5 text-xs font-bold text-slate-600 transition-all active:scale-95 cursor-pointer"
                >
                  <ChevronDown className="h-4 w-4" />
                  <span>Load More ({filteredFlatProducts.length - flatLimit} remaining)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFlatLimit(filteredFlatProducts.length)}
                  className="rounded-xl bg-primary/10 hover:bg-primary/20 px-4 py-2.5 text-xs font-black text-primary transition-all cursor-pointer"
                >
                  Show All
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
