import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Target, X } from 'lucide-react';
import { useLedger } from '../store/LedgerContext';
import {
  colorIntToHex,
  EXPENSE_PALETTE,
  INCOME_PALETTE,
  TAG_DEFAULT_PALETTE,
} from '../constants/palettes';
import { formatMoney, getBillDisplayTexts, isIncomeBill, round2 } from '../utils/format';
import { Bill, LendType } from '../types/domain';
import { CategoryBadge } from '../components/CategoryBadge';
import { BillDetailPanel } from '../components/home/BillDetailPanel';

type StatsMode = 'month' | 'year' | 'custom';

type DrillTarget =
  | { kind: 'expense_category'; label: string; isSecondary: boolean }
  | { kind: 'income_category'; label: string; isSecondary: boolean }
  | { kind: 'tag'; tagId: number; label: string }
  | { kind: 'period'; key: string; label: string };

const STATS_BOOK_IDS_KEY = 'yimu_stats_book_ids';
/** 右侧日/月报表 4 列网格，给大金额留足右边距 */
const REPORT_GRID =
  'grid grid-cols-[56px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)] gap-2.5 pl-4 pr-6';

interface StatsBudgetItem {
  id: number;
  parentCategoryId: number;
  categoryName?: string;
  amount: number;
  budget: number;
  spent: number;
  used: number;
  remaining: number;
  percent: number;
  dailyAllowance?: number;
  alertThreshold: number;
  warnThreshold: number;
  status: 'ok' | 'warning' | 'exceeded';
}

interface StatsBudgetStatus {
  month: string;
  bookId: number;
  daysInMonth: number;
  daysRemaining: number;
  totalSpent: number;
  totalBudget: StatsBudgetItem | null;
  categories: Array<StatsBudgetItem & { categoryName: string }>;
}

function statsBudgetColor(status: 'ok' | 'warning' | 'exceeded'): string {
  if (status === 'exceeded') return '#E5484D';
  if (status === 'warning') return '#F0A020';
  return '#2E7D63';
}

function loadStatsBookIds(): number[] | null {
  try {
    const raw = localStorage.getItem(STATS_BOOK_IDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const ids = parsed.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    return ids.length > 0 ? ids : null;
  } catch {
    return null;
  }
}

export const StatsView: React.FC = () => {
  const {
    data,
    currentBookId,
    backendOnline,
    parentCategoryMap,
    childCategoryMap,
    tagMap,
    reimbursementMap,
    refundMap,
    preferences,
  } = useLedger();

  const [mode, setMode] = useState<StatsMode>('month');
  const [monthCursor, setMonthCursor] = useState(() => dayjs().startOf('month'));
  const [yearCursor, setYearCursor] = useState(() => dayjs().startOf('year'));
  const [customStart, setCustomStart] = useState(() => dayjs().startOf('month').format('YYYY-MM-DD'));
  const [customEnd, setCustomEnd] = useState(() => dayjs().endOf('month').format('YYYY-MM-DD'));

  const visibleBooks = useMemo(
    () => data.accountBooks.filter((b) => !b.hide).sort((a, b) => b.positionWeight - a.positionWeight),
    [data.accountBooks]
  );

  // 多账本选择状态：首次渲染 currentBookId 可能是旧的 [1]，由下方 effect 在 bootstrap 后校正
  const [selectedBookIds, setSelectedBookIds] = useState<number[]>(() => loadStatsBookIds() ?? [currentBookId]);
  const statsUserPickedThisSessionRef = useRef<boolean>(false);
  const [bookDropdownOpen, setBookDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [showMoreSummary, setShowMoreSummary] = useState(false);

  // 点击下钻抽屉状态
  const [drillTarget, setDrillTarget] = useState<DrillTarget | null>(null);
  const [activeBillId, setActiveBillId] = useState<number | null>(null);
  const [sortMode, setSortMode] = useState<'time' | 'amount'>('time');

  // 月视图预算执行进度
  const [budgetStatus, setBudgetStatus] = useState<StatsBudgetStatus | null>(null);
  const [budgetReloadTick, setBudgetReloadTick] = useState(0);

  useEffect(() => {
    const onBudgetChanged = () => setBudgetReloadTick((n) => n + 1);
    window.addEventListener('yimu:budget-changed', onBudgetChanged);
    return () => window.removeEventListener('yimu:budget-changed', onBudgetChanged);
  }, []);

  useEffect(() => {
    if (mode !== 'month' || !backendOnline) {
      setBudgetStatus(null);
      return;
    }
    let cancelled = false;
    const bookId = selectedBookIds[0] ?? currentBookId;
    const month = monthCursor.format('YYYY-MM');
    fetch(`/api/budgets/status?bookId=${bookId}&month=${month}`, {
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: StatsBudgetStatus | null) => {
        if (!cancelled) setBudgetStatus(json);
      })
      .catch(() => {
        if (!cancelled) setBudgetStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, monthCursor, selectedBookIds, currentBookId, backendOnline, budgetReloadTick]);

  const closeDrill = () => {
    setDrillTarget(null);
    setActiveBillId(null);
  };

  // Esc 关闭抽屉
  useEffect(() => {
    if (!drillTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrill();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drillTarget]);

  // 显式用户选择：写入 localStorage 并在本次会话锁定，后续数据刷新不再自动改写
  const commitSelection = (next: number[]) => {
    statsUserPickedThisSessionRef.current = true;
    setSelectedBookIds(next);
    localStorage.setItem(STATS_BOOK_IDS_KEY, JSON.stringify(next));
  };

  // bootstrap 异步返回后校正过期的 [1]；未显式选择或所选全为空/隐藏时落到最高权重非空账本
  useEffect(() => {
    if (statsUserPickedThisSessionRef.current) return;
    const visibleIds = new Set(visibleBooks.map((b) => b.accountBookId));
    const counts = new Map<number, number>();
    for (const b of data.bills) {
      counts.set(b.accountBookId, (counts.get(b.accountBookId) ?? 0) + 1);
    }
    const nonEmptyVisible = visibleBooks.filter((b) => (counts.get(b.accountBookId) ?? 0) > 0);
    const primaryId =
      visibleIds.has(currentBookId) && (counts.get(currentBookId) ?? 0) > 0
        ? currentBookId
        : nonEmptyVisible[0]?.accountBookId ??
          (visibleIds.has(currentBookId) ? currentBookId : visibleBooks[0]?.accountBookId);
    if (primaryId === undefined) return;

    const stored = loadStatsBookIds();
    if (stored === null) {
      setSelectedBookIds([primaryId]);
      return;
    }
    // 全部所选 ID 缺失/隐藏或 0 笔，而存在非空可见账本 → 自动回落到首选
    const anyValid = stored.some((id) => visibleIds.has(id) && (counts.get(id) ?? 0) > 0);
    if (!anyValid && nonEmptyVisible.length > 0) {
      setSelectedBookIds([primaryId]);
    }
  }, [data.bills, data.accountBooks, currentBookId, visibleBooks]);

  // 分类环图开关
  const [expSecondary, setExpSecondary] = useState(false);
  const [expFilterSmall, setExpFilterSmall] = useState(false);
  const [incSecondary, setIncSecondary] = useState(false);
  const [incFilterSmall, setIncFilterSmall] = useState(false);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setBookDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const bookSet = useMemo(() => new Set(selectedBookIds), [selectedBookIds]);

  const { rangeStart, rangeEnd } = useMemo(() => {
    if (mode === 'month') {
      return {
        rangeStart: monthCursor.startOf('month').valueOf(),
        rangeEnd: monthCursor.endOf('month').valueOf(),
      };
    }
    if (mode === 'year') {
      return {
        rangeStart: yearCursor.startOf('year').valueOf(),
        rangeEnd: yearCursor.endOf('year').valueOf(),
      };
    }
    return {
      rangeStart: dayjs(customStart).startOf('day').valueOf(),
      rangeEnd: dayjs(customEnd).endOf('day').valueOf(),
    };
  }, [mode, monthCursor, yearCursor, customStart, customEnd]);

  // 范围内原始账单（含全部）
  const rawRangeBills = useMemo(() => {
    return data.bills.filter(
      (b) => bookSet.has(b.accountBookId) && b.time >= rangeStart && b.time <= rangeEnd
    );
  }, [data.bills, bookSet, rangeStart, rangeEnd]);

  // 顶部汇总前置过滤：排除 reimbursement 和 notIntoTotal
  const filteredBills = useMemo(() => {
    return rawRangeBills.filter((b) => !b.reimbursement && !b.notIntoTotal);
  }, [rawRangeBills]);

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const b of filteredBills) {
      const abs = Math.abs(b.cost);
      if (isIncomeBill(b)) income += abs;
      else expense += abs;
    }
    income = round2(income);
    expense = round2(expense);
    const balance = round2(income - expense);

    // 展开区：日均 / 月均除数
    const nowMs = Date.now();
    let divisor = 1;
    let avgLabel = '日均';
    if (mode === 'year') {
      avgLabel = '月均';
      divisor = yearCursor.year() === dayjs().year() ? dayjs().month() + 1 : 12;
    } else {
      avgLabel = '日均';
      const endRef = nowMs >= rangeStart && nowMs <= rangeEnd ? nowMs : rangeEnd;
      divisor = Math.max(1, Math.ceil((endRef - rangeStart) / 86400000));
    }

    // 资金往来
    const rangeTransfers = data.transfers.filter(
      (t) => bookSet.has(t.accountBookId) && t.time >= rangeStart && t.time <= rangeEnd
    );
    const rangeLends = data.lends.filter(
      (l) => bookSet.has(l.accountBookId) && l.time >= rangeStart && l.time <= rangeEnd
    );
    const transferTotal = round2(rangeTransfers.filter((t) => !t.isRepayment).reduce((s, t) => s + t.amount, 0));
    const repayTransferTotal = round2(rangeTransfers.filter((t) => t.isRepayment).reduce((s, t) => s + t.amount, 0));
    const lendOut = round2(rangeLends.filter((l) => l.type === LendType.LEND).reduce((s, l) => s + l.amount, 0));
    const borrowIn = round2(rangeLends.filter((l) => l.type === LendType.BORROW).reduce((s, l) => s + l.amount, 0));
    const collectIn = round2(rangeLends.filter((l) => l.type === LendType.LEND_COLLECTION).reduce((s, l) => s + l.amount, 0));
    const repayOut = round2(rangeLends.filter((l) => l.type === LendType.BORROW_REPAYMENT).reduce((s, l) => s + l.amount, 0));

    // 报销与退款
    const reimbBills = rawRangeBills.filter((b) => b.reimbursement);
    const reimbTotal = round2(reimbBills.reduce((s, b) => s + Math.abs(b.cost), 0));
    const reimbSettled = round2(
      reimbBills.reduce((s, b) => s + (reimbursementMap.get(b.billId)?.reimbursementNum ?? 0), 0)
    );
    const reimbPending = round2(Math.max(0, reimbTotal - reimbSettled));
    const refundTotal = round2(
      rawRangeBills.reduce((s, b) => s + (refundMap.get(b.billId)?.refundNum ?? 0), 0)
    );

    // 优惠信息：直接遍历范围内所有账单（不过滤 notIntoTotal 与 reimbursement）
    const discountTotal = round2(rawRangeBills.reduce((s, b) => s + (b.discountNumber || 0), 0));

    return {
      income,
      expense,
      balance,
      avgLabel,
      avgIncome: round2(income / divisor),
      avgExpense: round2(expense / divisor),
      transferTotal,
      repayTransferTotal,
      lendOut,
      borrowIn,
      collectIn,
      repayOut,
      reimbTotal,
      reimbSettled,
      reimbPending,
      refundTotal,
      discountTotal,
    };
  }, [
    filteredBills,
    rawRangeBills,
    mode,
    yearCursor,
    rangeStart,
    rangeEnd,
    data.transfers,
    data.lends,
    bookSet,
    reimbursementMap,
    refundMap,
  ]);

  // 1. 趋势图 + 右侧日/月报表数据
  const { trendData, reportRows } = useMemo(() => {
    const buckets: Array<{ key: string; label: string; income: number; expense: number; balance: number }> = [];
    const bucketMap = new Map<string, (typeof buckets)[0]>();

    if (mode === 'year') {
      for (let m = 0; m < 12; m++) {
        const key = `${yearCursor.year()}-${String(m + 1).padStart(2, '0')}`;
        const row = { key, label: `${m + 1}月`, income: 0, expense: 0, balance: 0 };
        buckets.push(row);
        bucketMap.set(key, row);
      }
      for (const b of filteredBills) {
        const key = dayjs(b.time).format('YYYY-MM');
        const row = bucketMap.get(key);
        if (!row) continue;
        const abs = Math.abs(b.cost);
        if (isIncomeBill(b)) row.income = round2(row.income + abs);
        else row.expense = round2(row.expense + abs);
      }
    } else {
      let cur = dayjs(rangeStart).startOf('day');
      const endDay = dayjs(rangeEnd).startOf('day');
      while (cur.isBefore(endDay) || cur.isSame(endDay, 'day')) {
        const key = cur.format('YYYY-MM-DD');
        const label = mode === 'month' ? `${cur.date()}日` : cur.format('MM/DD');
        const row = { key, label, income: 0, expense: 0, balance: 0 };
        buckets.push(row);
        bucketMap.set(key, row);
        cur = cur.add(1, 'day');
      }
      for (const b of filteredBills) {
        const key = dayjs(b.time).format('YYYY-MM-DD');
        const row = bucketMap.get(key);
        if (!row) continue;
        const abs = Math.abs(b.cost);
        if (isIncomeBill(b)) row.income = round2(row.income + abs);
        else row.expense = round2(row.expense + abs);
      }
    }

    for (const r of buckets) {
      r.balance = round2(r.income - r.expense);
    }
    return { trendData: buckets, reportRows: buckets };
  }, [filteredBills, mode, yearCursor, rangeStart, rangeEnd]);

  // 右侧报表底部合计（基于当前报表区间全量行）
  const reportTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const r of reportRows) {
      income += r.income;
      expense += r.expense;
    }
    return { income: round2(income), expense: round2(expense), balance: round2(income - expense) };
  }, [reportRows]);

  // 2 & 3. 支出 / 收入分类环图聚合（过滤<1% 直接丢弃，不重归一化分母）
  const buildCategoryPie = (isInc: boolean, useSecondary: boolean, filterSmall: boolean, palette: readonly string[]) => {
    const groups = new Map<string, { name: string; value: number; count: number }>();
    let total = 0;

    for (const b of filteredBills) {
      if (isIncomeBill(b) !== isInc) continue;
      const abs = Math.abs(b.cost);
      if (abs <= 0) continue;
      total += abs;

      const pName = parentCategoryMap.get(b.parentCategoryId)?.categoryName || (isInc ? '收入' : '其他');
      const cName = childCategoryMap.get(b.childCategoryId)?.categoryName;

      let key = pName;
      if (isInc) {
        key = useSecondary && b.parentChildCategoryId
          ? `${cName || '其他'}-${childCategoryMap.get(b.parentChildCategoryId)?.categoryName || ''}`
          : cName || '其他';
      } else if (useSecondary && cName) {
        key = `${pName}-${cName}`;
      }

      const existing = groups.get(key);
      if (existing) {
        existing.value = round2(existing.value + abs);
        existing.count += 1;
      } else {
        groups.set(key, { name: key, value: round2(abs), count: 1 });
      }
    }

    const totalRounded = round2(total);
    let items = Array.from(groups.values())
      .sort((a, b) => b.value - a.value)
      .map((item, idx) => ({
        ...item,
        percent: totalRounded > 0 ? (item.value / totalRounded) * 100 : 0,
        color: palette[idx % palette.length],
      }));

    if (filterSmall) {
      items = items.filter((item) => item.percent >= 1);
    }

    return { items, total: totalRounded };
  };

  const expensePie = useMemo(
    () => buildCategoryPie(false, expSecondary, expFilterSmall, EXPENSE_PALETTE),
    [filteredBills, expSecondary, expFilterSmall, parentCategoryMap, childCategoryMap]
  );

  const incomePie = useMemo(
    () => buildCategoryPie(true, incSecondary, incFilterSmall, INCOME_PALETTE),
    [filteredBills, incSecondary, incFilterSmall, parentCategoryMap, childCategoryMap]
  );

  // 4. 标签占比环图（同一笔去重后全额累计，分母 = 标签累计和）
  const tagPie = useMemo(() => {
    const map = new Map<number, { tagId: number; name: string; value: number; income: number; expense: number; count: number }>();

    for (const b of filteredBills) {
      const uniqueTagIds = Array.from(new Set(b.tags || []));
      if (uniqueTagIds.length === 0) continue;
      const abs = Math.abs(b.cost);
      const isInc = isIncomeBill(b);

      for (const tid of uniqueTagIds) {
        const tag = tagMap.get(tid);
        if (!tag) continue;
        const cur = map.get(tid) || {
          tagId: tid,
          name: tag.tagName,
          value: 0,
          income: 0,
          expense: 0,
          count: 0,
        };
        cur.value = round2(cur.value + abs);
        if (isInc) cur.income = round2(cur.income + abs);
        else cur.expense = round2(cur.expense + abs);
        cur.count += 1;
        map.set(tid, cur);
      }
    }

    const list = Array.from(map.values()).sort((a, b) => b.value - a.value);
    const sumDenom = round2(list.reduce((s, x) => s + x.value, 0));

    return {
      total: sumDenom,
      items: list.map((item, idx) => {
        const tag = tagMap.get(item.tagId);
        let rawColor = tag?.color ?? 0;
        if (rawColor === -1 && tag?.parentTagId) {
          rawColor = tagMap.get(tag.parentTagId)?.color ?? 0;
        }
        const fallback = TAG_DEFAULT_PALETTE[idx % TAG_DEFAULT_PALETTE.length];
        const color = rawColor === 0 || rawColor === -1 ? fallback : colorIntToHex(rawColor, fallback);
        return {
          ...item,
          percent: sumDenom > 0 ? (item.value / sumDenom) * 100 : 0,
          color,
        };
      }),
    };
  }, [filteredBills, tagMap]);

  // 颜色语义跟随偏好设置
  const expenseStroke = preferences.amountColorSwapped ? '#48ab93' : '#FB5655';
  const incomeStroke = preferences.amountColorSwapped ? '#FB5655' : '#48ab93';

  const allSelected = visibleBooks.length > 0 && visibleBooks.every((b) => bookSet.has(b.accountBookId));

  const toggleAllBooks = () => {
    if (allSelected) {
      // 取消全选：回退单选 [currentBookId]（或首个可见账本）
      const fallbackId = visibleBooks.some((b) => b.accountBookId === currentBookId)
        ? currentBookId
        : visibleBooks[0]?.accountBookId;
      commitSelection(fallbackId ? [fallbackId] : []);
    } else {
      commitSelection(visibleBooks.map((b) => b.accountBookId));
    }
  };

  /** 与 buildCategoryPie 完全一致的分组键，保证下钻口径与环图严格对齐 */
  const categoryBillKey = (b: Bill, isInc: boolean, useSecondary: boolean): string => {
    const pName = parentCategoryMap.get(b.parentCategoryId)?.categoryName || (isInc ? '收入' : '其他');
    const cName = childCategoryMap.get(b.childCategoryId)?.categoryName;
    if (isInc) {
      return useSecondary && b.parentChildCategoryId
        ? `${cName || '其他'}-${childCategoryMap.get(b.parentChildCategoryId)?.categoryName || ''}`
        : cName || '其他';
    }
    return useSecondary && cName ? `${pName}-${cName}` : pName;
  };

  const openCategoryDrill = (isInc: boolean, label: string, isSecondary: boolean) => {
    if (!label) return;
    setActiveBillId(null);
    setSortMode('time');
    setDrillTarget(
      isInc ? { kind: 'income_category', label, isSecondary } : { kind: 'expense_category', label, isSecondary }
    );
  };
  const openTagDrill = (tagId: number, label: string) => {
    if (!tagId) return;
    setActiveBillId(null);
    setSortMode('time');
    setDrillTarget({ kind: 'tag', tagId, label });
  };
  const openPeriodDrill = (key: string, label: string) => {
    setActiveBillId(null);
    setSortMode('time');
    setDrillTarget({ kind: 'period', key, label });
  };

  const drillBills = useMemo(() => {
    if (!drillTarget) return [];
    let matched: Bill[];
    if (drillTarget.kind === 'expense_category' || drillTarget.kind === 'income_category') {
      const isInc = drillTarget.kind === 'income_category';
      matched = filteredBills.filter((b) => {
        if (isIncomeBill(b) !== isInc) return false;
        if (Math.abs(b.cost) <= 0) return false;
        return categoryBillKey(b, isInc, drillTarget.isSecondary) === drillTarget.label;
      });
    } else if (drillTarget.kind === 'tag') {
      matched = filteredBills.filter((b) => (b.tags || []).includes(drillTarget.tagId));
    } else {
      const fmt = mode === 'year' ? 'YYYY-MM' : 'YYYY-MM-DD';
      matched = filteredBills.filter((b) => dayjs(b.time).format(fmt) === drillTarget.key);
    }
    return [...matched].sort((a, b) =>
      sortMode === 'time'
        ? b.time - a.time
        : Math.abs(b.cost) - Math.abs(a.cost) || b.time - a.time
    );
  }, [drillTarget, filteredBills, mode, sortMode, parentCategoryMap, childCategoryMap]);

  const drillSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const b of drillBills) {
      const abs = Math.abs(b.cost);
      if (isIncomeBill(b)) income += abs;
      else expense += abs;
    }
    return {
      count: drillBills.length,
      income: round2(income),
      expense: round2(expense),
      balance: round2(income - expense),
    };
  }, [drillBills]);

  const drillTitle = !drillTarget
    ? ''
    : drillTarget.kind === 'expense_category'
    ? `支出分类 · ${drillTarget.label}`
    : drillTarget.kind === 'income_category'
    ? `收入分类 · ${drillTarget.label}`
    : drillTarget.kind === 'tag'
    ? `标签 · #${drillTarget.label}`
    : `${drillTarget.label} 明细`;

  return (
    <>
    <div className="flex-1 h-full flex overflow-hidden bg-[var(--bk-bg)]">
      {/* 左侧主统计区 */}
      <div className="flex-1 h-full overflow-y-auto p-5 space-y-5">
        {/* 顶部控制栏 */}
        <div className="bg-[var(--bk-surface)] rounded-[12px] p-4 border border-[var(--bk-line)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center bg-[var(--bk-fill-2)] p-1 rounded-[8px] text-xs font-medium">
              {(
                [
                  { id: 'month', label: '月统计' },
                  { id: 'year', label: '年统计' },
                  { id: 'custom', label: '自定义' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMode(m.id)}
                  className={`px-3 py-1.5 rounded-[6px] transition-colors ${
                    mode === m.id
                      ? 'bg-[var(--bk-surface)] text-[var(--bk-primary)] shadow-sm font-semibold'
                      : 'text-[var(--bk-text-2)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {mode === 'month' && (
              <div className="flex items-center gap-1 text-sm font-semibold">
                <button
                  onClick={() => setMonthCursor((d) => d.subtract(1, 'month'))}
                  className="p-1.5 rounded hover:bg-[var(--bk-fill-1)]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2">{monthCursor.format('YYYY年M月')}</span>
                <button
                  onClick={() => setMonthCursor((d) => d.add(1, 'month'))}
                  className="p-1.5 rounded hover:bg-[var(--bk-fill-1)]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {mode === 'year' && (
              <div className="flex items-center gap-1 text-sm font-semibold">
                <button
                  onClick={() => setYearCursor((d) => d.subtract(1, 'year'))}
                  className="p-1.5 rounded hover:bg-[var(--bk-fill-1)]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2">{yearCursor.format('YYYY年')}</span>
                <button
                  onClick={() => setYearCursor((d) => d.add(1, 'year'))}
                  className="p-1.5 rounded hover:bg-[var(--bk-fill-1)]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {mode === 'custom' && (
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2.5 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                />
                <span className="text-[var(--bk-text-3)]">至</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2.5 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                />
              </div>
            )}
          </div>

          {/* 多账本选择器 */}
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setBookDropdownOpen((o) => !o)}
              className="px-3 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] text-xs font-medium text-[var(--bk-text-1)] flex items-center gap-2"
            >
              <span>
                {selectedBookIds.length === 0
                  ? '未选择账本'
                  : allSelected
                  ? `全部账本 (${visibleBooks.length})`
                  : `已选 ${selectedBookIds.length} 个账本`}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--bk-text-3)]" />
            </button>

            {bookDropdownOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-[var(--bk-surface)] border border-[var(--bk-line)] rounded-[10px] shadow-lg p-2 z-30 space-y-1">
                <button
                  type="button"
                  onClick={toggleAllBooks}
                  className="w-full px-2.5 py-1.5 text-left text-xs font-semibold text-[var(--bk-primary)] hover:bg-[var(--bk-primary-soft)] rounded-[6px]"
                >
                  {allSelected ? '取消全选 (回退当前账本)' : '全选所有账本'}
                </button>
                <div className="border-t border-[var(--bk-line-2)] my-1" />
                {visibleBooks.map((b) => {
                  const checked = bookSet.has(b.accountBookId);
                  return (
                    <label
                      key={b.accountBookId}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] hover:bg-[var(--bk-fill-1)] text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          commitSelection(
                            selectedBookIds.includes(b.accountBookId)
                              ? selectedBookIds.filter((id) => id !== b.accountBookId)
                              : [...selectedBookIds, b.accountBookId]
                          )
                        }
                        className="accent-[var(--bk-primary)]"
                      />
                      <span className="truncate">{b.bookName}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 汇总卡片 */}
        <div className="bg-[var(--bk-surface)] rounded-[12px] p-5 border border-[var(--bk-line)] space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="p-3.5 rounded-[10px] bg-[var(--bk-fill-1)]">
              <div className="text-xs text-[var(--bk-text-3)] mb-1">总支出</div>
              <div className="text-2xl font-bold text-[var(--color-expense)] tabular-nums">
                ¥{formatMoney(summary.expense)}
              </div>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[var(--bk-fill-1)]">
              <div className="text-xs text-[var(--bk-text-3)] mb-1">总收入</div>
              <div className="text-2xl font-bold text-[var(--color-income)] tabular-nums">
                ¥{formatMoney(summary.income)}
              </div>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[var(--bk-fill-1)]">
              <div className="text-xs text-[var(--bk-text-3)] mb-1">结余</div>
              <div className="text-2xl font-bold text-[var(--bk-text-1)] tabular-nums">
                {summary.balance < 0 ? '-' : ''}¥{formatMoney(Math.abs(summary.balance))}
              </div>
            </div>
          </div>

          <div className="flex justify-center">
            <button
              onClick={() => setShowMoreSummary((v) => !v)}
              className="text-xs text-[var(--bk-primary)] hover:underline flex items-center gap-1 font-medium"
            >
              <span>{showMoreSummary ? '收起详情' : '查看更多'}</span>
              {showMoreSummary ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {showMoreSummary && (
            <div className="grid grid-cols-4 gap-3 pt-3 border-t border-[var(--bk-line-2)] text-xs">
              <div className="p-3 rounded-[8px] bg-[var(--bk-fill-1)] space-y-1">
                <div className="font-semibold text-[var(--bk-text-2)]">{summary.avgLabel}统计</div>
                <div className="flex justify-between">
                  <span className="text-[var(--bk-text-3)]">{summary.avgLabel}支出</span>
                  <span className="tabular-nums font-medium">¥{formatMoney(summary.avgExpense)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--bk-text-3)]">{summary.avgLabel}收入</span>
                  <span className="tabular-nums font-medium">¥{formatMoney(summary.avgIncome)}</span>
                </div>
              </div>

              <div className="p-3 rounded-[8px] bg-[var(--bk-fill-1)] space-y-1">
                <div className="font-semibold text-[var(--bk-text-2)]">资金往来</div>
                <div className="flex justify-between">
                  <span className="text-[var(--bk-text-3)]">转账 / 还款</span>
                  <span className="tabular-nums font-medium">
                    ¥{formatMoney(summary.transferTotal)} / ¥{formatMoney(summary.repayTransferTotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--bk-text-3)]">借出 / 借入</span>
                  <span className="tabular-nums font-medium">
                    ¥{formatMoney(summary.lendOut)} / ¥{formatMoney(summary.borrowIn)}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-[8px] bg-[var(--bk-fill-1)] space-y-1">
                <div className="font-semibold text-[var(--bk-text-2)]">报销退款</div>
                <div className="flex justify-between">
                  <span className="text-[var(--bk-text-3)]">报销(已/待)</span>
                  <span className="tabular-nums font-medium">
                    ¥{formatMoney(summary.reimbSettled)} / ¥{formatMoney(summary.reimbPending)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--bk-text-3)]">累计退款</span>
                  <span className="tabular-nums font-medium">¥{formatMoney(summary.refundTotal)}</span>
                </div>
              </div>

              <div className="p-3 rounded-[8px] bg-[var(--bk-fill-1)] space-y-1">
                <div className="font-semibold text-[var(--bk-text-2)]">优惠信息</div>
                <div className="flex justify-between">
                  <span className="text-[var(--bk-text-3)]">累计优惠减免</span>
                  <span className="tabular-nums font-semibold text-[#F3852F]">
                    ¥{formatMoney(summary.discountTotal)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 本月预算执行进度（仅月视图 + 在线） */}
        {mode === 'month' && backendOnline && (
          <div className="bg-[var(--bk-surface)] rounded-[12px] p-5 border border-[var(--bk-line)] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Target className="w-4 h-4 text-[var(--bk-primary)] shrink-0" />
                <h3 className="text-sm font-semibold text-[var(--bk-text-1)] truncate">本月预算执行进度</h3>
                {selectedBookIds.length > 1 && (
                  <span className="text-[11px] text-[var(--bk-text-3)] shrink-0">
                    （{data.accountBooks.find((b) => b.accountBookId === (selectedBookIds[0] ?? currentBookId))?.bookName ?? `账本 ${selectedBookIds[0]}`}）
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('yimu:open-budget'))}
                className="shrink-0 px-3 py-1.5 rounded-[8px] text-xs font-medium border border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)] hover:text-[var(--bk-primary)] transition-colors"
              >
                管理预算
              </button>
            </div>

            {!budgetStatus?.totalBudget && (!budgetStatus?.categories || budgetStatus.categories.length === 0) ? (
              <div className="rounded-[10px] border border-dashed border-[var(--bk-line)] py-6 text-center text-xs text-[var(--bk-text-3)]">
                暂未设置本月预算，点击右上角「管理预算」开始配置
              </div>
            ) : (
              <div className="space-y-4">
                {budgetStatus?.totalBudget && (() => {
                  const tb = budgetStatus.totalBudget;
                  const color = statsBudgetColor(tb.status);
                  const pctWidth = Math.min(100, Math.max(0, tb.percent));
                  const badgeText =
                    tb.status === 'exceeded' ? '已超支' : tb.status === 'warning' ? '接近预警' : null;
                  return (
                    <div className="p-3.5 rounded-[10px] bg-[var(--bk-fill-1)] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--bk-text-1)]">月总预算</span>
                          {badgeText && (
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                              style={{
                                backgroundColor: tb.status === 'exceeded' ? '#FEECEE' : '#FFF6E5',
                                color,
                              }}
                            >
                              {badgeText}
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-bold tabular-nums" style={{ color }}>
                          {tb.percent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[var(--bk-fill-2)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pctWidth}%`, backgroundColor: color }}
                        />
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                        <div>
                          <span className="text-[var(--bk-text-3)] mr-1">已用</span>
                          <span className="font-semibold text-[var(--bk-text-1)]">¥{formatMoney(tb.spent)}</span>
                        </div>
                        <div>
                          <span className="text-[var(--bk-text-3)] mr-1">预算</span>
                          <span className="font-semibold text-[var(--bk-text-1)]">¥{formatMoney(tb.amount)}</span>
                        </div>
                        <div>
                          <span className="text-[var(--bk-text-3)] mr-1">剩余</span>
                          <span
                            className="font-semibold"
                            style={{ color: tb.remaining < 0 ? '#E5484D' : 'var(--bk-text-1)' }}
                          >
                            {tb.remaining < 0 ? '-' : ''}¥{formatMoney(Math.abs(tb.remaining))}
                          </span>
                        </div>
                        <div>
                          <span className="text-[var(--bk-text-3)] mr-1">
                            日均可用{budgetStatus.daysRemaining > 0 ? `（剩${budgetStatus.daysRemaining}天）` : ''}
                          </span>
                          <span className="font-semibold text-[var(--bk-text-1)]">
                            ¥{formatMoney(tb.dailyAllowance ?? 0)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {budgetStatus?.categories && budgetStatus.categories.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {budgetStatus.categories.map((cat) => {
                      const color = statsBudgetColor(cat.status);
                      const pctWidth = Math.min(100, Math.max(0, cat.percent));
                      return (
                        <div
                          key={cat.id}
                          onClick={() => {
                            setActiveBillId(null);
                            setSortMode('time');
                            setDrillTarget({
                              kind: 'expense_category',
                              label: cat.categoryName,
                              isSecondary: false,
                            });
                          }}
                          className="p-3 rounded-[10px] border border-[var(--bk-line)] hover:border-[var(--bk-primary)] hover:bg-[var(--bk-fill-1)]/60 cursor-pointer transition-colors space-y-2"
                          title={`点击查看「${cat.categoryName}」支出明细`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--bk-text-1)] truncate">
                              {cat.categoryName || `分类 ${cat.parentCategoryId}`}
                            </span>
                            <span className="font-semibold tabular-nums shrink-0" style={{ color }}>
                              {cat.percent.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[var(--bk-fill-2)] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ width: `${pctWidth}%`, backgroundColor: color }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-[var(--bk-text-3)] tabular-nums">
                            <span>
                              已用 ¥{formatMoney(cat.spent)} / ¥{formatMoney(cat.amount)}
                            </span>
                            <span style={{ color: cat.remaining < 0 ? '#E5484D' : undefined }}>
                              {cat.remaining < 0
                                ? `超支 ¥${formatMoney(Math.abs(cat.remaining))}`
                                : `剩 ¥${formatMoney(cat.remaining)}`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 图表 1：收支趋势 AreaChart */}
        <div className="bg-[var(--bk-surface)] rounded-[12px] p-5 border border-[var(--bk-line)]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[var(--bk-text-1)]">收支趋势</h3>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: expenseStroke }} />
                支出
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: incomeStroke }} />
                收入
              </span>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={expenseStroke} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={expenseStroke} stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="incGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={incomeStroke} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={incomeStroke} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef0f2" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8a919f' }} />
                <YAxis tick={{ fontSize: 11, fill: '#8a919f' }} />
                <Tooltip
                  formatter={(value: number, name: string) => [
                    `¥${formatMoney(value)}`,
                    name === 'expense' ? '支出' : '收入',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="expense"
                  stroke={expenseStroke}
                  strokeWidth={2}
                  fill="url(#expGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="income"
                  stroke={incomeStroke}
                  strokeWidth={2}
                  fill="url(#incGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 图表 2 & 3：支出分类环图 + 收入分类环图 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 支出分类环图 */}
          <div className="bg-[var(--bk-surface)] rounded-[12px] p-5 border border-[var(--bk-line)]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[var(--bk-text-1)]">支出分类</h3>
              <div className="flex items-center gap-3 text-xs text-[var(--bk-text-2)]">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={expSecondary}
                    onChange={(e) => setExpSecondary(e.target.checked)}
                    className="accent-[var(--bk-primary)]"
                  />
                  二级分类
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={expFilterSmall}
                    onChange={(e) => setExpFilterSmall(e.target.checked)}
                    className="accent-[var(--bk-primary)]"
                  />
                  过滤&lt;1%
                </label>
              </div>
            </div>
            {expensePie.items.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-[var(--bk-text-3)]">暂无支出数据</div>
            ) : (
              <div className="grid grid-cols-2 gap-3 items-center">
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={expensePie.items}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={76}
                        paddingAngle={1.5}
                        style={{ cursor: 'pointer' }}
                        onClick={(entry) =>
                          openCategoryDrill(false, (entry as { name?: string }).name || '', expSecondary)
                        }
                      >
                        {expensePie.items.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: number) => `¥${formatMoney(v)}`} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                  {expensePie.items.map((item) => (
                    <div
                      key={item.name}
                      onClick={() => openCategoryDrill(false, item.name, expSecondary)}
                      className="flex items-center justify-between text-xs px-1.5 py-1 rounded-[6px] hover:bg-[var(--bk-fill-1)] cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="truncate text-[var(--bk-text-1)]">{item.name}</span>
                        <span className="text-[var(--bk-text-3)] shrink-0">({item.count}笔)</span>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <span className="font-semibold text-[var(--bk-text-1)]">¥{formatMoney(item.value)}</span>
                        <span className="text-[var(--bk-text-3)] ml-1.5">{item.percent.toFixed(1)}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 收入分类环图 */}
          <div className="bg-[var(--bk-surface)] rounded-[12px] p-5 border border-[var(--bk-line)]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[var(--bk-text-1)]">收入分类</h3>
              <div className="flex items-center gap-3 text-xs text-[var(--bk-text-2)]">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={incSecondary}
                    onChange={(e) => setIncSecondary(e.target.checked)}
                    className="accent-[var(--bk-primary)]"
                  />
                  二级分类
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={incFilterSmall}
                    onChange={(e) => setIncFilterSmall(e.target.checked)}
                    className="accent-[var(--bk-primary)]"
                  />
                  过滤&lt;1%
                </label>
              </div>
            </div>
            {incomePie.items.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-[var(--bk-text-3)]">暂无收入数据</div>
            ) : (
              <div className="grid grid-cols-2 gap-3 items-center">
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={incomePie.items}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={76}
                        paddingAngle={1.5}
                        style={{ cursor: 'pointer' }}
                        onClick={(entry) =>
                          openCategoryDrill(true, (entry as { name?: string }).name || '', incSecondary)
                        }
                      >
                        {incomePie.items.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: number) => `¥${formatMoney(v)}`} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                  {incomePie.items.map((item) => (
                    <div
                      key={item.name}
                      onClick={() => openCategoryDrill(true, item.name, incSecondary)}
                      className="flex items-center justify-between text-xs px-1.5 py-1 rounded-[6px] hover:bg-[var(--bk-fill-1)] cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="truncate text-[var(--bk-text-1)]">{item.name}</span>
                        <span className="text-[var(--bk-text-3)] shrink-0">({item.count}笔)</span>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <span className="font-semibold text-[var(--bk-text-1)]">¥{formatMoney(item.value)}</span>
                        <span className="text-[var(--bk-text-3)] ml-1.5">{item.percent.toFixed(1)}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 图表 4：标签占比环图 + 明细 */}
        <div className="bg-[var(--bk-surface)] rounded-[12px] p-5 border border-[var(--bk-line)]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[var(--bk-text-1)]">标签占比与明细</h3>
            <span className="text-xs text-[var(--bk-text-3)]">
              标签累计口径总计：¥{formatMoney(tagPie.total)}
            </span>
          </div>
          {tagPie.items.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-[var(--bk-text-3)]">
              当前范围内暂无带标签账单
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={tagPie.items}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={1.5}
                      style={{ cursor: 'pointer' }}
                      onClick={(entry) => {
                        const item = entry as { tagId?: number; name?: string };
                        openTagDrill(item.tagId ?? 0, item.name || '');
                      }}
                    >
                      {tagPie.items.map((entry) => (
                        <Cell key={entry.tagId} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: number) => `¥${formatMoney(v)}`} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="md:col-span-2 max-h-52 overflow-y-auto divide-y divide-[var(--bk-line-2)]">
                {tagPie.items.map((item) => (
                  <div
                    key={item.tagId}
                    onClick={() => openTagDrill(item.tagId, item.name)}
                    className="py-2 flex items-center justify-between text-xs px-1.5 rounded-[6px] hover:bg-[var(--bk-fill-1)] cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="font-medium text-[var(--bk-text-1)]">#{item.name}</span>
                      <span className="text-[var(--bk-text-3)]">{item.count} 笔</span>
                    </div>
                    <div className="flex items-center gap-4 tabular-nums">
                      <span className="text-[var(--color-expense)]">支 ¥{formatMoney(item.expense)}</span>
                      <span className="text-[var(--color-income)]">收 ¥{formatMoney(item.income)}</span>
                      <span className="font-semibold text-[var(--bk-text-1)] w-14 text-right">
                        {item.percent.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 右侧 日/月报表面板 (custom 模式隐藏) */}
      {mode !== 'custom' && (
        <aside className="w-[400px] xl:w-[432px] shrink-0 h-full bg-[var(--bk-surface)] border-l border-[var(--bk-line)] flex flex-col overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[var(--bk-line)] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--bk-text-1)]">
              {mode === 'month' ? '日报表' : '月报表'}
            </h3>
            <span className="text-xs text-[var(--bk-text-3)]">正序无分页</span>
          </div>
          <div
            className={`${REPORT_GRID} py-2 bg-[var(--bk-fill-1)] text-xs font-medium text-[var(--bk-text-3)] border-b border-[var(--bk-line-2)]`}
          >
            <span>日期</span>
            <span className="text-right whitespace-nowrap tabular-nums">收入</span>
            <span className="text-right whitespace-nowrap tabular-nums">支出</span>
            <span className="text-right whitespace-nowrap tabular-nums">结余</span>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[var(--bk-line-2)]">
            {reportRows.map((row) => (
              <div
                key={row.key}
                onClick={() => openPeriodDrill(row.key, row.label)}
                className={`${REPORT_GRID} py-2.5 text-xs hover:bg-[var(--bk-fill-1)] cursor-pointer transition-colors`}
              >
                <span className="text-[var(--bk-text-2)] font-medium whitespace-nowrap tabular-nums">
                  {row.label}
                </span>
                <span className="text-right whitespace-nowrap tabular-nums text-[var(--color-income)]">
                  {row.income > 0 ? formatMoney(row.income) : '0.00'}
                </span>
                <span className="text-right whitespace-nowrap tabular-nums text-[var(--color-expense)]">
                  {row.expense > 0 ? formatMoney(row.expense) : '0.00'}
                </span>
                <span className="text-right whitespace-nowrap tabular-nums text-[var(--bk-text-1)] font-medium">
                  {row.balance < 0 ? '-' : ''}
                  {formatMoney(Math.abs(row.balance))}
                </span>
              </div>
            ))}
          </div>
          {/* 底部合计：sticky 常驻，与上方共用同一 4 列网格 */}
          <div
            className={`${REPORT_GRID} sticky bottom-0 py-2.5 text-xs font-semibold border-t border-[var(--bk-line)] bg-[var(--bk-fill-1)] shrink-0`}
          >
            <span className="text-[var(--bk-text-2)] whitespace-nowrap">合计</span>
            <span className="text-right whitespace-nowrap tabular-nums text-[var(--color-income)]">
              {reportTotals.income > 0 ? formatMoney(reportTotals.income) : '0.00'}
            </span>
            <span className="text-right whitespace-nowrap tabular-nums text-[var(--color-expense)]">
              {reportTotals.expense > 0 ? formatMoney(reportTotals.expense) : '0.00'}
            </span>
            <span className="text-right whitespace-nowrap tabular-nums text-[var(--bk-text-1)]">
              {reportTotals.balance < 0 ? '-' : ''}
              {formatMoney(Math.abs(reportTotals.balance))}
            </span>
          </div>
        </aside>
      )}
    </div>

    {/* 统计下钻明细抽屉 */}
    {drillTarget && (
      <div
        className="fixed inset-0 z-50 flex justify-end bg-black/30"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) closeDrill();
        }}
      >
        <div
          className="w-[540px] max-w-[92vw] h-full bg-[var(--bk-surface)] shadow-2xl flex flex-col"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-4 border-b border-[var(--bk-line)] flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              {activeBillId !== null && (
                <button
                  onClick={() => setActiveBillId(null)}
                  className="mb-2 text-xs font-medium text-[var(--bk-primary)] hover:underline flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  返回明细列表
                </button>
              )}
              <h3 className="text-base font-semibold text-[var(--bk-text-1)] truncate">{drillTitle}</h3>
              <p className="text-xs text-[var(--bk-text-3)] mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span>
                  共 <strong className="text-[var(--bk-text-2)]">{drillSummary.count}</strong> 笔
                </span>
                <span className="text-[var(--color-expense)]">支出 ¥{formatMoney(drillSummary.expense)}</span>
                <span className="text-[var(--color-income)]">收入 ¥{formatMoney(drillSummary.income)}</span>
                <span className="text-[var(--bk-text-2)]">
                  结余 {drillSummary.balance < 0 ? '-' : ''}¥{formatMoney(Math.abs(drillSummary.balance))}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 pt-0.5">
              {activeBillId === null && (
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as 'time' | 'amount')}
                  className="px-2 py-1.5 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                >
                  <option value="time">按时间降序</option>
                  <option value="amount">按金额降序</option>
                </select>
              )}
              <button
                onClick={closeDrill}
                className="p-1.5 rounded-lg hover:bg-[var(--bk-fill-1)] text-[var(--bk-text-3)]"
                title="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-hidden">
            {activeBillId !== null ? (
              <div className="h-full overflow-y-auto">
                <BillDetailPanel overrideItem={{ kind: 'bill', id: activeBillId }} />
              </div>
            ) : drillBills.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[var(--bk-text-3)] px-6 text-center">
                当前统计区间与所选账本下暂无命中账单
              </div>
            ) : (
              <div className="h-full overflow-y-auto divide-y divide-[var(--bk-line-2)]">
                {drillBills.map((b) => {
                  const isInc = isIncomeBill(b);
                  const { title, subCategory, timeText } = getBillDisplayTexts(
                    b,
                    parentCategoryMap,
                    childCategoryMap,
                    preferences
                  );
                  const bookName =
                    data.accountBooks.find((bk) => bk.accountBookId === b.accountBookId)?.bookName || '';
                  return (
                    <div
                      key={b.billId}
                      onClick={() => setActiveBillId(b.billId)}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bk-fill-1)] cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <CategoryBadge parentCategoryId={b.parentCategoryId} label={title} />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[var(--bk-text-1)] truncate">{title}</div>
                          <div className="text-xs text-[var(--bk-text-3)] truncate">
                            {dayjs(b.time).format('YYYY-MM-DD HH:mm')}
                            {timeText ? ` ${timeText}` : ''}
                            {subCategory ? ` · ${subCategory}` : ''}
                            {bookName ? ` · ${bookName}` : ''}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`text-sm font-semibold tabular-nums shrink-0 ${
                          b.notIntoTotal
                            ? 'text-[var(--bk-text-2)]'
                            : isInc
                            ? 'text-[var(--color-income)]'
                            : 'text-[var(--color-expense)]'
                        }`}
                      >
                        {isInc ? '+' : '-'}¥{formatMoney(Math.abs(b.cost))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    )}
    </>
  );
};
