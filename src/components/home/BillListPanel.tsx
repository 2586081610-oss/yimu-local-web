import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, HandCoins, ListChecks, TrendingUp, X } from 'lucide-react';
import { useLedger } from '../../store/LedgerContext';
import {
  formatDayHeader,
  formatMoney,
  getBillDisplayTexts,
  getBillReimbursedAmount,
  isIncomeBill,
  round2,
} from '../../utils/format';
import { LendType, TimelineItem } from '../../types/domain';
import { CategoryBadge } from '../CategoryBadge';
import { BatchBillActionBar } from '../BatchBillActionBar';

const DAY_HEADER_HEIGHT = 40;
const ENTRY_ROW_HEIGHT = 56;
const OVERSCAN = 12;

type WindowMode = 'month' | '30d' | '180d' | 'all';
type DayGroup = { items: TimelineItem[]; income: number; expense: number };
type VirtualRow =
  | { kind: 'header'; key: string; dayKey: string; group: DayGroup; offset: number; height: number }
  | { kind: 'item'; key: string; item: TimelineItem; offset: number; height: number };

const WINDOW_OPTIONS: Array<{ id: WindowMode; label: string }> = [
  { id: 'month', label: '按月' },
  { id: '30d', label: '近30天' },
  { id: '180d', label: '近半年' },
  { id: 'all', label: '全部流水' },
];

/** 二分查找第一条底部超过 top 的虚拟行索引 */
function findFirstVisible(rows: VirtualRow[], top: number): number {
  let lo = 0;
  let hi = rows.length - 1;
  let ans = rows.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const row = rows[mid];
    if (row.offset + row.height > top) {
      ans = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return ans;
}

export const BillListPanel: React.FC = () => {
  const {
    data,
    currentBook,
    currentBookId,
    currentAssetId,
    setCurrentAssetId,
    currentTagId,
    setCurrentTagId,
    selectedItem,
    setSelectedItem,
    preferences,
    parentCategoryMap,
    childCategoryMap,
    assetMap,
    tagMap,
    refundMap,
    reimbursementMap,
    backendOnline,
  } = useLedger();

  const [windowMode, setWindowMode] = useState<WindowMode>('month');
  const [monthCursor, setMonthCursor] = useState(() => dayjs().startOf('month'));
  const [recentDays, setRecentDays] = useState(30);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedBillIds, setSelectedBillIds] = useState<number[]>([]);

  // 视口虚拟化状态
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);
  const scrollRef = useRef<HTMLDivElement>(null);

  // 合并 bills / transfers / lends / stockInfos
  const timelineItems = useMemo(() => {
    const list: TimelineItem[] = [];
    const showTransfer = currentAssetId !== null || !currentBook.notShowTransfer;
    const showStock = currentAssetId !== null || !currentBook.notShowStock;

    // 关联的 billId 集合，用于在资产视图中去重
    const linkedBillIds = new Set<number>();
    if (currentAssetId !== null) {
      data.transfers.forEach((t) => {
        if (t.billId) linkedBillIds.add(t.billId);
      });
      data.lends.forEach((l) => {
        if (l.billId) linkedBillIds.add(l.billId);
      });
    }

    for (const b of data.bills) {
      if (b.accountBookId !== currentBookId && currentAssetId === null) continue;
      if (currentAssetId !== null) {
        if (b.assetId !== currentAssetId) continue;
        if (linkedBillIds.has(b.billId)) continue;
      }
      if (currentTagId !== null && !(b.tags || []).includes(currentTagId)) continue;
      list.push({ kind: 'bill', id: b.billId, time: b.time, data: b });
    }

    if (showTransfer && currentTagId === null) {
      for (const t of data.transfers) {
        if (currentAssetId === null && t.accountBookId !== currentBookId) continue;
        if (currentAssetId !== null && t.fromAssetId !== currentAssetId && t.toAssetId !== currentAssetId) continue;
        list.push({ kind: 'transfer', id: t.transferId, time: t.time, data: t });
      }
      for (const l of data.lends) {
        if (currentAssetId === null && l.accountBookId !== currentBookId) continue;
        if (currentAssetId !== null && l.assetId !== currentAssetId && l.repaymentAssetId !== currentAssetId) continue;
        list.push({ kind: 'lend', id: l.lendId, time: l.time, data: l });
      }
    }

    if (showStock && currentTagId === null) {
      for (const s of data.stockInfos) {
        if (currentAssetId === null && s.accountBookId !== currentBookId) continue;
        list.push({ kind: 'stock', id: s.stockInfoId, time: s.time, data: s });
      }
    }

    list.sort((a, b) => b.time - a.time);
    return list;
  }, [data, currentBook, currentBookId, currentAssetId, currentTagId]);

  // 按窗口模式裁剪
  const visibleItems = useMemo(() => {
    if (windowMode === 'month') {
      const mStart = monthCursor.startOf('month').valueOf();
      const mEnd = monthCursor.endOf('month').valueOf();
      return timelineItems.filter((it) => it.time >= mStart && it.time <= mEnd);
    }
    if (windowMode === 'all') return timelineItems;
    const days = windowMode === '30d' ? recentDays : 180;
    const cutoff = dayjs().subtract(days, 'day').startOf('day').valueOf();
    return timelineItems.filter((it) => it.time >= cutoff);
  }, [timelineItems, windowMode, monthCursor, recentDays]);

  // 顶部汇总（常规排除 notIntoTotal 与 reimbursement）
  const monthSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const it of visibleItems) {
      if (it.kind !== 'bill') continue;
      const b = it.data;
      if (currentAssetId === null && (b.notIntoTotal || b.reimbursement)) continue;
      const abs = Math.abs(b.cost);
      if (isIncomeBill(b)) income += abs;
      else expense += abs;
    }
    income = round2(income);
    expense = round2(expense);
    return { income, expense, balance: round2(income - expense) };
  }, [visibleItems, currentAssetId]);

  // 按日分组 + 日头收/支汇总
  const groupedDays = useMemo(() => {
    const map = new Map<string, DayGroup>();
    for (const it of visibleItems) {
      const dayKey = dayjs(it.time).format('YYYY-MM-DD');
      let grp = map.get(dayKey);
      if (!grp) {
        grp = { items: [], income: 0, expense: 0 };
        map.set(dayKey, grp);
      }
      grp.items.push(it);

      if (it.kind === 'bill') {
        const b = it.data;
        if (currentAssetId === null && (b.notIntoTotal || b.reimbursement)) continue;
        const abs = Math.abs(b.cost);
        if (isIncomeBill(b)) grp.income = round2(grp.income + abs);
        else grp.expense = round2(grp.expense + abs);
      } else if (currentAssetId !== null) {
        if (it.kind === 'transfer') {
          if (it.data.toAssetId === currentAssetId) grp.income = round2(grp.income + it.data.amount);
          if (it.data.fromAssetId === currentAssetId) grp.expense = round2(grp.expense + it.data.amount);
        } else if (it.kind === 'lend') {
          const l = it.data;
          // 关联手续费/利息账单已在分组内时跳过，避免重复计入
          if (l.billId && grp.items.some((x) => x.kind === 'bill' && x.data.billId === l.billId)) continue;
          if (l.repaymentAssetId === currentAssetId) {
            const isInflow = l.type === LendType.LEND_COLLECTION || l.type === LendType.BORROW;
            if (isInflow) grp.income = round2(grp.income + l.amount);
            else grp.expense = round2(grp.expense + l.amount);
          }
        }
      }
    }
    return Array.from(map.entries());
  }, [visibleItems, currentAssetId]);

  // 扁平化为虚拟行：日头 40px / 条目 56px，并预计算累计偏移
  const { virtualRows, totalHeight } = useMemo(() => {
    const rows: VirtualRow[] = [];
    let offset = 0;
    for (const [dayKey, group] of groupedDays) {
      rows.push({
        kind: 'header',
        key: `header-${dayKey}`,
        dayKey,
        group,
        offset,
        height: DAY_HEADER_HEIGHT,
      });
      offset += DAY_HEADER_HEIGHT;
      for (const item of group.items) {
        rows.push({
          kind: 'item',
          key: `${item.kind}-${item.id}`,
          item,
          offset,
          height: ENTRY_ROW_HEIGHT,
        });
        offset += ENTRY_ROW_HEIGHT;
      }
    }
    return { virtualRows: rows, totalHeight: offset };
  }, [groupedDays]);

  // 视口高度：ResizeObserver，降级到 window resize
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setViewportHeight(el.clientHeight || 600);
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // 当前筛选与窗口下的普通账单 ID（排除转账/借贷/理财）
  const selectableBillIds = useMemo(() => {
    const seen = new Set<number>();
    const ids: number[] = [];
    for (const it of visibleItems) {
      if (it.kind === 'bill' && !seen.has(it.data.billId)) {
        seen.add(it.data.billId);
        ids.push(it.data.billId);
      }
    }
    return ids;
  }, [visibleItems]);
  const selectableBillIdSet = useMemo(() => new Set(selectableBillIds), [selectableBillIds]);
  const selectedBillIdSet = useMemo(() => new Set(selectedBillIds), [selectedBillIds]);

  const toggleSelectBill = (billId: number) => {
    setSelectedBillIds((prev) => {
      const next = new Set(prev);
      if (next.has(billId)) next.delete(billId);
      else next.add(billId);
      return Array.from(next);
    });
  };

  const handleSelectAll = () => {
    setSelectedBillIds(Array.from(new Set(selectableBillIds)));
  };

  const handleClearSelection = () => {
    setSelectedBillIds([]);
  };

  const handleExitBatchMode = () => {
    setBatchMode(false);
    setSelectedBillIds([]);
  };

  // 演示模式或离线时自动退出批量模式
  useEffect(() => {
    if (!backendOnline) {
      setBatchMode(false);
      setSelectedBillIds([]);
    }
  }, [backendOnline]);

  // 切换账本/账户/标签/窗口模式时安全重置滚动位置并清空多选
  useEffect(() => {
    setScrollTop(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setSelectedBillIds([]);
  }, [currentBookId, currentAssetId, currentTagId, windowMode, monthCursor]);

  // 列表变化后自动剔除已不存在的 billId
  useEffect(() => {
    setSelectedBillIds((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((id) => selectableBillIdSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [selectableBillIdSet]);

  const firstIdx = findFirstVisible(virtualRows, scrollTop);
  const startIdx = Math.max(0, firstIdx - OVERSCAN);
  const endIdx = Math.min(
    virtualRows.length,
    findFirstVisible(virtualRows, scrollTop + viewportHeight) + OVERSCAN
  );
  const visibleRows = virtualRows.slice(startIdx, endIdx);

  // 近30天触底自动 +30 天（仅当还有更早数据）
  const earliestTime = timelineItems.length > 0 ? timelineItems[timelineItems.length - 1].time : null;
  const cutoff30 = dayjs().subtract(recentDays, 'day').startOf('day').valueOf();
  const canExtendRecent = windowMode === '30d' && earliestTime !== null && earliestTime < cutoff30;

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    setScrollTop(el.scrollTop);
    if (canExtendRecent && el.scrollTop + el.clientHeight >= el.scrollHeight - 160) {
      setRecentDays((d) => d + 30);
    }
  };

  // 近30天窗口内为空但存在历史流水 → 一键跳到最新流水所在月份
  const latestMonth = timelineItems.length > 0 ? dayjs(timelineItems[0].time).format('YYYY-MM') : null;
  const showLatestAnchor = windowMode === '30d' && groupedDays.length === 0 && latestMonth !== null;
  const jumpToLatest = () => {
    if (timelineItems.length === 0) return;
    setMonthCursor(dayjs(timelineItems[0].time).startOf('month'));
    setWindowMode('month');
  };

  const lendLabel = (t: LendType) => {
    switch (t) {
      case LendType.LEND:
        return '借出';
      case LendType.LEND_COLLECTION:
        return '收款';
      case LendType.BORROW:
        return '借入';
      case LendType.BORROW_REPAYMENT:
        return '还款';
      default:
        return '借贷';
    }
  };

  const renderItemRow = (item: TimelineItem, top: number) => {
    const style: React.CSSProperties = {
      position: 'absolute',
      top,
      left: 0,
      right: 0,
      height: ENTRY_ROW_HEIGHT,
    };

    if (item.kind === 'bill') {
      const b = item.data;
      const isSelected = selectedItem?.kind === 'bill' && selectedItem.id === b.billId;
      const isChecked = selectedBillIdSet.has(b.billId);
      const isInc = isIncomeBill(b);
      const { title, subCategory, timeText } = getBillDisplayTexts(
        b,
        parentCategoryMap,
        childCategoryMap,
        preferences
      );
      const assetName = b.assetId > 0 ? assetMap.get(b.assetId)?.assetName : '';
      const rf = refundMap.get(b.billId);
      const settledReimb = getBillReimbursedAmount(b, reimbursementMap);
      const subParts = [timeText, assetName, subCategory].filter(Boolean);

      return (
        <div
          key={`bill-${b.billId}`}
          style={style}
          onClick={(e) => {
            if (batchMode) {
              e.stopPropagation();
              toggleSelectBill(b.billId);
              return;
            }
            setSelectedItem({ kind: 'bill', id: b.billId });
          }}
          className={`h-full px-3.5 flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
            batchMode
              ? isChecked
                ? 'bg-[var(--bk-primary-soft-2)]'
                : 'hover:bg-[var(--bk-fill-1)]'
              : isSelected
              ? 'bg-[var(--bk-primary-soft)]'
              : 'hover:bg-[var(--bk-fill-1)]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {batchMode && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSelectBill(b.billId);
                }}
                aria-label={isChecked ? '取消选择该账单' : '选择该账单'}
                aria-pressed={isChecked}
                className={`w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                  isChecked
                    ? 'bg-[var(--bk-primary)] border-[var(--bk-primary)] text-white'
                    : 'border-[var(--bk-text-3)] bg-[var(--bk-surface)] hover:border-[var(--bk-primary)]'
                }`}
              >
                {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
              </button>
            )}
            <CategoryBadge
              parentCategoryId={b.parentCategoryId}
              label={title}
              active={batchMode ? isChecked : isSelected}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-medium text-[var(--bk-text-1)] truncate">{title}</span>
                {b.discountNumber && b.discountNumber > 0 ? (
                  <span className="px-1 py-0.2 rounded text-[10px] font-medium bg-[#FFF3E8] text-[#F3852F] shrink-0">
                    惠{b.discountNumber}
                  </span>
                ) : null}
                {rf && rf.refundNum > 0 ? (
                  <span className="px-1 py-0.2 rounded text-[10px] font-medium bg-[#E6F7F2] text-[#48AB93] shrink-0">
                    退{rf.refundNum}
                  </span>
                ) : null}
                {b.reimbursement ? (
                  <span
                    className={`px-1 py-0.2 rounded text-[10px] font-medium shrink-0 ${
                      b.reimbursementEnd
                        ? 'bg-[#E6F7F2] text-[#48AB93]'
                        : 'bg-[#FFF3E8] text-[#F3852F]'
                    }`}
                  >
                    {settledReimb > 0 ? `报${settledReimb}` : '待报销'}
                  </span>
                ) : null}
              </div>
              <div className="text-xs text-[var(--bk-text-3)] truncate">
                {subParts.join(' · ') || '无备注'}
              </div>
            </div>
          </div>

          <div
            className={`text-sm font-semibold tabular-nums shrink-0 ${
              b.notIntoTotal
                ? 'text-[#1f2329]'
                : isInc
                ? 'text-[var(--color-income)]'
                : 'text-[var(--color-expense)]'
            }`}
            title={b.notIntoTotal ? '不计入收支' : undefined}
          >
            {isInc ? '+' : '-'}
            {formatMoney(Math.abs(b.cost))}
          </div>
        </div>
      );
    }

    if (item.kind === 'transfer') {
      const t = item.data;
      const isSelected = selectedItem?.kind === 'transfer' && selectedItem.id === t.transferId;
      const fromName = assetMap.get(t.fromAssetId)?.assetName || '账户';
      const toName = assetMap.get(t.toAssetId)?.assetName || '账户';
      return (
        <div
          key={`tr-${t.transferId}`}
          style={style}
          onClick={() => {
            if (batchMode) return;
            setSelectedItem({ kind: 'transfer', id: t.transferId });
          }}
          title={batchMode ? '仅可多选普通账单' : undefined}
          className={`h-full px-3.5 flex items-center justify-between gap-2.5 transition-colors ${
            batchMode
              ? 'opacity-60 cursor-default'
              : isSelected
              ? 'bg-[var(--bk-primary-soft)] cursor-pointer'
              : 'hover:bg-[var(--bk-fill-1)] cursor-pointer'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EBF4FF] text-[#3498DB] flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium text-[var(--bk-text-1)] truncate">
                {t.isRepayment ? '还款' : '转账'} · {fromName} → {toName}
              </div>
              <div className="text-xs text-[var(--bk-text-3)] truncate">
                {preferences.showBillTime ? `${dayjs(t.time).format('HH:mm')} · ` : ''}
                {t.remark || '资金划转'}
              </div>
            </div>
          </div>
          <div className="text-sm font-semibold text-[var(--bk-text-2)] tabular-nums shrink-0">
            ¥{formatMoney(t.amount)}
          </div>
        </div>
      );
    }

    if (item.kind === 'lend') {
      const l = item.data;
      const isSelected = selectedItem?.kind === 'lend' && selectedItem.id === l.lendId;
      const debtAsset = assetMap.get(l.assetId)?.assetName || '债务账户';
      const payAsset = assetMap.get(l.repaymentAssetId)?.assetName || '资金账户';
      return (
        <div
          key={`lend-${l.lendId}`}
          style={style}
          onClick={() => {
            if (batchMode) return;
            setSelectedItem({ kind: 'lend', id: l.lendId });
          }}
          title={batchMode ? '仅可多选普通账单' : undefined}
          className={`h-full px-3.5 flex items-center justify-between gap-2.5 transition-colors ${
            batchMode
              ? 'opacity-60 cursor-default'
              : isSelected
              ? 'bg-[var(--bk-primary-soft)] cursor-pointer'
              : 'hover:bg-[var(--bk-fill-1)] cursor-pointer'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FFF7E8] text-[#e67e22] flex items-center justify-center shrink-0">
              <HandCoins className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium text-[var(--bk-text-1)] truncate">
                {lendLabel(l.type)} · {debtAsset}
              </div>
              <div className="text-xs text-[var(--bk-text-3)] truncate">
                {payAsset} {l.remark ? `· ${l.remark}` : ''}
              </div>
            </div>
          </div>
          <div className="text-sm font-semibold text-[var(--bk-text-2)] tabular-nums shrink-0">
            ¥{formatMoney(l.amount)}
          </div>
        </div>
      );
    }

    return (
      <div
        key={`stock-${item.id}`}
        style={style}
        className={`h-full px-3.5 flex items-center justify-between gap-2.5 ${batchMode ? 'opacity-60' : ''}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#48AB93] flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="text-sm font-medium text-[var(--bk-text-1)] truncate">
            理财变动 {item.data.remark || ''}
          </div>
        </div>
        <div className="text-sm font-semibold text-[var(--bk-text-2)] tabular-nums">
          ¥{formatMoney(item.data.amount)}
        </div>
      </div>
    );
  };

  return (
    <section className="h-full bg-[var(--bk-surface)] border-r border-[var(--bk-line)] flex flex-col overflow-hidden select-none">
      {/* 顶部汇总头 */}
      <div className="p-3.5 border-b border-[var(--bk-line)] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0">
            {windowMode === 'month' && (
              <>
                <button
                  onClick={() => setMonthCursor((m) => m.subtract(1, 'month'))}
                  className="p-1 rounded hover:bg-[var(--bk-fill-1)] text-[var(--bk-text-2)]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-semibold text-[var(--bk-text-1)] px-1 whitespace-nowrap">
                  {monthCursor.format('YYYY年M月')}
                </span>
                <button
                  onClick={() => setMonthCursor((m) => m.add(1, 'month'))}
                  className="p-1 rounded hover:bg-[var(--bk-fill-1)] text-[var(--bk-text-2)]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
            {windowMode === '30d' && (
              <span className="text-sm font-semibold text-[var(--bk-text-1)] whitespace-nowrap">
                近 {recentDays} 天流水
              </span>
            )}
            {windowMode === '180d' && (
              <span className="text-sm font-semibold text-[var(--bk-text-1)] whitespace-nowrap">近半年流水</span>
            )}
            {windowMode === 'all' && (
              <span className="text-sm font-semibold text-[var(--bk-text-1)] whitespace-nowrap">全部流水</span>
            )}
          </div>

          <button
            type="button"
            disabled={!backendOnline}
            onClick={() => {
              if (batchMode) handleExitBatchMode();
              else setBatchMode(true);
            }}
            title={!backendOnline ? '批量操作仅本地库模式支持' : '批量操作（仅可多选普通账单）'}
            className={`px-2 py-1 rounded-[6px] text-[11px] font-medium inline-flex items-center gap-1 border transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
              batchMode
                ? 'bg-[var(--bk-primary-soft)] border-[var(--bk-primary)] text-[var(--bk-primary)]'
                : 'bg-[var(--bk-fill-1)] border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)] hover:text-[var(--bk-primary)]'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            批量
          </button>
        </div>

        {/* 快捷窗口选择器 */}
        <div className="grid grid-cols-4 bg-[var(--bk-fill-2)] p-0.5 rounded-[8px] text-[11px]">
          {WINDOW_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setWindowMode(opt.id)}
              className={`px-1.5 py-1 rounded-[6px] transition-colors whitespace-nowrap ${
                windowMode === opt.id
                  ? 'bg-[var(--bk-surface)] text-[var(--bk-primary)] shadow-sm font-semibold'
                  : 'text-[var(--bk-text-2)] hover:text-[var(--bk-text-1)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {batchMode && (
          <div className="flex items-center justify-between text-[11px] text-[var(--bk-primary)] px-0.5">
            <span>仅可多选普通账单（不含转账/借贷）</span>
            <span className="tabular-nums font-medium">
              {selectedBillIds.length} / {selectableBillIds.length}
            </span>
          </div>
        )}

        {/* 筛选胶囊提示 */}
        {(currentAssetId !== null || currentTagId !== null) && (
          <div className="flex flex-wrap gap-1.5">
            {currentAssetId !== null && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-xs bg-[var(--bk-primary-soft)] text-[var(--bk-primary)]">
                账户: {assetMap.get(currentAssetId)?.assetName || '未知'}
                <button onClick={() => setCurrentAssetId(null)}>
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {currentTagId !== null && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-xs bg-[var(--bk-primary-soft)] text-[var(--bk-primary)]">
                标签: #{tagMap.get(currentTagId)?.tagName || '未知'}
                <button onClick={() => setCurrentTagId(null)}>
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>
        )}

        {/* 收支结余条 */}
        <div className="grid grid-cols-3 gap-2 rounded-[10px] bg-[var(--bk-fill-1)] p-2.5 text-xs">
          <div>
            <div className="text-[var(--bk-text-3)] mb-0.5">支出</div>
            <div className="font-semibold text-[var(--color-expense)] tabular-nums">
              ¥{formatMoney(monthSummary.expense)}
            </div>
          </div>
          <div>
            <div className="text-[var(--bk-text-3)] mb-0.5">收入</div>
            <div className="font-semibold text-[var(--color-income)] tabular-nums">
              ¥{formatMoney(monthSummary.income)}
            </div>
          </div>
          <div>
            <div className="text-[var(--bk-text-3)] mb-0.5">结余</div>
            <div className="font-semibold text-[var(--bk-text-1)] tabular-nums">
              {monthSummary.balance < 0 ? '-' : ''}¥{formatMoney(Math.abs(monthSummary.balance))}
            </div>
          </div>
        </div>
      </div>

      {/* 虚拟滚动流水列表：仅渲染视口附近的日头与条目 */}
      <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto">
        {virtualRows.length === 0 ? (
          <div className="py-16 text-center text-sm text-[var(--bk-text-3)] space-y-3">
            <div>当前筛选条件下暂无流水记录</div>
            {showLatestAnchor && (
              <button
                onClick={jumpToLatest}
                className="px-3 py-1.5 rounded-[8px] text-xs font-medium bg-[var(--bk-primary-soft)] text-[var(--bk-primary)] hover:opacity-90"
              >
                跳至最新流水 ({latestMonth})
              </button>
            )}
          </div>
        ) : (
          <>
            <div style={{ height: totalHeight, position: 'relative' }}>
              {visibleRows.map((row) =>
                row.kind === 'header' ? (
                  <div
                    key={row.key}
                    style={{
                      position: 'absolute',
                      top: row.offset,
                      left: 0,
                      right: 0,
                      height: row.height,
                    }}
                    className="px-3.5 bg-[var(--bk-fill-1)] flex items-center justify-between text-xs text-[var(--bk-text-3)] border-b border-[var(--bk-line-2)]"
                  >
                    <span className="font-medium text-[var(--bk-text-2)]">
                      {formatDayHeader(row.dayKey)}
                    </span>
                    <div className="flex items-center gap-3 tabular-nums">
                      {row.group.income > 0 && <span>收 {formatMoney(row.group.income)}</span>}
                      {row.group.expense > 0 && <span>支 {formatMoney(row.group.expense)}</span>}
                    </div>
                  </div>
                ) : (
                  renderItemRow(row.item, row.offset)
                )
              )}
            </div>
            {canExtendRecent && (
              <div className="p-3 text-center">
                <button
                  onClick={() => setRecentDays((d) => d + 30)}
                  className="px-4 py-1.5 rounded-[8px] text-xs font-medium bg-[var(--bk-fill-2)] text-[var(--bk-text-2)] hover:text-[var(--bk-text-1)]"
                >
                  加载更早 30 天
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {batchMode && backendOnline && (
        <BatchBillActionBar
          selectedIds={selectedBillIds}
          totalSelectableCount={selectableBillIds.length}
          onSelectAll={handleSelectAll}
          onClearSelection={handleClearSelection}
          onExitBatchMode={handleExitBatchMode}
        />
      )}
    </section>
  );
};
