'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  api,
  Store,
  Bill,
  ShopExpense,
  Shareholder,
  ProfitShareSettlement
} from '@/lib/supabase';
import {
  PieChart as PieChartIcon,
  Plus,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Coins,
  TrendingUp,
  TrendingDown,
  Wallet,
  Users,
  Store as StoreIcon,
  MapPin,
  Edit2,
  Trash2,
  X,
  RefreshCw,
  FileDown,
  Printer,
  CheckCircle2,
  AlertCircle,
  Phone,
  Mail,
  Percent,
  ArrowUpRight,
  Clock
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid
} from 'recharts';

const PARTNER_COLORS = [
  '#0ea5e9',
  '#10b981',
  '#8b5cf6',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#6366f1',
  '#ef4444'
];

interface MonthRange {
  year: number;
  monthIndex: number;
  daysInMonth: number;
  start: string;
  end: string;
  label: string;
  rangeLabel: string;
}

function getCurrentMonthStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function stepMonthStr(monthStr: string, deltaMonths: number): string {
  const parts = monthStr.split('-').map(Number);
  if (parts.length !== 2 || parts.some(Number.isNaN)) return monthStr;
  const d = new Date(parts[0], parts[1] - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthRange(monthStr: string): MonthRange {
  const parts = monthStr.split('-').map(Number);
  const year = parts[0] || 2026;
  const month = parts[1] || 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const end = `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`;
  const startDateObj = new Date(year, month - 1, 1);
  const endDateObj = new Date(year, month - 1, daysInMonth);

  const label = startDateObj.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric'
  });

  const startShort = startDateObj.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const endShort = endDateObj.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  return {
    year,
    monthIndex: month,
    daysInMonth,
    start,
    end,
    label,
    rangeLabel: `${startShort} — ${endShort}`
  };
}

function formatInr(val: number, decimals = 2): string {
  const absFormatted = Math.abs(val).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
  return `${val < 0 ? '-' : ''}₹${absFormatted}`;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AdminProfitSharingPage() {
  // Default calendar month
  const [currentMonthStr] = useState<string>(() => getCurrentMonthStr());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthStr());
  const [selectedStoreId, setSelectedStoreId] = useState<string>('all');
  const [holderViewMode, setHolderViewMode] = useState<'cards' | 'table'>('cards');

  // Data States
  const [stores, setStores] = useState<Store[]>([]);
  const [allBills, setAllBills] = useState<Bill[]>([]);
  const [allExpenses, setAllExpenses] = useState<ShopExpense[]>([]);
  const [shareholders, setShareholders] = useState<Shareholder[]>([]);
  const [settlements, setSettlements] = useState<ProfitShareSettlement[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string>('');

  // Toast feedback
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add Shareholder Modal
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [addName, setAddName] = useState<string>('');
  const [addPhone, setAddPhone] = useState<string>('');
  const [addEmail, setAddEmail] = useState<string>('');
  const [addSharePct, setAddSharePct] = useState<string>('');
  const [addStoreScope, setAddStoreScope] = useState<string>('all');
  const [addNotes, setAddNotes] = useState<string>('');
  const [modalError, setModalError] = useState<string>('');
  const [isSavingHolder, setIsSavingHolder] = useState<boolean>(false);

  // Edit Shareholder Modal
  const [editingHolder, setEditingHolder] = useState<Shareholder | null>(null);
  const [editName, setEditName] = useState<string>('');
  const [editPhone, setEditPhone] = useState<string>('');
  const [editEmail, setEditEmail] = useState<string>('');
  const [editSharePct, setEditSharePct] = useState<string>('');
  const [editStoreScope, setEditStoreScope] = useState<string>('all');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editError, setEditError] = useState<string>('');
  const [isUpdatingHolder, setIsUpdatingHolder] = useState<boolean>(false);

  // Delete Shareholder Confirmation
  const [deletingHolder, setDeletingHolder] = useState<Shareholder | null>(null);
  const [isDeletingHolder, setIsDeletingHolder] = useState<boolean>(false);

  // Settlement toggle state
  const [settlingHolderId, setSettlingHolderId] = useState<string | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  }, []);

  const fetchSnapshot = useCallback(async () => {
    const [storesList, expensesList, holdersList, settlementsList] = await Promise.all([
      api.getStores(),
      api.getAllExpenses(),
      api.getShareholders(),
      api.getProfitSettlements()
    ]);

    const activeStores = storesList.filter((s) => s.is_active !== false);
    const targetStores = activeStores.length > 0 ? activeStores : storesList;

    const billsPerStore = await Promise.all(
      targetStores.map((st) => api.getBillsByStore(st.id).catch(() => [] as Bill[]))
    );
    const combinedBills = billsPerStore.flat();

    return {
      stores: targetStores,
      bills: combinedBills,
      expenses: expensesList,
      shareholders: holdersList,
      settlements: settlementsList
    };
  }, []);

  const reloadData = useCallback(
    async (silent = false) => {
      if (!silent) setIsRefreshing(true);
      try {
        const snap = await fetchSnapshot();
        setStores(snap.stores);
        setAllBills(snap.bills);
        setAllExpenses(snap.expenses);
        setShareholders(snap.shareholders);
        setSettlements(snap.settlements);
        setLoadError('');
      } catch (err) {
        console.error('Failed to reload profit sharing data:', err);
        setLoadError('Unable to refresh profit sharing records right now.');
      } finally {
        setIsRefreshing(false);
        setLoading(false);
      }
    },
    [fetchSnapshot]
  );

  // Initial load
  useEffect(() => {
    let ignore = false;

    const init = async () => {
      try {
        const snap = await fetchSnapshot();
        if (ignore) return;
        setStores(snap.stores);
        setAllBills(snap.bills);
        setAllExpenses(snap.expenses);
        setShareholders(snap.shareholders);
        setSettlements(snap.settlements);
        setLoadError('');
      } catch (err) {
        if (!ignore) {
          console.error('Failed to initialize profit sharing dashboard:', err);
          setLoadError('Failed to load revenue, expenses, and shareholder data.');
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    init();
    return () => {
      ignore = true;
    };
  }, [fetchSnapshot]);

  // Listen to live bill, expense, and shareholder updates
  useEffect(() => {
    const handleSync = () => {
      void reloadData(true);
    };
    window.addEventListener('zee_profit_sharing_updated', handleSync);
    window.addEventListener('zee_expenses_updated', handleSync);
    window.addEventListener('lbn_realtime_bill_created', handleSync);
    return () => {
      window.removeEventListener('zee_profit_sharing_updated', handleSync);
      window.removeEventListener('zee_expenses_updated', handleSync);
      window.removeEventListener('lbn_realtime_bill_created', handleSync);
    };
  }, [reloadData]);

  const storeMap = useMemo(() => {
    const map = new Map<string, Store>();
    stores.forEach((st) => map.set(st.id, st));
    return map;
  }, [stores]);

  const activeStoreObj = selectedStoreId === 'all' ? null : storeMap.get(selectedStoreId) || null;
  const monthRange = useMemo(() => getMonthRange(selectedMonth), [selectedMonth]);

  // Filtered bills for selected month (1st to 28/29/30/31) and store scope
  const monthBills = useMemo(() => {
    return allBills.filter((b) => {
      if (selectedStoreId !== 'all' && b.store_id !== selectedStoreId) return false;
      const bDate = b.created_at ? b.created_at.substring(0, 10) : '';
      return bDate >= monthRange.start && bDate <= monthRange.end;
    });
  }, [allBills, selectedStoreId, monthRange]);

  // Filtered shop expenses for selected month (1st to 28/29/30/31) and store scope
  const monthExpenses = useMemo(() => {
    return allExpenses.filter((e) => {
      if (selectedStoreId !== 'all' && e.store_id !== selectedStoreId) return false;
      const eDate = e.date || (e.created_at ? e.created_at.substring(0, 10) : '');
      return eDate >= monthRange.start && eDate <= monthRange.end;
    });
  }, [allExpenses, selectedStoreId, monthRange]);

  // Headline Financial Calculations
  const financialSummary = useMemo(() => {
    let grossRevenue = 0;
    let cashRevenue = 0;
    let upiRevenue = 0;
    let cardRevenue = 0;

    monthBills.forEach((b) => {
      const amt = Number(b.total) || 0;
      grossRevenue += amt;
      if (b.payment_method === 'Cash') cashRevenue += amt;
      else if (b.payment_method === 'UPI') upiRevenue += amt;
      else cardRevenue += amt;
    });

    const totalExpenses = monthExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const netProfit = grossRevenue - totalExpenses;
    const distributableProfit = Math.max(0, netProfit);
    const marginPct = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;
    const expenseRatioPct = grossRevenue > 0 ? (totalExpenses / grossRevenue) * 100 : 0;

    return {
      billCount: monthBills.length,
      expenseCount: monthExpenses.length,
      grossRevenue,
      cashRevenue,
      upiRevenue,
      cardRevenue,
      totalExpenses,
      netProfit,
      distributableProfit,
      marginPct,
      expenseRatioPct
    };
  }, [monthBills, monthExpenses]);

  // Expense category breakdown for the month
  const expenseCategoryBreakdown = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    monthExpenses.forEach((e) => {
      const cat = e.category || 'Miscellaneous';
      const cur = map.get(cat) || { amount: 0, count: 0 };
      map.set(cat, { amount: cur.amount + (Number(e.amount) || 0), count: cur.count + 1 });
    });

    return Array.from(map.entries())
      .map(([category, info]) => ({
        category,
        amount: info.amount,
        count: info.count,
        percent:
          financialSummary.totalExpenses > 0
            ? (info.amount / financialSummary.totalExpenses) * 100
            : 0
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [monthExpenses, financialSummary.totalExpenses]);

  // Outlet-wise monthly P&L comparison (when viewing All Outlets)
  const storeMonthlyPnL = useMemo(() => {
    return stores.map((st) => {
      const stBills = allBills.filter((b) => {
        if (b.store_id !== st.id) return false;
        const d = b.created_at ? b.created_at.substring(0, 10) : '';
        return d >= monthRange.start && d <= monthRange.end;
      });
      const stExpenses = allExpenses.filter((e) => {
        if (e.store_id !== st.id) return false;
        const d = e.date || (e.created_at ? e.created_at.substring(0, 10) : '');
        return d >= monthRange.start && d <= monthRange.end;
      });

      const revenue = stBills.reduce((s, b) => s + (Number(b.total) || 0), 0);
      const expenses = stExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const profit = revenue - expenses;
      const marginPct = revenue > 0 ? (profit / revenue) * 100 : 0;
      const holdersCount = shareholders.filter((h) => h.store_id === st.id).length;

      return {
        store: st,
        billCount: stBills.length,
        expenseCount: stExpenses.length,
        revenue,
        expenses,
        profit,
        marginPct,
        holdersCount
      };
    });
  }, [stores, allBills, allExpenses, monthRange, shareholders]);

  // Shareholders active in current selected scope ('all' or specific storeId)
  const scopedShareholders = useMemo(() => {
    return shareholders
      .filter((h) => (h.store_id || 'all') === selectedStoreId)
      .sort((a, b) => b.share_percentage - a.share_percentage);
  }, [shareholders, selectedStoreId]);

  // Settlement lookup for selected month & scope
  const settlementMap = useMemo(() => {
    const map = new Map<string, ProfitShareSettlement>();
    settlements.forEach((s) => {
      if (s.month === selectedMonth && s.store_scope === selectedStoreId) {
        map.set(s.shareholder_id, s);
      }
    });
    return map;
  }, [settlements, selectedMonth, selectedStoreId]);

  // Calculated Shareholder Profit Rows
  const shareholderProfitRows = useMemo(() => {
    return scopedShareholders.map((holder, idx) => {
      const pct = Number(holder.share_percentage) || 0;
      const availableProfit = (financialSummary.distributableProfit * pct) / 100;
      const proportionalNet = (financialSummary.netProfit * pct) / 100;
      const settlement = settlementMap.get(holder.id);
      const color = PARTNER_COLORS[idx % PARTNER_COLORS.length];

      return {
        holder,
        pct,
        availableProfit,
        proportionalNet,
        settlement,
        isPaid: settlement?.status === 'paid',
        color
      };
    });
  }, [scopedShareholders, financialSummary.distributableProfit, financialSummary.netProfit, settlementMap]);

  // Allocation Summary
  const allocationSummary = useMemo(() => {
    const allocatedPct = scopedShareholders.reduce(
      (sum, h) => sum + (Number(h.share_percentage) || 0),
      0
    );
    const unallocatedPct = Math.max(0, Math.round((100 - allocatedPct) * 100) / 100);
    const totalShareholderProfit = (financialSummary.distributableProfit * allocatedPct) / 100;
    const unallocatedReserve = Math.max(
      0,
      financialSummary.distributableProfit - totalShareholderProfit
    );
    const paidTotal = shareholderProfitRows
      .filter((r) => r.isPaid)
      .reduce((sum, r) => sum + (r.settlement?.amount_paid ?? r.availableProfit), 0);

    return {
      allocatedPct: Math.round(allocatedPct * 100) / 100,
      unallocatedPct,
      totalShareholderProfit,
      unallocatedReserve,
      paidTotal
    };
  }, [scopedShareholders, financialSummary.distributableProfit, shareholderProfitRows]);

  // Remaining % helper for Add/Edit modals
  const getRemainingPctForScope = useCallback(
    (scope: string, excludeHolderId?: string) => {
      const used = shareholders
        .filter((h) => h.id !== excludeHolderId && (h.store_id || 'all') === scope)
        .reduce((sum, h) => sum + (Number(h.share_percentage) || 0), 0);
      return Math.max(0, Math.round((100 - used) * 100) / 100);
    },
    [shareholders]
  );

  // Donut Chart Data for Equity Split
  const equityChartData = useMemo(() => {
    const items = shareholderProfitRows.map((row) => ({
      name: row.holder.name,
      value: row.pct,
      profit: row.availableProfit,
      color: row.color
    }));
    if (allocationSummary.unallocatedPct > 0.01) {
      items.push({
        name: 'Unallocated',
        value: allocationSummary.unallocatedPct,
        profit: allocationSummary.unallocatedReserve,
        color: '#cbd5e1'
      });
    }
    return items;
  }, [shareholderProfitRows, allocationSummary]);

  // 6-Month P&L Trend Chart ending at selectedMonth
  const sixMonthTrendData = useMemo(() => {
    return Array.from({ length: 6 }).map((_, idx) => {
      const mStr = stepMonthStr(selectedMonth, idx - 5);
      const rng = getMonthRange(mStr);

      const mRev = allBills
        .filter((b) => {
          if (selectedStoreId !== 'all' && b.store_id !== selectedStoreId) return false;
          const d = b.created_at ? b.created_at.substring(0, 10) : '';
          return d >= rng.start && d <= rng.end;
        })
        .reduce((sum, b) => sum + (Number(b.total) || 0), 0);

      const mExp = allExpenses
        .filter((e) => {
          if (selectedStoreId !== 'all' && e.store_id !== selectedStoreId) return false;
          const d = e.date || (e.created_at ? e.created_at.substring(0, 10) : '');
          return d >= rng.start && d <= rng.end;
        })
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

      const shortMonth = new Date(rng.year, rng.monthIndex - 1, 1).toLocaleDateString('en-IN', {
        month: 'short',
        year: '2-digit'
      });

      return {
        month: shortMonth,
        monthKey: mStr,
        revenue: Math.round(mRev * 100) / 100,
        expenses: Math.round(mExp * 100) / 100,
        profit: Math.round((mRev - mExp) * 100) / 100
      };
    });
  }, [selectedMonth, selectedStoreId, allBills, allExpenses]);

  // Handlers: Add / Edit / Delete Shareholder & Settlements
  const openAddModal = () => {
    const remaining = getRemainingPctForScope(selectedStoreId);
    setAddName('');
    setAddPhone('');
    setAddEmail('');
    setAddStoreScope(selectedStoreId);
    setAddSharePct(remaining > 0 ? String(Math.min(remaining, 25)) : '');
    setAddNotes('');
    setModalError('');
    setShowAddModal(true);
  };

  const handleAddShareholder = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');
    const numericPct = parseFloat(addSharePct);

    if (!addName.trim()) {
      setModalError('Shareholder name is required.');
      return;
    }
    if (!Number.isFinite(numericPct) || numericPct <= 0 || numericPct > 100) {
      setModalError('Enter a valid share percentage between 0.01% and 100%.');
      return;
    }

    setIsSavingHolder(true);
    try {
      await api.addShareholder({
        name: addName.trim(),
        phone: addPhone.trim() || undefined,
        email: addEmail.trim() || undefined,
        share_percentage: numericPct,
        store_id: addStoreScope,
        notes: addNotes.trim() || undefined
      });
      setShowAddModal(false);
      showToast('success', `Added shareholder ${addName.trim()} (${numericPct}%).`);
      await reloadData(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to add shareholder.';
      setModalError(message);
    } finally {
      setIsSavingHolder(false);
    }
  };

  const openEditModal = (holder: Shareholder) => {
    setEditingHolder(holder);
    setEditName(holder.name);
    setEditPhone(holder.phone || '');
    setEditEmail(holder.email || '');
    setEditSharePct(String(holder.share_percentage));
    setEditStoreScope(holder.store_id || 'all');
    setEditNotes(holder.notes || '');
    setEditError('');
  };

  const handleUpdateShareholder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHolder) return;
    setEditError('');

    const numericPct = parseFloat(editSharePct);
    if (!editName.trim()) {
      setEditError('Shareholder name is required.');
      return;
    }
    if (!Number.isFinite(numericPct) || numericPct <= 0 || numericPct > 100) {
      setEditError('Enter a valid share percentage between 0.01% and 100%.');
      return;
    }

    setIsUpdatingHolder(true);
    try {
      await api.updateShareholder(editingHolder.id, {
        name: editName.trim(),
        phone: editPhone.trim() || undefined,
        email: editEmail.trim() || undefined,
        share_percentage: numericPct,
        store_id: editStoreScope,
        notes: editNotes.trim() || undefined
      });
      setEditingHolder(null);
      showToast('success', `Updated ${editName.trim()} (${numericPct}%).`);
      await reloadData(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update shareholder.';
      setEditError(message);
    } finally {
      setIsUpdatingHolder(false);
    }
  };

  const handleConfirmDeleteHolder = async () => {
    if (!deletingHolder) return;
    setIsDeletingHolder(true);
    try {
      await api.deleteShareholder(deletingHolder.id);
      const removed = deletingHolder.name;
      setDeletingHolder(null);
      showToast('success', `Removed shareholder ${removed}.`);
      await reloadData(true);
    } catch (err) {
      console.error('Failed deleting shareholder:', err);
      showToast('error', 'Failed to remove shareholder.');
    } finally {
      setIsDeletingHolder(false);
    }
  };

  const handleToggleSettlement = async (
    holder: Shareholder,
    availableProfit: number,
    currentlyPaid: boolean
  ) => {
    setSettlingHolderId(holder.id);
    try {
      await api.upsertProfitSettlement({
        shareholder_id: holder.id,
        month: selectedMonth,
        store_scope: selectedStoreId,
        status: currentlyPaid ? 'pending' : 'paid',
        amount_paid: currentlyPaid ? 0 : Math.round(availableProfit * 100) / 100,
        paid_at: currentlyPaid ? undefined : new Date().toISOString()
      });
      showToast(
        'success',
        currentlyPaid
          ? `Marked ${holder.name} payout for ${monthRange.label} as Pending.`
          : `Marked ${holder.name} payout (${formatInr(availableProfit)}) as Settled.`
      );
      await reloadData(true);
    } catch (err) {
      console.error('Failed toggling profit settlement:', err);
      showToast('error', 'Could not update payout settlement status.');
    } finally {
      setSettlingHolderId(null);
    }
  };

  const handleExportCsv = () => {
    const scopeLabel = activeStoreObj ? activeStoreObj.name : 'All Outlets Combined';
    const rows: string[][] = [
      ['Zee Laban Monthly Profit Sharing Report'],
      ['Period', `${monthRange.rangeLabel} (${monthRange.daysInMonth} Days)`],
      ['Scope', scopeLabel],
      ['Gross Monthly Revenue (INR)', financialSummary.grossRevenue.toFixed(2)],
      ['Less Monthly Shop Expenses (INR)', financialSummary.totalExpenses.toFixed(2)],
      ['Net Distributable Profit (INR)', financialSummary.netProfit.toFixed(2)],
      ['Total Share Allocated (%)', `${allocationSummary.allocatedPct}%`],
      [],
      [
        'Shareholder Name',
        'Phone',
        'Email',
        'Share %',
        'Available Profit (INR)',
        'Settlement Status',
        'Notes'
      ]
    ];

    shareholderProfitRows.forEach((row) => {
      rows.push([
        row.holder.name,
        row.holder.phone || '',
        row.holder.email || '',
        `${row.pct}%`,
        row.availableProfit.toFixed(2),
        row.isPaid ? 'Paid / Settled' : 'Pending',
        row.holder.notes || ''
      ]);
    });

    if (expenseCategoryBreakdown.length > 0) {
      rows.push([], ['Expense Category', 'Entries', 'Amount Deducted (INR)', '% of Expenses']);
      expenseCategoryBreakdown.forEach((c) => {
        rows.push([c.category, String(c.count), c.amount.toFixed(2), `${c.percent.toFixed(1)}%`]);
      });
    }

    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profit-sharing-${selectedMonth}-${selectedStoreId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-sm font-bold text-text-muted animate-pulse">
          Calculating monthly revenue, expenses, and shareholder profits...
        </p>
      </div>
    );
  }

  const addRemainingPct = getRemainingPctForScope(addStoreScope);
  const editRemainingPct = editingHolder
    ? getRemainingPctForScope(editStoreScope, editingHolder.id)
    : 100;

  return (
    <div className="space-y-6 pb-14 animate-fade-in max-w-7xl mx-auto">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center space-x-2.5 rounded-2xl px-4 py-3 text-xs font-bold shadow-xl border print:hidden ${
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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start space-x-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-white shadow-lg shadow-primary/20">
            <PieChartIcon className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-black text-text-primary tracking-tight">
                Monthly Profit Sharing &amp; Shareholders
              </h1>
              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-primary/10 text-primary uppercase tracking-wider">
                1st to Month-End Settlement
              </span>
            </div>
            <p className="text-xs sm:text-sm font-medium text-text-muted mt-0.5">
              Track monthly gross sales, deduct period shop expenses, and view every shareholder&apos;s available profit share.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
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
            <FileDown className="h-4 w-4 text-emerald-600" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center space-x-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition-all active:scale-95 cursor-pointer"
          >
            <Printer className="h-4 w-4 text-slate-500" />
            <span className="hidden sm:inline">Print</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="flex items-center space-x-2 rounded-xl bg-primary hover:bg-primary-dark px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-primary/20 transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Add Shareholder</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 flex items-center space-x-3 text-xs font-bold text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* ─── MONTHLY PERIOD & SHOPWISE SCOPE CONTROLS ─── */}
      <div className="rounded-3xl bg-white border border-slate-100 p-4 sm:p-5 shadow-sm space-y-4">
        {/* Top Row: Billing Period 1st -> 30/31 */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center space-x-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary shrink-0">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
                Monthly Profit Calculation Period
              </span>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <span className="font-display text-sm sm:text-base font-black text-slate-900">
                  {monthRange.label}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                  {monthRange.rangeLabel} ({monthRange.daysInMonth} Days)
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {selectedMonth !== currentMonthStr && (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonthStr)}
                className="rounded-xl bg-primary/10 hover:bg-primary/20 px-3 py-2 text-[11px] font-black uppercase tracking-wider text-primary cursor-pointer"
              >
                Current Month
              </button>
            )}

            <div className="flex items-center space-x-1 bg-slate-50 border border-slate-200/80 rounded-2xl px-2 py-1">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => stepMonthStr(m, -1))}
                className="p-1.5 rounded-xl hover:bg-white text-slate-600 cursor-pointer"
                title="Previous Month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                className="bg-transparent font-mono text-xs font-black text-slate-800 outline-none cursor-pointer px-1"
              />
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => stepMonthStr(m, 1))}
                className="p-1.5 rounded-xl hover:bg-white text-slate-600 cursor-pointer"
                title="Next Month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Row: Store Scope Pills */}
        <div className="space-y-2 print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center space-x-1.5">
              <StoreIcon className="h-3.5 w-3.5 text-primary" />
              <span>Profit Scope &amp; Outlet Filter</span>
            </span>
            <span className="text-[11px] font-semibold text-slate-400">
              {selectedStoreId === 'all'
                ? `Consolidated P&L across all ${stores.length} outlets`
                : `Filtered strictly to ${activeStoreObj?.name || 'selected outlet'}`}
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => setSelectedStoreId('all')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                selectedStoreId === 'all'
                  ? 'bg-primary text-white shadow-md shadow-primary/25 border border-primary'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
              }`}
            >
              <StoreIcon className="h-3.5 w-3.5" />
              <span>All Outlets (Combined)</span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                  selectedStoreId === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {shareholders.filter((h) => (h.store_id || 'all') === 'all').length}
              </span>
            </button>

            {stores.map((st) => {
              const isSelected = selectedStoreId === st.id;
              const holderCount = shareholders.filter((h) => h.store_id === st.id).length;

              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStoreId(st.id)}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-2xl text-xs font-black tracking-wide transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                    isSelected
                      ? 'bg-primary text-white shadow-md shadow-primary/25 border border-primary'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
                  }`}
                >
                  <MapPin className={`h-3.5 w-3.5 ${isSelected ? 'text-primary-light' : 'text-slate-400'}`} />
                  <span>{st.name}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {holderCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ─── 4 EXECUTIVE FINANCIAL KPI CARDS ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* Gross Monthly Sales */}
        <div className="rounded-3xl bg-white border border-emerald-100 p-5 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
              Gross Monthly Sales
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Coins className="h-4 w-4 stroke-[2.5]" />
            </div>
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-black text-slate-900 mt-2 font-mono tracking-tight">
            {formatInr(financialSummary.grossRevenue, 0)}
          </h3>
          <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] font-bold text-slate-500">
            <span className="px-2 py-0.5 rounded-md bg-slate-100">
              {financialSummary.billCount} Bills
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-100">
              Cash ₹{financialSummary.cashRevenue.toFixed(0)}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-100">
              UPI ₹{financialSummary.upiRevenue.toFixed(0)}
            </span>
          </div>
        </div>

        {/* Less: Monthly Shop Expenses */}
        <div className="rounded-3xl bg-white border border-rose-100 p-5 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-rose-600">
              Less: Shop Expenses
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <TrendingDown className="h-4 w-4 stroke-[2.5]" />
            </div>
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-black text-rose-600 mt-2 font-mono tracking-tight">
            -{formatInr(financialSummary.totalExpenses, 0)}
          </h3>
          <div className="mt-3 flex items-center justify-between text-[10px] font-bold text-slate-500">
            <span>{financialSummary.expenseCount} expense entries</span>
            <span className="text-rose-600">
              {financialSummary.expenseRatioPct.toFixed(1)}% of sales
            </span>
          </div>
        </div>

        {/* Net Distributable Profit */}
        <div
          className={`rounded-3xl p-5 shadow-md relative overflow-hidden text-white ${
            financialSummary.netProfit >= 0
              ? 'bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950'
              : 'bg-gradient-to-br from-slate-900 via-rose-950 to-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
              Net Profit ({monthRange.label})
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-emerald-300">
              <TrendingUp className="h-4 w-4 stroke-[2.5]" />
            </div>
          </div>
          <h3
            className={`font-display text-2xl sm:text-3xl font-black mt-2 font-mono tracking-tight ${
              financialSummary.netProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {formatInr(financialSummary.netProfit)}
          </h3>
          <p className="mt-3 text-[11px] font-bold text-slate-300">
            Net Operating Margin: {financialSummary.marginPct.toFixed(1)}% (Sales − Expenses)
          </p>
        </div>

        {/* Share Allocation & Pool */}
        <div className="rounded-3xl bg-white border border-blue-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-blue-700">
              Allocated Profit Pool
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Wallet className="h-4 w-4 stroke-[2.5]" />
            </div>
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-black text-slate-900 mt-2 font-mono tracking-tight">
            {formatInr(allocationSummary.totalShareholderProfit)}
          </h3>
          <div className="mt-3 space-y-1.5">
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${Math.min(allocationSummary.allocatedPct, 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
              <span className="text-primary">{allocationSummary.allocatedPct}% Allocated</span>
              <span>{allocationSummary.unallocatedPct}% Unallocated</span>
            </div>
          </div>
        </div>
      </div>

      {/* ─── SHAREHOLDER PROFIT DISTRIBUTION DASHBOARD ─── */}
      <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center space-x-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary shrink-0">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-black text-slate-900">
                Shareholders Profit Distribution
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                {activeStoreObj
                  ? `Shareholders assigned to ${activeStoreObj.name}`
                  : 'Company-wide shareholders sharing consolidated monthly net profit'}
                {' • '}
                {shareholderProfitRows.length} partner{shareholderProfitRows.length === 1 ? '' : 's'} ({allocationSummary.allocatedPct}% equity)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setHolderViewMode('cards')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  holderViewMode === 'cards'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Cards View
              </button>
              <button
                type="button"
                onClick={() => setHolderViewMode('table')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  holderViewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Table View
              </button>
            </div>

            <button
              type="button"
              onClick={openAddModal}
              className="flex items-center space-x-1.5 rounded-xl bg-primary/10 hover:bg-primary hover:text-white px-3.5 py-2 text-xs font-black text-primary transition-all cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>Add Partner</span>
            </button>
          </div>
        </div>

        {shareholderProfitRows.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-slate-50/60 p-10 text-center space-y-3">
            <Users className="h-10 w-10 text-slate-300 mx-auto" />
            <h3 className="font-display text-base font-black text-slate-700">
              No Shareholders Added for {activeStoreObj ? activeStoreObj.name : 'All Outlets'} Yet
            </h3>
            <p className="text-xs font-medium text-slate-500 max-w-md mx-auto">
              Add partners with their share percentages (up to 100%) to automatically calculate each holder&apos;s monthly available profit for {monthRange.rangeLabel}.
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center space-x-2 rounded-2xl bg-primary hover:bg-primary-dark px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-md cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add First Shareholder</span>
            </button>
          </div>
        ) : holderViewMode === 'cards' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {shareholderProfitRows.map(({ holder, pct, availableProfit, proportionalNet, isPaid, color }) => (
              <div
                key={holder.id}
                className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm hover:shadow-lg hover:border-primary/40 transition-all flex flex-col justify-between space-y-4 relative overflow-hidden"
              >
                <div
                  className="absolute top-0 inset-x-0 h-1.5"
                  style={{ backgroundColor: color }}
                />

                {/* Top Info */}
                <div className="flex items-start justify-between gap-2 pt-1">
                  <div className="flex items-start space-x-3 min-w-0">
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white font-display font-black text-sm shadow-sm"
                      style={{ backgroundColor: color }}
                    >
                      {holder.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display font-black text-base text-slate-900 truncate">
                        {holder.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-slate-500 mt-0.5">
                        {holder.phone && (
                          <span className="inline-flex items-center space-x-1">
                            <Phone className="h-3 w-3 text-slate-400" />
                            <span>{holder.phone}</span>
                          </span>
                        )}
                        {holder.email && (
                          <span className="inline-flex items-center space-x-1 truncate max-w-[160px]">
                            <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="truncate">{holder.email}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="shrink-0 inline-flex items-center space-x-1 rounded-xl bg-slate-900 text-white px-2.5 py-1 font-mono text-xs font-black">
                    <Percent className="h-3 w-3 text-primary-light" />
                    <span>{pct}%</span>
                  </span>
                </div>

                {/* Available Monthly Profit Highlight */}
                <div
                  className={`rounded-2xl p-4 border space-y-1 ${
                    financialSummary.netProfit >= 0
                      ? 'bg-emerald-50/70 border-emerald-200/80'
                      : 'bg-rose-50/70 border-rose-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[10px] font-black uppercase tracking-wider ${
                        financialSummary.netProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
                      }`}
                    >
                      Available Profit ({monthRange.label})
                    </span>
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                        isPaid
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isPaid ? 'Settled' : 'Pending'}
                    </span>
                  </div>

                  <p
                    className={`font-mono text-2xl font-black tracking-tight ${
                      financialSummary.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatInr(availableProfit)}
                  </p>

                  <p className="text-[11px] font-semibold text-slate-500">
                    {financialSummary.netProfit >= 0
                      ? `${pct}% of ${formatInr(financialSummary.distributableProfit)} net profit`
                      : `Month ended in deficit (${formatInr(proportionalNet)} share of loss)`}
                  </p>
                </div>

                {holder.notes && (
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2 font-medium">
                    {holder.notes}
                  </p>
                )}

                {/* Card Footer Actions */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 print:hidden">
                  <button
                    type="button"
                    disabled={settlingHolderId === holder.id}
                    onClick={() => void handleToggleSettlement(holder, availableProfit, isPaid)}
                    className={`flex items-center space-x-1.5 rounded-xl px-3 py-1.5 text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 ${
                      isPaid
                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    {isPaid ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Paid • Reopen</span>
                      </>
                    ) : (
                      <>
                        <Clock className="h-3.5 w-3.5" />
                        <span>Mark Paid</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(holder)}
                      className="rounded-xl bg-slate-100 hover:bg-slate-200 p-2 text-slate-700 cursor-pointer"
                      title="Edit Shareholder"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingHolder(holder)}
                      className="rounded-xl bg-rose-50 hover:bg-rose-100 p-2 text-rose-600 cursor-pointer"
                      title="Remove Shareholder"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-3">Shareholder</th>
                  <th className="py-3 px-3">Contact &amp; Notes</th>
                  <th className="py-3 px-3 text-center">Share %</th>
                  <th className="py-3 px-3 text-right">Available Profit</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {shareholderProfitRows.map(({ holder, pct, availableProfit, isPaid, color }) => (
                  <tr key={holder.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-3">
                      <div className="flex items-center space-x-2.5">
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="font-bold text-slate-900">{holder.name}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-slate-500">
                      <div>{[holder.phone, holder.email].filter(Boolean).join(' • ') || '—'}</div>
                      {holder.notes && (
                        <div className="text-[11px] text-slate-400 truncate max-w-xs">
                          {holder.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-center font-mono font-black text-slate-800">
                      {pct}%
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-black text-emerald-700 text-sm">
                      {formatInr(availableProfit)}
                    </td>
                    <td className="py-3.5 px-3 text-center">
                      <button
                        type="button"
                        disabled={settlingHolderId === holder.id}
                        onClick={() => void handleToggleSettlement(holder, availableProfit, isPaid)}
                        className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                          isPaid
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                        }`}
                      >
                        {isPaid ? 'Settled' : 'Pending'}
                      </button>
                    </td>
                    <td className="py-3.5 px-3 text-right print:hidden">
                      <div className="inline-flex items-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(holder)}
                          className="rounded-lg bg-slate-100 hover:bg-slate-200 p-2 text-slate-700 cursor-pointer"
                          title="Edit Shareholder"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingHolder(holder)}
                          className="rounded-lg bg-rose-50 hover:bg-rose-100 p-2 text-rose-600 cursor-pointer"
                          title="Remove Shareholder"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── ANALYTICS CHARTS: EQUITY SPLIT + 6-MONTH TREND ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Donut Chart: Shareholder Equity Split */}
        <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-black text-slate-900">
              Equity Split Overview
            </h3>
            <p className="text-xs font-semibold text-slate-400 mt-0.5">
              Share percentage allocation ({allocationSummary.allocatedPct}% / 100%)
            </p>
          </div>

          {equityChartData.length === 0 ? (
            <div className="py-16 text-center text-xs font-semibold text-slate-400">
              Add shareholders to view equity split.
            </div>
          ) : (
            <>
              <div className="h-56 w-full mt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={equityChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {equityChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => {
                        const raw = Array.isArray(value) ? value[0] : value;
                        return [`${Number(raw || 0).toFixed(2)}%`, 'Share'];
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                {equityChartData.map((entry) => (
                  <div key={entry.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span className="font-bold text-slate-700 truncate">{entry.name}</span>
                    </div>
                    <span className="font-mono font-black text-slate-900 shrink-0">
                      {entry.value}%
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* 6-Month Revenue vs Expenses vs Profit BarChart */}
        <div className="lg:col-span-2 rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-black text-slate-900">
                6-Month Sales, Expenses &amp; Net Profit Trend
              </h3>
              <p className="text-xs font-semibold text-slate-400 mt-0.5">
                Full calendar-month comparison (1st to 30th/31st) ending {monthRange.label}
              </p>
            </div>
            <div className="flex items-center space-x-3 text-[11px] font-bold">
              <span className="inline-flex items-center space-x-1 text-sky-600">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
                <span>Sales</span>
              </span>
              <span className="inline-flex items-center space-x-1 text-rose-600">
                <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
                <span>Expenses</span>
              </span>
              <span className="inline-flex items-center space-x-1 text-emerald-600">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                <span>Net Profit</span>
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sixMonthTrendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#64748b', fontWeight: 700 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 700 }}
                  tickFormatter={(v) => `₹${v}`}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '16px',
                    border: '1px solid #f1f5f9',
                    boxShadow: '0 8px 20px -4px rgb(0 0 0 / 0.1)'
                  }}
                  formatter={(value, name) => {
                    const raw = Array.isArray(value) ? value[0] : value;
                    return [formatInr(Number(raw || 0)), String(name || '')];
                  }}
                />
                <Bar dataKey="revenue" name="Gross Sales" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expenses" name="Shop Expenses" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                <Bar dataKey="profit" name="Net Profit" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ─── MONTHLY FINANCIAL DETAILS: OUTLET P&L + EXPENSE CATEGORIES DEDUCTED ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Outlet-Wise Monthly P&L */}
        <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-display text-base font-black text-slate-900">
                Outlet-Wise Monthly P&amp;L ({monthRange.label})
              </h3>
              <p className="text-xs font-semibold text-slate-400">
                Gross sales less shop expenses per store outlet
              </p>
            </div>
            <Link
              href="/admin/expenses"
              className="text-xs font-black text-primary hover:underline inline-flex items-center space-x-1 print:hidden"
            >
              <span>Manage Expenses</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {storeMonthlyPnL.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-8">No outlets found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 px-2">Outlet</th>
                    <th className="py-2.5 px-2 text-right">Sales</th>
                    <th className="py-2.5 px-2 text-right">Less Exp.</th>
                    <th className="py-2.5 px-2 text-right">Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {storeMonthlyPnL.map((row) => (
                    <tr
                      key={row.store.id}
                      onClick={() => setSelectedStoreId(row.store.id)}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-2">
                        <div className="font-bold text-slate-900">{row.store.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {row.billCount} bills • {row.expenseCount} expenses
                        </div>
                      </td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-slate-700">
                        {formatInr(row.revenue, 0)}
                      </td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-rose-600">
                        -{formatInr(row.expenses, 0)}
                      </td>
                      <td
                        className={`py-3 px-2 text-right font-mono font-black ${
                          row.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {formatInr(row.profit, 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Expense Categories Deducted */}
        <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-display text-base font-black text-slate-900">
                Period Expenses Deducted ({monthRange.rangeLabel})
              </h3>
              <p className="text-xs font-semibold text-slate-400">
                Breakdown of {formatInr(financialSummary.totalExpenses)} subtracted from monthly sales
              </p>
            </div>
          </div>

          {expenseCategoryBreakdown.length === 0 ? (
            <p className="text-xs font-semibold text-slate-400 text-center py-8">
              No shop expenses recorded in {monthRange.label} for this scope.
            </p>
          ) : (
            <div className="space-y-3">
              {expenseCategoryBreakdown.map((item) => (
                <div key={item.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">
                      {item.category}{' '}
                      <span className="text-[10px] text-slate-400 font-semibold">
                        ({item.count} entr{item.count === 1 ? 'y' : 'ies'})
                      </span>
                    </span>
                    <span className="font-mono font-black text-rose-600">
                      -{formatInr(item.amount)} ({item.percent.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-rose-500 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(3, item.percent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ─── MODAL: ADD SHAREHOLDER ─── */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4 print:hidden">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-black text-slate-900">
                Add New Shareholder
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700 flex items-center space-x-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleAddShareholder(e)} className="space-y-4">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Shareholder Full Name
                </label>
                <input
                  type="text"
                  required
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="e.g., Abdul Rahman"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Profit Scope
                  </label>
                  <select
                    value={addStoreScope}
                    onChange={(e) => setAddStoreScope(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  >
                    <option value="all">All Outlets (Combined)</option>
                    {stores.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Share Percentage (%)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    max={Math.max(0.01, addRemainingPct)}
                    step="0.01"
                    required
                    value={addSharePct}
                    onChange={(e) => setAddSharePct(e.target.value)}
                    placeholder="25"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-mono font-black text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                  <span className="text-[10px] font-bold text-slate-400 mt-1 block">
                    Available in scope: {addRemainingPct}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={addPhone}
                    onChange={(e) => setAddPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={addEmail}
                    onChange={(e) => setAddEmail(e.target.value)}
                    placeholder="partner@example.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Notes / Partnership Terms
                </label>
                <input
                  type="text"
                  value={addNotes}
                  onChange={(e) => setAddNotes(e.target.value)}
                  placeholder="e.g., Managing Partner / Silent Investor"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingHolder}
                  className="rounded-xl bg-primary hover:bg-primary-dark px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isSavingHolder ? 'Saving...' : 'Add Shareholder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: EDIT SHAREHOLDER ─── */}
      {editingHolder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4 print:hidden">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-black text-slate-900">
                Edit Shareholder Details
              </h3>
              <button
                type="button"
                onClick={() => setEditingHolder(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700 flex items-center space-x-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleUpdateShareholder(e)} className="space-y-4">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Shareholder Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Profit Scope
                  </label>
                  <select
                    value={editStoreScope}
                    onChange={(e) => setEditStoreScope(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  >
                    <option value="all">All Outlets (Combined)</option>
                    {stores.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Share Percentage (%)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    max={Math.max(0.01, editRemainingPct)}
                    step="0.01"
                    required
                    value={editSharePct}
                    onChange={(e) => setEditSharePct(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-mono font-black text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                  <span className="text-[10px] font-bold text-slate-400 mt-1 block">
                    Max available: {editRemainingPct}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Phone
                  </label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Notes
                </label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingHolder(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingHolder}
                  className="rounded-xl bg-primary hover:bg-primary-dark px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isUpdatingHolder ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: DELETE SHAREHOLDER CONFIRMATION ─── */}
      {deletingHolder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 print:hidden">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-black text-slate-900">
              Remove Shareholder?
            </h3>
            <p className="text-xs font-medium text-slate-600">
              Remove <strong>{deletingHolder.name}</strong> ({deletingHolder.share_percentage}% share)? Their allocated percentage will become unallocated.
            </p>
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setDeletingHolder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingHolder}
                onClick={() => void handleConfirmDeleteHolder()}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-black uppercase text-white cursor-pointer disabled:opacity-50"
              >
                {isDeletingHolder ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
