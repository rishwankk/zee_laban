'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { api, Bill, Store, BillItem, Product } from '@/lib/supabase';
import {
  Building,
  FileDown,
  Coins,
  ShoppingBag,
  RefreshCw,
  Search,
  Users,
  Smartphone,
  CreditCard,
  QrCode,
  ChevronDown,
  TrendingUp,
  Layers,
  Store as StoreIcon,
  MapPin,
  Package
} from 'lucide-react';

type DateRangePreset = 'today' | 'week' | 'month' | 'custom';
type ProductSortBy = 'qty_desc' | 'revenue_desc' | 'name_asc';

interface CustomerRecord {
  name: string;
  mobile: string;
  visits: number;
  spent: number;
}

interface ProductSalesEntry {
  productId: string;
  name: string;
  category: string;
  quantity: number;
  revenue: number;
}

interface CategorySalesEntry {
  category: string;
  quantity: number;
  revenue: number;
  productCount: number;
  qtySharePct: number;
}

export default function AdminReportsPage() {
  const [stores, setStores] = useState<Store[]>([]);
  const [allBills, setAllBills] = useState<Bill[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Product sales data
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allBillItems, setAllBillItems] = useState<BillItem[]>([]);

  const [activeTab, setActiveTab] = useState<'consolidated' | 'product_sales' | 'customers'>('consolidated');

  // Filters
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePreset>('today');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');

  // Product & Category Sales Filters
  const [productStoreFilter, setProductStoreFilter] = useState<string>('all');
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>('all');
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [productSortBy, setProductSortBy] = useState<ProductSortBy>('qty_desc');
  
  // Customer Search Filter
  const [customerSearch, setCustomerSearch] = useState('');

  // Lazy loading limits
  const [productLimit, setProductLimit] = useState(20);

  // Print GST State
  const [isPrintingGST, setIsPrintingGST] = useState(false);

  const fetchReportSnapshot = useCallback(async () => {
    const sData = await api.getStores();
    const billsPerStore = await Promise.all(
      sData.map((st) => api.getBillsByStore(st.id).catch(() => [] as Bill[]))
    );
    const billsAccumulator = billsPerStore.flat();
    const [pData, items, cData] = await Promise.all([
      api.getProducts(),
      api.getAllBillItems(),
      api.getCustomerDirectory()
    ]);

    return {
      stores: sData,
      bills: billsAccumulator,
      products: pData,
      items,
      customers: cData
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await fetchReportSnapshot();
      setStores(snap.stores);
      setAllBills(snap.bills);
      setAllProducts(snap.products);
      setAllBillItems(snap.items);
      setCustomers(snap.customers);
    } catch (err) {
      console.error("Failed to load global reports data", err);
    } finally {
      setLoading(false);
    }
  }, [fetchReportSnapshot]);

  useEffect(() => {
    let ignore = false;
    const init = async () => {
      try {
        const snap = await fetchReportSnapshot();
        if (ignore) return;
        setStores(snap.stores);
        setAllBills(snap.bills);
        setAllProducts(snap.products);
        setAllBillItems(snap.items);
        setCustomers(snap.customers);
      } catch (err) {
        if (!ignore) console.error("Failed to load global reports data", err);
      }
    };
    void init();

    const handleLive = () => {
      void loadData();
    };
    window.addEventListener('lbn_realtime_bill_created', handleLive);
    return () => {
      ignore = true;
      window.removeEventListener('lbn_realtime_bill_created', handleLive);
    };
  }, [fetchReportSnapshot, loadData]);

  const [todayStr] = useState<string>(() => new Date().toISOString().substring(0, 10));

  // Filter bills globally by selected date range and payment method
  const filteredBills = useMemo(() => allBills.filter(b => {
    const bDate = new Date(b.created_at);
    const bDateStr = b.created_at.substring(0, 10);

    if (dateRangePreset === 'today') {
      if (bDateStr !== todayStr) return false;
    } else if (dateRangePreset === 'week') {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      if (bDate < sevenDaysAgo) return false;
    } else if (dateRangePreset === 'month') {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      if (bDate < thirtyDaysAgo) return false;
    } else if (dateRangePreset === 'custom' && customStartDate && customEndDate) {
      const start = new Date(customStartDate);
      start.setHours(0, 0, 0, 0);
      const end = new Date(customEndDate);
      end.setHours(23, 59, 59, 999);
      if (bDate < start || bDate > end) return false;
    }

    if (paymentFilter && b.payment_method !== paymentFilter) return false;

    return true;
  }), [allBills, dateRangePreset, customStartDate, customEndDate, paymentFilter, todayStr]);

  // Calculate store-wise breakdowns
  const storeLedger = useMemo(() => stores.map(st => {
    const storeBills = filteredBills.filter(b => b.store_id === st.id);
    const revenue = storeBills.reduce((sum, b) => sum + b.total, 0);
    const orders = storeBills.length;
    const cgst = storeBills.reduce((sum, b) => sum + b.cgst, 0);
    const sgst = storeBills.reduce((sum, b) => sum + b.sgst, 0);
    const tax = cgst + sgst;

    return {
      id: st.id,
      name: st.name,
      address: st.location,
      orders,
      revenue,
      tax
    };
  }), [stores, filteredBills]);

  // Payment type breakdown
  const paymentBreakdown = useMemo(() => {
    const cashBills = filteredBills.filter(b => b.payment_method === 'Cash');
    const upiBills = filteredBills.filter(b => b.payment_method === 'UPI');
    const cardBills = filteredBills.filter(b => b.payment_method === 'Card');

    return {
      cash: { count: cashBills.length, revenue: cashBills.reduce((s, b) => s + b.total, 0) },
      upi: { count: upiBills.length, revenue: upiBills.reduce((s, b) => s + b.total, 0) },
      card: { count: cardBills.length, revenue: cardBills.reduce((s, b) => s + b.total, 0) }
    };
  }, [filteredBills]);

  const globalRevenue = storeLedger.reduce((sum, s) => sum + s.revenue, 0);
  const globalOrders = storeLedger.reduce((sum, s) => sum + s.orders, 0);
  const globalTax = storeLedger.reduce((sum, s) => sum + s.tax, 0);

  // Product Sales Performance (actual bill item data, store-wise + category-wise)
  const productMapById = useMemo(() => {
    const map = new Map<string, Product>();
    allProducts.forEach((p) => map.set(p.id, p));
    return map;
  }, [allProducts]);

  const productSalesSummary = useMemo(() => {
    const scopedBills =
      productStoreFilter === 'all'
        ? filteredBills
        : filteredBills.filter((b) => b.store_id === productStoreFilter);

    const filteredBillIds = new Set(scopedBills.map((b) => b.id));
    const relevantItems = allBillItems.filter((item: BillItem) => filteredBillIds.has(item.bill_id));

    const productMap: Record<string, ProductSalesEntry> = {};

    relevantItems.forEach((item: BillItem) => {
      const prod = productMapById.get(item.product_id);
      const category = (prod?.category || 'General').trim();
      const key = item.product_id || item.product_name;

      if (!productMap[key]) {
        productMap[key] = {
          productId: key,
          name: item.product_name || prod?.name || 'Unknown Product',
          category,
          quantity: 0,
          revenue: 0
        };
      }

      productMap[key].quantity += Number(item.quantity) || 0;
      productMap[key].revenue += Number(item.total_price) || 0;
    });

    return Object.values(productMap).sort((a, b) => b.quantity - a.quantity);
  }, [filteredBills, productStoreFilter, allBillItems, productMapById]);

  const totalCategoryUnits = useMemo(
    () => productSalesSummary.reduce((sum, p) => sum + p.quantity, 0),
    [productSalesSummary]
  );

  // Category-wise sales summary for selected store & date range
  const categorySalesSummary: CategorySalesEntry[] = useMemo(() => {
    const catMap = new Map<string, { quantity: number; revenue: number; productCount: number }>();

    productSalesSummary.forEach((item) => {
      const cur = catMap.get(item.category) || { quantity: 0, revenue: 0, productCount: 0 };
      catMap.set(item.category, {
        quantity: cur.quantity + item.quantity,
        revenue: cur.revenue + item.revenue,
        productCount: cur.productCount + 1
      });
    });

    return Array.from(catMap.entries())
      .map(([category, info]) => ({
        category,
        quantity: info.quantity,
        revenue: info.revenue,
        productCount: info.productCount,
        qtySharePct: totalCategoryUnits > 0 ? (info.quantity / totalCategoryUnits) * 100 : 0
      }))
      .sort((a, b) => b.quantity - a.quantity);
  }, [productSalesSummary, totalCategoryUnits]);

  // Filtered & sorted products for display
  const filteredProductSales = useMemo(() => {
    const q = productSearchQuery.trim().toLowerCase();
    const list = productSalesSummary.filter((item) => {
      if (
        productCategoryFilter !== 'all' &&
        item.category.toLowerCase() !== productCategoryFilter.toLowerCase()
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
      if (productSortBy === 'revenue_desc') return b.revenue - a.revenue;
      if (productSortBy === 'name_asc') return a.name.localeCompare(b.name);
      return b.quantity - a.quantity;
    });
  }, [productSalesSummary, productCategoryFilter, productSearchQuery, productSortBy]);

  const filteredProductTotals = useMemo(() => {
    return {
      qty: filteredProductSales.reduce((s, p) => s + p.quantity, 0),
      revenue: filteredProductSales.reduce((s, p) => s + p.revenue, 0)
    };
  }, [filteredProductSales]);

  // Search filtered customers
  const filteredCustomers = customers.filter(c => {
    const q = customerSearch.toLowerCase();
    return c.name?.toLowerCase().includes(q) || c.mobile?.includes(q);
  });

  const handleExportPDF = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  // GST CSV Exporter
  const handleExportGSTCSV = () => {
    if (filteredBills.length === 0) return;
    
    let periodStr: string = dateRangePreset;
    if (dateRangePreset === 'today') periodStr = new Date().toISOString().substring(0, 10);
    if (dateRangePreset === 'custom') periodStr = `${customStartDate || 'start'}_to_${customEndDate || 'end'}`;

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += `GST Sales Report\nPeriod: ${periodStr}\n\n`;
    csvContent += "Date,Bill Number,Store Name,Payment Method,Net Amount (INR),CGST (INR),SGST (INR),Total Amount (INR)\n";
    
    filteredBills.forEach(b => {
      const net = b.total - (b.cgst + b.sgst);
      const storeName = stores.find(s => s.id === b.store_id)?.name || 'Unknown Store';
      const escapedStoreName = storeName.replace(/"/g, '""');
      
      csvContent += `"${b.created_at.substring(0,10)}","${b.bill_number}","${escapedStoreName}","${b.payment_method}",${net.toFixed(2)},${b.cgst.toFixed(2)},${b.sgst.toFixed(2)},${b.total.toFixed(2)}\n`;
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `gst_sales_report_${periodStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportGSTPDF = () => {
    setIsPrintingGST(true);
    setTimeout(() => {
      window.print();
      setIsPrintingGST(false);
    }, 250);
  };

  const getPeriodDisplayString = () => {
    if (dateRangePreset === 'today') return `Today (${new Date().toLocaleDateString()})`;
    if (dateRangePreset === 'custom') {
      return `${customStartDate || 'Start'} to ${customEndDate || 'End'}`;
    }
    if (dateRangePreset === 'week') return 'Last 7 Days';
    if (dateRangePreset === 'month') return 'Last 30 Days';
    return dateRangePreset;
  };

  // CSV Exporter for Super Admins
  const handleExportCustomersCSV = () => {
    if (customers.length === 0) return;
    
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Customer Name,Mobile Number,Total Visits,Total Spent (INR)\n";
    
    filteredCustomers.forEach(c => {
      const escapedName = c.name.replace(/"/g, '""');
      csvContent += `"${escapedName}","${c.mobile}",${c.visits},${c.spent.toFixed(2)}\n`;
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "zee_laban_global_customers.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // CSV Exporter for Product & Category Sales
  const handleExportProductSalesCSV = () => {
    const storeName =
      productStoreFilter === 'all'
        ? 'All Outlets'
        : stores.find((s) => s.id === productStoreFilter)?.name || productStoreFilter;

    const escapeCell = (v: string | number) => {
      const s = String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };

    const rows: string[][] = [
      ['Zee Laban Product & Category Sales Report'],
      ['Store Scope', storeName],
      ['Period', getPeriodDisplayString()],
      [],
      ['Category', 'Unique Products Sold', 'Total Qty Sold', 'Qty Share %', 'Revenue (INR)'],
      ...categorySalesSummary.map((c) => [
        c.category,
        String(c.productCount),
        String(c.quantity),
        `${c.qtySharePct.toFixed(1)}%`,
        c.revenue.toFixed(2)
      ]),
      [],
      ['Rank', 'Product Name', 'Category', 'Qty Sold', 'Avg Price (INR)', 'Revenue (INR)'],
      ...filteredProductSales.map((p, idx) => [
        String(idx + 1),
        p.name,
        p.category,
        String(p.quantity),
        (p.quantity > 0 ? p.revenue / p.quantity : 0).toFixed(2),
        p.revenue.toFixed(2)
      ])
    ];

    const csv = rows.map((r) => r.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `product_category_sales_${productStoreFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Lazy-loaded product sales slice
  const visibleProducts = filteredProductSales.slice(0, productLimit);
  const hasMoreProducts = filteredProductSales.length > productLimit;

  return (
    <>
      <div className={`space-y-8 select-none animate-fade-in print:p-6 print:bg-white font-sans antialiased ${isPrintingGST ? 'hidden' : 'block'}`}>
        
        {/* PROFESSIONAL PRINT HEADER (Hidden on Screen) */}
      <div className="hidden print:block text-center border-b-2 border-gray-900 pb-6 mb-8">
        <h1 className="text-3xl font-black text-gray-900 uppercase tracking-widest">ZEE LABAN DESSERTS</h1>
        <h2 className="text-xl font-bold text-gray-700 mt-2">Consolidated Global Sales Ledger</h2>
        <p className="text-sm font-semibold text-gray-500 mt-1">Generated on: {new Date().toLocaleString()}</p>
      </div>

      {/* HEADER SECTION */}
      <div className="flex items-center justify-between print:hidden">
        <div>
          <h2 className="font-display text-2xl font-black text-text-primary tracking-tight">
            Consolidated Brand Ledger
          </h2>
          <p className="text-xs font-semibold text-text-muted mt-1 leading-relaxed">
            Audit multi-store cash draws, aggregate orders, and extract brand-wide customer directories.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={loadData}
            disabled={loading}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-gray-100 hover:bg-gray-50 text-text-muted shadow-sm transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-4.5 w-4.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {activeTab === 'consolidated' && (
            <div className="flex items-center space-x-2">
              <button
                onClick={handleExportGSTCSV}
                className="flex items-center space-x-2 rounded-xl bg-violet-500 hover:bg-violet-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-500/10 transition-all active:scale-95 cursor-pointer"
              >
                <FileDown className="h-4.5 w-4.5" />
                <span>GST (CSV)</span>
              </button>
              <button
                onClick={handleExportGSTPDF}
                className="flex items-center space-x-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-500/10 transition-all active:scale-95 cursor-pointer"
              >
                <FileDown className="h-4.5 w-4.5" />
                <span>GST (PDF)</span>
              </button>
              <button
                onClick={handleExportPDF}
                className="flex items-center space-x-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-emerald-500/10 transition-all active:scale-95 cursor-pointer"
              >
                <FileDown className="h-4.5 w-4.5" />
                <span>Save as PDF</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SUB TABS FOR ADMIN AUDIT */}
      <div className="flex border-b border-gray-100 space-x-6 text-sm font-bold text-text-muted print:hidden overflow-x-auto scrollbar-none">
        <button
          onClick={() => setActiveTab('consolidated')}
          className={`pb-3 transition-colors relative cursor-pointer whitespace-nowrap ${
            activeTab === 'consolidated' ? 'text-primary' : 'hover:text-text-primary'
          }`}
        >
          <span>Consolidated Store Sales</span>
          {activeTab === 'consolidated' && <span className="absolute bottom-0 inset-x-0 h-0.5 bg-primary rounded-full"></span>}
        </button>

        <button
          onClick={() => { setActiveTab('product_sales'); setProductLimit(20); }}
          className={`pb-3 transition-colors relative cursor-pointer whitespace-nowrap ${
            activeTab === 'product_sales' ? 'text-primary' : 'hover:text-text-primary'
          }`}
        >
          <span className="flex items-center space-x-1">
            <span>Product &amp; Category Sales</span>
            <span className="rounded-full bg-emerald-50 text-emerald-600 text-[9px] px-1.5 py-0.5 font-bold font-sans">
              Live
            </span>
          </span>
          {activeTab === 'product_sales' && <span className="absolute bottom-0 inset-x-0 h-0.5 bg-primary rounded-full"></span>}
        </button>

        <button
          onClick={() => setActiveTab('customers')}
          className={`pb-3 transition-colors relative cursor-pointer whitespace-nowrap ${
            activeTab === 'customers' ? 'text-primary' : 'hover:text-text-primary'
          }`}
        >
          <span className="flex items-center space-x-1">
            <span>Customer directory extract</span>
            <span className="rounded-full bg-primary-light text-primary text-[9px] px-1.5 py-0.5 font-bold font-sans">
              Extract
            </span>
          </span>
          {activeTab === 'customers' && <span className="absolute bottom-0 inset-x-0 h-0.5 bg-primary rounded-full"></span>}
        </button>
      </div>

      {/* TAB 1: CONSOLIDATED STORE SALES */}
      {activeTab === 'consolidated' && (
        <div className="space-y-6">
          {/* Controls Bar */}
          <div className="rounded-3xl bg-white border border-gray-100 p-6 shadow-sm space-y-4 print:hidden">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap gap-2">
                {(['today', 'week', 'month', 'custom'] as DateRangePreset[]).map((preset) => (
                  <button
                    key={preset}
                    onClick={() => setDateRangePreset(preset)}
                    className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider border cursor-pointer transition-all ${
                      dateRangePreset === preset
                        ? 'bg-primary border-transparent text-white shadow-sm'
                        : 'bg-white border-gray-100 hover:bg-gray-50 text-text-muted'
                    }`}
                  >
                    {preset === 'week' ? 'Past 7 Days' : preset === 'month' ? 'Past Month' : preset}
                  </button>
                ))}
              </div>

              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                className="rounded-xl border border-gray-150 py-2.5 px-3 text-xs outline-none bg-white focus:border-primary/50 font-bold text-text-muted cursor-pointer max-w-[200px]"
              >
                <option value="">All Payments</option>
                <option value="Cash">💵 Cash Only</option>
                <option value="UPI">📱 UPI Only</option>
                <option value="Card">💳 Card Only</option>
              </select>
            </div>

            {dateRangePreset === 'custom' && (
              <div className="grid grid-cols-2 gap-4 max-w-md pt-2 animate-slide-down">
                <div>
                  <label className="block text-[8px] font-bold uppercase text-text-muted mb-1">Start Date</label>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:border-primary font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-bold uppercase text-text-muted mb-1">End Date</label>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:border-primary font-medium"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Sum Ledgers */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-3xl bg-white border border-gray-100 p-6 shadow-sm text-left">
              <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Collective Revenue</span>
              <h3 className="font-display text-2xl font-black text-primary mt-2 font-mono tracking-tight">₹{globalRevenue.toFixed(2)}</h3>
            </div>
            <div className="rounded-3xl bg-white border border-gray-100 p-6 shadow-sm text-left">
              <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Collective Orders</span>
              <h3 className="font-display text-2xl font-black text-text-primary mt-2 font-mono tracking-tight">{globalOrders}</h3>
            </div>
            <div className="rounded-3xl bg-white border border-gray-100 p-6 shadow-sm text-left">
              <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Collective GST Collections</span>
              <h3 className="font-display text-2xl font-black text-primary-dark mt-2 font-mono tracking-tight">₹{globalTax.toFixed(2)}</h3>
            </div>
          </div>

          {/* Payment Type Breakdown Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-green-50/50 border border-emerald-100/60 p-5 shadow-sm flex items-center space-x-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 shrink-0">
                <Coins className="h-5 w-5 stroke-[2px]" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600/80">Cash Payments</p>
                <p className="font-mono text-lg font-black text-emerald-700 tracking-tight mt-0.5">₹{paymentBreakdown.cash.revenue.toFixed(2)}</p>
                <p className="text-[10px] font-bold text-emerald-500 mt-0.5">{paymentBreakdown.cash.count} transaction{paymentBreakdown.cash.count !== 1 ? 's' : ''}</p>
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-violet-50 to-purple-50/50 border border-violet-100/60 p-5 shadow-sm flex items-center space-x-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-100 text-violet-600 shrink-0">
                <QrCode className="h-5 w-5 stroke-[2px]" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-violet-600/80">UPI QR Payments</p>
                <p className="font-mono text-lg font-black text-violet-700 tracking-tight mt-0.5">₹{paymentBreakdown.upi.revenue.toFixed(2)}</p>
                <p className="text-[10px] font-bold text-violet-500 mt-0.5">{paymentBreakdown.upi.count} transaction{paymentBreakdown.upi.count !== 1 ? 's' : ''}</p>
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/50 border border-amber-100/60 p-5 shadow-sm flex items-center space-x-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-600 shrink-0">
                <CreditCard className="h-5 w-5 stroke-[2px]" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600/80">Card Payments</p>
                <p className="font-mono text-lg font-black text-amber-700 tracking-tight mt-0.5">₹{paymentBreakdown.card.revenue.toFixed(2)}</p>
                <p className="text-[10px] font-bold text-amber-500 mt-0.5">{paymentBreakdown.card.count} transaction{paymentBreakdown.card.count !== 1 ? 's' : ''}</p>
              </div>
            </div>
          </div>

          {/* Consolidated Master Grid */}
          <div className="rounded-3xl bg-white border border-gray-100 p-6 shadow-sm">
            <div className="flex items-center space-x-2.5 mb-6">
              <Building className="h-5 w-5 text-primary" />
              <h3 className="font-display text-sm font-black text-text-primary">Multi-Store Consolidated Table</h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] min-w-[600px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-50 text-[10px] font-bold uppercase tracking-widest text-text-muted">
                    <th className="pb-3 pl-2">Store Outlet</th>
                    <th className="pb-3 text-center">Orders sum</th>
                    <th className="pb-3 text-right">GST Collected</th>
                    <th className="pb-3 text-right">Total Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50/50 text-xs font-semibold text-text-primary">
                  {storeLedger.map((s) => (
                    <tr key={s.id} className="hover:bg-sky-50/5 transition-colors">
                      <td className="py-4 pl-2">
                        <span className="block font-black text-text-primary">{s.name}</span>
                        <span className="text-[10px] text-text-muted">{s.address}</span>
                      </td>
                      <td className="py-4 text-center font-mono text-text-muted">{s.orders}</td>
                      <td className="py-4 text-right font-mono text-text-muted">₹{s.tax.toFixed(2)}</td>
                      <td className="py-4 text-right font-mono font-black text-primary">₹{s.revenue.toFixed(2)}</td>
                    </tr>
                  ))}
                  
                  {/* BRAND GLOBAL TOTALS FOOTER ROW */}
                  <tr className="bg-primary-light/40 border-t-2 border-primary/20">
                    <td className="py-4 pl-3.5 font-display font-black text-primary-dark">
                      GLOBAL BRAND TOTALS
                    </td>
                    <td className="py-4 text-center font-mono font-black text-primary-dark">
                      {globalOrders}
                    </td>
                    <td className="py-4 text-right font-mono font-black text-primary-dark">
                      ₹{globalTax.toFixed(2)}
                    </td>
                    <td className="py-4 text-right font-mono font-black text-primary">
                      ₹{globalRevenue.toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCT & CATEGORY SALES PERFORMANCE */}
      {activeTab === 'product_sales' && (
        <div className="space-y-6 animate-fade-in">
          {/* Store Scope, Date & Filter Controls */}
          <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-4 print:hidden">
            {/* Store Pills */}
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center space-x-1.5">
                  <StoreIcon className="h-3.5 w-3.5 text-primary" />
                  <span>Shopwise Sales Filter</span>
                </span>
                <button
                  type="button"
                  onClick={handleExportProductSalesCSV}
                  disabled={productSalesSummary.length === 0}
                  className="self-start sm:self-auto inline-flex items-center space-x-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm transition-all cursor-pointer disabled:opacity-40"
                >
                  <FileDown className="h-4 w-4 text-emerald-600" />
                  <span>Export Sales CSV</span>
                </button>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                <button
                  type="button"
                  onClick={() => setProductStoreFilter('all')}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                    productStoreFilter === 'all'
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
                    onClick={() => setProductStoreFilter(st.id)}
                    className={`flex items-center space-x-2 px-4 py-2 rounded-2xl text-xs font-black tracking-wide transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                      productStoreFilter === st.id
                        ? 'bg-primary text-white shadow-md shadow-primary/20 border border-primary'
                        : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
                    }`}
                  >
                    <MapPin className={`h-3.5 w-3.5 ${productStoreFilter === st.id ? 'text-primary-light' : 'text-slate-400'}`} />
                    <span>{st.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Date + Payment Controls */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap gap-2">
                {(['today', 'week', 'month', 'custom'] as DateRangePreset[]).map((preset) => (
                  <button
                    key={preset}
                    onClick={() => setDateRangePreset(preset)}
                    className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider border cursor-pointer transition-all ${
                      dateRangePreset === preset
                        ? 'bg-slate-900 border-transparent text-white shadow-sm'
                        : 'bg-slate-50 border-slate-200/70 hover:bg-slate-100 text-slate-600'
                    }`}
                  >
                    {preset === 'week' ? 'Past 7 Days' : preset === 'month' ? 'Past Month' : preset}
                  </button>
                ))}
              </div>

              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                className="rounded-xl border border-slate-200 py-2.5 px-3 text-xs outline-none bg-slate-50 focus:border-primary/50 font-bold text-slate-700 cursor-pointer max-w-[200px]"
              >
                <option value="">All Payments</option>
                <option value="Cash">💵 Cash Only</option>
                <option value="UPI">📱 UPI Only</option>
                <option value="Card">💳 Card Only</option>
              </select>
            </div>

            {dateRangePreset === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-md pt-1 animate-slide-down">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-primary font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">End Date</label>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-primary font-semibold"
                  />
                </div>
              </div>
            )}

            {/* Search + Category + Sort Row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={productSearchQuery}
                  onChange={(e) => setProductSearchQuery(e.target.value)}
                  placeholder="Search product or category..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <select
                value={productCategoryFilter}
                onChange={(e) => {
                  setProductCategoryFilter(e.target.value);
                  setProductLimit(20);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-primary cursor-pointer"
              >
                <option value="all">All Categories ({categorySalesSummary.length})</option>
                {categorySalesSummary.map((cat) => (
                  <option key={cat.category} value={cat.category}>
                    {cat.category} ({cat.quantity} sold)
                  </option>
                ))}
              </select>

              <select
                value={productSortBy}
                onChange={(e) => setProductSortBy(e.target.value as ProductSortBy)}
                className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-primary cursor-pointer"
              >
                <option value="qty_desc">Sort: Highest Sale Quantity</option>
                <option value="revenue_desc">Sort: Highest Revenue</option>
                <option value="name_asc">Sort: Product Name (A–Z)</option>
              </select>
            </div>
          </div>

          {/* 4 KPI Summary Cards */}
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
                {filteredProductTotals.qty.toLocaleString('en-IN')}
              </h3>
              <p className="text-[11px] font-semibold text-slate-400 mt-2">
                Units sold in selected scope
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
                ₹{filteredProductTotals.revenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </h3>
              <p className="text-[11px] font-semibold text-slate-400 mt-2">
                Across {filteredProductSales.length} product{filteredProductSales.length === 1 ? '' : 's'}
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
                {categorySalesSummary.length}
              </h3>
              <p className="text-[11px] font-semibold text-slate-500 mt-2 truncate">
                {categorySalesSummary[0]
                  ? `Top: ${categorySalesSummary[0].category} (${categorySalesSummary[0].quantity} qty)`
                  : 'No categories yet'}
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
                {productSalesSummary[0]?.name || '—'}
              </h3>
              <p className="text-[11px] font-semibold text-slate-500 mt-2">
                {productSalesSummary[0]
                  ? `${productSalesSummary[0].quantity} sold • ₹${productSalesSummary[0].revenue.toFixed(0)}`
                  : 'No sales in period'}
              </p>
            </div>
          </div>

          {/* Category-Wise Sales Breakdown Cards */}
          <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div className="flex items-center space-x-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Layers className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-black text-slate-900">
                    Category-Wise Sale Quantity &amp; Revenue
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-400">
                    Click any category card to filter the product list below
                  </p>
                </div>
              </div>

              {productCategoryFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setProductCategoryFilter('all')}
                  className="self-start sm:self-auto rounded-xl bg-primary/10 hover:bg-primary/20 px-3 py-1.5 text-xs font-black text-primary cursor-pointer"
                >
                  Show All Categories
                </button>
              )}
            </div>

            {categorySalesSummary.length === 0 ? (
              <div className="py-10 text-center text-xs font-semibold text-slate-400">
                No category sales recorded in this period.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {categorySalesSummary.map((cat, idx) => {
                  const isActiveCat =
                    productCategoryFilter.toLowerCase() === cat.category.toLowerCase();

                  return (
                    <button
                      key={cat.category}
                      type="button"
                      onClick={() => {
                        setProductCategoryFilter(isActiveCat ? 'all' : cat.category);
                        setProductLimit(20);
                      }}
                      className={`text-left rounded-2xl border p-4 transition-all cursor-pointer space-y-3 ${
                        isActiveCat
                          ? 'border-primary bg-sky-50/40 ring-2 ring-primary/15 shadow-sm'
                          : 'border-slate-200/80 bg-white hover:border-primary/40 hover:shadow-sm'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <h4 className="font-display font-black text-sm text-slate-900 truncate">
                              {cat.category}
                            </h4>
                            {idx === 0 && (
                              <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[9px] font-black uppercase">
                                Top
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                            {cat.productCount} item{cat.productCount === 1 ? '' : 's'} sold
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="font-mono text-lg font-black text-primary block leading-none">
                            {cat.quantity}
                          </span>
                          <span className="text-[9px] font-black uppercase text-slate-400">
                            Qty Sold
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary transition-all duration-300"
                            style={{ width: `${Math.max(4, cat.qtySharePct)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-slate-500">
                            {cat.qtySharePct.toFixed(1)}% of qty
                          </span>
                          <span className="font-mono font-black text-slate-800">
                            ₹{cat.revenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detailed Product Sales Quantity Breakdown */}
          <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center space-x-2.5">
                <TrendingUp className="h-5 w-5 text-primary" />
                <h3 className="font-display text-base font-black text-slate-900">
                  Product Sale Quantity Breakdown
                </h3>
                <span className="rounded-full bg-slate-100 text-slate-600 text-[10px] px-2.5 py-0.5 font-bold">
                  {filteredProductSales.length} product{filteredProductSales.length === 1 ? '' : 's'}
                </span>
              </div>
              {productCategoryFilter !== 'all' && (
                <span className="text-xs font-bold text-primary">
                  Category: {productCategoryFilter}
                </span>
              )}
            </div>

            {filteredProductSales.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40 text-center">
                <ShoppingBag className="h-8 w-8 text-slate-300 mb-2 stroke-[1.5px]" />
                <span className="text-xs font-bold text-slate-400">
                  No product sales match the selected filters.
                </span>
              </div>
            ) : (
              <>
                {/* Mobile Responsive Cards */}
                <div className="grid grid-cols-1 gap-3 md:hidden">
                  {visibleProducts.map((item, idx) => {
                    const sharePct =
                      filteredProductTotals.qty > 0
                        ? (item.quantity / filteredProductTotals.qty) * 100
                        : 0;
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

                {/* Desktop Clean Table */}
                <div className="hidden md:block overflow-x-auto border border-slate-100 rounded-2xl">
                  <table className="w-full text-left border-collapse text-xs font-sans">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <th className="py-3.5 px-4 w-12">#</th>
                        <th className="py-3.5 px-4">Product Name</th>
                        <th className="py-3.5 px-3">Category</th>
                        <th className="py-3.5 px-3 text-center">Sale Quantity</th>
                        <th className="py-3.5 px-3 text-right">Avg Price</th>
                        <th className="py-3.5 px-4 text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
                      {visibleProducts.map((item, idx) => {
                        const sharePct =
                          filteredProductTotals.qty > 0
                            ? (item.quantity / filteredProductTotals.qty) * 100
                            : 0;
                        const avgPrice = item.quantity > 0 ? item.revenue / item.quantity : 0;

                        return (
                          <tr key={item.productId} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3.5 px-4 font-mono font-black text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="py-3.5 px-4 font-bold text-slate-900">
                              {item.name}
                            </td>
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
                          Filtered Total ({filteredProductSales.length} Products)
                        </td>
                        <td className="py-3.5 px-3 text-center font-mono text-primary text-sm">
                          {filteredProductTotals.qty}
                        </td>
                        <td className="py-3.5 px-3" />
                        <td className="py-3.5 px-4 text-right font-mono text-slate-900 text-sm">
                          ₹{filteredProductTotals.revenue.toFixed(2)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls */}
                {hasMoreProducts && (
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setProductLimit((prev) => prev + 20)}
                      className="flex items-center space-x-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 px-5 py-2.5 text-xs font-bold text-slate-600 transition-all active:scale-95 cursor-pointer"
                    >
                      <ChevronDown className="h-4 w-4" />
                      <span>Load More ({filteredProductSales.length - productLimit} remaining)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductLimit(filteredProductSales.length)}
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
      )}

      {/* TAB 3: GLOBAL CUSTOMER DIRECTORY */}
      {activeTab === 'customers' && (
        <div className="space-y-6 animate-fade-in print:hidden">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-white border border-gray-100 rounded-3xl p-5 shadow-sm">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search brand customer base by mobile or name..."
                className="w-full rounded-xl border border-gray-150 bg-gray-50/20 py-2.5 pl-11 pr-3 text-xs outline-none focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/5 font-semibold"
              />
            </div>
            
            <button
              onClick={handleExportCustomersCSV}
              disabled={filteredCustomers.length === 0}
              className="flex items-center justify-center space-x-2 rounded-xl bg-primary hover:bg-primary-dark px-5 py-3 text-xs font-black text-white shadow-lg shadow-primary/20 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <FileDown className="h-4.5 w-4.5 text-primary-light" />
              <span>Export Customer Base (CSV)</span>
            </button>
          </div>

          <div className="rounded-3xl bg-white border border-gray-100 p-6 shadow-sm">
            <div className="flex items-center space-x-2 mb-6">
              <Users className="h-5 w-5 text-primary" />
              <h3 className="font-display text-sm font-black text-text-primary">Global Contact Directory</h3>
            </div>

            {filteredCustomers.length === 0 ? (
              <div className="py-12 text-center text-text-muted text-xs font-semibold">
                No customer directories match your filter combinations.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] min-w-[600px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-50 text-[10px] font-bold uppercase tracking-widest text-text-muted">
                      <th className="pb-3 pl-2">Customer Name</th>
                      <th className="pb-3 text-center">Mobile Number</th>
                      <th className="pb-3 text-center">Total Invoices</th>
                      <th className="pb-3 text-right">Total Brand Spend (INR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50/50 text-xs font-semibold text-text-primary">
                    {filteredCustomers.map((cust) => (
                      <tr key={cust.mobile} className="hover:bg-sky-50/10 transition-colors">
                        <td className="py-4 pl-2 font-black text-text-primary">{cust.name}</td>
                        <td className="py-4 text-center font-mono text-text-muted">
                          <span className="inline-flex items-center space-x-1">
                            <Smartphone className="h-3 w-3 text-primary/45" />
                            <span>{cust.mobile}</span>
                          </span>
                        </td>
                        <td className="py-4 text-center font-mono font-black text-text-muted">{cust.visits}</td>
                        <td className="py-4 text-right font-mono font-black text-primary">₹{cust.spent.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
      </div>

      {isPrintingGST && (
        <div className="w-full bg-white text-black p-8 font-sans animate-fade-in min-h-screen">
          <div className="text-center border-b-2 border-gray-900 pb-6 mb-8">
            <h1 className="text-3xl font-black text-gray-900 uppercase tracking-widest">ZEE LABAN DESSERTS</h1>
            <h2 className="text-xl font-bold text-gray-700 mt-2">Official GST Tax Report</h2>
            <p className="text-sm font-semibold text-gray-500 mt-1">Generated on: {new Date().toLocaleString()}</p>
            <p className="text-sm font-bold text-gray-800 mt-1 uppercase tracking-wider bg-gray-100 inline-block px-3 py-1 rounded-md">Period: {getPeriodDisplayString()}</p>
          </div>
          <table className="w-full min-w-[600px] min-w-[600px] text-left border-collapse text-xs">
            <thead>
              <tr className="border-b-2 border-gray-900 font-bold uppercase text-gray-800">
                <th className="py-3 px-2">Date</th>
                <th className="py-3 px-2">Bill Number</th>
                <th className="py-3 px-2">Store</th>
                <th className="py-3 px-2">Payment</th>
                <th className="py-3 px-2 text-right">Net Amt</th>
                <th className="py-3 px-2 text-right">CGST (2.5%)</th>
                <th className="py-3 px-2 text-right">SGST (2.5%)</th>
                <th className="py-3 px-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-300">
              {filteredBills.map(b => {
                const net = b.total - (b.cgst + b.sgst);
                const storeName = stores.find(s => s.id === b.store_id)?.name || 'Unknown';
                return (
                  <tr key={b.id}>
                    <td className="py-3 px-2">{b.created_at.substring(0,10)}</td>
                    <td className="py-3 px-2 font-mono">{b.bill_number}</td>
                    <td className="py-3 px-2 font-semibold">{storeName}</td>
                    <td className="py-3 px-2">{b.payment_method}</td>
                    <td className="py-3 px-2 text-right">₹{net.toFixed(2)}</td>
                    <td className="py-3 px-2 text-right">₹{b.cgst.toFixed(2)}</td>
                    <td className="py-3 px-2 text-right">₹{b.sgst.toFixed(2)}</td>
                    <td className="py-3 px-2 text-right font-bold">₹{b.total.toFixed(2)}</td>
                  </tr>
                );
              })}
              <tr className="border-t-2 border-gray-900 bg-gray-50 font-bold text-sm">
                <td colSpan={4} className="py-4 px-2 text-right">TOTALS:</td>
                <td className="py-4 px-2 text-right">₹{filteredBills.reduce((s,b)=>s+(b.total-(b.cgst+b.sgst)), 0).toFixed(2)}</td>
                <td className="py-4 px-2 text-right">₹{filteredBills.reduce((s,b)=>s+b.cgst, 0).toFixed(2)}</td>
                <td className="py-4 px-2 text-right">₹{filteredBills.reduce((s,b)=>s+b.sgst, 0).toFixed(2)}</td>
                <td className="py-4 px-2 text-right text-black">₹{filteredBills.reduce((s,b)=>s+b.total, 0).toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
