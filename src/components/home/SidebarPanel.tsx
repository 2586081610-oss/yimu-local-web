import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import {
  ChevronDown,
  ChevronRight,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  History,
  Pencil,
  Plus,
  Settings2,
  Tag as TagIcon,
  Target,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useLedger } from '../../store/LedgerContext';
import { AccountBook, Asset, AssetType, Tag } from '../../types/domain';
import { AssetHistoryDrawer } from '../modals/AssetHistoryDrawer';
import { formatMoney, round2 } from '../../utils/format';
import {
  colorIntToHex,
  getColorLuminance,
  hexToColorInt,
  TAG_PRESET_PALETTE,
} from '../../constants/palettes';

type AssetSubTab = 'normal' | 'reimbursement' | 'lendBorrow' | 'stock';

const STOCK_ASSET_TYPES: readonly number[] = [AssetType.STOCK, AssetType.INVEST];
const HIDE_ZERO_ASSETS_KEY = 'yimu_sidebar_hide_zero_assets';

interface SidebarBudgetStatus {
  month: string;
  bookId: number;
  daysInMonth: number;
  daysRemaining: number;
  totalSpent: number;
  totalBudget: {
    id: number;
    parentCategoryId: number;
    amount: number;
    budget: number;
    spent: number;
    used: number;
    remaining: number;
    percent: number;
    dailyAllowance: number;
    alertThreshold: number;
    warnThreshold: number;
    status: 'ok' | 'warning' | 'exceeded';
  } | null;
}

function budgetBarColor(status?: 'ok' | 'warning' | 'exceeded'): string {
  if (status === 'exceeded') return '#E5484D';
  if (status === 'warning') return '#F0A020';
  return '#2E7D63';
}

function loadHideZeroPref(): boolean {
  try {
    const raw = localStorage.getItem(HIDE_ZERO_ASSETS_KEY);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

export const SidebarPanel: React.FC = () => {
  const {
    data,
    currentBookId,
    setCurrentBookId,
    currentAssetId,
    setCurrentAssetId,
    currentTagId,
    setCurrentTagId,
    saveBook,
    updateBookSettings,
    saveAsset,
    adjustAssetBalance,
    deleteAsset,
    saveTag,
    updateTag,
    deleteTag,
    summary,
    backendOnline,
    refreshAll,
    showToast,
    setBatchReimburseModalOpen,
  } = useLedger();

  const [assetTab, setAssetTab] = useState<AssetSubTab>('normal');
  const [hideZeroOrExcluded, setHideZeroOrExcluded] = useState<boolean>(loadHideZeroPref);
  const [collapsedAssetGroups, setCollapsedAssetGroups] = useState<Set<string>>(new Set());
  const [hiddenBooksExpanded, setHiddenBooksExpanded] = useState(false);
  const [budgetStatus, setBudgetStatus] = useState<SidebarBudgetStatus | null>(null);
  const [budgetReloadTick, setBudgetReloadTick] = useState(0);

  // 新建/编辑账本弹窗
  const [bookModal, setBookModal] = useState<{ open: boolean; editing?: AccountBook }>({ open: false });
  const [bookNameInput, setBookNameInput] = useState('');
  const [bookShowTransfer, setBookShowTransfer] = useState(true);
  const [bookShowStock, setBookShowStock] = useState(true);
  const [bookHide, setBookHide] = useState(false);
  const [bookDeleteConfirm, setBookDeleteConfirm] = useState(false);
  const [bookDeleting, setBookDeleting] = useState(false);

  // 新建账户弹窗
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [newAssetName, setNewAssetName] = useState('');
  const [newAssetType, setNewAssetType] = useState<number>(AssetType.CAPITAL);
  const [newAssetBalance, setNewAssetBalance] = useState('0');
  const [newCreditLimit, setNewCreditLimit] = useState('10000');
  const [newBillingDay, setNewBillingDay] = useState('');
  const [newRepaymentDay, setNewRepaymentDay] = useState('');
  const [newIntoTotalAsset, setNewIntoTotalAsset] = useState(true);

  // 调整余额弹窗
  const [adjustTarget, setAdjustTarget] = useState<Asset | null>(null);
  const [adjustValue, setAdjustValue] = useState('');
  const [adjustCreateBill, setAdjustCreateBill] = useState(true);

  // 余额历史 / 账户设置 / 删除
  const [historyAsset, setHistoryAsset] = useState<Asset | null>(null);
  const [editAssetTarget, setEditAssetTarget] = useState<Asset | null>(null);
  const [deleteAssetTarget, setDeleteAssetTarget] = useState<Asset | null>(null);
  const [deleteWithBills, setDeleteWithBills] = useState(false);
  const [editAssetName, setEditAssetName] = useState('');
  const [editCreditLimit, setEditCreditLimit] = useState('');
  const [editBillingDay, setEditBillingDay] = useState('');
  const [editRepaymentDay, setEditRepaymentDay] = useState('');
  const [editIntoTotalAsset, setEditIntoTotalAsset] = useState(true);
  const [editHide, setEditHide] = useState(false);
  const [editRemark, setEditRemark] = useState('');

  // 新建/编辑标签弹窗
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<Tag | null>(null);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<string>(TAG_PRESET_PALETTE[0]);
  const [newTagParentId, setNewTagParentId] = useState<number>(0);
  const [newTagHideBooks, setNewTagHideBooks] = useState<number[]>([]);
  const [newTagInheritColor, setNewTagInheritColor] = useState(false);
  const [tagDeleteConfirm, setTagDeleteConfirm] = useState(false);
  const [collapsedTagGroups, setCollapsedTagGroups] = useState<Set<number>>(new Set());

  useEffect(() => {
    const onBudgetChanged = () => setBudgetReloadTick((n) => n + 1);
    window.addEventListener('yimu:budget-changed', onBudgetChanged);
    return () => window.removeEventListener('yimu:budget-changed', onBudgetChanged);
  }, []);

  useEffect(() => {
    if (!backendOnline) {
      setBudgetStatus(null);
      return;
    }
    let cancelled = false;
    const month = dayjs().format('YYYY-MM');
    fetch(`/api/budgets/status?bookId=${currentBookId}&month=${month}`, {
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: SidebarBudgetStatus | null) => {
        if (!cancelled) setBudgetStatus(json);
      })
      .catch(() => {
        if (!cancelled) setBudgetStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [backendOnline, currentBookId, data.bills.length, budgetReloadTick]);

  const toggleHideZeroOrExcluded = useCallback(() => {
    setHideZeroOrExcluded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(HIDE_ZERO_ASSETS_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const toggleAssetGroup = useCallback((groupKey: string) => {
    setCollapsedAssetGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  }, []);

  const visibleBooks = useMemo(
    () =>
      data.accountBooks
        .filter((b) => !b.hide)
        .sort((a, b) => b.positionWeight - a.positionWeight),
    [data.accountBooks]
  );

  const hiddenBooks = useMemo(
    () =>
      data.accountBooks
        .filter((b) => Boolean(b.hide))
        .sort((a, b) => b.positionWeight - a.positionWeight),
    [data.accountBooks]
  );

  // 根据 showBook 过滤可见资产
  const bookFilteredAssets = useMemo(() => {
    return data.assets
      .filter((a) => {
        if (a.hide) return false;
        if (!a.showBook || a.showBook.length === 0) return true;
        return a.showBook.includes(currentBookId);
      })
      .sort((a, b) => b.positionWeight - a.positionWeight);
  }, [data.assets, currentBookId]);

  // 净资产 / 总资产(不含理财) / 负债 计算口径（含待报销应收）
  const assetSummary = useMemo(() => {
    let deposit = 0;
    let liabilities = 0;
    for (const a of bookFilteredAssets) {
      if (a.intoTotalAsset === false) continue;
      if (a.assetType === AssetType.STOCK || a.assetType === AssetType.REIMBURSEMENT) continue;
      if (a.assetType === AssetType.CREDIT_CARD || a.assetType === AssetType.BORROW || a.assetType === AssetType.LOAN || a.assetType === AssetType.HOME_LOAN) {
        if (a.assetNum < 0) liabilities += Math.abs(a.assetNum);
        else deposit += a.assetNum;
      } else {
        if (a.assetNum >= 0) deposit += a.assetNum;
        else liabilities += Math.abs(a.assetNum);
      }
    }

    // 待报销应收计入总资产
    const reimbMap = new Map(data.reimbursements.map((r) => [r.billId, r]));
    for (const bill of data.bills) {
      if (bill.parentCategoryId === 9) continue;
      if (bill.reimbursement && !bill.reimbursementEnd) {
        const settled = reimbMap.get(bill.billId)?.reimbursementNum ?? 0;
        const unpaid = Math.abs(bill.cost) - settled;
        if (unpaid > 0) deposit += unpaid;
      }
    }

    deposit = round2(deposit);
    liabilities = round2(liabilities);
    const net = round2(deposit - liabilities);
    return { net, deposit, liabilities };
  }, [bookFilteredAssets, data.bills, data.reimbursements]);

  const normalAllAssets = useMemo(
    () =>
      bookFilteredAssets.filter(
        (a) =>
          ![
            AssetType.LEND,
            AssetType.BORROW,
            AssetType.REIMBURSEMENT,
            ...STOCK_ASSET_TYPES,
          ].includes(a.assetType)
      ),
    [bookFilteredAssets]
  );

  const stockAssetAccounts = useMemo(
    () => bookFilteredAssets.filter((a) => STOCK_ASSET_TYPES.includes(a.assetType)),
    [bookFilteredAssets]
  );

  const hiddenNormalCount = useMemo(
    () =>
      normalAllAssets.filter(
        (a) =>
          a.assetId !== currentAssetId &&
          (Math.abs(a.assetNum) < 0.005 || a.intoTotalAsset === false)
      ).length,
    [normalAllAssets, currentAssetId]
  );

  const tabAssets = useMemo(() => {
    if (assetTab === 'normal') {
      if (!hideZeroOrExcluded) return normalAllAssets;
      return normalAllAssets.filter(
        (a) =>
          a.assetId === currentAssetId ||
          (Math.abs(a.assetNum) >= 0.005 && a.intoTotalAsset !== false)
      );
    }
    if (assetTab === 'reimbursement') {
      return bookFilteredAssets.filter((a) => a.assetType === AssetType.REIMBURSEMENT);
    }
    if (assetTab === 'lendBorrow') {
      return bookFilteredAssets.filter((a) => [AssetType.LEND, AssetType.BORROW].includes(a.assetType));
    }
    return [];
  }, [bookFilteredAssets, normalAllAssets, assetTab, hideZeroOrExcluded, currentAssetId]);

  const normalAssetGroups = useMemo(() => {
    const capital: Asset[] = [];
    const credit: Asset[] = [];
    const other: Asset[] = [];
    for (const a of tabAssets) {
      if (a.assetType === AssetType.CAPITAL && a.intoTotalAsset !== false) {
        capital.push(a);
      } else if (a.assetType === AssetType.CREDIT_CARD && a.intoTotalAsset !== false) {
        credit.push(a);
      } else {
        other.push(a);
      }
    }
    return [
      { key: 'capital', label: '资金账户', items: capital },
      { key: 'credit', label: '信用卡 / 信用账户', items: credit },
      { key: 'other', label: '充值 / 其他与不计入', items: other },
    ].filter((g) => g.items.length > 0);
  }, [tabAssets]);

  const visibleStocks = useMemo(() => {
    return data.stockAssets
      .filter((s) => !s.hide && (!s.showBook || s.showBook.length === 0 || s.showBook.includes(currentBookId)))
      .sort((a, b) => b.positionWeight - a.positionWeight);
  }, [data.stockAssets, currentBookId]);

  const stockMarketTotal = useMemo(() => {
    const fromAssets = stockAssetAccounts.reduce((s, a) => s + a.assetNum, 0);
    const fromStocks = visibleStocks.reduce((s, st) => s + st.amount, 0);
    return round2(fromAssets + fromStocks);
  }, [stockAssetAccounts, visibleStocks]);

  const visibleTags = useMemo(() => {
    return data.tags
      .filter((t) => !t.hide && (!t.hideBooks || !t.hideBooks.includes(currentBookId)))
      .sort((a, b) => b.positionWeight - a.positionWeight);
  }, [data.tags, currentBookId]);

  const tagMap = useMemo(() => new Map(data.tags.map((t) => [t.tagId, t])), [data.tags]);

  // 在线时优先采用 /api/summary 口径，离线回退到本地计算
  const useServerSummary =
    backendOnline &&
    (data.assets.length > 0 || summary.net !== 0 || summary.deposit !== 0 || summary.liabilities !== 0);
  const displayNet = useServerSummary ? summary.net : assetSummary.net;
  const displayDeposit = useServerSummary ? summary.deposit : assetSummary.deposit;
  const displayLiabilities = useServerSummary ? summary.liabilities : assetSummary.liabilities;

  // 待报销支出账单汇总（与批量报销弹窗同口径）
  const pendingReimburseBills = useMemo(
    () => data.bills.filter((b) => b.reimbursement && !b.reimbursementEnd && b.parentCategoryId !== 9),
    [data.bills]
  );
  const pendingReimburseTotal = useMemo(() => {
    const reimbMap = new Map(data.reimbursements.map((r) => [r.billId, r]));
    return round2(
      pendingReimburseBills.reduce((sum, b) => {
        const settled = reimbMap.get(b.billId)?.reimbursementNum ?? 0;
        return sum + Math.max(0, Math.abs(b.cost) - settled);
      }, 0)
    );
  }, [pendingReimburseBills, data.reimbursements]);

  // 标签父级分组候选：根标签，排除自身及其后代以防成环
  const tagParentOptions = useMemo(() => {
    const selfId = editingTag?.tagId ?? null;
    const descendants = new Set<number>();
    if (selfId !== null) {
      let added = true;
      while (added) {
        added = false;
        for (const t of data.tags) {
          if (!t.parentTagId) continue;
          if (t.parentTagId === selfId || descendants.has(t.parentTagId)) {
            if (!descendants.has(t.tagId)) {
              descendants.add(t.tagId);
              added = true;
            }
          }
        }
      }
    }
    return data.tags
      .filter((t) => !t.parentTagId && t.tagId !== selfId && !descendants.has(t.tagId))
      .sort((a, b) => b.positionWeight - a.positionWeight);
  }, [data.tags, editingTag]);

  const openBookCreate = () => {
    setBookNameInput('');
    setBookShowTransfer(true);
    setBookShowStock(true);
    setBookHide(false);
    setBookDeleteConfirm(false);
    setBookModal({ open: true });
  };

  const openBookEdit = (b: AccountBook, e: React.MouseEvent) => {
    e.stopPropagation();
    setBookNameInput(b.bookName);
    setBookShowTransfer(!b.notShowTransfer);
    setBookShowStock(!b.notShowStock);
    setBookHide(Boolean(b.hide));
    setBookDeleteConfirm(false);
    setBookModal({ open: true, editing: b });
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookNameInput.trim()) return;
    if (bookModal.editing) {
      await updateBookSettings(bookModal.editing.accountBookId, {
        bookName: bookNameInput.trim(),
        notShowTransfer: !bookShowTransfer,
        notShowStock: !bookShowStock,
        hide: bookHide,
      });
    } else {
      await saveBook({
        bookName: bookNameInput.trim(),
        notShowTransfer: !bookShowTransfer,
        notShowStock: !bookShowStock,
      });
    }
    setBookModal({ open: false });
  };

  const handleDeleteBook = async () => {
    const target = bookModal.editing;
    if (!target || target.accountBookId === 1 || target.type === 1) return;
    setBookDeleting(true);
    try {
      const res = await fetch(`/api/books/${target.accountBookId}`, { method: 'DELETE' });
      if (!res.ok) {
        let msg = `删除失败 (HTTP ${res.status})`;
        try {
          const body = await res.json();
          if (body?.error || body?.message) msg = body.error || body.message;
        } catch {
          // ignore
        }
        showToast(msg, 'error');
        return;
      }
      const deletedId = target.accountBookId;
      const wasCurrent = deletedId === currentBookId;
      const fallbackBook = visibleBooks.find((b) => b.accountBookId !== deletedId);
      setBookModal({ open: false });
      setBookDeleteConfirm(false);
      await refreshAll();
      if (wasCurrent && fallbackBook) {
        setCurrentBookId(fallbackBook.accountBookId);
      }
      showToast(`已删除账本「${target.bookName}」`, 'success');
    } catch {
      showToast('删除账本失败，请确认本地服务在线', 'error');
    } finally {
      setBookDeleting(false);
    }
  };

  const parseDay = (v: string): number | undefined => {
    if (v.trim() === '') return undefined;
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
  };

  const openAssetCreate = () => {
    setNewAssetName('');
    setNewAssetType(
      assetTab === 'lendBorrow'
        ? AssetType.LEND
        : assetTab === 'reimbursement'
        ? AssetType.REIMBURSEMENT
        : AssetType.CAPITAL
    );
    setNewAssetBalance('0');
    setNewCreditLimit('10000');
    setNewBillingDay('');
    setNewRepaymentDay('');
    setNewIntoTotalAsset(true);
    setAssetModalOpen(true);
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssetName.trim()) return;
    const rawNum = parseFloat(newAssetBalance) || 0;
    const finalNum = newAssetType === AssetType.CREDIT_CARD && rawNum > 0 ? -rawNum : rawNum;
    await saveAsset({
      assetName: newAssetName.trim(),
      assetType: newAssetType,
      assetNum: finalNum,
      creditLimit: newAssetType === AssetType.CREDIT_CARD ? parseFloat(newCreditLimit) || 0 : undefined,
      billingDay: newAssetType === AssetType.CREDIT_CARD ? parseDay(newBillingDay) : undefined,
      repaymentDay: newAssetType === AssetType.CREDIT_CARD ? parseDay(newRepaymentDay) : undefined,
      intoTotalAsset: newIntoTotalAsset,
      showBook: [],
    });
    setNewAssetName('');
    setNewAssetBalance('0');
    setAssetModalOpen(false);
  };

  const openHistory = (a: Asset, e: React.MouseEvent) => {
    e.stopPropagation();
    setHistoryAsset(a);
  };

  const openEditAsset = (a: Asset, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditAssetTarget(a);
    setEditAssetName(a.assetName);
    setEditCreditLimit(a.creditLimit !== undefined ? String(a.creditLimit) : '');
    setEditBillingDay(a.billingDay !== undefined ? String(a.billingDay) : '');
    setEditRepaymentDay(a.repaymentDay !== undefined ? String(a.repaymentDay) : '');
    setEditIntoTotalAsset(a.intoTotalAsset !== false);
    setEditHide(Boolean(a.hide));
    setEditRemark(a.remark ?? '');
  };

  const handleSaveAssetEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAssetTarget || !editAssetName.trim()) return;
    const dayWithFallback = (v: string, fallback?: number) => parseDay(v) ?? fallback;
    await saveAsset({
      assetId: editAssetTarget.assetId,
      assetType: editAssetTarget.assetType,
      assetNum: editAssetTarget.assetNum,
      assetName: editAssetName.trim(),
      creditLimit:
        editCreditLimit.trim() === '' ? editAssetTarget.creditLimit : Number(editCreditLimit) || 0,
      billingDay: dayWithFallback(editBillingDay, editAssetTarget.billingDay),
      repaymentDay: dayWithFallback(editRepaymentDay, editAssetTarget.repaymentDay),
      remark: editRemark,
      intoTotalAsset: editIntoTotalAsset,
      hide: editHide,
      showBook: editAssetTarget.showBook ?? [],
    });
    setEditAssetTarget(null);
  };

  const openDeleteFromEdit = () => {
    if (!editAssetTarget) return;
    setDeleteAssetTarget(editAssetTarget);
    setDeleteWithBills(false);
    setEditAssetTarget(null);
  };

  const handleDeleteAsset = async () => {
    if (!deleteAssetTarget) return;
    await deleteAsset(deleteAssetTarget.assetId, deleteWithBills);
    setDeleteAssetTarget(null);
    setDeleteWithBills(false);
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const val = parseFloat(adjustValue);
    if (Number.isNaN(val)) return;
    await adjustAssetBalance(adjustTarget.assetId, val, adjustCreateBill);
    setAdjustTarget(null);
  };

  const openTagCreate = () => {
    setEditingTag(null);
    setNewTagName('');
    setNewTagColor(TAG_PRESET_PALETTE[0]);
    setNewTagParentId(0);
    setNewTagHideBooks([]);
    setNewTagInheritColor(false);
    setTagDeleteConfirm(false);
    setTagModalOpen(true);
  };

  const openTagEdit = (tag: Tag, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingTag(tag);
    setNewTagName(tag.tagName);
    setNewTagParentId(tag.parentTagId ?? 0);
    setNewTagInheritColor(tag.color === -1);
    setNewTagColor(
      tag.color === -1 ? TAG_PRESET_PALETTE[0] : colorIntToHex(tag.color, TAG_PRESET_PALETTE[0])
    );
    setNewTagHideBooks(tag.hideBooks ?? []);
    setTagDeleteConfirm(false);
    setTagModalOpen(true);
  };

  const handleSubmitTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    const color = newTagInheritColor && newTagParentId > 0 ? -1 : hexToColorInt(newTagColor);
    const payload: Partial<Tag> = {
      tagName: newTagName.trim(),
      parentTagId: newTagParentId,
      color,
      hideBooks: newTagHideBooks,
    };
    if (editingTag) {
      await updateTag(editingTag.tagId, payload);
    } else {
      await saveTag(payload);
    }
    setTagModalOpen(false);
  };

  const handleDeleteTag = async () => {
    if (!editingTag) return;
    await deleteTag(editingTag.tagId);
    if (currentTagId === editingTag.tagId) setCurrentTagId(null);
    setTagModalOpen(false);
    setEditingTag(null);
  };

  const renderAssetRow = (a: Asset) => {
    const selected = currentAssetId === a.assetId;
    const isCredit = a.assetType === AssetType.CREDIT_CARD;
    const isStock = STOCK_ASSET_TYPES.includes(a.assetType);
    return (
      <div
        key={a.assetId}
        onClick={() => setCurrentAssetId(selected ? null : a.assetId)}
        className={`group flex items-center justify-between px-2.5 py-2 rounded-[8px] cursor-pointer transition-colors ${
          selected
            ? 'bg-[var(--bk-primary-soft-2)] text-[var(--bk-primary)]'
            : 'hover:bg-[var(--bk-fill-1)] text-[var(--bk-text-1)]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[var(--bk-fill-2)] flex items-center justify-center text-[var(--bk-text-2)] shrink-0">
            {isCredit ? (
              <CreditCard className="w-3.5 h-3.5" />
            ) : isStock ? (
              <TrendingUp className="w-3.5 h-3.5" />
            ) : (
              <Wallet className="w-3.5 h-3.5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium truncate flex items-center gap-1">
              <span className="truncate">{a.assetName}</span>
              {a.intoTotalAsset === false && (
                <span className="shrink-0 text-[10px] px-1 rounded bg-[var(--bk-fill-2)] text-[var(--bk-text-4)] font-normal">
                  不计入
                </span>
              )}
            </div>
            {isCredit && a.creditLimit ? (
              <div className="text-[10px] text-[var(--bk-text-3)]">
                额度 ¥{formatMoney(a.creditLimit)}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <span
            className={`text-xs font-semibold tabular-nums ${
              a.assetNum < 0 ? 'text-[var(--color-expense)]' : 'text-[var(--bk-text-1)]'
            }`}
          >
            ¥{formatMoney(a.assetNum)}
          </span>
          <button
            onClick={(e) => openHistory(a, e)}
            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-black/5 text-[var(--bk-text-3)] transition-opacity"
            title="余额历史与水位校准"
          >
            <History className="w-3 h-3" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setAdjustTarget(a);
              setAdjustValue(String(a.assetNum));
              setAdjustCreateBill(true);
            }}
            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-black/5 text-[var(--bk-text-3)] transition-opacity"
            title="调整余额"
          >
            <Edit3 className="w-3 h-3" />
          </button>
          <button
            onClick={(e) => openEditAsset(a, e)}
            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-black/5 text-[var(--bk-text-3)] transition-opacity"
            title="账户设置 / 删除"
          >
            <Settings2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <section className="h-full bg-[var(--bk-surface)] border-r border-[var(--bk-line)] flex flex-col overflow-hidden select-none">
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* 1. 多账本区 */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[var(--bk-text-3)] tracking-wide">我的账本</span>
            <button
              onClick={openBookCreate}
              className="text-xs text-[var(--bk-primary)] hover:text-[var(--bk-primary-hover)] flex items-center gap-0.5 font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              新建
            </button>
          </div>
          <div className="space-y-1">
            {visibleBooks.map((book) => {
              const active = book.accountBookId === currentBookId;
              return (
                <div
                  key={book.accountBookId}
                  onClick={() => setCurrentBookId(book.accountBookId)}
                  className={`group flex items-center justify-between px-3 py-2 rounded-[8px] cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--bk-primary-soft-2)] text-[var(--bk-primary)] font-semibold'
                      : 'text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        active ? 'bg-[var(--bk-primary)]' : 'bg-[var(--bk-text-4)]'
                      }`}
                    />
                    <span className="text-sm truncate">{book.bookName}</span>
                  </div>
                  <button
                    onClick={(e) => openBookEdit(book, e)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-black/5 text-[var(--bk-text-3)] transition-opacity"
                    title="账本设置"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
          {hiddenBooks.length > 0 && (
            <div className="mt-1.5">
              <button
                type="button"
                onClick={() => setHiddenBooksExpanded((v) => !v)}
                className="w-full flex items-center justify-between px-2 py-1 rounded-[6px] text-[11px] text-[var(--bk-text-3)] hover:bg-[var(--bk-fill-1)] transition-colors"
              >
                <span className="flex items-center gap-1">
                  {hiddenBooksExpanded ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronRight className="w-3 h-3" />
                  )}
                  已隐藏账本 ({hiddenBooks.length})
                </span>
              </button>
              {hiddenBooksExpanded && (
                <div className="mt-1 space-y-0.5 pl-2">
                  {hiddenBooks.map((book) => (
                    <div
                      key={book.accountBookId}
                      onClick={(e) => openBookEdit(book, e)}
                      className="group flex items-center justify-between px-2.5 py-1.5 rounded-[7px] text-xs text-[var(--bk-text-3)] hover:bg-[var(--bk-fill-1)] cursor-pointer transition-colors"
                      title="点击设置以取消隐藏或删除"
                    >
                      <span className="truncate flex items-center gap-1.5">
                        <EyeOff className="w-3 h-3 shrink-0 opacity-70" />
                        <span className="truncate">{book.bookName}</span>
                      </span>
                      <Settings2 className="w-3 h-3 shrink-0 opacity-60 group-hover:opacity-100" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. 资产总览卡片 */}
        <div className="rounded-[12px] p-3.5 border border-[var(--bk-line)] bg-[var(--bk-fill-1)]">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[var(--bk-text-3)]">净资产</span>
            <span className="text-[11px] text-[var(--bk-text-3)]">人民币 CNY</span>
          </div>
          <div className="text-xl font-bold text-[var(--bk-text-1)] tabular-nums mb-2.5">
            ¥{formatMoney(displayNet)}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--bk-line-2)] text-xs">
            <div title="不含理财">
              <div className="text-[var(--bk-text-3)] mb-0.5">总资产(不含理财)</div>
              <div className="font-semibold text-[var(--bk-text-1)] tabular-nums">
                ¥{formatMoney(displayDeposit)}
              </div>
            </div>
            <div>
              <div className="text-[var(--bk-text-3)] mb-0.5">总负债</div>
              <div className="font-semibold text-[var(--color-expense)] tabular-nums">
                ¥{formatMoney(displayLiabilities)}
              </div>
            </div>
          </div>
          {summary.stockTotal !== undefined && summary.stockTotal !== 0 && (
            <div
              className="mt-2 pt-2 border-t border-[var(--bk-line-2)] flex items-center justify-between text-xs"
              title={`理财总净资产 ¥${formatMoney(round2(displayNet + summary.stockTotal))}`}
            >
              <span className="text-[var(--bk-text-3)]">理财持仓</span>
              <span className="font-semibold text-[var(--bk-text-1)] tabular-nums">
                ¥{formatMoney(summary.stockTotal)}
              </span>
            </div>
          )}
        </div>

        {/* 2.5 本月预算紧凑进度卡片 */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('yimu:open-budget'))}
          className="w-full text-left rounded-[10px] px-3 py-2.5 border border-[var(--bk-line)] bg-[var(--bk-fill-1)] hover:border-[var(--bk-primary)] transition-colors"
          title="点击管理预算"
        >
          {budgetStatus?.totalBudget ? (
            (() => {
              const tb = budgetStatus.totalBudget;
              const pctWidth = Math.min(100, Math.max(0, tb.percent));
              const color = budgetBarColor(tb.status);
              return (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1 font-medium text-[var(--bk-text-2)]">
                      <Target className="w-3.5 h-3.5" style={{ color }} />
                      本月预算
                    </span>
                    <span className="tabular-nums font-semibold" style={{ color }}>
                      {tb.percent.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--bk-fill-2)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pctWidth}%`, backgroundColor: color }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[var(--bk-text-3)] tabular-nums gap-2">
                    <span className="truncate">
                      ¥{formatMoney(tb.spent)} / ¥{formatMoney(tb.amount)}
                    </span>
                    <span
                      className="shrink-0 font-medium"
                      style={{ color: tb.status === 'exceeded' ? '#E5484D' : tb.status === 'warning' ? '#F0A020' : undefined }}
                    >
                      {tb.remaining < 0
                        ? `已超支 ¥${formatMoney(Math.abs(tb.remaining))}`
                        : `日均 ¥${formatMoney(tb.dailyAllowance)}`}
                    </span>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="flex items-center justify-between text-xs text-[var(--bk-text-3)]">
              <span className="flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-[var(--bk-primary)]" />
                本月预算：未设置 · 点击配置
              </span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
            </div>
          )}
        </button>

        {/* 3. 资产 4 个 Tab + 列表 */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center bg-[var(--bk-fill-2)] p-0.5 rounded-[8px] text-xs">
              {(
                [
                  { id: 'normal', label: '账户' },
                  { id: 'reimbursement', label: '报销' },
                  { id: 'lendBorrow', label: '债务' },
                  { id: 'stock', label: '理财' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setAssetTab(t.id)}
                  className={`px-2 py-1 rounded-[6px] transition-colors font-medium ${
                    assetTab === t.id
                      ? 'bg-[var(--bk-surface)] text-[var(--bk-primary)] shadow-sm'
                      : 'text-[var(--bk-text-2)] hover:text-[var(--bk-text-1)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {assetTab !== 'stock' && (
              <button
                onClick={openAssetCreate}
                className="text-xs text-[var(--bk-primary)] hover:text-[var(--bk-primary-hover)] flex items-center gap-0.5 font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                新建
              </button>
            )}
          </div>

          {assetTab === 'reimbursement' && (
            <div className="mb-2 px-2.5 py-2 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--bk-text-2)]">
                待报销 <span className="font-semibold text-[var(--bk-primary)]">{pendingReimburseBills.length}</span> 笔 · 合计{' '}
                <span className="font-semibold text-[var(--bk-text-1)]">¥{formatMoney(pendingReimburseTotal)}</span>
              </span>
              <button
                onClick={() => setBatchReimburseModalOpen(true)}
                className="shrink-0 px-2.5 py-1 rounded-[6px] text-xs font-medium text-white bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)]"
              >
                批量报销
              </button>
            </div>
          )}

          {currentAssetId !== null && (
            <button
              onClick={() => setCurrentAssetId(null)}
              className="w-full mb-2 px-2.5 py-1.5 rounded-[6px] bg-[var(--bk-primary-soft)] text-[var(--bk-primary)] text-xs font-medium flex items-center justify-between"
            >
              <span>正在筛选单账户流水</span>
              <span className="underline">显示全部</span>
            </button>
          )}

          {assetTab === 'stock' ? (
            <div className="space-y-1.5">
              {stockAssetAccounts.length === 0 && visibleStocks.length === 0 ? (
                <div className="text-xs text-[var(--bk-text-3)] py-4 text-center">暂无理财账户</div>
              ) : (
                <>
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-[8px] bg-[var(--bk-fill-1)] border border-[var(--bk-line-2)] text-xs">
                    <span className="text-[var(--bk-text-3)]">合计市值</span>
                    <span className="font-semibold text-[var(--bk-text-1)] tabular-nums">
                      ¥{formatMoney(stockMarketTotal)}
                    </span>
                  </div>
                  {stockAssetAccounts.map((a) => renderAssetRow(a))}
                  {visibleStocks.map((s) => (
                    <div
                      key={s.stockAssetId}
                      className="flex items-center justify-between px-2.5 py-2 rounded-[8px] bg-[var(--bk-fill-1)] text-xs"
                    >
                      <div>
                        <div className="font-medium text-[var(--bk-text-1)]">{s.name}</div>
                        {s.code && <div className="text-[11px] text-[var(--bk-text-3)]">{s.code}</div>}
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-semibold text-[var(--bk-text-1)]">¥{formatMoney(s.amount)}</div>
                        {s.profit !== undefined && (
                          <div className={s.profit >= 0 ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'}>
                            {s.profit >= 0 ? '+' : ''}
                            {formatMoney(s.profit)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          ) : assetTab === 'normal' ? (
            <div className="space-y-2">
              {(hiddenNormalCount > 0 || !hideZeroOrExcluded) && normalAllAssets.length > 0 && (
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={toggleHideZeroOrExcluded}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] transition-colors border ${
                      hideZeroOrExcluded
                        ? 'bg-[var(--bk-fill-1)] border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)]'
                        : 'bg-[var(--bk-primary-soft)] border-[var(--bk-primary)]/40 text-[var(--bk-primary)]'
                    }`}
                  >
                    {hideZeroOrExcluded ? (
                      <>
                        <EyeOff className="w-3 h-3" />
                        <span>隐藏0元/不计入 (已藏 {hiddenNormalCount} 个)</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3 h-3" />
                        <span>显示全部</span>
                      </>
                    )}
                  </button>
                </div>
              )}
              {normalAssetGroups.length === 0 ? (
                <div className="text-xs text-[var(--bk-text-3)] py-4 text-center">
                  {hiddenNormalCount > 0 ? '已隐藏全部 0 元或不计入账户' : '暂无该类型账户'}
                </div>
              ) : (
                normalAssetGroups.map((group) => {
                  const collapsed = collapsedAssetGroups.has(group.key);
                  const groupTotal = round2(group.items.reduce((s, a) => s + a.assetNum, 0));
                  return (
                    <div key={group.key} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => toggleAssetGroup(group.key)}
                        className="w-full flex items-center justify-between px-1.5 py-1 rounded-[6px] text-[11px] text-[var(--bk-text-3)] hover:bg-[var(--bk-fill-1)] transition-colors"
                      >
                        <span className="flex items-center gap-1 font-medium">
                          {collapsed ? (
                            <ChevronRight className="w-3 h-3 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3 h-3 shrink-0" />
                          )}
                          <span>{group.label}</span>
                          <span className="text-[10px] text-[var(--bk-text-4)]">({group.items.length})</span>
                        </span>
                        <span
                          className={`tabular-nums font-medium ${
                            groupTotal < 0 ? 'text-[var(--color-expense)]' : 'text-[var(--bk-text-3)]'
                          }`}
                        >
                          ¥{formatMoney(groupTotal)}
                        </span>
                      </button>
                      {!collapsed && <div className="space-y-1">{group.items.map((a) => renderAssetRow(a))}</div>}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-1">
              {tabAssets.length === 0 ? (
                <div className="text-xs text-[var(--bk-text-3)] py-4 text-center">暂无该类型账户</div>
              ) : (
                tabAssets.map((a) => renderAssetRow(a))
              )}
            </div>
          )}
        </div>

        {/* 4. 标签筛选胶囊 */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[var(--bk-text-3)] flex items-center gap-1">
              <TagIcon className="w-3.5 h-3.5" />
              标签筛选
            </span>
            <button
              onClick={openTagCreate}
              className="text-xs text-[var(--bk-primary)] hover:text-[var(--bk-primary-hover)] flex items-center gap-0.5 font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              新建
            </button>
          </div>
          <div className="space-y-1.5">
            {(() => {
              const visibleIdSet = new Set(visibleTags.map((t) => t.tagId));
              const parents = visibleTags.filter((t) => !t.parentTagId || !visibleIdSet.has(t.parentTagId));
              const childrenByParent = new Map<number, typeof visibleTags>();
              for (const t of visibleTags) {
                if (t.parentTagId && visibleIdSet.has(t.parentTagId)) {
                  const arr = childrenByParent.get(t.parentTagId) || [];
                  arr.push(t);
                  childrenByParent.set(t.parentTagId, arr);
                }
              }
              const toggleGroup = (pid: number) =>
                setCollapsedTagGroups((prev) => {
                  const next = new Set(prev);
                  if (next.has(pid)) next.delete(pid);
                  else next.add(pid);
                  return next;
                });

              const renderTagBtn = (tag: (typeof visibleTags)[number]) => {
                const active = currentTagId === tag.tagId;
                const rawColor =
                  tag.color === -1 && tag.parentTagId
                    ? tagMap.get(tag.parentTagId)?.color ?? 0
                    : tag.color;
                const hex = colorIntToHex(rawColor, '#48ab93');
                const lum = getColorLuminance(hex);
                return (
                  <span key={tag.tagId} className="group inline-flex items-center gap-0.5">
                    <button
                      onClick={() => setCurrentTagId(active ? null : tag.tagId)}
                      className="px-2 py-0.5 rounded-[6px] text-xs font-medium transition-all border"
                      style={{
                        backgroundColor: active ? hex : `${hex}16`,
                        borderColor: active ? hex : `${hex}44`,
                        color: active ? (lum > 0.6 ? '#1f2329' : '#ffffff') : hex,
                      }}
                    >
                      #{tag.tagName}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => openTagEdit(tag, e)}
                      title="编辑标签"
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-black/5 text-[var(--bk-text-3)] transition-opacity"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                    </button>
                  </span>
                );
              };

              const leafParents = parents.filter((p) => (childrenByParent.get(p.tagId) || []).length === 0);
              const treeParents = parents.filter((p) => (childrenByParent.get(p.tagId) || []).length > 0);

              return (
                <>
                  {treeParents.map((p) => {
                    const children = childrenByParent.get(p.tagId) || [];
                    const collapsed = collapsedTagGroups.has(p.tagId);
                    const pHex = colorIntToHex(p.color, '#48ab93');
                    return (
                      <div key={p.tagId} className="space-y-1">
                        <div className="group flex items-center rounded-[6px] hover:bg-[var(--bk-fill-1)]">
                          <button
                            type="button"
                            onClick={() => toggleGroup(p.tagId)}
                            className="flex-1 min-w-0 flex items-center justify-between px-1 py-1 text-xs"
                          >
                            <span className="flex items-center gap-1.5 font-medium text-[var(--bk-text-2)]">
                              {collapsed ? (
                                <ChevronRight className="w-3.5 h-3.5 text-[var(--bk-text-4)]" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-[var(--bk-text-4)]" />
                              )}
                              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: pHex }} />
                              <span>{p.tagName}</span>
                            </span>
                            <span className="text-[11px] text-[var(--bk-text-4)]">{children.length}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => openTagEdit(p, e)}
                            title="编辑标签"
                            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-black/5 text-[var(--bk-text-3)] transition-opacity"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                        {!collapsed && (
                          <div className="pl-4 flex flex-wrap gap-1.5">
                            {children.map(renderTagBtn)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {leafParents.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {leafParents.map(renderTagBtn)}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      </div>

      {/* 账本新建/设置弹窗 */}
      {bookModal.open && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <form
            onSubmit={handleSaveBook}
            className="bg-[var(--bk-surface)] rounded-[12px] w-80 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[var(--bk-text-1)]">
                {bookModal.editing ? '账本设置' : '新建账本'}
              </h3>
              <button type="button" onClick={() => setBookModal({ open: false })}>
                <X className="w-4 h-4 text-[var(--bk-text-3)]" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">账本名称</label>
              <input
                value={bookNameInput}
                onChange={(e) => setBookNameInput(e.target.value)}
                placeholder="例如：家庭账本"
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                autoFocus
              />
            </div>
            <div className="space-y-2.5 pt-1">
              <label className="flex items-center justify-between text-sm text-[var(--bk-text-1)] cursor-pointer">
                <span>显示转账和借贷</span>
                <input
                  type="checkbox"
                  checked={bookShowTransfer}
                  onChange={(e) => setBookShowTransfer(e.target.checked)}
                  className="accent-[var(--bk-primary)] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-sm text-[var(--bk-text-1)] cursor-pointer">
                <span>显示理财</span>
                <input
                  type="checkbox"
                  checked={bookShowStock}
                  onChange={(e) => setBookShowStock(e.target.checked)}
                  className="accent-[var(--bk-primary)] w-4 h-4"
                />
              </label>
              {bookModal.editing && (
                <label className="flex items-center justify-between text-sm text-[var(--bk-text-1)] cursor-pointer">
                  <span>隐藏此账本</span>
                  <input
                    type="checkbox"
                    checked={bookHide}
                    onChange={(e) => setBookHide(e.target.checked)}
                    className="accent-[var(--bk-primary)] w-4 h-4"
                  />
                </label>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2">
              {bookModal.editing &&
              bookModal.editing.accountBookId !== 1 &&
              bookModal.editing.type !== 1 ? (
                bookDeleteConfirm ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[var(--color-expense)]">确认删除？</span>
                    <button
                      type="button"
                      disabled={bookDeleting}
                      onClick={() => void handleDeleteBook()}
                      className="px-2 py-1 text-xs rounded-[6px] bg-[var(--color-expense)] text-white font-medium disabled:opacity-50"
                    >
                      {bookDeleting ? '删除中' : '确认'}
                    </button>
                    <button
                      type="button"
                      disabled={bookDeleting}
                      onClick={() => setBookDeleteConfirm(false)}
                      className="text-[11px] text-[var(--bk-text-3)] hover:text-[var(--bk-text-1)]"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setBookDeleteConfirm(true)}
                    className="px-2.5 py-1.5 text-xs rounded-[8px] border border-[var(--color-expense)] text-[var(--color-expense)] hover:bg-[var(--color-expense)]/10 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    删除账本
                  </button>
                )
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBookModal({ open: false })}
                  className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)] text-white font-medium"
                >
                  保存
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 新建账户弹窗 */}
      {assetModalOpen && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <form
            onSubmit={handleCreateAsset}
            className="bg-[var(--bk-surface)] rounded-[12px] w-80 p-5 shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">新建账户</h3>
              <button type="button" onClick={() => setAssetModalOpen(false)}>
                <X className="w-4 h-4 text-[var(--bk-text-3)]" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">账户类型</label>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {[
                  { id: AssetType.CAPITAL, name: '资金账户' },
                  { id: AssetType.CREDIT_CARD, name: '信用卡' },
                  { id: AssetType.REIMBURSEMENT, name: '报销账户' },
                  { id: AssetType.LEND, name: '借出账户' },
                  { id: AssetType.BORROW, name: '借入账户' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setNewAssetType(opt.id)}
                    className={`py-1.5 rounded-[6px] border font-medium ${
                      newAssetType === opt.id
                        ? 'border-[var(--bk-primary)] bg-[var(--bk-primary-soft)] text-[var(--bk-primary)]'
                        : 'border-[var(--bk-line)] text-[var(--bk-text-2)]'
                    }`}
                  >
                    {opt.name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">账户名称</label>
              <input
                value={newAssetName}
                onChange={(e) => setNewAssetName(e.target.value)}
                placeholder="例如：工商银行卡"
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">
                {newAssetType === AssetType.CREDIT_CARD ? '当前欠款（正数将自动记为负余额）' : '初始余额'}
              </label>
              <input
                type="number"
                step="0.01"
                value={newAssetBalance}
                onChange={(e) => setNewAssetBalance(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
              />
            </div>
            {newAssetType === AssetType.CREDIT_CARD && (
              <>
                <div>
                  <label className="block text-xs text-[var(--bk-text-2)] mb-1">信用额度</label>
                  <input
                    type="number"
                    step="100"
                    value={newCreditLimit}
                    onChange={(e) => setNewCreditLimit(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-[var(--bk-text-2)] mb-1">账单日（选填 1~31）</label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={newBillingDay}
                      onChange={(e) => setNewBillingDay(e.target.value)}
                      placeholder="如 5"
                      className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--bk-text-2)] mb-1">还款日（选填 1~31）</label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={newRepaymentDay}
                      onChange={(e) => setNewRepaymentDay(e.target.value)}
                      placeholder="如 25"
                      className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                    />
                  </div>
                </div>
              </>
            )}
            <label className="flex items-center gap-2 text-xs text-[var(--bk-text-2)] cursor-pointer">
              <input
                type="checkbox"
                checked={newIntoTotalAsset}
                onChange={(e) => setNewIntoTotalAsset(e.target.checked)}
                className="accent-[var(--bk-primary)] w-4 h-4"
              />
              计入总资产
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAssetModalOpen(false)}
                className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium"
              >
                创建
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 调整余额弹窗 */}
      {adjustTarget && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <form
            onSubmit={handleAdjustSubmit}
            className="bg-[var(--bk-surface)] rounded-[12px] w-80 p-5 shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">调整余额 · {adjustTarget.assetName}</h3>
              <button type="button" onClick={() => setAdjustTarget(null)}>
                <X className="w-4 h-4 text-[var(--bk-text-3)]" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">
                当前余额：¥{formatMoney(adjustTarget.assetNum)}
              </label>
              <input
                type="number"
                step="0.01"
                value={adjustValue}
                onChange={(e) => setAdjustValue(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                autoFocus
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--bk-text-2)] cursor-pointer">
              <input
                type="checkbox"
                checked={adjustCreateBill}
                onChange={(e) => setAdjustCreateBill(e.target.checked)}
                className="accent-[var(--bk-primary)]"
              />
              <span>生成「{adjustTarget.assetName} 账户余额补齐」差额账单</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium"
              >
                确认调整
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 编辑账户弹窗 */}
      {editAssetTarget && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <form
            onSubmit={handleSaveAssetEdit}
            className="bg-[var(--bk-surface)] rounded-[12px] w-96 p-5 shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">编辑账户 · {editAssetTarget.assetName}</h3>
              <button type="button" onClick={() => setEditAssetTarget(null)}>
                <X className="w-4 h-4 text-[var(--bk-text-3)]" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">账户名称</label>
              <input
                value={editAssetName}
                onChange={(e) => setEditAssetName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">信用额度</label>
              <input
                type="number"
                step="0.01"
                value={editCreditLimit}
                onChange={(e) => setEditCreditLimit(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-[var(--bk-text-2)] mb-1">账单日 (1~31)</label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={editBillingDay}
                  onChange={(e) => setEditBillingDay(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--bk-text-2)] mb-1">还款日 (1~31)</label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={editRepaymentDay}
                  onChange={(e) => setEditRepaymentDay(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">备注</label>
              <input
                value={editRemark}
                onChange={(e) => setEditRemark(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
              />
            </div>
            <div className="space-y-2.5 pt-1">
              <label className="flex items-center justify-between text-sm text-[var(--bk-text-1)] cursor-pointer">
                <span>计入总资产</span>
                <input
                  type="checkbox"
                  checked={editIntoTotalAsset}
                  onChange={(e) => setEditIntoTotalAsset(e.target.checked)}
                  className="accent-[var(--bk-primary)] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-sm text-[var(--bk-text-1)] cursor-pointer">
                <span>隐藏账户</span>
                <input
                  type="checkbox"
                  checked={editHide}
                  onChange={(e) => setEditHide(e.target.checked)}
                  className="accent-[var(--bk-primary)] w-4 h-4"
                />
              </label>
            </div>
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={openDeleteFromEdit}
                className="px-3 py-1.5 text-sm rounded-[8px] border border-[var(--color-expense)] text-[var(--color-expense)] hover:bg-[var(--color-expense)]/10 flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                删除账户
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditAssetTarget(null)}
                  className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium"
                >
                  保存
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 删除账户双模式确认弹窗 */}
      {deleteAssetTarget && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-[60]">
          <div className="bg-[var(--bk-surface)] rounded-[12px] w-96 p-5 shadow-xl space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">删除账户 · {deleteAssetTarget.assetName}</h3>
              <button onClick={() => setDeleteAssetTarget(null)}>
                <X className="w-4 h-4 text-[var(--bk-text-3)]" />
              </button>
            </div>
            <p className="text-xs text-[var(--bk-text-2)]">请选择关联账单的处理方式：</p>
            <div className="space-y-2">
              <label className="flex items-start gap-2 p-2.5 rounded-[8px] border border-[var(--bk-line)] cursor-pointer">
                <input
                  type="radio"
                  name="deleteAssetMode"
                  checked={!deleteWithBills}
                  onChange={() => setDeleteWithBills(false)}
                  className="accent-[var(--bk-primary)] mt-0.5"
                />
                <span className="text-xs text-[var(--bk-text-1)]">保留历史账单（将关联账单置为「无账户」）</span>
              </label>
              <label className="flex items-start gap-2 p-2.5 rounded-[8px] border border-[var(--color-expense)] cursor-pointer">
                <input
                  type="radio"
                  name="deleteAssetMode"
                  checked={deleteWithBills}
                  onChange={() => setDeleteWithBills(true)}
                  className="accent-[var(--color-expense)] mt-0.5"
                />
                <span className="text-xs text-[var(--color-expense)]">
                  连同该账户关联账单一起永久删除（不可恢复）
                </span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteAssetTarget(null)}
                className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
              >
                取消
              </button>
              <button
                onClick={() => void handleDeleteAsset()}
                className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--color-expense)] text-white font-medium"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 余额历史抽屉 */}
      <AssetHistoryDrawer asset={historyAsset} onClose={() => setHistoryAsset(null)} />

      {/* 新建/编辑标签弹窗 */}
      {tagModalOpen && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <form
            onSubmit={handleSubmitTag}
            className="bg-[var(--bk-surface)] rounded-[12px] w-96 p-5 shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">{editingTag ? '编辑标签' : '新建标签'}</h3>
              <button type="button" onClick={() => setTagModalOpen(false)}>
                <X className="w-4 h-4 text-[var(--bk-text-3)]" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">标签名称</label>
              <input
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                placeholder="例如：宠物开支"
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">父级分组</label>
              <select
                value={newTagParentId}
                onChange={(e) => setNewTagParentId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
              >
                <option value={0}>顶级分组 / 独立标签</option>
                {tagParentOptions.map((t) => (
                  <option key={t.tagId} value={t.tagId}>
                    {t.tagName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1.5">颜色（20 色预设）</label>
              <div className="grid grid-cols-10 gap-1.5">
                {TAG_PRESET_PALETTE.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setNewTagColor(hex);
                      setNewTagInheritColor(false);
                    }}
                    className={`w-5 h-5 rounded-full transition-transform ${
                      !newTagInheritColor && newTagColor === hex
                        ? 'scale-125 ring-2 ring-offset-1 ring-[var(--bk-text-1)]'
                        : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              {newTagParentId > 0 && (
                <label className="flex items-center gap-2 text-xs text-[var(--bk-text-2)] cursor-pointer mt-2">
                  <input
                    type="checkbox"
                    checked={newTagInheritColor}
                    onChange={(e) => setNewTagInheritColor(e.target.checked)}
                    className="accent-[var(--bk-primary)] w-3.5 h-3.5"
                  />
                  继承父标签色
                </label>
              )}
            </div>
            <div>
              <div className="text-xs text-[var(--bk-text-2)] mb-1.5">在以下账本中隐藏</div>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {data.accountBooks.map((b) => (
                  <label
                    key={b.accountBookId}
                    className="flex items-center gap-1 text-xs text-[var(--bk-text-2)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={newTagHideBooks.includes(b.accountBookId)}
                      onChange={(e) =>
                        setNewTagHideBooks((prev) =>
                          e.target.checked
                            ? [...prev, b.accountBookId]
                            : prev.filter((id) => id !== b.accountBookId)
                        )
                      }
                      className="accent-[var(--bk-primary)] w-3.5 h-3.5"
                    />
                    {b.bookName}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between pt-2">
              {editingTag ? (
                tagDeleteConfirm ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[var(--color-expense)]">
                      确认删除？将解绑所有账单上的该标签
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTag()}
                      className="px-2 py-1 text-xs rounded-[6px] bg-[var(--color-expense)] text-white"
                    >
                      确认
                    </button>
                    <button
                      type="button"
                      onClick={() => setTagDeleteConfirm(false)}
                      className="text-[11px] text-[var(--bk-text-3)]"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTagDeleteConfirm(true)}
                    className="px-3 py-1.5 text-sm rounded-[8px] border border-[var(--color-expense)] text-[var(--color-expense)] hover:bg-[var(--color-expense)]/10 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    删除标签
                  </button>
                )
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTagModalOpen(false)}
                  className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium"
                >
                  {editingTag ? '保存' : '创建'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
