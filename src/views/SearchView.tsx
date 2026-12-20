import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { ArrowLeftRight, Check, HandCoins, ListChecks, Package, Paperclip, RotateCcw, Search, TrendingUp, X } from 'lucide-react';
import { useLedger } from '../store/LedgerContext';
import { formatMoney, getBillDisplayTexts, isIncomeBill, round2 } from '../utils/format';
import { LendType } from '../types/domain';
import { CategoryBadge } from '../components/CategoryBadge';
import { BillDetailPanel } from '../components/home/BillDetailPanel';
import { BatchBillActionBar } from '../components/BatchBillActionBar';

/** 全部 21 个快捷筛选胶囊（精确顺序） */
export const QUICK_FILTER_PILLS = [
  '支出',
  '收入',
  '所有报销',
  '待报销',
  '已报销',
  '不报销',
  '退款',
  '转账',
  '还款',
  '收款',
  '借入',
  '借出',
  '理财',
  '重复账单',
  '带附件',
  '不计入收支',
  '仅计入收支',
  '不计入预算',
  '仅计入预算',
  '优惠',
  '无优惠',
] as const;

type QuickPill = (typeof QUICK_FILTER_PILLS)[number];
const TOPIC_PILLS: QuickPill[] = ['转账', '还款', '收款', '借入', '借出', '理财'];

export const SearchView: React.FC = () => {
  const {
    data,
    preferences,
    parentCategoryMap,
    childCategoryMap,
    assetMap,
    bookMap,
    tagMap,
    backendOnline,
  } = useLedger();

  const [keyword, setKeyword] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [selectedBookIds, setSelectedBookIds] = useState<number[]>([]);
  const [selectedAssetIds, setSelectedAssetIds] = useState<number[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [activePills, setActivePills] = useState<QuickPill[]>([]);

  const [drawerItem, setDrawerItem] = useState<{ kind: 'bill' | 'transfer' | 'lend'; id: number } | null>(null);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedBillIds, setSelectedBillIds] = useState<number[]>([]);

  // 渐进渲染：筛选与汇总始终基于完整 results，这里只控制渲染条数
  const [visibleCount, setVisibleCount] = useState(120);
  const resultsRef = useRef<HTMLDivElement>(null);

  // 任一筛选条件变化回到首批 120 条
  useEffect(() => {
    setVisibleCount(120);
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  }, [
    keyword,
    startDate,
    endDate,
    minAmount,
    maxAmount,
    selectedBookIds,
    selectedAssetIds,
    selectedCategoryIds,
    selectedTagIds,
    activePills,
  ]);

  const toggleMulti = (setter: React.Dispatch<React.SetStateAction<number[]>>, id: number) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const togglePill = (pill: QuickPill) => {
    setActivePills((prev) => {
      if (prev.includes(pill)) {
        return prev.filter((p) => p !== pill);
      }
      // 互斥专题模式
      if (TOPIC_PILLS.includes(pill)) {
        return [pill];
      }
      // 去掉之前选中的专题胶囊
      let next = prev.filter((p) => !TOPIC_PILLS.includes(p));
      // 互斥 pair: 支出/收入, 不计入收支/仅计入收支, 不计入预算/仅计入预算, 优惠/无优惠
      const pairs: Array<[QuickPill, QuickPill]> = [
        ['支出', '收入'],
        ['不计入收支', '仅计入收支'],
        ['不计入预算', '仅计入预算'],
        ['优惠', '无优惠'],
      ];
      for (const [a, b] of pairs) {
        if (pill === a) next = next.filter((p) => p !== b);
        if (pill === b) next = next.filter((p) => p !== a);
      }
      return [...next, pill];
    });
  };

  const resetAll = () => {
    setKeyword('');
    setStartDate('');
    setEndDate('');
    setMinAmount('');
    setMaxAmount('');
    setSelectedBookIds([]);
    setSelectedAssetIds([]);
    setSelectedCategoryIds([]);
    setSelectedTagIds([]);
    setActivePills([]);
  };

  const activeTopic = activePills.find((p) => TOPIC_PILLS.includes(p)) || null;

  // 分钟桶重复账单统计
  const duplicateKeys = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of data.bills) {
      const key = `${Math.floor(b.time / 60000)}_${b.cost.toFixed(2)}_${b.parentCategoryId}_${b.childCategoryId}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const dups = new Set<string>();
    counts.forEach((c, k) => {
      if (c > 1) dups.add(k);
    });
    return dups;
  }, [data.bills]);

  const keywords = useMemo(
    () =>
      keyword
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    [keyword]
  );

  const startMs = startDate ? dayjs(startDate).startOf('day').valueOf() : null;
  const endMs = endDate ? dayjs(endDate).endOf('day').valueOf() : null;
  const minVal = minAmount !== '' ? parseFloat(minAmount) : null;
  const maxVal = maxAmount !== '' ? parseFloat(maxAmount) : null;

  const results = useMemo(() => {
    const matchesRange = (time: number, amt: number, bookId: number, textParts: string[]) => {
      if (startMs !== null && time < startMs) return false;
      if (endMs !== null && time > endMs) return false;
      if (minVal !== null && !Number.isNaN(minVal) && amt < minVal) return false;
      if (maxVal !== null && !Number.isNaN(maxVal) && amt > maxVal) return false;
      if (selectedBookIds.length > 0 && !selectedBookIds.includes(bookId)) return false;
      if (keywords.length > 0) {
        const joined = textParts.join(' ').toLowerCase();
        if (!keywords.every((kw) => joined.includes(kw))) return false;
      }
      return true;
    };

    if (activeTopic === '转账') {
      return {
        mode: 'transfer' as const,
        items: data.transfers
          .filter((t) =>
            matchesRange(t.time, t.amount, t.accountBookId, [
              t.remark || '',
              assetMap.get(t.fromAssetId)?.assetName || '',
              assetMap.get(t.toAssetId)?.assetName || '',
              String(t.amount),
            ])
          )
          .sort((a, b) => b.time - a.time),
      };
    }

    if (activeTopic === '还款' || activeTopic === '收款' || activeTopic === '借入' || activeTopic === '借出') {
      const targetType =
        activeTopic === '借出'
          ? LendType.LEND
          : activeTopic === '收款'
          ? LendType.LEND_COLLECTION
          : activeTopic === '借入'
          ? LendType.BORROW
          : LendType.BORROW_REPAYMENT;
      return {
        mode: 'lend' as const,
        items: data.lends
          .filter(
            (l) =>
              l.type === targetType &&
              matchesRange(l.time, l.amount, l.accountBookId, [
                l.remark || '',
                assetMap.get(l.assetId)?.assetName || '',
                String(l.amount),
              ])
          )
          .sort((a, b) => b.time - a.time),
      };
    }

    if (activeTopic === '理财') {
      return {
        mode: 'stock' as const,
        items: data.stockInfos
          .filter((s) => matchesRange(s.time, s.amount, s.accountBookId, [s.remark || '', String(s.amount)]))
          .sort((a, b) => b.time - a.time),
      };
    }

    // 普通账单过滤
    const bills = data.bills
      .filter((b) => {
        const abs = Math.abs(b.cost);
        const pName = parentCategoryMap.get(b.parentCategoryId)?.categoryName || '';
        const cName = childCategoryMap.get(b.childCategoryId)?.categoryName || '';
        const aName = assetMap.get(b.assetId)?.assetName || '';
        const tagNames = (b.tags || []).map((tid) => tagMap.get(tid)?.tagName || '').join(' ');

        if (
          !matchesRange(b.time, abs, b.accountBookId, [
            b.billRemark || '',
            pName,
            cName,
            aName,
            b.totalAddress || b.poiAddress || '',
            tagNames,
            b.channelTxNo || '',
            b.matchedOrderId || '',
            ...(b.orderItems ?? []).flatMap((it) => [
              it.goodsName || '',
              it.shopName || '',
              it.skuSpec || '',
              it.orderSn || '',
            ]),
            abs.toFixed(2),
          ])
        ) {
          return false;
        }

        if (selectedAssetIds.length > 0 && !selectedAssetIds.includes(b.assetId)) return false;
        if (selectedCategoryIds.length > 0 && !selectedCategoryIds.includes(b.parentCategoryId)) return false;
        if (selectedTagIds.length > 0 && !selectedTagIds.some((tid) => (b.tags || []).includes(tid))) return false;

        for (const pill of activePills) {
          switch (pill) {
            case '支出':
              if (isIncomeBill(b)) return false;
              break;
            case '收入':
              if (!isIncomeBill(b)) return false;
              break;
            case '所有报销':
              if (!b.reimbursement) return false;
              break;
            case '待报销':
              if (!b.reimbursement || b.reimbursementEnd) return false;
              break;
            case '已报销':
              if (!b.reimbursement || !b.reimbursementEnd) return false;
              break;
            case '不报销':
              if (b.reimbursement) return false;
              break;
            case '退款':
              if (b.isRefund !== 1) return false;
              break;
            case '带附件':
              if (!b.attachments || b.attachments.length === 0) return false;
              break;
            case '不计入收支':
              if (!b.notIntoTotal) return false;
              break;
            case '仅计入收支':
              if (b.notIntoTotal) return false;
              break;
            case '不计入预算':
              if (!b.notIntoBudget) return false;
              break;
            case '仅计入预算':
              if (b.notIntoBudget || isIncomeBill(b)) return false;
              break;
            case '优惠':
              if (!b.discountNumber || b.discountNumber === 0) return false;
              break;
            case '无优惠':
              if (b.discountNumber && b.discountNumber !== 0) return false;
              break;
            case '重复账单': {
              const dk = `${Math.floor(b.time / 60000)}_${b.cost.toFixed(2)}_${b.parentCategoryId}_${b.childCategoryId}`;
              if (!duplicateKeys.has(dk)) return false;
              break;
            }
          }
        }
        return true;
      })
      .sort((a, b) => b.time - a.time);

    return { mode: 'bill' as const, items: bills };
  }, [
    activeTopic,
    activePills,
    data,
    startMs,
    endMs,
    minVal,
    maxVal,
    selectedBookIds,
    selectedAssetIds,
    selectedCategoryIds,
    selectedTagIds,
    keywords,
    duplicateKeys,
    assetMap,
    parentCategoryMap,
    childCategoryMap,
    tagMap,
  ]);

  const billTotals = useMemo(() => {
    if (results.mode !== 'bill') return null;
    let inc = 0;
    let exp = 0;
    for (const b of results.items) {
      if (isIncomeBill(b)) inc += Math.abs(b.cost);
      else exp += Math.abs(b.cost);
    }
    return { income: round2(inc), expense: round2(exp), count: results.items.length };
  }, [results]);

  const selectableBillIds = useMemo(() => {
    if (results.mode !== 'bill') return [];
    const seen = new Set<number>();
    const ids: number[] = [];
    for (const b of results.items) {
      if (!seen.has(b.billId)) {
        seen.add(b.billId);
        ids.push(b.billId);
      }
    }
    return ids;
  }, [results]);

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

  // 切换到互斥专题（转账/借贷/理财）或演示模式时退出批量模式并清空选择
  useEffect(() => {
    if (results.mode !== 'bill' || !backendOnline) {
      setBatchMode(false);
      setSelectedBillIds([]);
    }
  }, [results.mode, backendOnline]);

  // 重新搜索或结果集变化时自动剔除已失效的 billId
  useEffect(() => {
    setSelectedBillIds((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((id) => selectableBillIdSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [selectableBillIdSet]);

  // 在各自分支内对 results.items 切片，保留 mode 与 items 的联合类型收窄
  const hasMore = results.items.length > visibleCount;

  const handleResultsScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (hasMore && el.scrollTop + el.clientHeight >= el.scrollHeight - 160) {
      setVisibleCount((c) => Math.min(c + 120, results.items.length));
    }
  };

  return (
    <div className="flex-1 h-full flex overflow-hidden bg-[var(--bk-bg)]">
      {/* 主搜索工作区 */}
      <div className="flex-1 h-full flex flex-col overflow-hidden p-5 gap-4">
        {/* 筛选面板 */}
        <div className="bg-[var(--bk-surface)] rounded-[12px] p-4 border border-[var(--bk-line)] space-y-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[var(--bk-text-3)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="多关键词搜索（空格分隔 AND 匹配：备注/分类/账户/标签/地点/金额）"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2.5 py-2 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                title="起始日期"
              />
              <span className="text-[var(--bk-text-3)]">至</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2.5 py-2 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                title="结束日期"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="number"
                placeholder="最低金额"
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                className="w-24 px-2.5 py-2 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
              <span className="text-[var(--bk-text-3)]">-</span>
              <input
                type="number"
                placeholder="最高金额"
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                className="w-24 px-2.5 py-2 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>

            <button
              onClick={resetAll}
              className="px-3 py-2 rounded-[8px] text-xs font-medium bg-[var(--bk-fill-2)] text-[var(--bk-text-2)] hover:text-[var(--bk-text-1)] flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              重置
            </button>
          </div>

          {/* 账本 / 账户 / 分类 / 标签 多选行 */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
            <div className="p-2 rounded-[8px] bg-[var(--bk-fill-1)] max-h-24 overflow-y-auto">
              <div className="text-[11px] font-semibold text-[var(--bk-text-3)] mb-1">账本多选</div>
              <div className="flex flex-wrap gap-1">
                {data.accountBooks.map((b) => (
                  <button
                    key={b.accountBookId}
                    onClick={() => toggleMulti(setSelectedBookIds, b.accountBookId)}
                    className={`px-2 py-0.5 rounded text-[11px] ${
                      selectedBookIds.includes(b.accountBookId)
                        ? 'bg-[var(--bk-primary)] text-white'
                        : 'bg-[var(--bk-surface)] text-[var(--bk-text-2)]'
                    }`}
                  >
                    {b.bookName}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-2 rounded-[8px] bg-[var(--bk-fill-1)] max-h-24 overflow-y-auto">
              <div className="text-[11px] font-semibold text-[var(--bk-text-3)] mb-1">账户多选</div>
              <div className="flex flex-wrap gap-1">
                {data.assets
                  .filter((a) => !a.hide)
                  .map((a) => (
                    <button
                      key={a.assetId}
                      onClick={() => toggleMulti(setSelectedAssetIds, a.assetId)}
                      className={`px-2 py-0.5 rounded text-[11px] ${
                        selectedAssetIds.includes(a.assetId)
                          ? 'bg-[var(--bk-primary)] text-white'
                          : 'bg-[var(--bk-surface)] text-[var(--bk-text-2)]'
                      }`}
                    >
                      {a.assetName}
                    </button>
                  ))}
              </div>
            </div>

            <div className="p-2 rounded-[8px] bg-[var(--bk-fill-1)] max-h-24 overflow-y-auto">
              <div className="text-[11px] font-semibold text-[var(--bk-text-3)] mb-1">一级分类多选</div>
              <div className="flex flex-wrap gap-1">
                {data.parentCategories.map((p) => (
                  <button
                    key={p.categoryId}
                    onClick={() => toggleMulti(setSelectedCategoryIds, p.categoryId)}
                    className={`px-2 py-0.5 rounded text-[11px] ${
                      selectedCategoryIds.includes(p.categoryId)
                        ? 'bg-[var(--bk-primary)] text-white'
                        : 'bg-[var(--bk-surface)] text-[var(--bk-text-2)]'
                    }`}
                  >
                    {p.categoryName}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-2 rounded-[8px] bg-[var(--bk-fill-1)] max-h-24 overflow-y-auto">
              <div className="text-[11px] font-semibold text-[var(--bk-text-3)] mb-1">标签多选</div>
              <div className="flex flex-wrap gap-1">
                {data.tags.map((t) => (
                  <button
                    key={t.tagId}
                    onClick={() => toggleMulti(setSelectedTagIds, t.tagId)}
                    className={`px-2 py-0.5 rounded text-[11px] ${
                      selectedTagIds.includes(t.tagId)
                        ? 'bg-[var(--bk-primary)] text-white'
                        : 'bg-[var(--bk-surface)] text-[var(--bk-text-2)]'
                    }`}
                  >
                    #{t.tagName}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 全部 21 个快捷筛选胶囊 */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {QUICK_FILTER_PILLS.map((pill) => {
              const active = activePills.includes(pill);
              return (
                <button
                  key={pill}
                  onClick={() => togglePill(pill)}
                  className={`px-2.5 py-1 rounded-[6px] text-xs font-medium transition-colors border ${
                    active
                      ? 'bg-[var(--bk-primary)] text-white border-[var(--bk-primary)]'
                      : 'bg-[var(--bk-fill-1)] text-[var(--bk-text-2)] border-[var(--bk-line-2)] hover:border-[var(--bk-primary)]'
                  }`}
                >
                  {pill}
                </button>
              );
            })}
          </div>
        </div>

        {/* 结果列表 */}
        <div className="flex-1 bg-[var(--bk-surface)] rounded-[12px] border border-[var(--bk-line)] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--bk-line)] flex items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-2.5">
              <span className="font-semibold text-[var(--bk-text-1)]">
                命中 {results.items.length} 条记录
              </span>
              {results.mode === 'bill' && (
                <button
                  type="button"
                  disabled={!backendOnline}
                  onClick={() => {
                    if (batchMode) handleExitBatchMode();
                    else setBatchMode(true);
                  }}
                  title={!backendOnline ? '批量管理仅本地库模式支持' : '批量管理当前账单结果'}
                  className={`px-2 py-1 rounded-[6px] text-[11px] font-medium inline-flex items-center gap-1 border transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                    batchMode
                      ? 'bg-[var(--bk-primary-soft)] border-[var(--bk-primary)] text-[var(--bk-primary)]'
                      : 'bg-[var(--bk-fill-1)] border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)] hover:text-[var(--bk-primary)]'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  批量管理
                </button>
              )}
            </div>
            {billTotals && (
              <div className="flex items-center gap-4 tabular-nums">
                <span className="text-[var(--color-expense)]">支出总计 ¥{formatMoney(billTotals.expense)}</span>
                <span className="text-[var(--color-income)]">收入总计 ¥{formatMoney(billTotals.income)}</span>
              </div>
            )}
          </div>

          <div
            ref={resultsRef}
            onScroll={handleResultsScroll}
            className="flex-1 overflow-y-auto divide-y divide-[var(--bk-line-2)]"
          >
            {results.items.length === 0 ? (
              <div className="py-20 text-center text-sm text-[var(--bk-text-3)]">未找到符合条件的流水</div>
            ) : results.mode === 'bill' ? (
              results.items.slice(0, visibleCount).map((b) => {
                const isInc = isIncomeBill(b);
                const isChecked = selectedBillIdSet.has(b.billId);
                const { title, subCategory } = getBillDisplayTexts(
                  b,
                  parentCategoryMap,
                  childCategoryMap,
                  preferences
                );
                const bookName = bookMap.get(b.accountBookId)?.bookName || '';
                const assetName = assetMap.get(b.assetId)?.assetName || '无账户';
                return (
                  <div
                    key={b.billId}
                    onClick={(e) => {
                      if (batchMode) {
                        e.stopPropagation();
                        toggleSelectBill(b.billId);
                        return;
                      }
                      setDrawerItem({ kind: 'bill', id: b.billId });
                    }}
                    className={`px-4 py-3 flex items-center justify-between cursor-pointer transition-colors ${
                      batchMode && isChecked
                        ? 'bg-[var(--bk-primary-soft-2)]'
                        : 'hover:bg-[var(--bk-fill-1)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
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
                      <CategoryBadge parentCategoryId={b.parentCategoryId} label={title} active={batchMode && isChecked} />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--bk-text-1)] truncate">{title}</div>
                        <div className="text-xs text-[var(--bk-text-3)] truncate">
                          {dayjs(b.time).format('YYYY-MM-DD HH:mm')} · {bookName} · {assetName}
                          {subCategory ? ` · ${subCategory}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {(b.orderItems?.length ?? 0) > 0 && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-[#EBF4FF] text-[#3498DB]"
                          title="该账单包含的子商品数量"
                        >
                          <Package className="w-3 h-3" />
                          SKU ×{b.orderItems!.length}
                        </span>
                      )}
                      {(b.attachments?.length ?? 0) > 0 && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-[var(--bk-primary-soft-2)] text-[var(--bk-primary)]"
                          title="附件数量"
                        >
                          <Paperclip className="w-3 h-3" />
                          {b.attachments?.length}
                        </span>
                      )}
                      <div
                        className={`text-sm font-semibold tabular-nums ${
                          b.notIntoTotal
                            ? 'text-[#1f2329]'
                            : isInc
                            ? 'text-[var(--color-income)]'
                            : 'text-[var(--color-expense)]'
                        }`}
                      >
                        {isInc ? '+' : '-'}¥{formatMoney(Math.abs(b.cost))}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : results.mode === 'transfer' ? (
              results.items.slice(0, visibleCount).map((t) => (
                <div
                  key={t.transferId}
                  onClick={() => setDrawerItem({ kind: 'transfer', id: t.transferId })}
                  className="px-4 py-3 flex items-center justify-between hover:bg-[var(--bk-fill-1)] cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#EBF4FF] text-[#3498DB] flex items-center justify-center">
                      <ArrowLeftRight className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-medium">
                        {assetMap.get(t.fromAssetId)?.assetName} → {assetMap.get(t.toAssetId)?.assetName}
                      </div>
                      <div className="text-xs text-[var(--bk-text-3)]">
                        {dayjs(t.time).format('YYYY-MM-DD HH:mm')} {t.remark ? `· ${t.remark}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-sm font-semibold tabular-nums">¥{formatMoney(t.amount)}</div>
                </div>
              ))
            ) : results.mode === 'lend' ? (
              results.items.slice(0, visibleCount).map((l) => (
                <div
                  key={l.lendId}
                  onClick={() => setDrawerItem({ kind: 'lend', id: l.lendId })}
                  className="px-4 py-3 flex items-center justify-between hover:bg-[var(--bk-fill-1)] cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#FFF7E8] text-[#e67e22] flex items-center justify-center">
                      <HandCoins className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-medium">{assetMap.get(l.assetId)?.assetName || '借贷账户'}</div>
                      <div className="text-xs text-[var(--bk-text-3)]">
                        {dayjs(l.time).format('YYYY-MM-DD HH:mm')} {l.remark ? `· ${l.remark}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-sm font-semibold tabular-nums">¥{formatMoney(l.amount)}</div>
                </div>
              ))
            ) : (
              results.items.slice(0, visibleCount).map((s) => (
                <div key={s.stockInfoId} className="px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#48AB93] flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-medium">理财记录</div>
                      <div className="text-xs text-[var(--bk-text-3)]">
                        {dayjs(s.time).format('YYYY-MM-DD HH:mm')} {s.remark ? `· ${s.remark}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-sm font-semibold tabular-nums">¥{formatMoney(s.amount)}</div>
                </div>
              ))
            )}
          </div>
          {hasMore && (
            <div className="p-3 text-center shrink-0 border-t border-[var(--bk-line-2)]">
              <button
                onClick={() => setVisibleCount((c) => Math.min(c + 120, results.items.length))}
                className="px-4 py-1.5 rounded-[8px] text-xs font-medium bg-[var(--bk-fill-2)] text-[var(--bk-text-2)] hover:text-[var(--bk-primary)]"
              >
                已显示 {visibleCount} / {results.items.length} 条 · 加载更多
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 右侧抽屉详情编辑 */}
      {drawerItem && (
        <div className="w-[420px] shrink-0 h-full border-l border-[var(--bk-line)] bg-[var(--bk-surface)] relative">
          <button
            onClick={() => setDrawerItem(null)}
            className="absolute right-3 top-3 z-20 p-1.5 rounded-lg bg-[var(--bk-fill-1)] hover:bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
            title="收起详情"
          >
            <X className="w-4 h-4" />
          </button>
          <BillDetailPanel overrideItem={drawerItem} />
        </div>
      )}

      {batchMode && backendOnline && results.mode === 'bill' && (
        <BatchBillActionBar
          selectedIds={selectedBillIds}
          totalSelectableCount={selectableBillIds.length}
          onSelectAll={handleSelectAll}
          onClearSelection={handleClearSelection}
          onExitBatchMode={handleExitBatchMode}
        />
      )}
    </div>
  );
};
