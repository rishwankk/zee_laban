'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  api,
  Store,
  Staff,
  StaffAdvance,
  StaffAttendance,
  ShiftLog
} from '@/lib/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import {
  Users,
  Store as StoreIcon,
  MapPin,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Coins,
  Wallet,
  Banknote,
  TrendingUp,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  RefreshCw,
  FileDown,
  UserPlus,
  Plus,
  Edit2,
  Trash2,
  Lock,
  Unlock,
  Phone,
  X,
  AlertCircle,
  ArrowUpRight,
  UserMinus,
  Check
} from 'lucide-react';

type AdminStaffTab = 'directory' | 'attendance' | 'salaf';
type AttendanceStatus = 'present' | 'absent' | 'unmarked';
type StaffRole = Staff['role'];

interface StaffPayrollRow {
  member: Staff;
  storeName: string;
  storeLocation: string;
  monthlySalary: number;
  perDaySalary: number;
  daysPresent: number;
  daysInMonth: number;
  earnedSalary: number;
  totalAdvanceInMonth: number;
  totalAllTimeAdvance: number;
  pendingAdvancesCount: number;
  pendingBalance: number;
  attendedDates: string[];
  absentDates: string[];
}

interface StoreStaffSummary {
  store: Store;
  activeCount: number;
  cashierCount: number;
  helperCount: number;
  deliveryCount: number;
  presentOnDate: number;
  absentOnDate: number;
  unmarkedOnDate: number;
  monthlyCommitment: number;
  earnedInMonth: number;
  advancesInMonth: number;
  netPayableInMonth: number;
  pendingAdvanceTotal: number;
  isSalafLocked: boolean;
}

function getTodayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCurrentMonthStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftMonthStr(monthStr: string, deltaMonths: number): string {
  const parts = monthStr.split('-').map(Number);
  if (parts.length !== 2 || parts.some(Number.isNaN)) return monthStr;
  const d = new Date(parts[0], parts[1] - 1 + deltaMonths, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatDateLabel(dateStr: string): string {
  try {
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return dateStr;
  }
}

function formatMonthLabel(monthStr: string): string {
  try {
    const parts = monthStr.split('-').map(Number);
    if (parts.length !== 2 || parts.some(Number.isNaN)) return monthStr;
    const d = new Date(parts[0], parts[1] - 1, 1);
    return d.toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric'
    });
  } catch {
    return monthStr;
  }
}

function formatRoleLabel(role: StaffRole): string {
  if (role === 'cashier') return 'Cashier';
  if (role === 'delivery') return 'Delivery';
  return 'Helper';
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AdminStaffPage() {
  const { user } = useAuthStore();

  // Reference today string initialized cleanly once
  const [todayStr] = useState<string>(() => getTodayStr());
  const yesterdayStr = useMemo(() => shiftDateStr(todayStr, -1), [todayStr]);

  // Core data states
  const [stores, setStores] = useState<Store[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [advances, setAdvances] = useState<(StaffAdvance & { staff?: Staff })[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<StaffAttendance[]>([]);
  const [shifts, setShifts] = useState<(ShiftLog & { staff?: Staff })[]>([]);
  const [salafLocks, setSalafLocks] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string>('');

  // Store filter & section layout state
  const [selectedStoreId, setSelectedStoreId] = useState<string>('all');
  const [comparisonViewMode, setComparisonViewMode] = useState<'cards' | 'table'>('cards');
  const [activeTab, setActiveTab] = useState<AdminStaffTab>('directory');

  // Date & filter states
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthStr());
  const [selectedAttDate, setSelectedAttDate] = useState<string>(() => getTodayStr());
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');
  const [attStatusFilter, setAttStatusFilter] = useState<'all' | AttendanceStatus>('all');
  const [salafStatusFilter, setSalafStatusFilter] = useState<'all' | 'pending' | 'cleared'>('all');
  const [salafMonthOnly, setSalafMonthOnly] = useState<boolean>(false);

  // Action feedback / busy states
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [attSavingId, setAttSavingId] = useState<string | null>(null);
  const [bulkMarkingStoreId, setBulkMarkingStoreId] = useState<string | null>(null);
  const [togglingLockStoreId, setTogglingLockStoreId] = useState<string | null>(null);

  // Add Staff modal state
  const [showAddStaff, setShowAddStaff] = useState<boolean>(false);
  const [newStaffStoreId, setNewStaffStoreId] = useState<string>('');
  const [newStaffName, setNewStaffName] = useState<string>('');
  const [newStaffPhone, setNewStaffPhone] = useState<string>('');
  const [newStaffRole, setNewStaffRole] = useState<StaffRole>('cashier');
  const [newStaffSalary, setNewStaffSalary] = useState<string>('');
  const [newStaffJoiningDate, setNewStaffJoiningDate] = useState<string>(() => getTodayStr());
  const [isSavingStaff, setIsSavingStaff] = useState<boolean>(false);

  // Staff Detail & Edit modal state
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [detailModalTab, setDetailModalTab] = useState<'salary' | 'attendance' | 'salaf'>('salary');
  const [isEditingStaff, setIsEditingStaff] = useState<boolean>(false);
  const [editStaffName, setEditStaffName] = useState<string>('');
  const [editStaffPhone, setEditStaffPhone] = useState<string>('');
  const [editStaffRole, setEditStaffRole] = useState<StaffRole>('cashier');
  const [editStaffSalary, setEditStaffSalary] = useState<string>('');
  const [isUpdatingStaff, setIsUpdatingStaff] = useState<boolean>(false);
  const [confirmDeactivateStaff, setConfirmDeactivateStaff] = useState<Staff | null>(null);
  const [isDeactivatingStaff, setIsDeactivatingStaff] = useState<boolean>(false);

  // Add Advance (Salaf) modal state
  const [showAddAdvance, setShowAddAdvance] = useState<boolean>(false);
  const [advStoreId, setAdvStoreId] = useState<string>('');
  const [advStaffId, setAdvStaffId] = useState<string>('');
  const [advAmount, setAdvAmount] = useState<string>('');
  const [advDate, setAdvDate] = useState<string>(() => getTodayStr());
  const [advNotes, setAdvNotes] = useState<string>('');
  const [isSavingAdvance, setIsSavingAdvance] = useState<boolean>(false);

  // Edit Advance modal state
  const [editingAdvance, setEditingAdvance] = useState<(StaffAdvance & { staff?: Staff }) | null>(null);
  const [editAdvStaffId, setEditAdvStaffId] = useState<string>('');
  const [editAdvAmount, setEditAdvAmount] = useState<string>('');
  const [editAdvDate, setEditAdvDate] = useState<string>(() => getTodayStr());
  const [editAdvNotes, setEditAdvNotes] = useState<string>('');
  const [isUpdatingAdvance, setIsUpdatingAdvance] = useState<boolean>(false);

  // Delete Advance modal state
  const [deletingAdvance, setDeletingAdvance] = useState<(StaffAdvance & { staff?: Staff }) | null>(null);
  const [isDeletingAdvance, setIsDeletingAdvance] = useState<boolean>(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setActionMessage({ type, text });
    window.setTimeout(() => {
      setActionMessage((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  // Fetch all multi-store staff hub data in parallel
  const fetchSnapshot = useCallback(async () => {
    const storesList = await api.getStores();
    const activeStores = storesList.filter((s) => s.is_active !== false);
    const targetStores = activeStores.length > 0 ? activeStores : storesList;

    const perStoreResults = await Promise.all(
      targetStores.map(async (st) => {
        const [stStaff, stAdvances, stAtt, stShifts, stLocked] = await Promise.all([
          api.getStaffByStore(st.id).catch(() => [] as Staff[]),
          api.getAdvancesByStore(st.id).catch(() => [] as (StaffAdvance & { staff: Staff })[]),
          api.getStaffAttendanceByStore(st.id).catch(() => [] as StaffAttendance[]),
          api.getShiftsByStore(st.id).catch(() => [] as (ShiftLog & { staff: Staff })[]),
          api.getSalafLockState(st.id).catch(() => false)
        ]);
        return {
          storeId: st.id,
          stStaff,
          stAdvances,
          stAtt,
          stShifts,
          stLocked
        };
      })
    );

    const combinedStaff: Staff[] = [];
    const combinedAdvances: (StaffAdvance & { staff?: Staff })[] = [];
    const combinedAtt: StaffAttendance[] = [];
    const combinedShifts: (ShiftLog & { staff?: Staff })[] = [];
    const locksMap: Record<string, boolean> = {};

    perStoreResults.forEach((res) => {
      combinedStaff.push(...res.stStaff);
      combinedAdvances.push(...res.stAdvances);
      combinedAtt.push(...res.stAtt);
      combinedShifts.push(...res.stShifts);
      locksMap[res.storeId] = res.stLocked;
    });

    combinedAdvances.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return {
      stores: targetStores,
      staff: combinedStaff,
      advances: combinedAdvances,
      attendance: combinedAtt,
      shifts: combinedShifts,
      salafLocks: locksMap
    };
  }, []);

  const reloadData = useCallback(
    async (silent = false) => {
      if (!silent) setIsRefreshing(true);
      try {
        const snap = await fetchSnapshot();
        setStores(snap.stores);
        setStaffList(snap.staff);
        setAdvances(snap.advances);
        setAttendanceRecords(snap.attendance);
        setShifts(snap.shifts);
        setSalafLocks(snap.salafLocks);
        setLoadError('');
      } catch (err) {
        console.error('Failed to reload admin staff hub data:', err);
        setLoadError('Unable to refresh store staff records right now.');
      } finally {
        setIsRefreshing(false);
        setLoading(false);
      }
    },
    [fetchSnapshot]
  );

  // Initial mount load
  useEffect(() => {
    let ignore = false;

    const init = async () => {
      try {
        const snap = await fetchSnapshot();
        if (ignore) return;
        setStores(snap.stores);
        setStaffList(snap.staff);
        setAdvances(snap.advances);
        setAttendanceRecords(snap.attendance);
        setShifts(snap.shifts);
        setSalafLocks(snap.salafLocks);
        setLoadError('');
      } catch (err) {
        if (!ignore) {
          console.error('Failed to load initial admin staff data:', err);
          setLoadError('Failed to load multi-store staff records.');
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

  // Real-time sync when attendance or Salaf lock updates anywhere in browser
  useEffect(() => {
    const handleSync = () => {
      void reloadData(true);
    };
    window.addEventListener('zee_staff_attendance_updated', handleSync);
    window.addEventListener('lbn_realtime_salaf_lock', handleSync);
    return () => {
      window.removeEventListener('zee_staff_attendance_updated', handleSync);
      window.removeEventListener('lbn_realtime_salaf_lock', handleSync);
    };
  }, [reloadData]);

  // Fast store lookup map
  const storeMap = useMemo(() => {
    const map = new Map<string, Store>();
    stores.forEach((st) => map.set(st.id, st));
    return map;
  }, [stores]);

  // Fast staff lookup map
  const staffMap = useMemo(() => {
    const map = new Map<string, Staff>();
    staffList.forEach((s) => map.set(s.id, s));
    return map;
  }, [staffList]);

  // Calendar days in selected payroll month
  const daysInSelectedMonth = useMemo(() => {
    const parts = selectedMonth.split('-').map(Number);
    if (parts.length !== 2 || parts.some(Number.isNaN)) return 30;
    return new Date(parts[0], parts[1], 0).getDate();
  }, [selectedMonth]);

  // Helper: attendance status for a staff member on a given date
  const getAttendanceStatusOnDate = useCallback(
    (staffId: string, dateStr: string): AttendanceStatus => {
      const explicit = attendanceRecords.find(
        (a) => a.staff_id === staffId && a.date === dateStr
      );
      if (explicit) return explicit.status;

      const shift = shifts.find(
        (s) => s.staff_id === staffId && s.clock_in && s.clock_in.substring(0, 10) === dateStr
      );
      if (shift) return 'present';

      return 'unmarked';
    },
    [attendanceRecords, shifts]
  );

  // Full payroll statistics across all staff for selectedMonth
  const allPayrollStats: StaffPayrollRow[] = useMemo(() => {
    return staffList.map((member) => {
      const storeObj = storeMap.get(member.store_id);
      const monthlySalary = Number(member.monthly_salary) || 0;
      const perDaySalary = daysInSelectedMonth > 0 ? monthlySalary / daysInSelectedMonth : 0;

      const attendedDatesSet = new Set<string>();
      const absentDatesSet = new Set<string>();

      attendanceRecords.forEach((att) => {
        if (att.staff_id === member.id && att.date.startsWith(selectedMonth)) {
          if (att.status === 'present') {
            attendedDatesSet.add(att.date);
          } else {
            absentDatesSet.add(att.date);
          }
        }
      });

      shifts.forEach((shf) => {
        if (shf.staff_id === member.id && shf.clock_in) {
          const shiftDate = shf.clock_in.substring(0, 10);
          if (shiftDate.startsWith(selectedMonth)) {
            const hasExplicit = attendanceRecords.some(
              (a) => a.staff_id === member.id && a.date === shiftDate
            );
            if (!hasExplicit) {
              attendedDatesSet.add(shiftDate);
            }
          }
        }
      });

      const daysPresent = attendedDatesSet.size;
      const earnedSalary = daysPresent * perDaySalary;

      const memberAdvances = advances.filter((a) => a.staff_id === member.id);
      const monthAdvances = memberAdvances.filter((a) => a.date.startsWith(selectedMonth));

      const totalAdvanceInMonth = monthAdvances.reduce(
        (sum, a) => sum + (Number(a.amount) || 0),
        0
      );
      const totalAllTimeAdvance = memberAdvances.reduce(
        (sum, a) => sum + (Number(a.amount) || 0),
        0
      );
      const pendingAdvancesCount = memberAdvances.filter((a) => a.status === 'pending').length;

      return {
        member,
        storeName: storeObj?.name || 'Unknown Outlet',
        storeLocation: storeObj?.location || 'Branch Outlet',
        monthlySalary,
        perDaySalary,
        daysPresent,
        daysInMonth: daysInSelectedMonth,
        earnedSalary,
        totalAdvanceInMonth,
        totalAllTimeAdvance,
        pendingAdvancesCount,
        pendingBalance: earnedSalary - totalAdvanceInMonth,
        attendedDates: Array.from(attendedDatesSet).sort(),
        absentDates: Array.from(absentDatesSet).sort()
      };
    });
  }, [staffList, storeMap, daysInSelectedMonth, attendanceRecords, selectedMonth, shifts, advances]);

  // Payroll rows scoped by selectedStoreId
  const storeScopedPayrollStats = useMemo(() => {
    if (selectedStoreId === 'all') return allPayrollStats;
    return allPayrollStats.filter((row) => row.member.store_id === selectedStoreId);
  }, [allPayrollStats, selectedStoreId]);

  // Advances scoped by selectedStoreId
  const storeScopedAdvances = useMemo(() => {
    if (selectedStoreId === 'all') return advances;
    return advances.filter((a) => a.store_id === selectedStoreId);
  }, [advances, selectedStoreId]);

  // Per-store comparison summary for Admin All-Outlets overview
  const storeWiseSummary: StoreStaffSummary[] = useMemo(() => {
    return stores.map((st) => {
      const storeStats = allPayrollStats.filter((row) => row.member.store_id === st.id);
      const storeAdvances = advances.filter((a) => a.store_id === st.id);

      let cashierCount = 0;
      let helperCount = 0;
      let deliveryCount = 0;
      let presentOnDate = 0;
      let absentOnDate = 0;
      let unmarkedOnDate = 0;
      let monthlyCommitment = 0;
      let earnedInMonth = 0;
      let advancesInMonth = 0;
      let netPayableInMonth = 0;

      storeStats.forEach((row) => {
        if (row.member.role === 'cashier') cashierCount += 1;
        else if (row.member.role === 'helper') helperCount += 1;
        else deliveryCount += 1;

        const status = getAttendanceStatusOnDate(row.member.id, selectedAttDate);
        if (status === 'present') presentOnDate += 1;
        else if (status === 'absent') absentOnDate += 1;
        else unmarkedOnDate += 1;

        monthlyCommitment += row.monthlySalary;
        earnedInMonth += row.earnedSalary;
        advancesInMonth += row.totalAdvanceInMonth;
        netPayableInMonth += row.pendingBalance;
      });

      const pendingAdvanceTotal = storeAdvances
        .filter((a) => a.status === 'pending')
        .reduce((sum, a) => sum + (Number(a.amount) || 0), 0);

      return {
        store: st,
        activeCount: storeStats.length,
        cashierCount,
        helperCount,
        deliveryCount,
        presentOnDate,
        absentOnDate,
        unmarkedOnDate,
        monthlyCommitment,
        earnedInMonth,
        advancesInMonth,
        netPayableInMonth,
        pendingAdvanceTotal,
        isSalafLocked: Boolean(salafLocks[st.id])
      };
    });
  }, [stores, allPayrollStats, advances, selectedAttDate, getAttendanceStatusOnDate, salafLocks]);

  // Top KPI totals for current scope (all outlets or chosen outlet)
  const scopedKpi = useMemo(() => {
    let activeCount = 0;
    let cashierCount = 0;
    let helperCount = 0;
    let deliveryCount = 0;
    let presentCount = 0;
    let absentCount = 0;
    let unmarkedCount = 0;
    let monthlyCommitment = 0;
    let earnedInMonth = 0;
    let advancesInMonth = 0;
    let netPayable = 0;

    storeScopedPayrollStats.forEach((row) => {
      activeCount += 1;
      if (row.member.role === 'cashier') cashierCount += 1;
      else if (row.member.role === 'helper') helperCount += 1;
      else deliveryCount += 1;

      const att = getAttendanceStatusOnDate(row.member.id, selectedAttDate);
      if (att === 'present') presentCount += 1;
      else if (att === 'absent') absentCount += 1;
      else unmarkedCount += 1;

      monthlyCommitment += row.monthlySalary;
      earnedInMonth += row.earnedSalary;
      advancesInMonth += row.totalAdvanceInMonth;
      netPayable += row.pendingBalance;
    });

    const pendingSalafOutstanding = storeScopedAdvances
      .filter((a) => a.status === 'pending')
      .reduce((sum, a) => sum + (Number(a.amount) || 0), 0);

    return {
      activeCount,
      cashierCount,
      helperCount,
      deliveryCount,
      presentCount,
      absentCount,
      unmarkedCount,
      monthlyCommitment,
      earnedInMonth,
      advancesInMonth,
      netPayable,
      pendingSalafOutstanding
    };
  }, [storeScopedPayrollStats, storeScopedAdvances, selectedAttDate, getAttendanceStatusOnDate]);

  // Filtered Directory rows (Search + Role)
  const filteredDirectoryRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return storeScopedPayrollStats.filter((row) => {
      if (roleFilter !== 'all' && row.member.role !== roleFilter) return false;
      if (!q) return true;
      return (
        row.member.name.toLowerCase().includes(q) ||
        row.member.phone.toLowerCase().includes(q) ||
        row.member.role.toLowerCase().includes(q) ||
        row.storeName.toLowerCase().includes(q)
      );
    });
  }, [storeScopedPayrollStats, searchQuery, roleFilter]);

  // Filtered Attendance rows grouped by store
  const attendanceGroupsByStore = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const visibleStores =
      selectedStoreId === 'all'
        ? stores
        : stores.filter((s) => s.id === selectedStoreId);

    return visibleStores
      .map((st) => {
        const allStoreRows = allPayrollStats.filter((r) => r.member.store_id === st.id);
        let present = 0;
        let absent = 0;
        let unmarked = 0;

        const items = allStoreRows
          .map((row) => {
            const status = getAttendanceStatusOnDate(row.member.id, selectedAttDate);
            if (status === 'present') present += 1;
            else if (status === 'absent') absent += 1;
            else unmarked += 1;
            return { row, status };
          })
          .filter(({ row, status }) => {
            if (roleFilter !== 'all' && row.member.role !== roleFilter) return false;
            if (attStatusFilter !== 'all' && status !== attStatusFilter) return false;
            if (!q) return true;
            return (
              row.member.name.toLowerCase().includes(q) ||
              row.member.phone.toLowerCase().includes(q) ||
              row.storeName.toLowerCase().includes(q)
            );
          });

        return {
          store: st,
          totalStaff: allStoreRows.length,
          present,
          absent,
          unmarked,
          items
        };
      })
      .filter((group) => selectedStoreId !== 'all' || group.totalStaff > 0 || stores.length <= 1);
  }, [
    selectedStoreId,
    stores,
    allPayrollStats,
    getAttendanceStatusOnDate,
    selectedAttDate,
    searchQuery,
    roleFilter,
    attStatusFilter
  ]);

  // Filtered Advances Ledger
  const filteredAdvances = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return storeScopedAdvances.filter((adv) => {
      if (salafMonthOnly && !adv.date.startsWith(selectedMonth)) return false;
      if (salafStatusFilter !== 'all' && adv.status !== salafStatusFilter) return false;
      if (!q) return true;
      const staffName = (adv.staff?.name || staffMap.get(adv.staff_id)?.name || '').toLowerCase();
      const storeName = (storeMap.get(adv.store_id)?.name || '').toLowerCase();
      const notes = (adv.notes || '').toLowerCase();
      return staffName.includes(q) || storeName.includes(q) || notes.includes(q);
    });
  }, [
    storeScopedAdvances,
    salafMonthOnly,
    selectedMonth,
    salafStatusFilter,
    searchQuery,
    staffMap,
    storeMap
  ]);

  const filteredAdvanceSummary = useMemo(() => {
    let total = 0;
    let pending = 0;
    let cleared = 0;
    filteredAdvances.forEach((adv) => {
      const amt = Number(adv.amount) || 0;
      total += amt;
      if (adv.status === 'pending') pending += amt;
      else cleared += amt;
    });
    return { count: filteredAdvances.length, total, pending, cleared };
  }, [filteredAdvances]);

  // Currently inspected staff payroll row for Detail modal
  const selectedStaffPayrollRow = useMemo(() => {
    if (!selectedStaffId) return null;
    return allPayrollStats.find((r) => r.member.id === selectedStaffId) || null;
  }, [selectedStaffId, allPayrollStats]);

  // Handlers
  const activeStoreObj = selectedStoreId === 'all' ? null : storeMap.get(selectedStoreId) || null;

  const openAddStaffModal = () => {
    const defaultStoreId =
      selectedStoreId !== 'all' ? selectedStoreId : stores[0]?.id || '';
    setNewStaffStoreId(defaultStoreId);
    setNewStaffName('');
    setNewStaffPhone('');
    setNewStaffRole('cashier');
    setNewStaffSalary('');
    setNewStaffJoiningDate(getTodayStr());
    setShowAddStaff(true);
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffStoreId || !newStaffName.trim() || !newStaffPhone.trim()) {
      showToast('error', 'Please pick an outlet and enter staff name and mobile.');
      return;
    }

    setIsSavingStaff(true);
    try {
      await api.addStaff(newStaffStoreId, {
        name: newStaffName.trim(),
        phone: newStaffPhone.trim(),
        role: newStaffRole,
        monthly_salary: parseFloat(newStaffSalary) || 0,
        joining_date: newStaffJoiningDate || getTodayStr(),
        created_by: user?.name ? `${user.name} (Admin)` : 'Super Admin'
      });
      setShowAddStaff(false);
      showToast('success', `Added ${newStaffName.trim()} to outlet roster.`);
      await reloadData(true);
    } catch (err) {
      console.error('Failed to add staff:', err);
      showToast('error', 'Could not add staff member. Please try again.');
    } finally {
      setIsSavingStaff(false);
    }
  };

  const openStaffDetails = (row: StaffPayrollRow, tab: 'salary' | 'attendance' | 'salaf' = 'salary') => {
    setSelectedStaffId(row.member.id);
    setDetailModalTab(tab);
    setIsEditingStaff(false);
    setEditStaffName(row.member.name);
    setEditStaffPhone(row.member.phone);
    setEditStaffRole(row.member.role);
    setEditStaffSalary(String(row.monthlySalary || 0));
  };

  const handleUpdateStaffDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaffPayrollRow || !editStaffName.trim() || !editStaffPhone.trim()) return;

    setIsUpdatingStaff(true);
    try {
      await api.updateStaff(selectedStaffPayrollRow.member.id, {
        name: editStaffName.trim(),
        phone: editStaffPhone.trim(),
        role: editStaffRole,
        monthly_salary: parseFloat(editStaffSalary) || 0
      });
      setIsEditingStaff(false);
      showToast('success', `Updated profile & salary for ${editStaffName.trim()}.`);
      await reloadData(true);
    } catch (err) {
      console.error('Failed to update staff member:', err);
      showToast('error', 'Failed to update staff member details.');
    } finally {
      setIsUpdatingStaff(false);
    }
  };

  const handleConfirmDeactivateStaff = async () => {
    if (!confirmDeactivateStaff) return;
    setIsDeactivatingStaff(true);
    try {
      await api.deactivateStaff(confirmDeactivateStaff.id);
      const removedName = confirmDeactivateStaff.name;
      setConfirmDeactivateStaff(null);
      setSelectedStaffId(null);
      showToast('success', `${removedName} has been deactivated.`);
      await reloadData(true);
    } catch (err) {
      console.error('Failed to deactivate staff:', err);
      showToast('error', 'Failed to deactivate staff member.');
    } finally {
      setIsDeactivatingStaff(false);
    }
  };

  const handleToggleAttendance = async (member: Staff, status: 'present' | 'absent') => {
    setAttSavingId(member.id);
    try {
      await api.setStaffAttendance(
        member.store_id,
        member.id,
        selectedAttDate,
        status,
        user?.name ? `${user.name} (Admin)` : 'Super Admin'
      );
      await reloadData(true);
    } catch (err) {
      console.error('Failed to mark attendance:', err);
      showToast('error', 'Failed to save attendance record.');
    } finally {
      setAttSavingId(null);
    }
  };

  const handleMarkStoreAllCome = async (storeId: string) => {
    const storeStaff = staffList.filter((s) => s.store_id === storeId);
    if (storeStaff.length === 0) return;

    setBulkMarkingStoreId(storeId);
    try {
      const records = storeStaff.map((s) => ({
        staffId: s.id,
        status: 'present' as const
      }));
      await api.setBulkStaffAttendance(
        storeId,
        selectedAttDate,
        records,
        user?.name ? `${user.name} (Admin)` : 'Super Admin'
      );
      const sName = storeMap.get(storeId)?.name || 'Store';
      showToast('success', `Marked all ${storeStaff.length} staff as Come for ${sName}.`);
      await reloadData(true);
    } catch (err) {
      console.error('Failed to bulk mark store attendance:', err);
      showToast('error', 'Failed to mark store attendance.');
    } finally {
      setBulkMarkingStoreId(null);
    }
  };

  const handleMarkAllVisibleCome = async () => {
    const targetStores =
      selectedStoreId === 'all'
        ? stores.filter((s) => staffList.some((m) => m.store_id === s.id))
        : stores.filter((s) => s.id === selectedStoreId);

    if (targetStores.length === 0) return;

    setBulkMarkingStoreId('all');
    try {
      await Promise.all(
        targetStores.map((st) => {
          const members = staffList.filter((m) => m.store_id === st.id);
          if (members.length === 0) return Promise.resolve([]);
          return api.setBulkStaffAttendance(
            st.id,
            selectedAttDate,
            members.map((m) => ({ staffId: m.id, status: 'present' as const })),
            user?.name ? `${user.name} (Admin)` : 'Super Admin'
          );
        })
      );
      showToast('success', `Marked all active staff present for ${formatDateLabel(selectedAttDate)}.`);
      await reloadData(true);
    } catch (err) {
      console.error('Failed bulk attendance mark:', err);
      showToast('error', 'Failed to bulk update attendance.');
    } finally {
      setBulkMarkingStoreId(null);
    }
  };

  const handleToggleSalafLock = async (storeId: string) => {
    const nextLocked = !salafLocks[storeId];
    setTogglingLockStoreId(storeId);
    try {
      await api.setSalafLockState(storeId, nextLocked);
      setSalafLocks((prev) => ({ ...prev, [storeId]: nextLocked }));
      const stName = storeMap.get(storeId)?.name || 'Outlet';
      showToast(
        'success',
        nextLocked
          ? `Locked Salaf advances ledger for ${stName} (store staff cannot edit).`
          : `Unlocked Salaf advances ledger for ${stName}.`
      );
    } catch (err) {
      console.error('Failed toggling Salaf lock:', err);
      showToast('error', 'Could not update Salaf lock setting.');
    } finally {
      setTogglingLockStoreId(null);
    }
  };

  const openAddAdvanceModal = (presetStoreId?: string, presetStaffId?: string) => {
    const initialStore =
      presetStoreId ||
      (selectedStoreId !== 'all' ? selectedStoreId : stores[0]?.id || '');
    const storeStaff = staffList.filter((s) => s.store_id === initialStore);
    setAdvStoreId(initialStore);
    setAdvStaffId(presetStaffId || storeStaff[0]?.id || '');
    setAdvAmount('');
    setAdvDate(getTodayStr());
    setAdvNotes('');
    setShowAddAdvance(true);
  };

  const handleAddAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = parseFloat(advAmount);
    if (!advStoreId || !advStaffId || !Number.isFinite(numericAmt) || numericAmt <= 0) {
      showToast('error', 'Select store, staff member, and enter a valid amount.');
      return;
    }

    setIsSavingAdvance(true);
    try {
      await api.addAdvance(
        advStoreId,
        {
          staff_id: advStaffId,
          amount: numericAmt,
          date: advDate || getTodayStr(),
          notes: advNotes.trim() || 'Advance payout (Salaf)'
        },
        true
      );
      setShowAddAdvance(false);
      showToast('success', `Recorded Salaf advance of ₹${numericAmt.toFixed(0)}.`);
      await reloadData(true);
    } catch (err) {
      console.error('Failed to add Salaf advance:', err);
      showToast('error', 'Failed to record advance payout.');
    } finally {
      setIsSavingAdvance(false);
    }
  };

  const handleToggleAdvanceStatus = async (adv: StaffAdvance) => {
    const nextStatus = adv.status === 'pending' ? 'cleared' : 'pending';
    try {
      await api.updateAdvanceStatus(adv.id, nextStatus, true);
      showToast('success', `Marked advance as ${nextStatus}.`);
      await reloadData(true);
    } catch (err) {
      console.error('Failed to toggle advance status:', err);
      showToast('error', 'Failed to update advance status.');
    }
  };

  const openEditAdvanceModal = (adv: StaffAdvance & { staff?: Staff }) => {
    setEditingAdvance(adv);
    setEditAdvStaffId(adv.staff_id);
    setEditAdvAmount(String(adv.amount));
    setEditAdvDate(adv.date || getTodayStr());
    setEditAdvNotes(adv.notes || '');
  };

  const handleUpdateAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdvance) return;
    const numericAmt = parseFloat(editAdvAmount);
    if (!editAdvStaffId || !Number.isFinite(numericAmt) || numericAmt <= 0) {
      showToast('error', 'Enter a valid staff member and amount.');
      return;
    }

    setIsUpdatingAdvance(true);
    try {
      await api.updateAdvance(
        editingAdvance.id,
        {
          staff_id: editAdvStaffId,
          amount: numericAmt,
          date: editAdvDate,
          notes: editAdvNotes.trim() || 'Advance payout (Salaf)'
        },
        true
      );
      setEditingAdvance(null);
      showToast('success', 'Updated Salaf advance entry.');
      await reloadData(true);
    } catch (err) {
      console.error('Failed updating advance:', err);
      showToast('error', 'Failed to update advance entry.');
    } finally {
      setIsUpdatingAdvance(false);
    }
  };

  const handleConfirmDeleteAdvance = async () => {
    if (!deletingAdvance) return;
    setIsDeletingAdvance(true);
    try {
      await api.deleteAdvance(deletingAdvance.id, true);
      setDeletingAdvance(null);
      showToast('success', 'Deleted Salaf advance entry.');
      await reloadData(true);
    } catch (err) {
      console.error('Failed deleting advance:', err);
      showToast('error', 'Failed to delete advance entry.');
    } finally {
      setIsDeletingAdvance(false);
    }
  };

  const handleExportCsv = () => {
    let filename = '';
    const rows: string[][] = [];

    if (activeTab === 'directory') {
      filename = `staff-payroll-${selectedMonth}-${selectedStoreId}.csv`;
      rows.push([
        'Store',
        'Staff Name',
        'Phone',
        'Role',
        'Joining Date',
        'Monthly Salary (INR)',
        'Per Day (INR)',
        'Days Come',
        'Days In Month',
        'Earned Salary (INR)',
        'Month Salaf Advances (INR)',
        'Net Payable (INR)'
      ]);
      filteredDirectoryRows.forEach((r) => {
        rows.push([
          r.storeName,
          r.member.name,
          r.member.phone,
          formatRoleLabel(r.member.role),
          r.member.joining_date || '',
          r.monthlySalary.toFixed(2),
          r.perDaySalary.toFixed(2),
          String(r.daysPresent),
          String(r.daysInMonth),
          r.earnedSalary.toFixed(2),
          r.totalAdvanceInMonth.toFixed(2),
          r.pendingBalance.toFixed(2)
        ]);
      });
    } else if (activeTab === 'attendance') {
      filename = `staff-attendance-${selectedAttDate}-${selectedStoreId}.csv`;
      rows.push(['Date', 'Store', 'Staff Name', 'Phone', 'Role', 'Status']);
      attendanceGroupsByStore.forEach((group) => {
        group.items.forEach(({ row, status }) => {
          rows.push([
            selectedAttDate,
            row.storeName,
            row.member.name,
            row.member.phone,
            formatRoleLabel(row.member.role),
            status === 'present' ? 'Come (Present)' : status === 'absent' ? 'Not Come (Absent)' : 'Unmarked'
          ]);
        });
      });
    } else {
      filename = `staff-salaf-advances-${selectedStoreId}.csv`;
      rows.push(['Date', 'Store', 'Staff Name', 'Role', 'Amount (INR)', 'Status', 'Notes']);
      filteredAdvances.forEach((adv) => {
        const sMember = adv.staff || staffMap.get(adv.staff_id);
        rows.push([
          adv.date,
          storeMap.get(adv.store_id)?.name || adv.store_id,
          sMember?.name || 'Unknown Staff',
          sMember ? formatRoleLabel(sMember.role) : '',
          (Number(adv.amount) || 0).toFixed(2),
          adv.status,
          adv.notes || ''
        ]);
      });
    }

    const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-sm font-bold text-text-muted animate-pulse">
          Loading store-wise staff, attendance & Salaf records...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-14 animate-fade-in max-w-7xl mx-auto">
      {/* ─── FLOATING TOAST FEEDBACK ─── */}
      {actionMessage && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center space-x-2.5 rounded-2xl px-4 py-3 text-xs font-bold shadow-xl border ${
            actionMessage.type === 'success'
              ? 'bg-emerald-900 text-white border-emerald-700'
              : 'bg-rose-900 text-white border-rose-700'
          }`}
        >
          {actionMessage.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-300 shrink-0" />
          )}
          <span>{actionMessage.text}</span>
        </div>
      )}

      {/* ─── TOP HEADER ─── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start space-x-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Users className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-black text-text-primary tracking-tight">
                Store-Wise Staff &amp; Payroll Hub
              </h1>
              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-primary/10 text-primary uppercase tracking-wider">
                Super Admin Access
              </span>
            </div>
            <p className="text-xs sm:text-sm font-medium text-text-muted mt-0.5">
              Access employee rosters, daily attendance (Come / Not Come), payroll accrual, and Salaf advances across every shop outlet.
            </p>
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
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

          {activeTab === 'directory' && (
            <button
              type="button"
              onClick={openAddStaffModal}
              disabled={stores.length === 0}
              className="flex items-center space-x-2 rounded-xl bg-primary hover:bg-primary-dark px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-primary/20 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4 stroke-[2.5]" />
              <span>Add Staff</span>
            </button>
          )}

          {activeTab === 'attendance' && (
            <button
              type="button"
              onClick={() => void handleMarkAllVisibleCome()}
              disabled={bulkMarkingStoreId !== null || scopedKpi.activeCount === 0}
              className="flex items-center space-x-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-emerald-600/20 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4 stroke-[2.5]" />
              <span>
                {bulkMarkingStoreId === 'all'
                  ? 'Marking...'
                  : activeStoreObj
                  ? `Mark All ${activeStoreObj.name} Come`
                  : 'Mark All Shops Come'}
              </span>
            </button>
          )}

          {activeTab === 'salaf' && (
            <button
              type="button"
              onClick={() => openAddAdvanceModal()}
              disabled={stores.length === 0 || staffList.length === 0}
              className="flex items-center space-x-2 rounded-xl bg-primary hover:bg-primary-dark px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-primary/20 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Add Advance (Salaf)</span>
            </button>
          )}
        </div>
      </div>

      {loadError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 flex items-center space-x-3 text-xs font-bold text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* ─── SHOPWISE VIEW SELECTOR ─── */}
      <div className="rounded-3xl bg-white border border-slate-100 p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <StoreIcon className="h-4 w-4 text-primary" />
            <span className="text-xs font-black uppercase tracking-wider text-text-primary">
              Shopwise Staff Access Selector
            </span>
          </div>
          <span className="text-[11px] font-bold text-text-muted truncate">
            {selectedStoreId === 'all'
              ? `Consolidated Admin View (${stores.length} Outlets • ${staffList.length} Active Staff)`
              : `Filtered to: ${activeStoreObj?.name || 'Selected Outlet'}`}
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none w-full">
          <button
            type="button"
            onClick={() => setSelectedStoreId('all')}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shrink-0 ${
              selectedStoreId === 'all'
                ? 'bg-primary text-white shadow-md shadow-primary/25 border border-primary'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
            }`}
          >
            <StoreIcon className="h-4 w-4" />
            <span>All Outlets (Combined)</span>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                selectedStoreId === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {staffList.length}
            </span>
          </button>

          {stores.map((st) => {
            const isSelected = selectedStoreId === st.id;
            const stStaffCount = staffList.filter((m) => m.store_id === st.id).length;
            const isLocked = Boolean(salafLocks[st.id]);

            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStoreId(st.id)}
                className={`flex items-center space-x-2 px-4 py-2.5 rounded-2xl text-xs font-black tracking-wide transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-primary text-white shadow-md shadow-primary/25 border border-primary'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
                }`}
              >
                <MapPin className={`h-3.5 w-3.5 ${isSelected ? 'text-primary-light' : 'text-slate-400'}`} />
                <span>{st.name}</span>
                {isLocked && (
                  <Lock
                    className={`h-3 w-3 ${isSelected ? 'text-amber-200' : 'text-amber-500'}`}
                    aria-label="Salaf Locked"
                  />
                )}
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {stStaffCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── SELECTED STORE CONTROL BANNER (WHEN SINGLE OUTLET SELECTED) ─── */}
      {activeStoreObj && (
        <div className="rounded-3xl bg-gradient-to-r from-slate-900 to-slate-800 text-white p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center space-x-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-primary-light">
              <StoreIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base sm:text-lg font-black truncate">
                  {activeStoreObj.name}
                </h2>
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                  {activeStoreObj.location || 'Outlet'}
                </span>
              </div>
              <p className="text-xs text-slate-300 font-medium mt-0.5">
                {scopedKpi.activeCount} Active Staff • Salaf Ledger is currently{' '}
                <strong className={salafLocks[activeStoreObj.id] ? 'text-amber-300' : 'text-emerald-300'}>
                  {salafLocks[activeStoreObj.id] ? 'Locked for Store Cashiers' : 'Unlocked'}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleSalafLock(activeStoreObj.id)}
              disabled={togglingLockStoreId === activeStoreObj.id}
              className={`flex items-center space-x-1.5 rounded-xl px-3.5 py-2 text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                salafLocks[activeStoreObj.id]
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
              }`}
            >
              {salafLocks[activeStoreObj.id] ? (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  <span>Unlock Store Salaf</span>
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  <span>Lock Store Salaf</span>
                </>
              )}
            </button>

            <Link
              href={`/store/${activeStoreObj.id}/staff`}
              className="flex items-center space-x-1.5 rounded-xl bg-primary hover:bg-primary-light hover:text-slate-950 px-3.5 py-2 text-xs font-black uppercase tracking-wider text-white transition-all"
            >
              <span>Open Store Hub</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>

            <button
              type="button"
              onClick={() => setSelectedStoreId('all')}
              className="rounded-xl bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-bold text-slate-200 transition-all cursor-pointer"
            >
              All Outlets
            </button>
          </div>
        </div>
      )}

      {/* ─── KPI SUMMARY CARDS ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* Card 1: Active Staff & Commitment */}
        <div className="rounded-3xl bg-white border border-slate-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Active Staff Roster
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-black text-slate-900 mt-2 font-mono">
            {scopedKpi.activeCount}
          </h3>
          <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] font-bold text-slate-500">
            <span className="px-2 py-0.5 rounded-md bg-slate-100">
              Cashiers: {scopedKpi.cashierCount}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-100">
              Helpers: {scopedKpi.helperCount}
            </span>
            {scopedKpi.deliveryCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-slate-100">
                Delivery: {scopedKpi.deliveryCount}
              </span>
            )}
          </div>
        </div>

        {/* Card 2: Attendance Snapshot on selectedAttDate */}
        <div className="rounded-3xl bg-white border border-emerald-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
              Attendance ({selectedAttDate === todayStr ? 'Today' : selectedAttDate})
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <h3 className="font-display text-2xl sm:text-3xl font-black text-emerald-700 font-mono">
              {scopedKpi.presentCount}
            </h3>
            <span className="text-xs font-bold text-slate-400">
              / {scopedKpi.activeCount} Come
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{
                  width: `${
                    scopedKpi.activeCount > 0
                      ? (scopedKpi.presentCount / scopedKpi.activeCount) * 100
                      : 0
                  }%`
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
              <span className="text-rose-600">Not Come: {scopedKpi.absentCount}</span>
              <span className="text-amber-600">Unmarked: {scopedKpi.unmarkedCount}</span>
            </div>
          </div>
        </div>

        {/* Card 3: Monthly Accrued Payroll */}
        <div className="rounded-3xl bg-white border border-blue-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-blue-700">
              Earned Payroll ({selectedMonth})
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-black text-slate-900 mt-2 font-mono tracking-tight">
            ₹{scopedKpi.earnedInMonth.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </h3>
          <p className="mt-3 text-[11px] font-bold text-slate-500">
            Base Monthly Pool: ₹{scopedKpi.monthlyCommitment.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
        </div>

        {/* Card 4: Salaf Advances & Net Payable */}
        <div className="rounded-3xl bg-white border border-amber-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-700">
              Net Salary Payable
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <h3
            className={`font-display text-2xl sm:text-3xl font-black mt-2 font-mono tracking-tight ${
              scopedKpi.netPayable >= 0 ? 'text-slate-900' : 'text-rose-600'
            }`}
          >
            ₹{scopedKpi.netPayable.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </h3>
          <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-bold text-slate-500">
            <span className="text-rose-600">
              Month Salaf: ₹{scopedKpi.advancesInMonth.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </span>
            <span>•</span>
            <span className="text-amber-700">
              Pending: ₹{scopedKpi.pendingSalafOutstanding.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </span>
          </div>
        </div>
      </div>

      {/* ─── OUTLET-WISE STAFF, ATTENDANCE & ADVANCE OVERVIEW (ALL OUTLETS MODE) ─── */}
      {selectedStoreId === 'all' && stores.length > 0 && (
        <div className="rounded-3xl bg-white border border-slate-100 p-5 sm:p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center space-x-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary shrink-0">
                <StoreIcon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-black text-slate-900 tracking-tight">
                  Outlet-Wise Staff, Attendance &amp; Salaf Comparison
                </h2>
                <p className="text-xs font-semibold text-slate-500 mt-0.5">
                  Compare headcount, daily Come/Not Come status ({selectedAttDate}), earned payroll ({selectedMonth}), and Salaf advances across every shop.
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2 self-start sm:self-auto">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setComparisonViewMode('cards')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    comparisonViewMode === 'cards'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Cards View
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
                  Table View
                </button>
              </div>
            </div>
          </div>

          {comparisonViewMode === 'cards' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {storeWiseSummary.map((item) => {
                const attendancePct =
                  item.activeCount > 0
                    ? Math.round((item.presentOnDate / item.activeCount) * 100)
                    : 0;

                return (
                  <div
                    key={item.store.id}
                    className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm hover:shadow-lg hover:border-primary/40 transition-all flex flex-col justify-between space-y-4 relative overflow-hidden"
                  >
                    <div
                      className={`absolute top-0 inset-x-0 h-1.5 ${
                        item.isSalafLocked ? 'bg-amber-500' : 'bg-primary'
                      }`}
                    />

                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2 pt-1">
                      <div className="flex items-start space-x-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                          <StoreIcon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display font-black text-base text-slate-900 truncate">
                            {item.store.name}
                          </h3>
                          <p className="text-xs font-semibold text-slate-500 flex items-center space-x-1 mt-0.5">
                            <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="truncate">{item.store.location || 'Branch Outlet'}</span>
                          </p>
                        </div>
                      </div>

                      <span className="shrink-0 rounded-xl bg-primary/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-primary">
                        {item.activeCount} Staff
                      </span>
                    </div>

                    {/* 2-Box Stat Row: Daily Attendance & Monthly Earned */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-emerald-50/60 border border-emerald-100 p-3 space-y-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
                          Come ({attendancePct}%)
                        </span>
                        <p className="font-mono text-base font-black text-emerald-700">
                          {item.presentOnDate} / {item.activeCount}
                        </p>
                        <p className="text-[10px] font-bold text-slate-500">
                          {item.absentOnDate} Out • {item.unmarkedOnDate} Unmarked
                        </p>
                      </div>

                      <div className="rounded-2xl bg-amber-50/60 border border-amber-100 p-3 space-y-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 block">
                          Month Salaf
                        </span>
                        <p className="font-mono text-base font-black text-amber-700">
                          ₹{item.advancesInMonth.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </p>
                        <p className="text-[10px] font-bold text-slate-500">
                          Pending: ₹{item.pendingAdvanceTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </p>
                      </div>
                    </div>

                    {/* Earned vs Payable Bar */}
                    <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-500">Earned ({selectedMonth})</span>
                        <span className="font-mono font-black text-slate-800">
                          ₹{item.earnedInMonth.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-500">Net Payable</span>
                        <span
                          className={`font-mono font-black ${
                            item.netPayableInMonth >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          ₹{item.netPayableInMonth.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                    </div>

                    {/* Clean Card Footer Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => void handleToggleSalafLock(item.store.id)}
                        disabled={togglingLockStoreId === item.store.id}
                        className={`flex items-center space-x-1 px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                          item.isSalafLocked
                            ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                        title="Toggle Salaf ledger lock for this outlet"
                      >
                        {item.isSalafLocked ? (
                          <>
                            <Lock className="h-3 w-3" />
                            <span>Salaf Locked</span>
                          </>
                        ) : (
                          <>
                            <Unlock className="h-3 w-3" />
                            <span>Salaf Open</span>
                          </>
                        )}
                      </button>

                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedStoreId(item.store.id)}
                          className="rounded-xl bg-primary/10 hover:bg-primary hover:text-white px-3 py-1.5 text-[11px] font-black text-primary transition-all cursor-pointer"
                        >
                          Manage Staff
                        </button>
                        <Link
                          href={`/store/${item.store.id}/staff`}
                          className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition-all inline-flex items-center space-x-1"
                          title={`Open ${item.store.name} Store Hub`}
                        >
                          <span>Hub</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-3">Outlet</th>
                    <th className="py-3 px-3 text-center">Staff</th>
                    <th className="py-3 px-3 text-center">Attendance ({selectedAttDate})</th>
                    <th className="py-3 px-3 text-right">Monthly Base</th>
                    <th className="py-3 px-3 text-right">Earned ({selectedMonth})</th>
                    <th className="py-3 px-3 text-right">Month Salaf</th>
                    <th className="py-3 px-3 text-right">Net Payable</th>
                    <th className="py-3 px-3 text-center">Salaf Lock</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {storeWiseSummary.map((item) => (
                    <tr key={item.store.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-3 font-bold text-slate-900">
                        <div>{item.store.name}</div>
                        <div className="text-[10px] font-semibold text-slate-400">
                          {item.store.location || 'Outlet'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-800">
                        {item.activeCount}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-[11px]">
                        <span className="font-black text-emerald-700">{item.presentOnDate} Come</span>
                        <span className="text-slate-300 mx-1">/</span>
                        <span className="font-bold text-rose-600">{item.absentOnDate} Out</span>
                        {item.unmarkedOnDate > 0 && (
                          <span className="text-slate-400 ml-1">({item.unmarkedOnDate} Unm.)</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-600">
                        ₹{item.monthlyCommitment.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-black text-blue-700">
                        ₹{item.earnedInMonth.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-amber-700">
                        ₹{item.advancesInMonth.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-black ${
                          item.netPayableInMonth >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        ₹{item.netPayableInMonth.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => void handleToggleSalafLock(item.store.id)}
                          className={`inline-flex items-center space-x-1 rounded-lg px-2 py-1 text-[10px] font-black uppercase cursor-pointer ${
                            item.isSalafLocked
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {item.isSalafLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                          <span>{item.isSalafLocked ? 'Locked' : 'Open'}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedStoreId(item.store.id)}
                          className="rounded-lg bg-primary/10 hover:bg-primary hover:text-white px-2.5 py-1 text-[11px] font-black text-primary transition-all cursor-pointer"
                        >
                          Filter
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── NAVIGATION TABS + CONTEXTUAL DATE / MONTH SELECTOR ─── */}
      <div className="rounded-3xl bg-white border border-slate-100 p-2.5 sm:p-3.5 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Main Tab Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={`flex items-center justify-center space-x-2 px-4 sm:px-5 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shrink-0 ${
              activeTab === 'directory'
                ? 'bg-primary text-white shadow-md shadow-primary/20'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Directory &amp; Payroll</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('attendance')}
            className={`flex items-center justify-center space-x-2 px-4 sm:px-5 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shrink-0 ${
              activeTab === 'attendance'
                ? 'bg-primary text-white shadow-md shadow-primary/20'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Calendar className="h-4 w-4" />
            <span>Daily Attendance</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('salaf')}
            className={`flex items-center justify-center space-x-2 px-4 sm:px-5 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shrink-0 ${
              activeTab === 'salaf'
                ? 'bg-primary text-white shadow-md shadow-primary/20'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Coins className="h-4 w-4" />
            <span>Advances (Salaf)</span>
          </button>
        </div>

        {/* Contextual Date or Month Picker */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
          {activeTab === 'attendance' ? (
            <>
              <div className="flex items-center space-x-1">
                <button
                  type="button"
                  onClick={() => setSelectedAttDate(todayStr)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider cursor-pointer transition-all ${
                    selectedAttDate === todayStr
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedAttDate(yesterdayStr)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider cursor-pointer transition-all ${
                    selectedAttDate === yesterdayStr
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Yesterday
                </button>
              </div>

              <div className="flex items-center space-x-1 bg-slate-50 border border-slate-200/80 rounded-2xl px-2 py-1">
                <button
                  type="button"
                  onClick={() => setSelectedAttDate((d) => shiftDateStr(d, -1))}
                  className="p-1.5 rounded-xl hover:bg-white text-slate-600 cursor-pointer"
                  title="Previous Date"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <input
                  type="date"
                  value={selectedAttDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedAttDate(e.target.value);
                  }}
                  className="bg-transparent font-mono text-xs font-black text-slate-800 outline-none cursor-pointer px-1"
                />
                <button
                  type="button"
                  onClick={() => setSelectedAttDate((d) => shiftDateStr(d, 1))}
                  className="p-1.5 rounded-xl hover:bg-white text-slate-600 cursor-pointer"
                  title="Next Date"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
              {activeTab === 'salaf' && (
                <button
                  type="button"
                  onClick={() => setSalafMonthOnly((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider cursor-pointer transition-all ${
                    salafMonthOnly
                      ? 'bg-primary text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {salafMonthOnly ? `Filtered: ${formatMonthLabel(selectedMonth)}` : 'Showing All Months'}
                </button>
              )}

              <div className="flex items-center space-x-1 bg-slate-50 border border-slate-200/80 rounded-2xl px-3 py-1.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mr-1">
                  Month:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => shiftMonthStr(m, -1))}
                  className="p-1 rounded-lg hover:bg-white text-slate-500 hover:text-slate-900 cursor-pointer"
                  title="Previous Month"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    if (e.target.value) setSelectedMonth(e.target.value);
                  }}
                  className="bg-transparent font-mono text-xs font-black text-slate-800 outline-none cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => shiftMonthStr(m, 1))}
                  className="p-1 rounded-lg hover:bg-white text-slate-500 hover:text-slate-900 cursor-pointer"
                  title="Next Month"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ─── SHARED SEARCH & FILTER BAR ─── */}
      <div className="rounded-2xl bg-white border border-slate-100 p-3 sm:p-4 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeTab === 'salaf'
                ? 'Search advances by staff name, outlet, or notes...'
                : 'Search staff by name, mobile number, outlet, or role...'
            }
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white transition-all"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab !== 'salaf' && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | StaffRole)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-primary cursor-pointer"
            >
              <option value="all">All Roles</option>
              <option value="cashier">Cashiers</option>
              <option value="helper">Helpers</option>
              <option value="delivery">Delivery</option>
            </select>
          )}

          {activeTab === 'attendance' && (
            <select
              value={attStatusFilter}
              onChange={(e) => setAttStatusFilter(e.target.value as 'all' | AttendanceStatus)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-primary cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="present">Come (Present)</option>
              <option value="absent">Not Come (Absent)</option>
              <option value="unmarked">Unmarked</option>
            </select>
          )}

          {activeTab === 'salaf' && (
            <select
              value={salafStatusFilter}
              onChange={(e) => setSalafStatusFilter(e.target.value as 'all' | 'pending' | 'cleared')}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-primary cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending Deductions</option>
              <option value="cleared">Cleared Advances</option>
            </select>
          )}

          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-2 text-xs font-bold text-slate-600 cursor-pointer"
            >
              Clear Search
            </button>
          )}
        </div>
      </div>

      {/* ─── TAB 1: DIRECTORY & PAYROLL ─── */}
      {activeTab === 'directory' && (
        <div className="space-y-4">
          {filteredDirectoryRows.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-100 p-10 text-center space-y-3 shadow-sm">
              <Users className="h-10 w-10 text-slate-300 mx-auto" />
              <h3 className="font-display text-base font-black text-slate-700">
                No Staff Found
              </h3>
              <p className="text-xs font-medium text-slate-400 max-w-md mx-auto">
                No active staff match the selected outlet or search filters.
              </p>
              {stores.length > 0 && (
                <button
                  type="button"
                  onClick={openAddStaffModal}
                  className="inline-flex items-center space-x-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-white cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Add Staff Member</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Responsive Cards */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {filteredDirectoryRows.map((row) => (
                  <div
                    key={row.member.id}
                    className="rounded-3xl bg-white border border-slate-100 p-4 shadow-sm space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-display font-black text-base text-slate-900 truncate">
                          {row.member.name}
                        </h4>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs font-semibold text-slate-500">
                          <span className="inline-flex items-center space-x-1">
                            <MapPin className="h-3 w-3 text-primary" />
                            <span>{row.storeName}</span>
                          </span>
                          <span className="inline-flex items-center space-x-1">
                            <Phone className="h-3 w-3 text-slate-400" />
                            <span>{row.member.phone}</span>
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-xl bg-sky-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-primary">
                        {formatRoleLabel(row.member.role)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-2xl bg-slate-50 p-2.5">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Base Monthly
                        </span>
                        <span className="font-mono font-black text-slate-800">
                          ₹{row.monthlySalary.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="rounded-2xl bg-emerald-50/70 p-2.5">
                        <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                          Days Come
                        </span>
                        <span className="font-mono font-black text-emerald-700">
                          {row.daysPresent} / {row.daysInMonth}
                        </span>
                      </div>
                      <div className="rounded-2xl bg-blue-50/70 p-2.5">
                        <span className="text-[10px] font-bold uppercase text-blue-700 block">
                          Earned Salary
                        </span>
                        <span className="font-mono font-black text-blue-700">
                          ₹{row.earnedSalary.toFixed(0)}
                        </span>
                      </div>
                      <div className="rounded-2xl bg-amber-50/70 p-2.5">
                        <span className="text-[10px] font-bold uppercase text-amber-700 block">
                          Month Salaf
                        </span>
                        <span className="font-mono font-black text-amber-700">
                          ₹{row.totalAdvanceInMonth.toFixed(0)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <div>
                        <span className="text-[10px] font-black uppercase text-slate-400 block">
                          Net Payable
                        </span>
                        <span
                          className={`font-mono text-base font-black ${
                            row.pendingBalance >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          ₹{row.pendingBalance.toFixed(0)}
                        </span>
                      </div>

                      <div className="flex items-center space-x-2">
                        <button
                          type="button"
                          onClick={() => openAddAdvanceModal(row.member.store_id, row.member.id)}
                          className="rounded-xl bg-amber-50 hover:bg-amber-100 px-3 py-2 text-[11px] font-black text-amber-800 cursor-pointer"
                        >
                          + Salaf
                        </button>
                        <button
                          type="button"
                          onClick={() => openStaffDetails(row, 'salary')}
                          className="rounded-xl bg-primary hover:bg-primary-dark px-3.5 py-2 text-[11px] font-black text-white cursor-pointer"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block rounded-3xl bg-white border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] font-black uppercase tracking-wider text-slate-500">
                        <th className="py-3.5 px-4">Staff Member</th>
                        <th className="py-3.5 px-4">Outlet</th>
                        <th className="py-3.5 px-4 text-right">Base Salary</th>
                        <th className="py-3.5 px-4 text-center">Days Come</th>
                        <th className="py-3.5 px-4 text-right">Earned ({selectedMonth})</th>
                        <th className="py-3.5 px-4 text-right">Salaf Taken</th>
                        <th className="py-3.5 px-4 text-right">Net Payable</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredDirectoryRows.map((row) => (
                        <tr key={row.member.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center space-x-3">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 font-display font-black text-xs text-primary">
                                {row.member.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <div className="font-bold text-slate-900">{row.member.name}</div>
                                <div className="flex items-center space-x-2 text-[11px] text-slate-400 font-semibold mt-0.5">
                                  <span>{row.member.phone}</span>
                                  <span>•</span>
                                  <span className="uppercase text-primary font-black text-[10px]">
                                    {formatRoleLabel(row.member.role)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="inline-flex items-center space-x-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                              <MapPin className="h-3 w-3 text-slate-400" />
                              <span>{row.storeName}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono">
                            <div className="font-bold text-slate-800">
                              ₹{row.monthlySalary.toLocaleString('en-IN')}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              ₹{row.perDaySalary.toFixed(0)}/day
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="inline-flex items-center rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-xs font-black text-emerald-700">
                              {row.daysPresent} / {row.daysInMonth}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-blue-700">
                            ₹{row.earnedSalary.toFixed(0)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-amber-700">
                            ₹{row.totalAdvanceInMonth.toFixed(0)}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-right font-mono font-black text-sm ${
                              row.pendingBalance >= 0 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            ₹{row.pendingBalance.toFixed(0)}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center space-x-1.5">
                              <button
                                type="button"
                                onClick={() => openAddAdvanceModal(row.member.store_id, row.member.id)}
                                className="rounded-lg bg-amber-50 hover:bg-amber-100 px-2.5 py-1.5 text-[11px] font-black text-amber-800 transition-all cursor-pointer"
                                title="Record Advance (Salaf)"
                              >
                                + Salaf
                              </button>
                              <button
                                type="button"
                                onClick={() => openStaffDetails(row, 'salary')}
                                className="rounded-lg bg-primary/10 hover:bg-primary hover:text-white px-3 py-1.5 text-[11px] font-black text-primary transition-all cursor-pointer"
                              >
                                View / Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── TAB 2: STORE-WISE DAILY ATTENDANCE ─── */}
      {activeTab === 'attendance' && (
        <div className="space-y-5">
          {attendanceGroupsByStore.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-100 p-10 text-center space-y-2 shadow-sm">
              <Calendar className="h-10 w-10 text-slate-300 mx-auto" />
              <h3 className="font-display text-base font-black text-slate-700">
                No Active Staff in Selected Outlets
              </h3>
              <p className="text-xs text-slate-400 font-medium">
                Add staff members to an outlet to track their daily Come / Not Come attendance.
              </p>
            </div>
          ) : (
            attendanceGroupsByStore.map((group) => (
              <div
                key={group.store.id}
                className="rounded-3xl bg-white border border-slate-100 p-4 sm:p-6 shadow-sm space-y-4"
              >
                {/* Store Attendance Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="flex items-center space-x-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary shrink-0">
                      <StoreIcon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-display text-base font-black text-slate-900">
                        {group.store.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold mt-0.5">
                        <span className="text-slate-500">{formatDateLabel(selectedAttDate)}</span>
                        <span className="text-slate-300">•</span>
                        <span className="text-emerald-700">{group.present} Come</span>
                        <span className="text-rose-600">{group.absent} Not Come</span>
                        <span className="text-amber-600">{group.unmarked} Unmarked</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleMarkStoreAllCome(group.store.id)}
                    disabled={bulkMarkingStoreId === group.store.id || group.totalStaff === 0}
                    className="self-start sm:self-auto flex items-center space-x-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 px-3.5 py-2 text-xs font-black uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    <span>
                      {bulkMarkingStoreId === group.store.id ? 'Marking...' : 'Mark Store All Come'}
                    </span>
                  </button>
                </div>

                {group.items.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-400 py-4 text-center">
                    No staff in {group.store.name} match the current role/status search filter.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {group.items.map(({ row, status }) => {
                      const isSaving = attSavingId === row.member.id;
                      return (
                        <div
                          key={row.member.id}
                          className={`rounded-2xl border p-4 transition-all flex flex-col justify-between space-y-3 ${
                            status === 'present'
                              ? 'border-emerald-200 bg-emerald-50/40'
                              : status === 'absent'
                              ? 'border-rose-200 bg-rose-50/40'
                              : 'border-slate-200 bg-slate-50/50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => openStaffDetails(row, 'attendance')}
                                className="font-display font-black text-sm text-slate-900 hover:text-primary truncate block text-left cursor-pointer"
                              >
                                {row.member.name}
                              </button>
                              <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                                {formatRoleLabel(row.member.role)} • {row.member.phone}
                              </p>
                            </div>

                            <span
                              className={`shrink-0 inline-flex items-center space-x-1 rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${
                                status === 'present'
                                  ? 'bg-emerald-600 text-white'
                                  : status === 'absent'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {status === 'present' && <CheckCircle2 className="h-3 w-3" />}
                              {status === 'absent' && <XCircle className="h-3 w-3" />}
                              {status === 'unmarked' && <Clock className="h-3 w-3" />}
                              <span>
                                {status === 'present'
                                  ? 'Come'
                                  : status === 'absent'
                                  ? 'Not Come'
                                  : 'Unmarked'}
                              </span>
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => void handleToggleAttendance(row.member, 'present')}
                              className={`flex items-center justify-center space-x-1.5 rounded-xl py-2 text-xs font-black transition-all cursor-pointer disabled:opacity-60 ${
                                status === 'present'
                                  ? 'bg-emerald-600 text-white shadow-sm'
                                  : 'bg-white border border-slate-200 text-slate-700 hover:border-emerald-400 hover:text-emerald-700'
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Come</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => void handleToggleAttendance(row.member, 'absent')}
                              className={`flex items-center justify-center space-x-1.5 rounded-xl py-2 text-xs font-black transition-all cursor-pointer disabled:opacity-60 ${
                                status === 'absent'
                                  ? 'bg-rose-600 text-white shadow-sm'
                                  : 'bg-white border border-slate-200 text-slate-700 hover:border-rose-400 hover:text-rose-700'
                              }`}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Not Come</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ─── TAB 3: ADVANCES (SALAF) LEDGER ─── */}
      {activeTab === 'salaf' && (
        <div className="space-y-4">
          {/* Salaf Summary & Store Lock Strip */}
          <div className="rounded-3xl bg-white border border-slate-100 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                  Filtered Entries
                </span>
                <span className="font-mono text-base font-black text-slate-900">
                  {filteredAdvanceSummary.count}
                </span>
              </div>
              <div className="h-7 w-px bg-slate-200 hidden sm:block" />
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                  Total Disbursed
                </span>
                <span className="font-mono text-base font-black text-slate-900">
                  ₹{filteredAdvanceSummary.total.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="h-7 w-px bg-slate-200 hidden sm:block" />
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 block">
                  Pending Recovery
                </span>
                <span className="font-mono text-base font-black text-amber-700">
                  ₹{filteredAdvanceSummary.pending.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="h-7 w-px bg-slate-200 hidden sm:block" />
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 block">
                  Cleared
                </span>
                <span className="font-mono text-base font-black text-emerald-700">
                  ₹{filteredAdvanceSummary.cleared.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Quick Salaf Lock Toggles per Store */}
            <div className="flex flex-wrap items-center gap-2">
              {(activeStoreObj ? [activeStoreObj] : stores).map((st) => {
                const locked = Boolean(salafLocks[st.id]);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => void handleToggleSalafLock(st.id)}
                    disabled={togglingLockStoreId === st.id}
                    className={`flex items-center space-x-1.5 rounded-xl px-3 py-1.5 text-[11px] font-black transition-all cursor-pointer border ${
                      locked
                        ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                    title={`Click to ${locked ? 'unlock' : 'lock'} Salaf edits for ${st.name} store cashiers`}
                  >
                    {locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                    <span>{st.name}: {locked ? 'Locked' : 'Open'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredAdvances.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-100 p-10 text-center space-y-3 shadow-sm">
              <Banknote className="h-10 w-10 text-slate-300 mx-auto" />
              <h3 className="font-display text-base font-black text-slate-700">
                No Salaf Advances Found
              </h3>
              <p className="text-xs font-medium text-slate-400">
                No advance disbursements match your current outlet or status filters.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Advance Cards */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {filteredAdvances.map((adv) => {
                  const sMember = adv.staff || staffMap.get(adv.staff_id);
                  const stName = storeMap.get(adv.store_id)?.name || 'Unknown Outlet';
                  const isPending = adv.status === 'pending';

                  return (
                    <div
                      key={adv.id}
                      className="rounded-3xl bg-white border border-slate-100 p-4 shadow-sm space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-display font-black text-base text-slate-900">
                            {sMember?.name || 'Unknown Staff'}
                          </h4>
                          <p className="text-xs font-semibold text-slate-500 mt-0.5">
                            {stName} • {adv.date}
                          </p>
                        </div>
                        <span className="font-mono text-lg font-black text-slate-900">
                          ₹{(Number(adv.amount) || 0).toLocaleString('en-IN')}
                        </span>
                      </div>

                      {adv.notes && (
                        <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
                          {adv.notes}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => void handleToggleAdvanceStatus(adv)}
                          className={`rounded-xl px-3 py-1.5 text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                            isPending
                              ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                              : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          }`}
                        >
                          {isPending ? 'Pending • Mark Cleared' : 'Cleared • Reopen'}
                        </button>

                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => openEditAdvanceModal(adv)}
                            className="rounded-xl bg-slate-100 hover:bg-slate-200 p-2 text-slate-700 cursor-pointer"
                            title="Edit Advance"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingAdvance(adv)}
                            className="rounded-xl bg-rose-50 hover:bg-rose-100 p-2 text-rose-600 cursor-pointer"
                            title="Delete Advance"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Advance Table */}
              <div className="hidden md:block rounded-3xl bg-white border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] font-black uppercase tracking-wider text-slate-500">
                        <th className="py-3.5 px-4">Date</th>
                        <th className="py-3.5 px-4">Staff Member</th>
                        <th className="py-3.5 px-4">Outlet</th>
                        <th className="py-3.5 px-4">Notes</th>
                        <th className="py-3.5 px-4 text-right">Amount</th>
                        <th className="py-3.5 px-4 text-center">Status</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredAdvances.map((adv) => {
                        const sMember = adv.staff || staffMap.get(adv.staff_id);
                        const stName = storeMap.get(adv.store_id)?.name || 'Unknown Outlet';
                        const isPending = adv.status === 'pending';

                        return (
                          <tr key={adv.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-4 font-mono font-bold text-slate-700 whitespace-nowrap">
                              {adv.date}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-900">
                                {sMember?.name || 'Unknown Staff'}
                              </div>
                              {sMember && (
                                <div className="text-[10px] font-black uppercase text-primary">
                                  {formatRoleLabel(sMember.role)}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="inline-flex items-center space-x-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                                <MapPin className="h-3 w-3 text-slate-400" />
                                <span>{stName}</span>
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">
                              {adv.notes || '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-black text-slate-900">
                              ₹{(Number(adv.amount) || 0).toLocaleString('en-IN')}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <button
                                type="button"
                                onClick={() => void handleToggleAdvanceStatus(adv)}
                                className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                                  isPending
                                    ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                                    : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                }`}
                                title="Click to toggle status"
                              >
                                {adv.status}
                              </button>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditAdvanceModal(adv)}
                                  className="rounded-lg bg-slate-100 hover:bg-slate-200 p-2 text-slate-700 cursor-pointer"
                                  title="Edit Advance"
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingAdvance(adv)}
                                  className="rounded-lg bg-rose-50 hover:bg-rose-100 p-2 text-rose-600 cursor-pointer"
                                  title="Delete Advance"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── MODAL: ADD STAFF MEMBER ─── */}
      {showAddStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-black text-slate-900">
                Add Store Staff Member
              </h3>
              <button
                type="button"
                onClick={() => setShowAddStaff(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleAddStaff(e)} className="space-y-4">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Shop Outlet
                </label>
                <select
                  required
                  value={newStaffStoreId}
                  onChange={(e) => setNewStaffStoreId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                >
                  {stores.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.location || 'Outlet'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  placeholder="e.g., Muhammed Rashid"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={newStaffPhone}
                    onChange={(e) => setNewStaffPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Role
                  </label>
                  <select
                    value={newStaffRole}
                    onChange={(e) => setNewStaffRole(e.target.value as StaffRole)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  >
                    <option value="cashier">Cashier</option>
                    <option value="helper">Helper</option>
                    <option value="delivery">Delivery</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Monthly Salary (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={newStaffSalary}
                    onChange={(e) => setNewStaffSalary(e.target.value)}
                    placeholder="15000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-mono font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={newStaffJoiningDate}
                    onChange={(e) => setNewStaffJoiningDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-mono font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddStaff(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingStaff}
                  className="rounded-xl bg-primary hover:bg-primary-dark px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isSavingStaff ? 'Saving...' : 'Create Staff Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: STAFF DETAIL, PAYROLL & PROFILE EDIT ─── */}
      {selectedStaffPayrollRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-xl font-black text-slate-900">
                    {selectedStaffPayrollRow.member.name}
                  </h3>
                  <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-black uppercase text-primary">
                    {formatRoleLabel(selectedStaffPayrollRow.member.role)}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-500 mt-1">
                  {selectedStaffPayrollRow.storeName} • {selectedStaffPayrollRow.member.phone} • Joined{' '}
                  {selectedStaffPayrollRow.member.joining_date || 'N/A'}
                </p>
              </div>

              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={() => setIsEditingStaff((v) => !v)}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer inline-flex items-center space-x-1"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  <span>{isEditingStaff ? 'Close Edit' : 'Edit'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeactivateStaff(selectedStaffPayrollRow.member)}
                  className="rounded-xl bg-rose-50 hover:bg-rose-100 px-2.5 py-1.5 text-xs font-bold text-rose-600 cursor-pointer inline-flex items-center space-x-1"
                  title="Deactivate Staff Member"
                >
                  <UserMinus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Deactivate</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStaffId(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {isEditingStaff && (
              <form
                onSubmit={(e) => void handleUpdateStaffDetails(e)}
                className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editStaffName}
                      onChange={(e) => setEditStaffName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Phone
                    </label>
                    <input
                      type="tel"
                      required
                      value={editStaffPhone}
                      onChange={(e) => setEditStaffPhone(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Role
                    </label>
                    <select
                      value={editStaffRole}
                      onChange={(e) => setEditStaffRole(e.target.value as StaffRole)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-primary"
                    >
                      <option value="cashier">Cashier</option>
                      <option value="helper">Helper</option>
                      <option value="delivery">Delivery</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Monthly Salary (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={editStaffSalary}
                      onChange={(e) => setEditStaffSalary(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono font-bold text-slate-800 outline-none focus:border-primary"
                    />
                  </div>
                </div>
                <div className="flex justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingStaff(false)}
                    className="rounded-xl px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdatingStaff}
                    className="rounded-xl bg-primary px-4 py-1.5 text-xs font-black uppercase text-white cursor-pointer disabled:opacity-50"
                  >
                    {isUpdatingStaff ? 'Updating...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}

            {/* Modal Sub-Tabs */}
            <div className="flex border-b border-slate-200 space-x-4 text-xs font-black uppercase tracking-wider">
              <button
                type="button"
                onClick={() => setDetailModalTab('salary')}
                className={`pb-2.5 border-b-2 transition-all cursor-pointer ${
                  detailModalTab === 'salary'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-slate-400 hover:text-slate-700'
                }`}
              >
                Payroll ({selectedMonth})
              </button>
              <button
                type="button"
                onClick={() => setDetailModalTab('attendance')}
                className={`pb-2.5 border-b-2 transition-all cursor-pointer ${
                  detailModalTab === 'attendance'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-slate-400 hover:text-slate-700'
                }`}
              >
                Attendance ({selectedStaffPayrollRow.daysPresent} Come)
              </button>
              <button
                type="button"
                onClick={() => setDetailModalTab('salaf')}
                className={`pb-2.5 border-b-2 transition-all cursor-pointer ${
                  detailModalTab === 'salaf'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-slate-400 hover:text-slate-700'
                }`}
              >
                Salaf Advances
              </button>
            </div>

            {detailModalTab === 'salary' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">
                      Monthly Base
                    </span>
                    <span className="font-mono text-base font-black text-slate-900">
                      ₹{selectedStaffPayrollRow.monthlySalary.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500 block mt-0.5">
                      ₹{selectedStaffPayrollRow.perDaySalary.toFixed(2)}/day
                    </span>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 p-3">
                    <span className="text-[10px] font-black uppercase text-emerald-700 block">
                      Days Come
                    </span>
                    <span className="font-mono text-base font-black text-emerald-700">
                      {selectedStaffPayrollRow.daysPresent} / {selectedStaffPayrollRow.daysInMonth}
                    </span>
                  </div>
                  <div className="rounded-2xl bg-blue-50 p-3">
                    <span className="text-[10px] font-black uppercase text-blue-700 block">
                      Earned Salary
                    </span>
                    <span className="font-mono text-base font-black text-blue-700">
                      ₹{selectedStaffPayrollRow.earnedSalary.toFixed(2)}
                    </span>
                  </div>
                  <div className="rounded-2xl bg-rose-50 p-3">
                    <span className="text-[10px] font-black uppercase text-rose-600 block">
                      Month Salaf
                    </span>
                    <span className="font-mono text-base font-black text-rose-600">
                      ₹{selectedStaffPayrollRow.totalAdvanceInMonth.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-900 text-white p-4 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
                      Net Payable Balance ({selectedMonth})
                    </span>
                    <span className="text-xs text-slate-300">
                      All-time cumulative Salaf: ₹{selectedStaffPayrollRow.totalAllTimeAdvance.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-2xl font-black ${
                      selectedStaffPayrollRow.pendingBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    ₹{selectedStaffPayrollRow.pendingBalance.toFixed(2)}
                  </span>
                </div>
              </div>
            )}

            {detailModalTab === 'attendance' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-500 block">
                      Quick Mark for {selectedAttDate}
                    </span>
                    <span className="text-xs font-bold text-slate-800">
                      Status:{' '}
                      {getAttendanceStatusOnDate(selectedStaffPayrollRow.member.id, selectedAttDate) === 'present'
                        ? 'Come (Present)'
                        : getAttendanceStatusOnDate(selectedStaffPayrollRow.member.id, selectedAttDate) === 'absent'
                        ? 'Not Come (Absent)'
                        : 'Unmarked'}
                    </span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleAttendance(selectedStaffPayrollRow.member, 'present')
                      }
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-black text-white cursor-pointer"
                    >
                      Mark Come
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleAttendance(selectedStaffPayrollRow.member, 'absent')
                      }
                      className="rounded-xl bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-xs font-black text-white cursor-pointer"
                    >
                      Mark Not Come
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Dates Marked &ldquo;Come&rdquo; in {selectedMonth} (
                    {selectedStaffPayrollRow.attendedDates.length})
                  </h4>
                  {selectedStaffPayrollRow.attendedDates.length === 0 ? (
                    <p className="text-xs text-slate-400 font-medium py-3">
                      No days marked as Come in {selectedMonth} yet.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {selectedStaffPayrollRow.attendedDates.map((d) => (
                        <span
                          key={d}
                          className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1 font-mono text-xs font-bold text-emerald-800"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {selectedStaffPayrollRow.absentDates.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                      Dates Marked &ldquo;Not Come&rdquo; ({selectedStaffPayrollRow.absentDates.length})
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {selectedStaffPayrollRow.absentDates.map((d) => (
                        <span
                          key={d}
                          className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-1 font-mono text-xs font-bold text-rose-700"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {detailModalTab === 'salaf' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Salaf Advance History
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      openAddAdvanceModal(
                        selectedStaffPayrollRow.member.store_id,
                        selectedStaffPayrollRow.member.id
                      )
                    }
                    className="rounded-xl bg-primary px-3 py-1.5 text-xs font-black uppercase text-white cursor-pointer"
                  >
                    + Add Salaf
                  </button>
                </div>

                {advances.filter((a) => a.staff_id === selectedStaffPayrollRow.member.id).length ===
                0 ? (
                  <p className="text-xs text-slate-400 font-medium py-4 text-center">
                    No Salaf advances recorded for {selectedStaffPayrollRow.member.name}.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {advances
                      .filter((a) => a.staff_id === selectedStaffPayrollRow.member.id)
                      .map((adv) => (
                        <div
                          key={adv.id}
                          className="rounded-2xl border border-slate-100 bg-slate-50 p-3 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-mono font-bold text-slate-800">{adv.date}</div>
                            <div className="text-slate-500">{adv.notes || 'Advance payout'}</div>
                          </div>
                          <div className="flex items-center space-x-2">
                            <span className="font-mono font-black text-slate-900">
                              ₹{(Number(adv.amount) || 0).toLocaleString('en-IN')}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleToggleAdvanceStatus(adv)}
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase cursor-pointer ${
                                adv.status === 'pending'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {adv.status}
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── MODAL: DEACTIVATE STAFF CONFIRMATION ─── */}
      {confirmDeactivateStaff && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-black text-slate-900">
              Deactivate Staff Member?
            </h3>
            <p className="text-xs font-medium text-slate-600 leading-relaxed">
              <strong>{confirmDeactivateStaff.name}</strong> will be marked inactive and hidden from active daily attendance and payroll rosters. Historical advances and logs remain preserved.
            </p>
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setConfirmDeactivateStaff(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeactivatingStaff}
                onClick={() => void handleConfirmDeactivateStaff()}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-black uppercase text-white cursor-pointer disabled:opacity-50"
              >
                {isDeactivatingStaff ? 'Removing...' : 'Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: ADD ADVANCE (SALAF) ─── */}
      {showAddAdvance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-black text-slate-900">
                Record Salary Advance (Salaf)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddAdvance(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleAddAdvance(e)} className="space-y-4">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Shop Outlet
                </label>
                <select
                  required
                  value={advStoreId}
                  onChange={(e) => {
                    const nextStoreId = e.target.value;
                    setAdvStoreId(nextStoreId);
                    const nextStaff = staffList.filter((s) => s.store_id === nextStoreId);
                    setAdvStaffId(nextStaff[0]?.id || '');
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                >
                  {stores.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Staff Member
                </label>
                <select
                  required
                  value={advStaffId}
                  onChange={(e) => setAdvStaffId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                >
                  {staffList
                    .filter((s) => s.store_id === advStoreId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({formatRoleLabel(s.role)})
                      </option>
                    ))}
                </select>
                {staffList.filter((s) => s.store_id === advStoreId).length === 0 && (
                  <p className="text-[11px] font-bold text-rose-600 mt-1">
                    Selected outlet has no active staff members yet.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Advance Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={advAmount}
                    onChange={(e) => setAdvAmount(e.target.value)}
                    placeholder="500"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-mono font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={advDate}
                    onChange={(e) => setAdvDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-mono font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Notes
                </label>
                <input
                  type="text"
                  value={advNotes}
                  onChange={(e) => setAdvNotes(e.target.value)}
                  placeholder="Optional reason or cash/UPI reference"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddAdvance(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isSavingAdvance ||
                    staffList.filter((s) => s.store_id === advStoreId).length === 0
                  }
                  className="rounded-xl bg-primary hover:bg-primary-dark px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white cursor-pointer disabled:opacity-50"
                >
                  {isSavingAdvance ? 'Saving...' : 'Save Advance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: EDIT ADVANCE ─── */}
      {editingAdvance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-black text-slate-900">
                Edit Advance ({storeMap.get(editingAdvance.store_id)?.name || 'Outlet'})
              </h3>
              <button
                type="button"
                onClick={() => setEditingAdvance(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleUpdateAdvance(e)} className="space-y-4">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Staff Member
                </label>
                <select
                  required
                  value={editAdvStaffId}
                  onChange={(e) => setEditAdvStaffId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                >
                  {staffList
                    .filter((s) => s.store_id === editingAdvance.store_id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({formatRoleLabel(s.role)})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={editAdvAmount}
                    onChange={(e) => setEditAdvAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-mono font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={editAdvDate}
                    onChange={(e) => setEditAdvDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-mono font-bold text-slate-800 outline-none focus:border-primary focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Notes
                </label>
                <input
                  type="text"
                  value={editAdvNotes}
                  onChange={(e) => setEditAdvNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAdvance(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingAdvance}
                  className="rounded-xl bg-primary hover:bg-primary-dark px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white cursor-pointer disabled:opacity-50"
                >
                  {isUpdatingAdvance ? 'Updating...' : 'Save Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: DELETE ADVANCE CONFIRMATION ─── */}
      {deletingAdvance && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-black text-slate-900">
              Delete Salaf Entry?
            </h3>
            <p className="text-xs font-medium text-slate-600">
              Remove ₹{(Number(deletingAdvance.amount) || 0).toLocaleString('en-IN')} advance entry dated{' '}
              <strong>{deletingAdvance.date}</strong>? This action cannot be undone.
            </p>
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setDeletingAdvance(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingAdvance}
                onClick={() => void handleConfirmDeleteAdvance()}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-black uppercase text-white cursor-pointer disabled:opacity-50"
              >
                {isDeletingAdvance ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
