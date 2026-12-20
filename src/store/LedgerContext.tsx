import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AccountBook,
  Asset,
  AssetHistory,
  AssetType,
  Bill,
  BillAttachment,
  BillRecordType,
  BootstrapData,
  ChildCategory,
  Lend,
  LendType,
  LedgerSummary,
  NavTab,
  OrderItem,
  ParentCategory,
  ParsedImportRow,
  Preferences,
  DEFAULT_PREFERENCES,
  Refund,
  Reimbursement,
  ReimbursementEntry,
  Tag,
  Transfer,
} from '../types/domain';
import { apiClient } from '../api/client';
import { createFictionalDemoData } from '../data/demoSeed';
import {
  INCOME_OTHER_CHILD_CATEGORY_ID,
  INCOME_PARENT_CATEGORY_ID,
  OTHER_EXPENSE_PARENT_CATEGORY_ID,
} from '../constants/categories';
import { encodeReimbursementEntries, parseReimbursementEntries, round2 } from '../utils/format';

const PREFS_KEY = 'preferences';
/** 兼容旧键；自动选择只写此键 */
const LAST_BOOK_KEY = 'lastBookId';
/** 仅在用户于 SidebarPanel 主动点击账本时写入 */
const YIMU_LAST_BOOK_KEY = 'yimu_last_book_id';
/** 用户是否已显式锁定某账本（含空账本）的标志 */
const EXPLICIT_BOOK_KEY = 'yimu_last_book_id_explicit';

export interface ToastMessage {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface LedgerContextValue {
  data: BootstrapData;
  loading: boolean;
  backendOnline: boolean;
  /** /api/summary 结果（stockTotal 可选，旧后端可能缺失） */
  summary: LedgerSummary;
  toast: ToastMessage | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;

  activeNav: NavTab;
  setActiveNav: (nav: NavTab) => void;

  preferences: Preferences;
  updatePreferences: (patch: Partial<Preferences>) => Promise<void>;

  currentBookId: number;
  setCurrentBookId: (id: number) => void;
  currentBook: AccountBook;

  currentAssetId: number | null;
  setCurrentAssetId: (id: number | null) => void;

  currentTagId: number | null;
  setCurrentTagId: (id: number | null) => void;

  selectedItem: { kind: 'bill' | 'transfer' | 'lend'; id: number } | null;
  setSelectedItem: (item: { kind: 'bill' | 'transfer' | 'lend'; id: number } | null) => void;

  // Lookup maps
  parentCategoryMap: Map<number, ParentCategory>;
  childCategoryMap: Map<number, ChildCategory>;
  assetMap: Map<number, Asset>;
  bookMap: Map<number, AccountBook>;
  tagMap: Map<number, Tag>;
  refundMap: Map<number, Refund>;
  reimbursementMap: Map<number, Reimbursement>;

  // Modals visibility
  importModalOpen: boolean;
  setImportModalOpen: (v: boolean) => void;
  prefsModalOpen: boolean;
  setPrefsModalOpen: (v: boolean) => void;
  batchesModalOpen: boolean;
  setBatchesModalOpen: (v: boolean) => void;
  categoryModalOpen: boolean;
  setCategoryModalOpen: (v: boolean) => void;
  batchReimburseModalOpen: boolean;
  setBatchReimburseModalOpen: (v: boolean) => void;
  rulesModalOpen: boolean;
  setRulesModalOpen: (v: boolean) => void;
  budgetModalOpen: boolean;
  setBudgetModalOpen: (v: boolean) => void;
  cycleModalOpen: boolean;
  setCycleModalOpen: (v: boolean) => void;

  // Actions
  refreshAll: () => Promise<void>;
  saveBook: (book: Partial<AccountBook>) => Promise<void>;
  updateBookSettings: (id: number, patch: Partial<AccountBook>) => Promise<void>;
  saveAsset: (asset: Partial<Asset>) => Promise<void>;
  adjustAssetBalance: (id: number, newBalance: number, createDiffBill: boolean) => Promise<void>;
  deleteAsset: (id: number, deleteBills: boolean) => Promise<void>;
  saveTag: (tag: Partial<Tag>) => Promise<void>;
  saveBill: (bill: Partial<Bill>) => Promise<Bill>;
  deleteBill: (billId: number) => Promise<void>;
  saveBillOrderItems: (billId: number, items: OrderItem[]) => Promise<void>;
  backfillOrderItems: () => Promise<void>;
  addRefund: (billId: number, payload: { assetId: number; amount: number; time: number; remark: string }) => Promise<void>;
  deleteRefundItem: (billId: number, refundItemIndex: number, refundId?: number) => Promise<void>;
  addReimbursement: (
    billId: number,
    payload: { targetAssetId: number; amount: number; time: number; remark: string; end: boolean }
  ) => Promise<void>;
  deleteReimbursementEntry: (billId: number, entryIndex: number, resetStatus: boolean) => Promise<void>;
  saveTransfer: (transfer: Partial<Transfer>) => Promise<void>;
  deleteTransfer: (transferId: number) => Promise<void>;
  updateLend: (lend: Partial<Lend>) => Promise<void>;
  deleteLend: (lendId: number) => Promise<void>;
  saveLend: (lend: Partial<Lend>) => Promise<void>;
  fetchAssetHistory: (assetId: number) => Promise<AssetHistory[]>;
  calibrateAsset: (
    assetId: number,
    payload: { targetBalance: number; intoTotalAsset?: boolean; note?: string }
  ) => Promise<void>;
  updateTag: (id: number, patch: Partial<Tag>) => Promise<void>;
  deleteTag: (id: number) => Promise<void>;
  createParentCategory: (payload: {
    name: string;
    icon?: string;
    isIncome?: boolean;
    hide?: boolean;
    hideBooks?: number[];
    positionWeight?: number;
  }) => Promise<void>;
  updateParentCategory: (id: number, patch: Partial<ParentCategory>) => Promise<void>;
  deleteParentCategory: (id: number) => Promise<void>;
  createChildCategory: (payload: {
    parentId: number;
    name: string;
    icon?: string;
    isIncome?: boolean;
    hide?: boolean;
    hideBooks?: number[];
    positionWeight?: number;
  }) => Promise<void>;
  updateChildCategory: (id: number, patch: Partial<ChildCategory>) => Promise<void>;
  deleteChildCategory: (id: number) => Promise<void>;
  batchReimburseBills: (payload: {
    billIds: number[];
    targetAssetId: number;
    totalAmount: number;
    time: number;
    remark: string;
    end: boolean;
  }) => Promise<void>;
  uploadBillAttachment: (billId: number, file: File) => Promise<BillAttachment | null>;
  deleteBillAttachment: (billId: number, attachmentId: number) => Promise<void>;
  commitImportRows: (payload: {
    source: string;
    fileName: string;
    bookResolutions: Record<string, { action: 'create' | 'map' | 'skip'; targetBookId?: number }>;
    rows: ParsedImportRow[];
  }) => Promise<number>;
  undoImportBatch: (batchId: number) => Promise<void>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

function loadPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return DEFAULT_PREFERENCES;
}

export const LedgerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<BootstrapData>(() => createFictionalDemoData());
  const [loading, setLoading] = useState<boolean>(true);
  const [backendOnline, setBackendOnline] = useState<boolean>(false);
  const [summary, setSummary] = useState<LedgerSummary>({ deposit: 0, liabilities: 0, net: 0 });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // 本次会话内用户是否主动点击过账本；为 true 时后续 refreshAll 不再改写其选择
  const explicitInSessionRef = React.useRef<boolean>(false);

  const [activeNav, setActiveNav] = useState<NavTab>('home');
  const [preferences, setPreferences] = useState<Preferences>(loadPreferences);
  const [currentBookId, setCurrentBookIdState] = useState<number>(() => {
    const raw = localStorage.getItem(YIMU_LAST_BOOK_KEY) ?? localStorage.getItem(LAST_BOOK_KEY);
    const saved = Number(raw);
    return Number.isFinite(saved) && saved > 0 ? saved : 1;
  });
  const [currentAssetId, setCurrentAssetId] = useState<number | null>(null);
  const [currentTagId, setCurrentTagId] = useState<number | null>(null);
  const [selectedItem, setSelectedItem] = useState<{ kind: 'bill' | 'transfer' | 'lend'; id: number } | null>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [prefsModalOpen, setPrefsModalOpen] = useState(false);
  const [batchesModalOpen, setBatchesModalOpen] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [batchReimburseModalOpen, setBatchReimburseModalOpen] = useState(false);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [cycleModalOpen, setCycleModalOpen] = useState(false);

  // 跨视图打开预算 / 周期模板弹窗
  useEffect(() => {
    const openBudget = () => setBudgetModalOpen(true);
    const openCycles = () => setCycleModalOpen(true);
    window.addEventListener('yimu:open-budget', openBudget);
    window.addEventListener('yimu:open-cycles', openCycles);
    return () => {
      window.removeEventListener('yimu:open-budget', openBudget);
      window.removeEventListener('yimu:open-cycles', openCycles);
    };
  }, []);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now();
    setToast({ id, message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }, []);

  // 同步 html.color-swapped
  useEffect(() => {
    document.documentElement.classList.toggle('color-swapped', preferences.amountColorSwapped);
    localStorage.setItem(PREFS_KEY, JSON.stringify(preferences));
  }, [preferences]);

  const setCurrentBookId = useCallback((id: number) => {
    setCurrentBookIdState(id);
    // 用户主动点击：严格写入 yimu_last_book_id 并打上显式标志（哪怕是空账本也要记住）
    localStorage.setItem(LAST_BOOK_KEY, String(id));
    localStorage.setItem(YIMU_LAST_BOOK_KEY, String(id));
    localStorage.setItem(EXPLICIT_BOOK_KEY, '1');
    explicitInSessionRef.current = true;
    setCurrentAssetId(null);
    setSelectedItem(null);
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const { data: fresh, preferences: serverPrefs } = await apiClient.fetchBootstrap();
      setData(fresh);
      if (serverPrefs) {
        setPreferences((prev) => ({ ...prev, ...serverPrefs }));
      }
      setBackendOnline(true);

      // /api/summary 是可选增强：旧后端缺字段或接口缺失都不影响主流程
      try {
        setSummary(await apiClient.fetchSummary());
      } catch {
        // 保留默认全 0
      }

      setCurrentBookIdState((prev) => {
        const visibleBooks = fresh.accountBooks.filter((b) => !b.hide);
        const visibleIds = new Set(visibleBooks.map((b) => b.accountBookId));

        // 每账本记录数：bills + transfers（仅计入「显示转账」的账本）
        const counts = new Map<number, number>();
        for (const b of fresh.bills) {
          counts.set(b.accountBookId, (counts.get(b.accountBookId) ?? 0) + 1);
        }
        for (const t of fresh.transfers) {
          const book = visibleBooks.find((bk) => bk.accountBookId === t.accountBookId);
          if (book && !book.notShowTransfer) {
            counts.set(t.accountBookId, (counts.get(t.accountBookId) ?? 0) + 1);
          }
        }

        const ranked = visibleBooks.slice().sort((a, b) => b.positionWeight - a.positionWeight);
        const nonEmpty = ranked.filter((b) => (counts.get(b.accountBookId) ?? 0) > 0);

        // 本次会话内用户已主动点击账本 → 完全尊重其选择（包括空账本）
        if (explicitInSessionRef.current && visibleIds.has(prev)) return prev;

        const explicitFlag = localStorage.getItem(EXPLICIT_BOOK_KEY) === '1';
        const storedVisible = visibleIds.has(prev);
        const storedCount = counts.get(prev) ?? 0;
        // 未显式锁定 / 存储 ID 缺失或隐藏 / 指向 0 记录账本且存在非空可见账本 → 自动选最高权重非空账本
        const shouldAuto = !explicitFlag || !storedVisible || (storedCount === 0 && nonEmpty.length > 0);

        let nextId: number;
        if (shouldAuto && nonEmpty.length > 0) {
          nextId = nonEmpty[0].accountBookId;
        } else if (storedVisible) {
          nextId = prev;
        } else {
          nextId = ranked[0]?.accountBookId ?? 1;
        }

        // 自动选择只写兼容键，不写 yimu_last_book_id / explicit 标志
        localStorage.setItem(LAST_BOOK_KEY, String(nextId));
        return nextId;
      });
    } catch {
      setBackendOnline(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const updatePreferences = useCallback(
    async (patch: Partial<Preferences>) => {
      const next = { ...preferences, ...patch };
      setPreferences(next);
      if (backendOnline) {
        try {
          await apiClient.savePreferences(next);
        } catch {
          // ignore if backend lacks endpoint
        }
      }
    },
    [preferences, backendOnline]
  );

  const currentBook = useMemo(() => {
    return (
      data.accountBooks.find((b) => b.accountBookId === currentBookId) ||
      data.accountBooks[0] || {
        accountBookId: 1,
        bookName: '日常账本',
        type: 1,
        positionWeight: 100,
      }
    );
  }, [data.accountBooks, currentBookId]);

  const parentCategoryMap = useMemo(
    () => new Map(data.parentCategories.map((p) => [p.categoryId, p])),
    [data.parentCategories]
  );
  const childCategoryMap = useMemo(
    () => new Map(data.childCategories.map((c) => [c.categoryId, c])),
    [data.childCategories]
  );
  const assetMap = useMemo(
    () => new Map(data.assets.map((a) => [a.assetId, a])),
    [data.assets]
  );
  const bookMap = useMemo(
    () => new Map(data.accountBooks.map((b) => [b.accountBookId, b])),
    [data.accountBooks]
  );
  const tagMap = useMemo(() => new Map(data.tags.map((t) => [t.tagId, t])), [data.tags]);
  const refundMap = useMemo(
    () => new Map(data.refunds.map((r) => [r.billId, r])),
    [data.refunds]
  );
  const reimbursementMap = useMemo(
    () => new Map(data.reimbursements.map((r) => [r.billId, r])),
    [data.reimbursements]
  );

  const saveBook = useCallback(
    async (book: Partial<AccountBook>) => {
      if (backendOnline) {
        await apiClient.saveBook(book);
        await refreshAll();
        showToast('账本已保存', 'success');
        return;
      }
      setData((prev) => {
        const maxWeight = Math.max(0, ...prev.accountBooks.map((b) => b.positionWeight));
        const maxId = Math.max(0, ...prev.accountBooks.map((b) => b.accountBookId));
        const created: AccountBook = {
          accountBookId: maxId + 1,
          bookName: book.bookName || '新账本',
          type: 2,
          notShowTransfer: Boolean(book.notShowTransfer),
          notShowStock: Boolean(book.notShowStock),
          hide: false,
          positionWeight: maxWeight + 1,
          updateTime: Date.now(),
        };
        return { ...prev, accountBooks: [created, ...prev.accountBooks] };
      });
      showToast('账本已创建', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const updateBookSettings = useCallback(
    async (id: number, patch: Partial<AccountBook>) => {
      if (backendOnline) {
        await apiClient.updateBook(id, patch);
        await refreshAll();
        showToast('账本设置已更新', 'success');
        return;
      }
      setData((prev) => ({
        ...prev,
        accountBooks: prev.accountBooks.map((b) =>
          b.accountBookId === id ? { ...b, ...patch, updateTime: Date.now() } : b
        ),
      }));
      showToast('账本设置已更新', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const saveAsset = useCallback(
    async (asset: Partial<Asset>) => {
      if (backendOnline) {
        await apiClient.saveAsset(asset);
        await refreshAll();
        showToast('账户已保存', 'success');
        return;
      }
      setData((prev) => {
        const maxWeight = Math.max(0, ...prev.assets.map((a) => a.positionWeight));
        const maxId = Math.max(0, ...prev.assets.map((a) => a.assetId));
        const newId = asset.assetId || maxId + 1;
        const exists = prev.assets.some((a) => a.assetId === newId);
        const nextAsset: Asset = {
          assetId: newId,
          assetName: asset.assetName || '新账户',
          assetType: asset.assetType ?? AssetType.CAPITAL,
          assetNum: round2(asset.assetNum ?? 0),
          creditLimit: asset.creditLimit,
          billingDay: asset.billingDay,
          repaymentDay: asset.repaymentDay,
          hide: asset.hide ?? false,
          showBook: asset.showBook ?? [],
          positionWeight: asset.positionWeight ?? maxWeight + 1,
          updateTime: Date.now(),
        };
        const assets = exists
          ? prev.assets.map((a) => (a.assetId === newId ? nextAsset : a))
          : [nextAsset, ...prev.assets];
        return { ...prev, assets };
      });
      showToast('账户已保存', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const adjustAssetBalance = useCallback(
    async (id: number, newBalance: number, createDiffBill: boolean) => {
      if (backendOnline) {
        await apiClient.adjustAssetBalance(id, { newBalance, createDiffBill, bookId: currentBookId });
        await refreshAll();
        showToast('余额已调整', 'success');
        return;
      }
      setData((prev) => {
        const target = prev.assets.find((a) => a.assetId === id);
        if (!target) return prev;
        const diff = round2(newBalance - target.assetNum);
        if (diff === 0) return prev;
        const now = Date.now();
        const nextAssets = prev.assets.map((a) =>
          a.assetId === id ? { ...a, assetNum: round2(newBalance), updateTime: now } : a
        );
        const nextHistories = [
          {
            assetHistoryId: now,
            assetId: id,
            historyNum: round2(newBalance),
            time: now,
            remark: '手动余额调整',
          },
          ...prev.assetHistories,
        ];
        let nextBills = prev.bills;
        if (createDiffBill) {
          const isInc = diff > 0;
          const maxBillId = Math.max(1000, ...prev.bills.map((b) => b.billId));
          const diffBill: Bill = {
            billId: maxBillId + 1,
            accountBookId: currentBookId,
            assetId: id,
            parentCategoryId: isInc ? INCOME_PARENT_CATEGORY_ID : OTHER_EXPENSE_PARENT_CATEGORY_ID,
            childCategoryId: isInc ? INCOME_OTHER_CHILD_CATEGORY_ID : 0,
            billType: BillRecordType.AUTO,
            cost: isInc ? Math.abs(diff) : -Math.abs(diff),
            grossAmount: Math.abs(diff),
            time: now,
            billRemark: `${target.assetName} 账户余额补齐`,
            tags: [],
          };
          nextBills = [diffBill, ...prev.bills];
        }
        return { ...prev, assets: nextAssets, assetHistories: nextHistories, bills: nextBills };
      });
      showToast('账户余额已更新', 'success');
    },
    [backendOnline, currentBookId, refreshAll, showToast]
  );

  const deleteAsset = useCallback(
    async (id: number, deleteBills: boolean) => {
      if (backendOnline) {
        await apiClient.deleteAsset(id, deleteBills);
        await refreshAll();
        if (currentAssetId === id) setCurrentAssetId(null);
        showToast('账户已删除', 'success');
        return;
      }
      setData((prev) => {
        const nextAssets = prev.assets.filter((a) => a.assetId !== id);
        const nextBills = deleteBills
          ? prev.bills.filter((b) => b.assetId !== id)
          : prev.bills.map((b) => (b.assetId === id ? { ...b, assetId: -1 } : b));
        return { ...prev, assets: nextAssets, bills: nextBills };
      });
      if (currentAssetId === id) setCurrentAssetId(null);
      showToast('账户已删除', 'success');
    },
    [backendOnline, currentAssetId, refreshAll, showToast]
  );

  const saveTag = useCallback(
    async (tag: Partial<Tag>) => {
      if (backendOnline) {
        await apiClient.saveTag(tag);
        await refreshAll();
        showToast('标签已保存', 'success');
        return;
      }
      setData((prev) => {
        const maxWeight = Math.max(0, ...prev.tags.map((t) => t.positionWeight));
        const maxId = Math.max(0, ...prev.tags.map((t) => t.tagId));
        const newTag: Tag = {
          tagId: tag.tagId || maxId + 1,
          tagName: tag.tagName || '新标签',
          parentTagId: tag.parentTagId ?? 0,
          color: tag.color ?? 0,
          hide: false,
          positionWeight: tag.positionWeight ?? maxWeight + 1,
          updateTime: Date.now(),
        };
        return { ...prev, tags: [newTag, ...prev.tags] };
      });
      showToast('标签已创建', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const saveBill = useCallback(
    async (billInput: Partial<Bill>): Promise<Bill> => {
      if (backendOnline) {
        const res = (await apiClient.saveBill(billInput)) as Bill;
        await refreshAll();
        showToast(billInput.billId ? '账单已更新' : '已记一笔', 'success');
        return res;
      }

      let savedBill!: Bill;
      setData((prev) => {
        const now = Date.now();
        const existing = billInput.billId ? prev.bills.find((b) => b.billId === billInput.billId) : undefined;
        const isInc =
          (billInput.parentCategoryId ?? existing?.parentCategoryId ?? 7) === INCOME_PARENT_CATEGORY_ID;
        const absCost = round2(Math.abs(billInput.cost ?? existing?.cost ?? 0));
        const signedCost = isInc ? absCost : -absCost;

        if (existing) {
          const refund = prev.refunds.find((r) => r.billId === existing.billId);
          const refundOffset = refund?.refundNum ?? 0;
          const oldIsInc = existing.parentCategoryId === INCOME_PARENT_CATEGORY_ID;
          const oldDelta = oldIsInc
            ? -(Math.abs(existing.cost) + refundOffset)
            : +(Math.abs(existing.cost) + refundOffset);
          const newDelta = isInc ? +(absCost + refundOffset) : -(absCost + refundOffset);

          const nextBill: Bill = {
            ...existing,
            ...billInput,
            cost: signedCost,
            grossAmount: round2(absCost + refundOffset),
            updateTime: now,
          };
          savedBill = nextBill;

          const nextAssets = prev.assets.map((a) => {
            if (existing.assetId === nextBill.assetId) {
              if (a.assetId === nextBill.assetId) {
                return { ...a, assetNum: round2(a.assetNum + oldDelta + newDelta) };
              }
              return a;
            }
            if (a.assetId === existing.assetId) {
              return { ...a, assetNum: round2(a.assetNum + oldDelta) };
            }
            if (a.assetId === nextBill.assetId) {
              return { ...a, assetNum: round2(a.assetNum + newDelta) };
            }
            return a;
          });

          return {
            ...prev,
            assets: nextAssets,
            bills: prev.bills.map((b) => (b.billId === existing.billId ? nextBill : b)),
          };
        }

        const maxId = Math.max(1000, ...prev.bills.map((b) => b.billId));
        const created: Bill = {
          billId: maxId + 1,
          accountBookId: billInput.accountBookId ?? currentBookId,
          assetId: billInput.assetId ?? -1,
          parentCategoryId: billInput.parentCategoryId ?? 7,
          childCategoryId: billInput.childCategoryId ?? 706,
          billType: billInput.billType ?? BillRecordType.QUICK,
          cost: signedCost,
          grossAmount: absCost,
          time: billInput.time ?? now,
          billRemark: billInput.billRemark ?? '',
          poiAddress: billInput.poiAddress ?? '',
          totalAddress: billInput.totalAddress ?? '',
          tags: billInput.tags ?? [],
          notIntoTotal: Boolean(billInput.notIntoTotal),
          notIntoBudget: Boolean(billInput.notIntoBudget),
          reimbursement: Boolean(billInput.reimbursement),
          reimbursementEnd: Boolean(billInput.reimbursementEnd),
          discountNumber: billInput.discountNumber ?? 0,
          updateTime: now,
        };
        savedBill = created;

        const delta = isInc ? absCost : -absCost;
        const nextAssets =
          created.assetId > 0
            ? prev.assets.map((a) =>
                a.assetId === created.assetId ? { ...a, assetNum: round2(a.assetNum + delta) } : a
              )
            : prev.assets;

        return { ...prev, assets: nextAssets, bills: [created, ...prev.bills] };
      });
      showToast(billInput.billId ? '账单已更新' : '已记一笔', 'success');
      return savedBill;
    },
    [backendOnline, currentBookId, refreshAll, showToast]
  );

  const deleteBill = useCallback(
    async (billId: number) => {
      if (backendOnline) {
        await apiClient.deleteBill(billId);
        await refreshAll();
        if (selectedItem?.kind === 'bill' && selectedItem.id === billId) {
          setSelectedItem(null);
        }
        showToast('账单已删除', 'success');
        return;
      }

      setData((prev) => {
        const target = prev.bills.find((b) => b.billId === billId);
        if (!target) return prev;
        const isInc = target.parentCategoryId === INCOME_PARENT_CATEGORY_ID;
        const refund = prev.refunds.find((r) => r.billId === billId);
        const reimb = prev.reimbursements.find((r) => r.billId === billId);

        let nextAssets = [...prev.assets];
        // 1. 回滚原账单（按当前净额或含退款）
        const revertBill = isInc ? -Math.abs(target.cost) : Math.abs(target.cost);
        if (target.assetId > 0) {
          nextAssets = nextAssets.map((a) =>
            a.assetId === target.assetId ? { ...a, assetNum: round2(a.assetNum + revertBill) } : a
          );
        }

        // 2. 回滚报销入账
        if (reimb) {
          const entries = parseReimbursementEntries(reimb.reimbursementNumbers);
          for (const e of entries) {
            nextAssets = nextAssets.map((a) =>
              a.assetId === e.assetId ? { ...a, assetNum: round2(a.assetNum - e.amount) } : a
            );
          }
        }

        // 3. 回滚退款 & 删除关联差额账单
        const relatedBillIds = new Set<number>();
        if (refund) {
          for (const item of refund.refundInfos) {
            if (item.relatedBillId) relatedBillIds.add(item.relatedBillId);
            const revertRef = isInc ? +item.number : -item.number;
            if (item.assetId > 0) {
              nextAssets = nextAssets.map((a) =>
                a.assetId === item.assetId ? { ...a, assetNum: round2(a.assetNum + revertRef) } : a
              );
            }
          }
        }

        return {
          ...prev,
          assets: nextAssets,
          bills: prev.bills.filter((b) => b.billId !== billId && !relatedBillIds.has(b.billId)),
          refunds: prev.refunds.filter((r) => r.billId !== billId),
          reimbursements: prev.reimbursements.filter((r) => r.billId !== billId),
          lends: prev.lends.map((l) => (l.billId === billId ? { ...l, billId: -1 } : l)),
          transfers: prev.transfers.map((t) => (t.billId === billId ? { ...t, billId: 0 } : t)),
        };
      });
      if (selectedItem?.kind === 'bill' && selectedItem.id === billId) {
        setSelectedItem(null);
      }
      showToast('账单及关联记录已删除', 'success');
    },
    [backendOnline, refreshAll, selectedItem, showToast]
  );

  /** 整单覆盖保存子商品明细；离线时直接更新本地账单数据 */
  const saveBillOrderItems = useCallback(
    async (billId: number, items: OrderItem[]) => {
      if (backendOnline) {
        await apiClient.saveBillOrderItems(billId, items);
        await refreshAll();
        showToast(`已保存 ${items.length} 条子商品`, 'success');
        return;
      }
      setData((prev) => ({
        ...prev,
        bills: prev.bills.map((b) => (b.billId === billId ? { ...b, orderItems: items } : b)),
      }));
      showToast(`已保存 ${items.length} 条子商品（离线）`, 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  /** 从历史 SKU JSON 回填子商品表；离线时无后端可写，给出明确提示 */
  const backfillOrderItems = useCallback(async () => {
    if (!backendOnline) {
      showToast('离线模式下无法回填，请连接本地 SQLite 服务后重试', 'error');
      return;
    }
    const rec = (await apiClient.backfillOrderItems()) as { insertedItems?: number; processedBills?: number };
    await refreshAll();
    showToast(`已回填 ${rec?.insertedItems ?? rec?.processedBills ?? 0} 条历史订单 SKU`, 'success');
  }, [backendOnline, refreshAll, showToast]);

  const addRefund = useCallback(
    async (billId: number, payload: { assetId: number; amount: number; time: number; remark: string }) => {
      if (backendOnline) {
        await apiClient.addRefund(billId, payload);
        await refreshAll();
        showToast('退款记录已添加', 'success');
        return;
      }

      setData((prev) => {
        const bill = prev.bills.find((b) => b.billId === billId);
        if (!bill) return prev;
        const isInc = bill.parentCategoryId === INCOME_PARENT_CATEGORY_ID;
        const currentAbs = Math.abs(bill.cost);
        const refundAmt = round2(payload.amount);
        const isOver = refundAmt > currentAbs;
        const newAbs = isOver ? 0 : round2(currentAbs - refundAmt);
        const restoreCostNum = isOver ? currentAbs : 0;

        let nextBills = [...prev.bills];
        let relatedBillId: number | undefined;
        if (isOver) {
          const excess = round2(refundAmt - currentAbs);
          const maxBillId = Math.max(1000, ...prev.bills.map((b) => b.billId));
          relatedBillId = maxBillId + 1;
          const diffIsIncome = !isInc;
          const diffBill: Bill = {
            billId: relatedBillId,
            accountBookId: bill.accountBookId,
            assetId: 0, // assetId 0 防止重复变动余额
            parentCategoryId: diffIsIncome ? INCOME_PARENT_CATEGORY_ID : OTHER_EXPENSE_PARENT_CATEGORY_ID,
            childCategoryId: diffIsIncome ? INCOME_OTHER_CHILD_CATEGORY_ID : 0,
            billType: BillRecordType.AUTO,
            cost: diffIsIncome ? excess : -excess,
            grossAmount: excess,
            time: payload.time,
            billRemark: bill.billRemark ? `退款差额：${bill.billRemark}` : '退款差额',
            tags: [],
          };
          nextBills = [diffBill, ...nextBills];
        }

        nextBills = nextBills.map((b) =>
          b.billId === billId
            ? { ...b, cost: isInc ? newAbs : -newAbs, isRefund: 1, updateTime: Date.now() }
            : b
        );

        const assetDelta = isInc ? -refundAmt : +refundAmt;
        const nextAssets = prev.assets.map((a) =>
          a.assetId === payload.assetId ? { ...a, assetNum: round2(a.assetNum + assetDelta) } : a
        );

        const existingRefund = prev.refunds.find((r) => r.billId === billId);
        const newItem = {
          refundItemId: Date.now(),
          assetId: payload.assetId,
          number: refundAmt,
          time: payload.time,
          remark: payload.remark,
          restoreCostNum,
          relatedBillId,
        };

        let nextRefunds: Refund[];
        if (existingRefund) {
          nextRefunds = prev.refunds.map((r) =>
            r.billId === billId
              ? {
                  ...r,
                  refundNum: round2(r.refundNum + refundAmt),
                  refundInfos: [...r.refundInfos, newItem],
                }
              : r
          );
        } else {
          const maxRfId = Math.max(4000, ...prev.refunds.map((r) => r.refundId));
          nextRefunds = [
            ...prev.refunds,
            {
              refundId: maxRfId + 1,
              billId,
              refundNum: refundAmt,
              refundInfos: [newItem],
            },
          ];
        }

        return { ...prev, bills: nextBills, assets: nextAssets, refunds: nextRefunds };
      });
      showToast('退款成功', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const deleteRefundItem = useCallback(
    async (billId: number, refundItemIndex: number, refundId?: number) => {
      if (backendOnline && refundId) {
        await apiClient.deleteRefundItem(refundId);
        await refreshAll();
        showToast('已撤销退款记录', 'success');
        return;
      }

      setData((prev) => {
        const bill = prev.bills.find((b) => b.billId === billId);
        const rf = prev.refunds.find((r) => r.billId === billId);
        if (!bill || !rf) return prev;
        const item = rf.refundInfos[refundItemIndex];
        if (!item) return prev;

        const isInc = bill.parentCategoryId === INCOME_PARENT_CATEGORY_ID;
        const restoredAdd = item.restoreCostNum && item.restoreCostNum > 0 ? item.restoreCostNum : item.number;
        const newAbs = round2(Math.abs(bill.cost) + restoredAdd);
        const assetRevert = isInc ? +item.number : -item.number;

        const nextAssets = prev.assets.map((a) =>
          a.assetId === item.assetId ? { ...a, assetNum: round2(a.assetNum + assetRevert) } : a
        );
        const remainingInfos = rf.refundInfos.filter((_, idx) => idx !== refundItemIndex);
        const nextRefunds =
          remainingInfos.length === 0
            ? prev.refunds.filter((r) => r.billId !== billId)
            : prev.refunds.map((r) =>
                r.billId === billId
                  ? {
                      ...r,
                      refundNum: round2(Math.max(0, r.refundNum - item.number)),
                      refundInfos: remainingInfos,
                    }
                  : r
              );
        const nextBills = prev.bills
          .filter((b) => b.billId !== item.relatedBillId)
          .map((b) =>
            b.billId === billId
              ? {
                  ...b,
                  cost: isInc ? newAbs : -newAbs,
                  isRefund: remainingInfos.length > 0 ? 1 : 0,
                  updateTime: Date.now(),
                }
              : b
          );

        return { ...prev, bills: nextBills, assets: nextAssets, refunds: nextRefunds };
      });
      showToast('已撤销该笔退款', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const addReimbursement = useCallback(
    async (
      billId: number,
      payload: { targetAssetId: number; amount: number; time: number; remark: string; end: boolean }
    ) => {
      if (backendOnline) {
        await apiClient.addReimbursement(billId, payload);
        await refreshAll();
        showToast('报销结算成功', 'success');
        return;
      }

      setData((prev) => {
        const amt = round2(payload.amount);
        const nextAssets = prev.assets.map((a) =>
          a.assetId === payload.targetAssetId ? { ...a, assetNum: round2(a.assetNum + amt) } : a
        );
        const nextBills = prev.bills.map((b) =>
          b.billId === billId
            ? { ...b, reimbursement: true, reimbursementEnd: payload.end ? true : b.reimbursementEnd }
            : b
        );

        const existing = prev.reimbursements.find((r) => r.billId === billId);
        const newEntry = {
          assetId: payload.targetAssetId,
          amount: amt,
          time: payload.time,
          remark: payload.remark,
          addNum: amt,
        };
        let nextReimbs: Reimbursement[];
        if (existing) {
          const entries = [...parseReimbursementEntries(existing.reimbursementNumbers), newEntry];
          nextReimbs = prev.reimbursements.map((r) =>
            r.billId === billId
              ? {
                  ...r,
                  reimbursementNum: round2(r.reimbursementNum + amt),
                  reimbursementNumbers: encodeReimbursementEntries(entries),
                  entries,
                }
              : r
          );
        } else {
          const maxId = Math.max(6000, ...prev.reimbursements.map((r) => r.reimbursementId));
          nextReimbs = [
            ...prev.reimbursements,
            {
              reimbursementId: maxId + 1,
              billId,
              reimbursementNum: amt,
              reimbursementNumbers: encodeReimbursementEntries([newEntry]),
              entries: [newEntry],
            },
          ];
        }

        return { ...prev, assets: nextAssets, bills: nextBills, reimbursements: nextReimbs };
      });
      showToast('报销入账成功', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const deleteReimbursementEntry = useCallback(
    async (billId: number, entryIndex: number, resetStatus: boolean) => {
      if (backendOnline) {
        const rb = reimbursementMap.get(billId);
        const entryId = rb?.entries?.[entryIndex]?.reimbItemId ?? rb?.reimbursementId;
        if (entryId) {
          await apiClient.deleteReimbursement(entryId, resetStatus);
          await refreshAll();
          showToast('已撤销报销记录', 'success');
          return;
        }
      }
      setData((prev) => {
        const rb = prev.reimbursements.find((r) => r.billId === billId);
        if (!rb) return prev;
        const entries = rb.entries || parseReimbursementEntries(rb.reimbursementNumbers);
        const target = entries[entryIndex];
        if (!target) return prev;

        const nextAssets = prev.assets.map((a) =>
          a.assetId === target.assetId ? { ...a, assetNum: round2(a.assetNum - target.amount) } : a
        );
        const remain = entries.filter((_, idx) => idx !== entryIndex);
        const nextReimbs =
          remain.length === 0
            ? prev.reimbursements.filter((r) => r.billId !== billId)
            : prev.reimbursements.map((r) =>
                r.billId === billId
                  ? {
                      ...r,
                      reimbursementNum: round2(Math.max(0, r.reimbursementNum - target.amount)),
                      reimbursementNumbers: encodeReimbursementEntries(remain),
                      entries: remain,
                    }
                  : r
              );
        const nextBills = resetStatus
          ? prev.bills.map((b) => (b.billId === billId ? { ...b, reimbursementEnd: false } : b))
          : prev.bills;
        return { ...prev, assets: nextAssets, reimbursements: nextReimbs, bills: nextBills };
      });
      showToast('已撤销该笔报销入账', 'success');
    },
    [backendOnline, refreshAll, reimbursementMap, showToast]
  );

  const saveTransfer = useCallback(
    async (transfer: Partial<Transfer>) => {
      if (backendOnline) {
        await apiClient.saveTransfer(transfer);
        await refreshAll();
        showToast(transfer.transferId ? '转账已更新' : '转账已记录', 'success');
        return;
      }

      setData((prev) => {
        if (transfer.transferId) {
          return {
            ...prev,
            transfers: prev.transfers.map((t) =>
              t.transferId === transfer.transferId ? { ...t, ...transfer, updateTime: Date.now() } : t
            ),
          };
        }
        const amt = round2(transfer.amount || 0);
        const fee = round2(transfer.serviceCharge || 0);
        const toAsset = prev.assets.find((a) => a.assetId === transfer.toAssetId);
        const isRepayment = toAsset?.assetType === AssetType.CREDIT_CARD;
        const maxId = Math.max(2000, ...prev.transfers.map((t) => t.transferId));
        let feeBillId = 0;
        let nextBills = prev.bills;

        if (fee !== 0) {
          const maxBillId = Math.max(1000, ...prev.bills.map((b) => b.billId));
          feeBillId = maxBillId + 1;
          const feeIsIncome = fee < 0;
          const feeBill: Bill = {
            billId: feeBillId,
            accountBookId: transfer.accountBookId ?? currentBookId,
            assetId: transfer.fromAssetId ?? -1,
            parentCategoryId: feeIsIncome ? INCOME_PARENT_CATEGORY_ID : OTHER_EXPENSE_PARENT_CATEGORY_ID,
            childCategoryId: feeIsIncome ? INCOME_OTHER_CHILD_CATEGORY_ID : 0,
            billType: BillRecordType.AUTO,
            cost: feeIsIncome ? Math.abs(fee) : -Math.abs(fee),
            grossAmount: Math.abs(fee),
            time: transfer.time ?? Date.now(),
            billRemark: fee < 0 ? '转账手续费优惠' : '转账手续费',
            tags: [],
          };
          nextBills = [feeBill, ...prev.bills];
        }

        const nextAssets = prev.assets.map((a) => {
          if (a.assetId === transfer.fromAssetId) {
            return { ...a, assetNum: round2(a.assetNum - amt - fee) };
          }
          if (a.assetId === transfer.toAssetId) {
            return { ...a, assetNum: round2(a.assetNum + amt) };
          }
          return a;
        });

        const created: Transfer = {
          transferId: maxId + 1,
          accountBookId: transfer.accountBookId ?? currentBookId,
          fromAssetId: transfer.fromAssetId!,
          toAssetId: transfer.toAssetId!,
          amount: amt,
          serviceCharge: fee,
          billId: feeBillId,
          time: transfer.time ?? Date.now(),
          remark: transfer.remark ?? '',
          tags: transfer.tags ?? [],
          isRepayment,
        };

        return { ...prev, assets: nextAssets, bills: nextBills, transfers: [created, ...prev.transfers] };
      });
      showToast(transfer.transferId ? '转账已更新' : '转账已记录', 'success');
    },
    [backendOnline, currentBookId, refreshAll, showToast]
  );

  const deleteTransfer = useCallback(
    async (transferId: number) => {
      if (backendOnline) {
        await apiClient.deleteTransfer(transferId);
        await refreshAll();
        if (selectedItem?.kind === 'transfer' && selectedItem.id === transferId) setSelectedItem(null);
        showToast('转账已删除', 'success');
        return;
      }

      setData((prev) => {
        const t = prev.transfers.find((x) => x.transferId === transferId);
        if (!t) return prev;
        const fee = t.serviceCharge || 0;
        const nextAssets = prev.assets.map((a) => {
          if (a.assetId === t.fromAssetId) return { ...a, assetNum: round2(a.assetNum + t.amount + fee) };
          if (a.assetId === t.toAssetId) return { ...a, assetNum: round2(a.assetNum - t.amount) };
          return a;
        });
        const nextBills = t.billId ? prev.bills.filter((b) => b.billId !== t.billId) : prev.bills;
        return {
          ...prev,
          assets: nextAssets,
          bills: nextBills,
          transfers: prev.transfers.filter((x) => x.transferId !== transferId),
        };
      });
      if (selectedItem?.kind === 'transfer' && selectedItem.id === transferId) setSelectedItem(null);
      showToast('转账记录已删除并回滚余额', 'success');
    },
    [backendOnline, refreshAll, selectedItem, showToast]
  );

  /** 新增/更新借贷统一入口；updateLend 直接复用，保持旧调用方完全兼容 */
  const saveLend = useCallback(
    async (lend: Partial<Lend>) => {
      if (backendOnline) {
        await apiClient.saveLend(lend);
        await refreshAll();
        showToast('借贷记录已更新', 'success');
        return;
      }
      setData((prev) => {
        if (lend.lendId && prev.lends.some((l) => l.lendId === lend.lendId)) {
          return {
            ...prev,
            lends: prev.lends.map((l) => (l.lendId === lend.lendId ? { ...l, ...lend } : l)),
          };
        }
        const maxId = Math.max(1000, ...prev.lends.map((l) => l.lendId));
        const created: Lend = {
          lendId: lend.lendId ?? maxId + 1,
          accountBookId: lend.accountBookId ?? currentBookId,
          type: lend.type ?? LendType.LEND,
          assetId: lend.assetId ?? -1,
          repaymentAssetId: lend.repaymentAssetId ?? 0,
          billId: lend.billId ?? 0,
          amount: lend.amount ?? 0,
          interest: lend.interest ?? 0,
          time: lend.time ?? Date.now(),
          inTime: lend.inTime ?? 0,
          remark: lend.remark ?? '',
        };
        return { ...prev, lends: [created, ...prev.lends] };
      });
      showToast('借贷记录已更新', 'success');
    },
    [backendOnline, currentBookId, refreshAll, showToast]
  );
  const updateLend = saveLend;

  const deleteLend = useCallback(
    async (lendId: number) => {
      if (backendOnline) {
        await apiClient.deleteLend(lendId);
        await refreshAll();
        if (selectedItem?.kind === 'lend' && selectedItem.id === lendId) setSelectedItem(null);
        showToast('借贷记录已删除', 'success');
        return;
      }
      setData((prev) => ({
        ...prev,
        lends: prev.lends.filter((l) => l.lendId !== lendId),
      }));
      if (selectedItem?.kind === 'lend' && selectedItem.id === lendId) setSelectedItem(null);
      showToast('借贷记录已删除', 'success');
    },
    [backendOnline, refreshAll, selectedItem, showToast]
  );

  const fetchAssetHistory = useCallback(
    async (assetId: number): Promise<AssetHistory[]> => {
      if (backendOnline) {
        try {
          return await apiClient.fetchAssetHistory(assetId);
        } catch {
          showToast('加载账户历史失败', 'error');
          return [];
        }
      }
      return data.assetHistories
        .filter((h) => h.assetId === assetId)
        .slice()
        .sort((a, b) => b.time - a.time);
    },
    [backendOnline, data.assetHistories, showToast]
  );

  const calibrateAsset = useCallback(
    async (assetId: number, payload: { targetBalance: number; intoTotalAsset?: boolean; note?: string }) => {
      if (backendOnline) {
        await apiClient.calibrateAsset(assetId, payload);
        await refreshAll();
        showToast('期初水位已校准', 'success');
        return;
      }
      setData((prev) => {
        const target = prev.assets.find((a) => a.assetId === assetId);
        if (!target) return prev;
        const newBalance = round2(payload.targetBalance);
        const oldBalance = round2(target.assetNum);
        const netFlow = round2(oldBalance - round2(target.openingBalance ?? 0));
        const newOpening = round2(newBalance - netFlow);
        const now = Date.now();
        const note = payload.note || '期初水位校准';
        return {
          ...prev,
          assets: prev.assets.map((a) =>
            a.assetId === assetId
              ? {
                  ...a,
                  assetNum: newBalance,
                  openingBalance: newOpening,
                  intoTotalAsset: payload.intoTotalAsset ?? a.intoTotalAsset,
                  updateTime: now,
                }
              : a
          ),
          assetHistories: [
            {
              assetHistoryId: now,
              assetId,
              historyNum: newBalance,
              changeNum: round2(newBalance - oldBalance),
              currentNum: newBalance,
              changeContent: note,
              time: now,
              remark: note,
            },
            ...prev.assetHistories,
          ],
        };
      });
      showToast('期初水位已校准', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const updateTag = useCallback(
    async (id: number, patch: Partial<Tag>) => {
      if (backendOnline) {
        await apiClient.updateTag(id, patch);
        await refreshAll();
        showToast('标签已更新', 'success');
        return;
      }
      setData((prev) => ({
        ...prev,
        tags: prev.tags.map((t) => (t.tagId === id ? { ...t, ...patch } : t)),
      }));
      showToast('标签已更新', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const deleteTag = useCallback(
    async (id: number) => {
      if (backendOnline) {
        await apiClient.deleteTag(id);
        await refreshAll();
        showToast('标签已删除', 'success');
        return;
      }
      setData((prev) => ({
        ...prev,
        tags: prev.tags
          .filter((t) => t.tagId !== id)
          .map((t) => (t.parentTagId === id ? { ...t, parentTagId: 0 } : t)),
        bills: prev.bills.map((b) => ({ ...b, tags: b.tags.filter((tid) => tid !== id) })),
      }));
      showToast('标签已删除', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const createParentCategory = useCallback(
    async (payload: {
      name: string;
      icon?: string;
      isIncome?: boolean;
      hide?: boolean;
      hideBooks?: number[];
      positionWeight?: number;
    }) => {
      if (backendOnline) {
        await apiClient.createParentCategory(payload);
        await refreshAll();
        showToast('一级分类已创建', 'success');
        return;
      }
      setData((prev) => {
        const maxId = Math.max(0, ...prev.parentCategories.map((c) => c.categoryId));
        const maxW = Math.max(0, ...prev.parentCategories.map((c) => c.positionWeight));
        const created: ParentCategory = {
          categoryId: maxId + 1,
          categoryName: payload.name,
          iconUrl: payload.icon ?? `font:${payload.name[0] ?? ''}`,
          hide: payload.hide ?? false,
          hideBooks: payload.hideBooks ?? [],
          isIncome: payload.isIncome ?? false,
          positionWeight: payload.positionWeight ?? maxW + 1,
        };
        return { ...prev, parentCategories: [created, ...prev.parentCategories] };
      });
      showToast('一级分类已创建', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const updateParentCategory = useCallback(
    async (id: number, patch: Partial<ParentCategory>) => {
      if (backendOnline) {
        await apiClient.updateParentCategory(id, patch);
        await refreshAll();
        showToast('一级分类已更新', 'success');
        return;
      }
      setData((prev) => ({
        ...prev,
        parentCategories: prev.parentCategories.map((c) => (c.categoryId === id ? { ...c, ...patch } : c)),
      }));
      showToast('一级分类已更新', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const deleteParentCategory = useCallback(
    async (id: number) => {
      if (backendOnline) {
        await apiClient.deleteParentCategory(id);
        await refreshAll();
        showToast('一级分类已删除', 'success');
        return;
      }
      setData((prev) => {
        const childIds = new Set(
          prev.childCategories.filter((c) => c.parentCategoryId === id).map((c) => c.categoryId)
        );
        return {
          ...prev,
          parentCategories: prev.parentCategories.filter((c) => c.categoryId !== id),
          childCategories: prev.childCategories.filter((c) => c.parentCategoryId !== id),
          bills: prev.bills.map((b) =>
            b.parentCategoryId === id
              ? {
                  ...b,
                  parentCategoryId: OTHER_EXPENSE_PARENT_CATEGORY_ID,
                  childCategoryId: childIds.has(b.childCategoryId) ? 0 : b.childCategoryId,
                }
              : b
          ),
        };
      });
      showToast('一级分类已删除', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const createChildCategory = useCallback(
    async (payload: {
      parentId: number;
      name: string;
      icon?: string;
      isIncome?: boolean;
      hide?: boolean;
      hideBooks?: number[];
      positionWeight?: number;
    }) => {
      if (backendOnline) {
        await apiClient.createChildCategory(payload);
        await refreshAll();
        showToast('二级分类已创建', 'success');
        return;
      }
      setData((prev) => {
        const maxId = Math.max(0, ...prev.childCategories.map((c) => c.categoryId));
        const maxW = Math.max(0, ...prev.childCategories.map((c) => c.positionWeight));
        const created: ChildCategory = {
          categoryId: maxId + 1,
          parentCategoryId: payload.parentId,
          categoryName: payload.name,
          iconUrl: payload.icon ?? `font:${payload.name[0] ?? ''}`,
          hide: payload.hide ?? false,
          hideBooks: payload.hideBooks ?? [],
          isIncome: payload.isIncome,
          positionWeight: payload.positionWeight ?? maxW + 1,
        };
        return { ...prev, childCategories: [created, ...prev.childCategories] };
      });
      showToast('二级分类已创建', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const updateChildCategory = useCallback(
    async (id: number, patch: Partial<ChildCategory>) => {
      if (backendOnline) {
        await apiClient.updateChildCategory(id, patch);
        await refreshAll();
        showToast('二级分类已更新', 'success');
        return;
      }
      setData((prev) => ({
        ...prev,
        childCategories: prev.childCategories.map((c) => (c.categoryId === id ? { ...c, ...patch } : c)),
      }));
      showToast('二级分类已更新', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const deleteChildCategory = useCallback(
    async (id: number) => {
      if (backendOnline) {
        await apiClient.deleteChildCategory(id);
        await refreshAll();
        showToast('二级分类已删除', 'success');
        return;
      }
      setData((prev) => ({
        ...prev,
        childCategories: prev.childCategories.filter((c) => c.categoryId !== id),
        bills: prev.bills.map((b) => (b.childCategoryId === id ? { ...b, childCategoryId: 0 } : b)),
      }));
      showToast('二级分类已删除', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  /**
   * 批量报销结算。离线兜底与后端 /api/reimbursements/batch 同口径：
   * 按各笔待报销金额比例分摊，最后一笔吸收舍入尾差，保证逐分之和等于实发总额。
   */
  const batchReimburseBills = useCallback(
    async (payload: {
      billIds: number[];
      targetAssetId: number;
      totalAmount: number;
      time: number;
      remark: string;
      end: boolean;
    }) => {
      if (backendOnline) {
        await apiClient.batchReimburse(payload);
        await refreshAll();
        showToast('批量报销已结算', 'success');
        return;
      }
      setData((prev) => {
        const selected = payload.billIds
          .map((id) => prev.bills.find((b) => b.billId === id))
          .filter((b): b is Bill => Boolean(b));
        if (selected.length === 0) return prev;

        const unpaids = selected.map((b) => {
          const reimb = prev.reimbursements.find((r) => r.billId === b.billId);
          return round2(Math.max(0, Math.abs(b.cost) - (reimb?.reimbursementNum ?? 0)));
        });
        const sumUnpaid = round2(unpaids.reduce((s, v) => s + v, 0));
        const total = round2(payload.totalAmount);
        let allocated = 0;
        const allocations = unpaids.map((unpaid, i) => {
          if (i === unpaids.length - 1) return round2(total - allocated);
          const part = round2(sumUnpaid > 0 ? (total * unpaid) / sumUnpaid : total / unpaids.length);
          allocated = round2(allocated + part);
          return part;
        });

        const nextAssets = prev.assets.map((a) =>
          a.assetId === payload.targetAssetId ? { ...a, assetNum: round2(a.assetNum + total) } : a
        );
        const selectedIds = new Set(selected.map((b) => b.billId));
        const nextBills = prev.bills.map((b) =>
          selectedIds.has(b.billId)
            ? { ...b, reimbursement: true, reimbursementEnd: payload.end ? true : b.reimbursementEnd }
            : b
        );

        let nextReimbs = [...prev.reimbursements];
        for (let i = 0; i < selected.length; i += 1) {
          const bill = selected[i];
          const amt = allocations[i];
          const entry: ReimbursementEntry = {
            assetId: payload.targetAssetId,
            amount: amt,
            time: payload.time,
            remark: payload.remark,
            addNum: amt,
          };
          const existing = nextReimbs.find((r) => r.billId === bill.billId);
          if (existing) {
            const entries = [...parseReimbursementEntries(existing.reimbursementNumbers), entry];
            nextReimbs = nextReimbs.map((r) =>
              r.billId === bill.billId
                ? {
                    ...r,
                    reimbursementNum: round2(r.reimbursementNum + amt),
                    reimbursementNumbers: encodeReimbursementEntries(entries),
                    entries,
                  }
                : r
            );
          } else {
            const maxId = Math.max(6000, ...nextReimbs.map((r) => r.reimbursementId));
            nextReimbs.push({
              reimbursementId: maxId + 1,
              billId: bill.billId,
              reimbursementNum: amt,
              reimbursementNumbers: encodeReimbursementEntries([entry]),
              entries: [entry],
            });
          }
        }
        return { ...prev, assets: nextAssets, bills: nextBills, reimbursements: nextReimbs };
      });
      showToast('批量报销已结算', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const uploadBillAttachment = useCallback(
    async (billId: number, file: File): Promise<BillAttachment | null> => {
      const MAX_SIZE = 10 * 1024 * 1024;
      if (file.size > MAX_SIZE) {
        showToast('附件不能超过 10MB', 'error');
        return null;
      }
      try {
        const dataBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = reader.result;
            if (typeof result !== 'string') {
              reject(new Error('读取文件失败'));
              return;
            }
            const comma = result.indexOf(',');
            resolve(comma >= 0 ? result.slice(comma + 1) : result);
          };
          reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'));
          reader.readAsDataURL(file);
        });
        const mimeType = file.type || 'application/octet-stream';
        if (backendOnline) {
          const created = await apiClient.uploadBillAttachment(billId, {
            fileName: file.name,
            mimeType,
            dataBase64,
          });
          await refreshAll();
          showToast('附件已上传', 'success');
          return created;
        }
        const created: BillAttachment = {
          id: Date.now(),
          billId,
          fileName: file.name,
          mimeType,
          fileSize: file.size,
          url: `data:${mimeType};base64,${dataBase64}`,
          createdAt: Date.now(),
        };
        setData((prev) => ({
          ...prev,
          bills: prev.bills.map((b) =>
            b.billId === billId ? { ...b, attachments: [...(b.attachments ?? []), created] } : b
          ),
        }));
        showToast('附件已添加（离线）', 'success');
        return created;
      } catch {
        showToast('附件上传失败', 'error');
        return null;
      }
    },
    [backendOnline, refreshAll, showToast]
  );

  const deleteBillAttachment = useCallback(
    async (billId: number, attachmentId: number) => {
      if (backendOnline) {
        await apiClient.deleteBillAttachment(attachmentId);
        await refreshAll();
        showToast('附件已删除', 'success');
        return;
      }
      setData((prev) => ({
        ...prev,
        bills: prev.bills.map((b) =>
          b.billId === billId
            ? { ...b, attachments: (b.attachments ?? []).filter((a) => a.id !== attachmentId) }
            : b
        ),
      }));
      showToast('附件已删除', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  const commitImportRows = useCallback(
    async (payload: {
      source: string;
      fileName: string;
      bookResolutions: Record<string, { action: 'create' | 'map' | 'skip'; targetBookId?: number }>;
      rows: ParsedImportRow[];
    }): Promise<number> => {
      if (backendOnline) {
        const res = await apiClient.commitImport({ ...payload, currentBookId });
        await refreshAll();
        const cnt = res?.insertedCount ?? payload.rows.length;
        showToast(`成功导入 ${cnt} 条账单`, 'success');
        return cnt;
      }

      let importedCount = 0;
      setData((prev) => {
        const now = Date.now();
        let nextBooks = [...prev.accountBooks];
        let nextAssets = [...prev.assets];
        let nextTags = [...prev.tags];
        const nextBills = [...prev.bills];
        const createdBookMap = new Map<string, number>();

        // 1. 处理缺失账本
        for (const [bName, res] of Object.entries(payload.bookResolutions)) {
          if (res.action === 'create') {
            const maxBookId = Math.max(1, ...nextBooks.map((b) => b.accountBookId));
            const maxW = Math.max(0, ...nextBooks.map((b) => b.positionWeight));
            const newId = maxBookId + 1;
            nextBooks.push({
              accountBookId: newId,
              bookName: bName,
              type: 2,
              positionWeight: maxW + 1,
              updateTime: now,
            });
            createdBookMap.set(bName, newId);
          }
        }

        const maxBatchId = Math.max(7000, ...prev.importBatches.map((b) => b.importBatchId));
        const batchId = maxBatchId + 1;

        for (const r of payload.rows) {
          let bookId = r.accountBookId ?? currentBookId;
          if (r.accountBookId === null && r.bookName) {
            const res = payload.bookResolutions[r.bookName];
            if (res?.action === 'skip') continue;
            if (res?.action === 'create') {
              bookId = createdBookMap.get(r.bookName) ?? currentBookId;
            } else if (res?.action === 'map') {
              bookId = res.targetBookId ?? currentBookId;
            }
          }

          // 自动创建缺失标签
          const tagIds: number[] = [];
          for (const tName of r.tagNames) {
            let found = nextTags.find((t) => t.tagName === tName);
            if (!found) {
              const maxTagId = Math.max(0, ...nextTags.map((t) => t.tagId));
              const maxW = Math.max(0, ...nextTags.map((t) => t.positionWeight));
              found = {
                tagId: maxTagId + 1,
                tagName: tName,
                parentTagId: 0,
                color: 0,
                positionWeight: maxW + 1,
              };
              nextTags.push(found);
            }
            tagIds.push(found.tagId);
          }

          // 自动创建缺失账户
          let assetId = r.assetId;
          if (assetId <= 0 && r.assetName && r.assetName !== '无账户' && nextAssets.length > 0) {
            const existingAsset = nextAssets.find((a) => a.assetName === r.assetName);
            if (existingAsset) {
              assetId = existingAsset.assetId;
            } else {
              const maxAId = Math.max(0, ...nextAssets.map((a) => a.assetId));
              const maxW = Math.max(0, ...nextAssets.map((a) => a.positionWeight));
              assetId = maxAId + 1;
              nextAssets.push({
                assetId,
                assetName: r.assetName,
                assetType: AssetType.CAPITAL,
                assetNum: 0,
                showBook: [],
                positionWeight: maxW + 1,
              });
            }
          }

          const maxBillId = Math.max(1000, ...nextBills.map((b) => b.billId));
          const signedCost = r.isIncome ? Math.abs(r.amount) : -Math.abs(r.amount);
          const newBill: Bill = {
            billId: maxBillId + 1,
            accountBookId: bookId,
            assetId,
            parentCategoryId: r.isIncome ? INCOME_PARENT_CATEGORY_ID : r.parentCategoryId,
            childCategoryId: r.childCategoryId,
            billType: BillRecordType.IMPORT,
            cost: signedCost,
            grossAmount: Math.abs(r.amount),
            time: r.time,
            billRemark: r.remark,
            poiAddress: r.location,
            totalAddress: r.location,
            tags: tagIds,
            importBatchId: batchId,
            updateTime: now,
          };
          nextBills.unshift(newBill);
          importedCount++;

          if (assetId > 0) {
            nextAssets = nextAssets.map((a) =>
              a.assetId === assetId ? { ...a, assetNum: round2(a.assetNum + signedCost) } : a
            );
          }
        }

        const newBatch = {
          importBatchId: batchId,
          source: payload.source,
          fileName: payload.fileName,
          count: importedCount,
          accountBookId: currentBookId,
          createdAt: now,
        };

        return {
          ...prev,
          accountBooks: nextBooks,
          assets: nextAssets,
          tags: nextTags,
          bills: nextBills,
          importBatches: [newBatch, ...prev.importBatches],
        };
      });

      showToast(`已成功导入 ${importedCount} 条账单`, 'success');
      return importedCount;
    },
    [backendOnline, currentBookId, refreshAll, showToast]
  );

  const undoImportBatch = useCallback(
    async (batchId: number) => {
      if (backendOnline) {
        await apiClient.undoImportBatch(batchId);
        await refreshAll();
        showToast('导入批次已撤销', 'success');
        return;
      }

      setData((prev) => {
        const batchBills = prev.bills.filter((b) => b.importBatchId === batchId);
        let nextAssets = [...prev.assets];
        for (const b of batchBills) {
          if (b.assetId > 0) {
            nextAssets = nextAssets.map((a) =>
              a.assetId === b.assetId ? { ...a, assetNum: round2(a.assetNum - b.cost) } : a
            );
          }
        }
        return {
          ...prev,
          assets: nextAssets,
          bills: prev.bills.filter((b) => b.importBatchId !== batchId),
          importBatches: prev.importBatches.filter((bt) => bt.importBatchId !== batchId),
        };
      });
      showToast('已撤销该导入批次的所有账单并回滚账户余额', 'success');
    },
    [backendOnline, refreshAll, showToast]
  );

  return (
    <LedgerContext.Provider
      value={{
        data,
        loading,
        backendOnline,
        summary,
        toast,
        showToast,
        activeNav,
        setActiveNav,
        preferences,
        updatePreferences,
        currentBookId,
        setCurrentBookId,
        currentBook,
        currentAssetId,
        setCurrentAssetId,
        currentTagId,
        setCurrentTagId,
        selectedItem,
        setSelectedItem,
        parentCategoryMap,
        childCategoryMap,
        assetMap,
        bookMap,
        tagMap,
        refundMap,
        reimbursementMap,
        importModalOpen,
        setImportModalOpen,
        prefsModalOpen,
        setPrefsModalOpen,
        batchesModalOpen,
        setBatchesModalOpen,
        categoryModalOpen,
        setCategoryModalOpen,
        batchReimburseModalOpen,
        setBatchReimburseModalOpen,
        rulesModalOpen,
        setRulesModalOpen,
        budgetModalOpen,
        setBudgetModalOpen,
        cycleModalOpen,
        setCycleModalOpen,
        refreshAll,
        saveBook,
        updateBookSettings,
        saveAsset,
        adjustAssetBalance,
        deleteAsset,
        saveTag,
        saveBill,
        deleteBill,
        saveBillOrderItems,
        backfillOrderItems,
        addRefund,
        deleteRefundItem,
        addReimbursement,
        deleteReimbursementEntry,
        saveTransfer,
        deleteTransfer,
        updateLend,
        deleteLend,
        saveLend,
        fetchAssetHistory,
        calibrateAsset,
        updateTag,
        deleteTag,
        createParentCategory,
        updateParentCategory,
        deleteParentCategory,
        createChildCategory,
        updateChildCategory,
        deleteChildCategory,
        batchReimburseBills,
        uploadBillAttachment,
        deleteBillAttachment,
        commitImportRows,
        undoImportBatch,
      }}
    >
      {children}
    </LedgerContext.Provider>
  );
};

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) throw new Error('useLedger must be used inside LedgerProvider');
  return ctx;
}
