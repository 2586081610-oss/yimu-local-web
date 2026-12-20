import {
  AccountBook,
  Asset,
  AssetHistory,
  Bill,
  BillAttachment,
  BootstrapData,
  ChildCategory,
  ImportBatch,
  Lend,
  OrderItem,
  ParentCategory,
  ParsedImportRow,
  Preferences,
  LedgerSummary,
  Refund,
  RefundItem,
  Reimbursement,
  ReimbursementEntry,
  StockAsset,
  StockInfo,
  Tag,
  Transfer,
} from '../types/domain';
import { BUILTIN_CHILD_CATEGORIES, BUILTIN_PARENT_CATEGORIES } from '../constants/categories';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      msg = errBody.error || errBody.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

function parseJsonArray<T>(val: unknown, fallback: T[] = []): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/** 解析账单子商品，兼容 snake_case / camelCase 字段名 */
export function normalizeOrderItem(r: Record<string, unknown>): OrderItem {
  const s = (...keys: string[]) => {
    for (const k of keys) {
      const v = r[k];
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v);
    }
    return '';
  };
  const n = (...keys: string[]) => {
    for (const k of keys) {
      const v = r[k];
      if (v !== undefined && v !== null && v !== '') {
        const num = Number(v);
        if (Number.isFinite(num)) return num;
      }
    }
    return 0;
  };
  const idVal = r.id ?? r.orderItemId ?? r.order_item_id;
  const billVal = r.billId ?? r.bill_id;
  return {
    id: idVal !== undefined && idVal !== null ? Number(idVal) || undefined : undefined,
    billId: billVal !== undefined && billVal !== null ? Number(billVal) || undefined : undefined,
    platform: s('platform', '平台'),
    orderSn: s('orderSn', 'order_sn', '订单号'),
    channelTxNo: s('channelTxNo', 'channel_tx_no') || undefined,
    shopName: s('shopName', 'shop_name', 'shop', '店铺'),
    goodsName: s('goodsName', 'goods_name', 'goods', '商品'),
    skuSpec: s('skuSpec', 'sku_spec', 'spec', '规格'),
    quantity: n('quantity', 'qty', '数量') || 1,
    unitPrice: n('unitPrice', 'unit_price', 'origPrice', '原价'),
    paidAmount: n('paidAmount', 'paid_amount', '实付金额'),
    discountAmount: n('discountAmount', 'discount_amount', 'discount', '优惠'),
    promoDetail: s('promoDetail', 'promo_detail', '优惠明细') || undefined,
    itemStatus: s('itemStatus', 'item_status', 'status', '状态') || undefined,
  };
}

/** 解析账单附件，兼容 snake_case / camelCase 字段名 */
export function normalizeAttachment(r: Record<string, unknown>): BillAttachment {
  return {
    id: Number(r.id ?? r.attachmentId ?? r.billFileId ?? 0),
    billId: Number(r.billId ?? r.bill_id ?? 0),
    fileName: String(r.fileName ?? r.file_name ?? r.name ?? ''),
    mimeType: String(r.mimeType ?? r.mime_type ?? ''),
    fileSize: Number(r.fileSize ?? r.file_size ?? r.size ?? 0),
    url: String(r.url ?? r.localPath ?? r.local_path ?? ''),
    createdAt: Number(r.createdAt ?? r.created_at ?? r.time ?? 0),
  };
}

/** 解析账户历史，兼容 snake_case / camelCase 字段名 */
function normalizeAssetHistory(r: Record<string, unknown>): AssetHistory {
  const currentNum = Number(r.current_num ?? r.currentNum ?? 0);
  return {
    assetHistoryId: Number(r.assetHistoryId ?? r.id ?? 0),
    assetId: Number(r.assetId ?? r.asset_id ?? 0),
    historyNum: Number(r.historyNum ?? r.history_num ?? currentNum),
    time: Number(r.time ?? Date.now()),
    remark:
      r.remark !== undefined
        ? String(r.remark)
        : r.change_content !== undefined || r.changeContent !== undefined
        ? String(r.changeContent ?? r.change_content ?? '')
        : undefined,
    changeNum:
      r.change_num !== undefined || r.changeNum !== undefined
        ? Number(r.changeNum ?? r.change_num)
        : undefined,
    currentNum:
      r.current_num !== undefined || r.currentNum !== undefined ? currentNum : undefined,
    changeContent:
      r.change_content !== undefined || r.changeContent !== undefined
        ? String(r.changeContent ?? r.change_content)
        : undefined,
  };
}

export function normalizeBook(r: Record<string, unknown>): AccountBook {
  return {
    accountBookId: Number(r.accountBookId ?? r.id ?? 1),
    bookName: String(r.bookName ?? r.name ?? '日常账本'),
    type: Number(r.type ?? 2),
    hide: Boolean(r.hide),
    notShowTransfer: Boolean(r.notShowTransfer ?? r.not_show_transfer),
    notShowStock: Boolean(r.notShowStock ?? r.not_show_stock),
    positionWeight: Number(r.positionWeight ?? r.position_weight ?? 0),
    updateTime: Number(r.updateTime ?? r.created_at ?? 0),
  };
}

export function normalizeAsset(r: Record<string, unknown>): Asset {
  return {
    assetId: Number(r.assetId ?? r.id),
    assetName: String(r.assetName ?? r.name ?? ''),
    assetType: Number(r.assetType ?? r.asset_type ?? 1),
    assetNum: Number(r.assetNum ?? r.balance ?? 0),
    creditLimit: Number(r.creditLimit ?? r.totalQuota ?? r.total_quota ?? 0),
    billingDay: Number(r.billingDay ?? r.outAccountDate ?? r.out_account_date ?? 0),
    repaymentDay: Number(r.repaymentDay ?? r.inAccountDate ?? r.in_account_date ?? 0),
    hide: Boolean(r.hide),
    showBook: parseJsonArray<number>(r.showBook ?? r.show_book_json ?? r.show_book),
    assetIcon: String(r.assetIcon ?? r.icon ?? ''),
    remark: String(r.remark ?? ''),
    openingBalance:
      r.openingBalance !== undefined || r.opening_balance !== undefined
        ? Number(r.openingBalance ?? r.opening_balance)
        : undefined,
    intoTotalAsset:
      r.intoTotalAsset !== undefined || r.into_total_asset !== undefined
        ? Boolean(r.intoTotalAsset ?? r.into_total_asset)
        : undefined,
    positionWeight: Number(r.positionWeight ?? r.position_weight ?? 0),
  };
}

export function normalizeParentCat(r: Record<string, unknown>): ParentCategory {
  return {
    categoryId: Number(r.categoryId ?? r.id),
    categoryName: String(r.categoryName ?? r.name ?? ''),
    iconUrl: String(r.iconUrl ?? r.icon ?? ''),
    hide: Boolean(r.hide),
    hideBooks: parseJsonArray<number>(r.hideBooks ?? r.hide_books_json),
    positionWeight: Number(r.positionWeight ?? r.position_weight ?? 0),
    isIncome:
      r.isIncome !== undefined || r.is_income !== undefined
        ? Boolean(r.isIncome ?? r.is_income)
        : undefined,
  };
}

export function normalizeChildCat(r: Record<string, unknown>): ChildCategory {
  return {
    categoryId: Number(r.categoryId ?? r.id),
    parentCategoryId: Number(r.parentCategoryId ?? r.parent_id ?? 0),
    categoryName: String(r.categoryName ?? r.name ?? ''),
    iconUrl: String(r.iconUrl ?? r.icon ?? ''),
    hide: Boolean(r.hide),
    hideBooks: parseJsonArray<number>(r.hideBooks ?? r.hide_books_json),
    positionWeight: Number(r.positionWeight ?? r.position_weight ?? 0),
    isIncome:
      r.isIncome !== undefined || r.is_income !== undefined
        ? Boolean(r.isIncome ?? r.is_income)
        : undefined,
  };
}

export function normalizeTag(r: Record<string, unknown>): Tag {
  return {
    tagId: Number(r.tagId ?? r.id),
    tagName: String(r.tagName ?? r.name ?? ''),
    parentTagId: Number(r.parentTagId ?? r.parent_tag_id ?? 0),
    color: Number(r.color ?? 0),
    hide: Boolean(r.hide),
    hideBooks: parseJsonArray<number>(r.hideBooks ?? r.hide_books_json),
    positionWeight: Number(r.positionWeight ?? r.position_weight ?? 0),
  };
}

export function normalizeBill(r: Record<string, unknown>): Bill {
  const parentCatId = Number(r.parentCategoryId ?? r.parent_category_id ?? 7);
  const isInc = Boolean(r.isIncome ?? r.is_income ?? parentCatId === 9);
  const rawCost =
    r.net_amount !== undefined
      ? Number(r.net_amount)
      : r.cost !== undefined
      ? Number(r.cost)
      : Number(r.gross_amount ?? 0);
  const signedCost = isInc ? Math.abs(rawCost) : -Math.abs(rawCost);
  const rawTags = r.tag_ids ?? r.tagIds ?? r.tags;
  const tagIds = Array.isArray(rawTags)
    ? rawTags.map((t) => (typeof t === 'object' && t !== null ? Number((t as Record<string, unknown>).id ?? (t as Record<string, unknown>).tagId) : Number(t))).filter((n) => Number.isFinite(n) && n > 0)
    : [];
  const refundTotal = Number(r.refund_total ?? 0);
  const refundsArr = Array.isArray(r.refunds) ? r.refunds : [];
  const attachmentRaw = parseJsonArray<Record<string, unknown>>(r.attachments ?? r.bill_files ?? r.billFiles);
  const attachments = attachmentRaw
    .filter((a) => a && typeof a === 'object')
    .map(normalizeAttachment);
  const orderItemsRaw = parseJsonArray<Record<string, unknown>>(r.orderItems ?? r.order_items);
  const orderItems = orderItemsRaw
    .filter((it) => it && typeof it === 'object')
    .map(normalizeOrderItem);

  return {
    billId: Number(r.billId ?? r.id),
    accountBookId: Number(r.accountBookId ?? r.book_id ?? r.bookId ?? 1),
    assetId: Number(r.assetId ?? r.asset_id ?? -1),
    parentCategoryId: parentCatId,
    childCategoryId: Number(r.childCategoryId ?? r.child_category_id ?? 0),
    billType: Number(r.billType ?? r.bill_type ?? 2),
    cost: signedCost,
    grossAmount: Number(r.grossAmount ?? r.gross_amount ?? Math.abs(rawCost)),
    time: Number(r.time ?? Date.now()),
    billRemark: String(r.billRemark ?? r.remark ?? ''),
    poiAddress: String(r.poiAddress ?? r.location ?? ''),
    totalAddress: String(r.totalAddress ?? r.location ?? ''),
    tags: tagIds,
    notIntoTotal: Boolean(r.notIntoTotal ?? r.not_into_total),
    notIntoBudget: Boolean(r.notIntoBudget ?? r.not_into_budget),
    reimbursement: Boolean(r.reimbursement ?? r.is_reimbursement ?? r.isReimbursement),
    reimbursementEnd: Boolean(r.reimbursementEnd ?? r.reimbursement_end),
    isRefund: refundTotal > 0 || refundsArr.length > 0 ? 1 : Number(r.isRefund ?? r.is_refund ?? 0),
    discountNumber: Number(r.discountNumber ?? r.discount_amount ?? r.discountAmount ?? 0),
    importBatchId: Number(r.importBatchId ?? r.import_batch_id ?? 0),
    extSource: r.extSource !== undefined || r.ext_source !== undefined ? String(r.extSource ?? r.ext_source) : undefined,
    extTxId: r.extTxId !== undefined || r.ext_tx_id !== undefined ? String(r.extTxId ?? r.ext_tx_id) : undefined,
    matchedOrderId:
      r.matchedOrderId !== undefined || r.matched_order_id !== undefined
        ? String(r.matchedOrderId ?? r.matched_order_id)
        : undefined,
    channelTxNo:
      r.channelTxNo !== undefined || r.channel_tx_no !== undefined
        ? String(r.channelTxNo ?? r.channel_tx_no)
        : undefined,
    orderItems: orderItems.length ? orderItems : undefined,
    skuDetailJson:
      r.skuDetailJson !== undefined || r.sku_detail_json !== undefined
        ? String(r.skuDetailJson ?? r.sku_detail_json)
        : undefined,
    attachments: attachments.length ? attachments : undefined,
    updateTime: Number(r.updateTime ?? r.updated_at ?? 0),
  };
}

export function normalizeTransfer(r: Record<string, unknown>, assetTypeMap?: Map<number, number>): Transfer {
  const toId = Number(r.toAssetId ?? r.to_asset_id);
  const isCreditCard = assetTypeMap?.get(toId) === 2;
  return {
    transferId: Number(r.transferId ?? r.id),
    accountBookId: Number(r.accountBookId ?? r.book_id ?? r.bookId ?? 1),
    fromAssetId: Number(r.fromAssetId ?? r.from_asset_id),
    toAssetId: toId,
    amount: Number(r.amount ?? 0),
    serviceCharge: Number(r.serviceCharge ?? r.service_charge ?? 0),
    billId: Number(r.billId ?? r.fee_bill_id ?? 0),
    time: Number(r.time ?? Date.now()),
    remark: String(r.remark ?? ''),
    tags: parseJsonArray<number>(r.tags ?? r.tags_json),
    isRepayment: Boolean(r.isRepayment ?? isCreditCard),
    bookId: r.bookId !== undefined || r.book_id !== undefined ? Number(r.bookId ?? r.book_id) : undefined,
    importBatchId:
      r.importBatchId !== undefined || r.import_batch_id !== undefined
        ? Number(r.importBatchId ?? r.import_batch_id)
        : undefined,
    extTxId: r.extTxId !== undefined || r.ext_tx_id !== undefined ? String(r.extTxId ?? r.ext_tx_id) : undefined,
  };
}

export function normalizeLend(r: Record<string, unknown>): Lend {
  return {
    lendId: Number(r.lendId ?? r.id),
    accountBookId: Number(r.accountBookId ?? r.book_id ?? r.bookId ?? 1),
    type: Number(r.type ?? 1),
    assetId: Number(r.assetId ?? r.asset_id),
    repaymentAssetId: Number(r.repaymentAssetId ?? r.repayment_asset_id ?? 0),
    billId: Number(r.billId ?? r.bill_id ?? 0),
    amount: Number(r.amount ?? 0),
    interest: Number(r.interest ?? 0),
    time: Number(r.time ?? r.out_time ?? Date.now()),
    inTime: Number(r.inTime ?? r.in_time ?? 0),
    remark: String(r.remark ?? ''),
  };
}

/**
 * 分页拉取全部账单。主库账单量已达 7,685+ 笔，单次 limit=5000 会被截断；
 * 以 limit=5000 逐页拉取，直到累计达到后端 total 或当页不足 limit。
 * 后端未返回 total 时退化为「当页不足 limit 即结束」，保证兼容性。
 */
async function fetchAllBills(): Promise<Record<string, unknown>[]> {
  const LIMIT = 5000;
  const MAX_PAGES = 1000; // 防御性上限（500 万笔），避免后端异常时死循环
  const all: Record<string, unknown>[] = [];
  let offset = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await requestJson<{ items?: Record<string, unknown>[]; total?: number }>(
      `/api/bills?limit=${LIMIT}&offset=${offset}`
    );
    const items = Array.isArray(res?.items) ? res.items : [];
    all.push(...items);
    const total = Number(res?.total);
    const hasTotal = Number.isFinite(total) && total >= 0;
    if (items.length === 0) break;
    if (items.length < LIMIT || (hasTotal && all.length >= total)) break;
    offset += LIMIT;
  }
  return all;
}

export const apiClient = {
  async fetchBootstrap(): Promise<{ data: BootstrapData; preferences?: Partial<Preferences> }> {
    const [bootRaw, rawBillItems, transfersRaw, lendsRaw, batchesRaw] = await Promise.all([
      requestJson<Record<string, unknown>>('/api/bootstrap'),
      fetchAllBills(),
      requestJson<{ items: Record<string, unknown>[] }>('/api/transfers'),
      requestJson<{ items: Record<string, unknown>[] }>('/api/lends'),
      requestJson<Record<string, unknown>[]>('/api/import/batches'),
    ]);

    const books = parseJsonArray<Record<string, unknown>>(bootRaw.books ?? bootRaw.accountBooks).map(normalizeBook);
    const assets = parseJsonArray<Record<string, unknown>>(bootRaw.assets).map(normalizeAsset);
    const assetTypeMap = new Map(assets.map((a) => [a.assetId, a.assetType]));
    const parentCats = parseJsonArray<Record<string, unknown>>(bootRaw.parentCategories).map(normalizeParentCat);
    const childCats = parseJsonArray<Record<string, unknown>>(bootRaw.childCategories).map(normalizeChildCat);
    const tags = parseJsonArray<Record<string, unknown>>(bootRaw.tags).map(normalizeTag);

    const bills = rawBillItems.map(normalizeBill);

    // 从 enriched bills 合成 refunds & reimbursements 表
    const refunds: Refund[] = [];
    const reimbursements: Reimbursement[] = [];
    for (const rawB of rawBillItems) {
      const billId = Number(rawB.id ?? rawB.billId);
      const rfList = Array.isArray(rawB.refunds) ? (rawB.refunds as Record<string, unknown>[]) : [];
      if (rfList.length > 0) {
        const infos: RefundItem[] = rfList.map((rf) => ({
          refundItemId: Number(rf.id),
          assetId: Number(rf.asset_id ?? rf.assetId ?? -1),
          number: Number(rf.amount ?? 0),
          time: Number(rf.time ?? Date.now()),
          remark: String(rf.remark ?? ''),
          relatedBillId: Number(rf.related_bill_id ?? 0) || undefined,
        }));
        refunds.push({
          refundId: Number(rfList[0].id),
          billId,
          refundNum: Number(rawB.refund_total ?? infos.reduce((s, x) => s + x.number, 0)),
          refundInfos: infos,
        });
      }

      const rbList = Array.isArray(rawB.reimbursements) ? (rawB.reimbursements as Record<string, unknown>[]) : [];
      if (rbList.length > 0) {
        const entries: ReimbursementEntry[] = rbList.map((rb) => ({
          reimbItemId: Number(rb.id),
          assetId: Number(rb.target_asset_id ?? rb.targetAssetId ?? 0),
          amount: Number(rb.amount ?? 0),
          time: Number(rb.time ?? Date.now()),
          remark: String(rb.remark ?? ''),
        }));
        reimbursements.push({
          reimbursementId: Number(rbList[0].id),
          billId,
          reimbursementNum: Number(rawB.reimb_total ?? entries.reduce((s, x) => s + x.amount, 0)),
          reimbursementNumbers: '',
          entries,
        });
      }
    }

    const transfers = (Array.isArray(transfersRaw?.items) ? transfersRaw.items : []).map((t) =>
      normalizeTransfer(t, assetTypeMap)
    );
    const lends = (Array.isArray(lendsRaw?.items) ? lendsRaw.items : []).map(normalizeLend);
    const importBatches: ImportBatch[] = (Array.isArray(batchesRaw) ? batchesRaw : []).map((b) => ({
      importBatchId: Number(b.id ?? b.importBatchId),
      source: String(b.source_type ?? b.source ?? 'csv'),
      fileName: String(b.file_name ?? b.fileName ?? ''),
      count: Number(b.count ?? 0),
      accountBookId: Number(b.book_id ?? b.accountBookId ?? 1),
      createdAt: Number(b.created_at ?? b.createdAt ?? Date.now()),
    }));

    return {
      preferences: bootRaw.preferences as Partial<Preferences> | undefined,
      data: {
        accountBooks: books.length ? books : [{ accountBookId: 1, bookName: '日常账本', type: 1, positionWeight: 100 }],
        assets,
        assetHistories: [] as AssetHistory[],
        parentCategories: parentCats.length ? parentCats : BUILTIN_PARENT_CATEGORIES,
        childCategories: childCats.length ? childCats : BUILTIN_CHILD_CATEGORIES,
        tags,
        bills,
        transfers,
        lends,
        reimbursements,
        refunds,
        stockAssets: [] as StockAsset[],
        stockInfos: [] as StockInfo[],
        importBatches,
      },
    };
  },

  /**
   * 读取 /api/summary。stockTotal 为 P0 后端可选字段，新旧字段名都做兼容，
   * 旧后端未返回时保持 undefined，调用方按可选值处理即可。
   */
  async fetchSummary(bookId?: number): Promise<LedgerSummary> {
    const suffix = bookId ? `?bookId=${encodeURIComponent(String(bookId))}` : '';
    const raw = await requestJson<Record<string, unknown>>(`/api/summary${suffix}`);
    const stockRaw = raw.stockTotal !== undefined ? raw.stockTotal : raw.stock_total;
    return {
      deposit: Number(raw.deposit ?? 0),
      liabilities: Number(raw.liabilities ?? 0),
      net: Number(raw.net ?? 0),
      stockTotal: stockRaw !== undefined ? Number(stockRaw) : undefined,
    };
  },

  saveBook(book: Partial<AccountBook>) {
    return requestJson('/api/books', {
      method: 'POST',
      body: JSON.stringify({
        name: book.bookName,
        notShowTransfer: book.notShowTransfer,
        notShowStock: book.notShowStock,
      }),
    });
  },
  updateBook(id: number, patch: Partial<AccountBook>) {
    return requestJson(`/api/books/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: patch.bookName,
        notShowTransfer: patch.notShowTransfer,
        notShowStock: patch.notShowStock,
        hide: patch.hide,
      }),
    });
  },

  saveAsset(asset: Partial<Asset>) {
    const payload = {
      name: asset.assetName,
      assetType: asset.assetType,
      balance: asset.assetNum,
      totalQuota: asset.creditLimit ?? 0,
      outAccountDate: asset.billingDay ?? 0,
      inAccountDate: asset.repaymentDay ?? 0,
      showBook: asset.showBook ?? [],
      remark: asset.remark ?? '',
      ...(asset.intoTotalAsset !== undefined ? { intoTotalAsset: asset.intoTotalAsset } : {}),
      ...(asset.hide !== undefined ? { hide: asset.hide } : {}),
    };
    if (asset.assetId) {
      return requestJson(`/api/assets/${asset.assetId}`, { method: 'PUT', body: JSON.stringify(payload) });
    }
    return requestJson('/api/assets', { method: 'POST', body: JSON.stringify(payload) });
  },
  adjustAssetBalance(id: number, payload: { newBalance: number; createDiffBill: boolean; bookId: number }) {
    return requestJson(`/api/assets/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        balance: payload.newBalance,
        adjustDiffBill: payload.createDiffBill,
        bookId: payload.bookId,
      }),
    });
  },
  deleteAsset(id: number, deleteBills: boolean) {
    return requestJson(`/api/assets/${id}?deleteBills=${deleteBills ? '1' : '0'}`, { method: 'DELETE' });
  },

  async fetchAssetHistory(assetId: number): Promise<AssetHistory[]> {
    const raw = await requestJson<Record<string, unknown>[] | { items?: Record<string, unknown>[] }>(
      `/api/assets/${assetId}/history`
    );
    const list = Array.isArray(raw) ? raw : Array.isArray((raw as { items?: unknown[] })?.items)
      ? ((raw as { items: Record<string, unknown>[] }).items)
      : [];
    return list
      .filter((r) => r && typeof r === 'object')
      .map(normalizeAssetHistory);
  },
  calibrateAsset(assetId: number, payload: { targetBalance: number; intoTotalAsset?: boolean; note?: string }) {
    return requestJson(`/api/assets/${assetId}/calibrate`, {
      method: 'POST',
      body: JSON.stringify({
        targetBalance: payload.targetBalance,
        ...(payload.intoTotalAsset !== undefined ? { intoTotalAsset: payload.intoTotalAsset } : {}),
        ...(payload.note !== undefined ? { note: payload.note } : {}),
      }),
    });
  },

  saveTag(tag: Partial<Tag>) {
    return requestJson('/api/tags', {
      method: 'POST',
      body: JSON.stringify({
        name: tag.tagName,
        parentTagId: tag.parentTagId ?? 0,
        color: tag.color ?? 0,
      }),
    });
  },
  updateTag(id: number, patch: Partial<Tag>) {
    return requestJson(`/api/tags/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: patch.tagName,
        parentTagId: patch.parentTagId,
        color: patch.color,
        hide: patch.hide,
        hideBooks: patch.hideBooks,
        positionWeight: patch.positionWeight,
      }),
    });
  },
  deleteTag(id: number) {
    return requestJson(`/api/tags/${id}`, { method: 'DELETE' });
  },

  createParentCategory(payload: {
    name: string;
    icon?: string;
    isIncome?: boolean;
    hide?: boolean;
    hideBooks?: number[];
    positionWeight?: number;
  }) {
    return requestJson('/api/categories/parent', {
      method: 'POST',
      body: JSON.stringify({
        name: payload.name,
        icon: payload.icon,
        isIncome: payload.isIncome,
        hide: payload.hide,
        hideBooks: payload.hideBooks,
        positionWeight: payload.positionWeight,
      }),
    });
  },
  updateParentCategory(id: number, patch: Partial<ParentCategory>) {
    return requestJson(`/api/categories/parent/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: patch.categoryName,
        icon: patch.iconUrl,
        isIncome: patch.isIncome,
        hide: patch.hide,
        hideBooks: patch.hideBooks,
        positionWeight: patch.positionWeight,
      }),
    });
  },
  deleteParentCategory(id: number) {
    return requestJson(`/api/categories/parent/${id}`, { method: 'DELETE' });
  },
  createChildCategory(payload: {
    parentId: number;
    name: string;
    icon?: string;
    isIncome?: boolean;
    hide?: boolean;
    hideBooks?: number[];
    positionWeight?: number;
  }) {
    return requestJson('/api/categories/child', {
      method: 'POST',
      body: JSON.stringify({
        parentId: payload.parentId,
        name: payload.name,
        icon: payload.icon,
        isIncome: payload.isIncome,
        hide: payload.hide,
        hideBooks: payload.hideBooks,
        positionWeight: payload.positionWeight,
      }),
    });
  },
  updateChildCategory(id: number, patch: Partial<ChildCategory>) {
    return requestJson(`/api/categories/child/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        parentId: patch.parentCategoryId,
        name: patch.categoryName,
        icon: patch.iconUrl,
        isIncome: patch.isIncome,
        hide: patch.hide,
        hideBooks: patch.hideBooks,
        positionWeight: patch.positionWeight,
      }),
    });
  },
  deleteChildCategory(id: number) {
    return requestJson(`/api/categories/child/${id}`, { method: 'DELETE' });
  },

  saveBill(bill: Partial<Bill>) {
    const payload = {
      gross_amount: Math.abs(bill.cost ?? 0),
      book_id: bill.accountBookId,
      asset_id: bill.assetId,
      parent_category_id: bill.parentCategoryId,
      child_category_id: bill.childCategoryId,
      bill_type: bill.billType,
      time: bill.time,
      remark: bill.billRemark ?? '',
      location: bill.totalAddress ?? bill.poiAddress ?? '',
      discount_amount: bill.discountNumber ?? 0,
      not_into_total: Boolean(bill.notIntoTotal),
      not_into_budget: Boolean(bill.notIntoBudget),
      is_reimbursement: Boolean(bill.reimbursement),
      reimbursement_end: Boolean(bill.reimbursementEnd),
      tag_ids: bill.tags ?? [],
    };
    if (bill.billId) {
      return requestJson(`/api/bills/${bill.billId}`, { method: 'PUT', body: JSON.stringify(payload) });
    }
    return requestJson('/api/bills', { method: 'POST', body: JSON.stringify(payload) });
  },
  deleteBill(id: number) {
    return requestJson(`/api/bills/${id}`, { method: 'DELETE' });
  },
  /** 整单覆盖保存子商品明细（空数组表示清空） */
  saveBillOrderItems(billId: number, items: OrderItem[]) {
    return requestJson(`/api/bills/${billId}/order-items`, {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
  },
  /** 从历史 sku_detail_json 幂等回填 order_items 表 */
  backfillOrderItems() {
    return requestJson('/api/order-items/backfill-from-sku', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  async uploadBillAttachment(
    billId: number,
    payload: { fileName: string; mimeType: string; dataBase64: string }
  ): Promise<BillAttachment> {
    const raw = await requestJson<Record<string, unknown>>(`/api/bills/${billId}/attachments`, {
      method: 'POST',
      body: JSON.stringify({
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        dataBase64: payload.dataBase64,
      }),
    });
    const wrapper = raw && typeof raw === 'object' && 'attachment' in raw ? (raw.attachment as Record<string, unknown>) : raw;
    return normalizeAttachment(wrapper as Record<string, unknown>);
  },
  deleteBillAttachment(attachmentId: number) {
    return requestJson(`/api/attachments/${attachmentId}`, { method: 'DELETE' });
  },

  addRefund(billId: number, payload: { assetId: number; amount: number; time: number; remark: string }) {
    return requestJson(`/api/bills/${billId}/refunds`, {
      method: 'POST',
      body: JSON.stringify({
        asset_id: payload.assetId,
        amount: payload.amount,
        time: payload.time,
        remark: payload.remark,
      }),
    });
  },
  deleteRefundItem(refundId: number) {
    return requestJson(`/api/refunds/${refundId}`, { method: 'DELETE' });
  },

  addReimbursement(
    billId: number,
    payload: { targetAssetId: number; amount: number; time: number; remark: string; end: boolean }
  ) {
    return requestJson(`/api/bills/${billId}/reimburse`, {
      method: 'POST',
      body: JSON.stringify({
        target_asset_id: payload.targetAssetId,
        amount: payload.amount,
        time: payload.time,
        remark: payload.remark,
        end: payload.end,
      }),
    });
  },
  deleteReimbursement(reimbId: number, resetStatus: boolean) {
    return requestJson(`/api/reimbursements/${reimbId}?resetEnd=${resetStatus ? '1' : '0'}`, {
      method: 'DELETE',
    });
  },
  batchReimburse(payload: {
    billIds: number[];
    targetAssetId: number;
    totalAmount: number;
    time: number;
    remark: string;
    end: boolean;
  }) {
    return requestJson('/api/reimbursements/batch', {
      method: 'POST',
      body: JSON.stringify({
        bill_ids: payload.billIds,
        target_asset_id: payload.targetAssetId,
        total_amount: payload.totalAmount,
        time: payload.time,
        remark: payload.remark,
        end: payload.end,
      }),
    });
  },

  saveTransfer(transfer: Partial<Transfer>) {
    const payload = {
      book_id: transfer.accountBookId ?? 1,
      from_asset_id: transfer.fromAssetId,
      to_asset_id: transfer.toAssetId,
      amount: transfer.amount,
      service_charge: transfer.serviceCharge ?? 0,
      time: transfer.time,
      remark: transfer.remark ?? '',
      tags: transfer.tags ?? [],
    };
    if (transfer.transferId) {
      return requestJson(`/api/transfers/${transfer.transferId}`, { method: 'PUT', body: JSON.stringify(payload) });
    }
    return requestJson('/api/transfers', { method: 'POST', body: JSON.stringify(payload) });
  },
  deleteTransfer(id: number) {
    return requestJson(`/api/transfers/${id}`, { method: 'DELETE' });
  },

  saveLend(lend: Partial<Lend>) {
    const payload = {
      asset_id: lend.assetId,
      repayment_asset_id: lend.repaymentAssetId,
      type: lend.type,
      amount: lend.amount,
      interest: lend.interest,
      out_time: lend.time,
      in_time: lend.inTime,
      remark: lend.remark ?? '',
      book_id: lend.accountBookId,
    };
    if (lend.lendId) {
      return requestJson(`/api/lends/${lend.lendId}`, { method: 'PUT', body: JSON.stringify(payload) });
    }
    return requestJson('/api/lends', { method: 'POST', body: JSON.stringify(payload) });
  },
  deleteLend(id: number) {
    return requestJson(`/api/lends/${id}`, { method: 'DELETE' });
  },

  savePreferences(prefs: Preferences) {
    return requestJson('/api/preferences', { method: 'PUT', body: JSON.stringify(prefs) });
  },

  previewImport(payload: { defaultBookId: number; rows: ParsedImportRow[] }) {
    const serverRows = payload.rows.map((r) => ({
      time: r.time,
      amount: r.amount,
      is_income: r.isIncome ? 1 : 0,
      book_name: r.bookName,
      asset_name: r.assetName === '无账户' ? '' : r.assetName,
      parent_category_name: r.parentCategoryName,
      child_category_name: r.childCategoryName,
      tags: r.tagNames,
      remark: r.remark,
      location: r.location,
    }));
    return requestJson<{
      rows: Array<{ index: number; isDuplicate: boolean }>;
      missing?: { books?: string[] };
      duplicateCount?: number;
      totalCount?: number;
    }>('/api/import/preview', {
      method: 'POST',
      body: JSON.stringify({ defaultBookId: payload.defaultBookId, rows: serverRows }),
    });
  },
  commitImport(payload: {
    source: string;
    fileName: string;
    currentBookId: number;
    bookResolutions: Record<string, { action: 'create' | 'map' | 'skip'; targetBookId?: number }>;
    rows: ParsedImportRow[];
  }) {
    // 处理 per-book resolution：过滤掉 skip，构建 bookMap，其余 'create' 的账本交由后端或先建
    const bookMap: Record<string, number> = {};
    let hasCreate = false;
    for (const [bName, res] of Object.entries(payload.bookResolutions)) {
      if (res.action === 'map' && res.targetBookId) {
        bookMap[bName] = res.targetBookId;
      } else if (res.action === 'create') {
        hasCreate = true;
      }
    }
    const filteredRows = payload.rows.filter((r) => {
      if (r.accountBookId === null && r.bookName) {
        const res = payload.bookResolutions[r.bookName];
        if (res?.action === 'skip') return false;
      }
      return true;
    });

    const serverRows = filteredRows.map((r) => ({
      time: r.time,
      amount: r.amount,
      is_income: r.isIncome ? 1 : 0,
      book_id: r.accountBookId ?? undefined,
      book_name: r.bookName,
      asset_id: r.assetId > 0 ? r.assetId : undefined,
      asset_name: r.assetName === '无账户' ? '' : r.assetName,
      parent_category_id: r.parentCategoryId > 0 ? r.parentCategoryId : undefined,
      parent_category_name: r.parentCategoryName,
      child_category_id: r.childCategoryId > 0 ? r.childCategoryId : undefined,
      child_category_name: r.childCategoryName,
      tags: r.tagNames,
      remark: r.remark,
      location: r.location,
    }));

    return requestJson<{ insertedCount: number }>('/api/import/commit', {
      method: 'POST',
      body: JSON.stringify({
        source_type: payload.source,
        file_name: payload.fileName,
        defaultBookId: payload.currentBookId,
        bookStrategy: hasCreate ? 'create' : 'map',
        bookMap,
        rows: serverRows,
      }),
    });
  },
  undoImportBatch(batchId: number) {
    return requestJson(`/api/import/batches/${batchId}`, { method: 'DELETE' });
  },
};
