export type NavTab = 'home' | 'stats' | 'search' | 'ecosystem';

/** 账单子商品（多 SKU 穿透）：一条账单可包含多个 order_item 行 */
export interface OrderItem {
  id?: number;
  billId?: number;
  platform: string;
  orderSn: string;
  channelTxNo?: string;
  shopName: string;
  goodsName: string;
  skuSpec: string;
  quantity: number;
  unitPrice: number;
  paidAmount: number;
  discountAmount: number;
  promoDetail?: string;
  itemStatus?: string;
}

/** 资产类型枚举 (Ve / Hm) */
export enum AssetType {
  CAPITAL = 1,        // 资金账户
  CREDIT_CARD = 2,    // 信用卡
  RECHARGE = 3,       // 充值账户
  INVEST = 4,         // 投资理财
  SECOND_HAND = 5,    // 二手货物
  LEND = 6,           // 借出
  BORROW = 7,         // 借入
  LOAN = 8,           // 贷款
  REIMBURSEMENT = 9,  // 报销
  HOME_LOAN = 10,     // 房贷
  STOCK = 11,         // 理财
}

/** 借贷记录类型 (Xe) */
export enum LendType {
  LEND = 1,              // 借出
  LEND_COLLECTION = 2,   // 收款
  BORROW = 3,            // 借入
  BORROW_REPAYMENT = 4,  // 还款
}

/** 账单录入来源类型 */
export enum BillRecordType {
  QUICK = 1,     // 快捷记账
  MANUAL = 2,    // 手动记账
  IMPORT = 3,    // 导入记账
  CYCLE = 4,     // 周期记账
  AUTO = 5,      // 自动记账（如手续费/差额）
  TEMPLATE = 6,  // 模板记账
}

export interface Preferences {
  amountColorSwapped: boolean;
  categorySimplified: boolean;
  showBillTime: boolean;
  remarkFirst: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  amountColorSwapped: false,
  categorySimplified: false,
  showBillTime: true,
  remarkFirst: false,
};

export interface AccountBook {
  accountBookId: number;
  bookName: string;
  type: number; // 1=系统默认, 2=自建
  hide?: boolean;
  notShowTransfer?: boolean;
  notShowStock?: boolean;
  positionWeight: number;
  updateTime?: number;
}

export interface Asset {
  assetId: number;
  assetName: string;
  assetType: AssetType | number;
  assetNum: number; // 余额（信用卡欠款为负）
  currency?: string;
  creditLimit?: number;
  billingDay?: number;
  repaymentDay?: number;
  hide?: boolean;
  showBook?: number[]; // 空数组表示所有账本可见
  assetIcon?: string;
  remark?: string;
  /** P0 后端期初余额字段（旧 payload 可能缺失） */
  openingBalance?: number;
  /** P0 后端「计入总资产」开关（旧 payload 可能缺失，默认视为 true） */
  intoTotalAsset?: boolean;
  positionWeight: number;
  updateTime?: number;
}

export interface AssetHistory {
  assetHistoryId: number;
  assetId: number;
  historyNum: number;
  time: number;
  remark?: string;
  /** P0 后端扩展字段：本次变动额、变动后余额、变动内容（旧 payload 可能缺失） */
  changeNum?: number;
  currentNum?: number;
  changeContent?: string;
}

/** 账单附件（BillFile） */
export interface BillAttachment {
  id: number;
  billId: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
  url: string;
  createdAt: number;
}

export interface ParentCategory {
  categoryId: number;
  categoryName: string;
  iconUrl: string;
  hide?: boolean;
  hideBooks?: number[];
  positionWeight: number;
  /** 是否为收入分类（后端 is_income，旧 payload 可能缺失） */
  isIncome?: boolean;
}

export interface ChildCategory {
  categoryId: number;
  parentCategoryId: number;
  categoryName: string;
  iconUrl: string;
  hide?: boolean;
  hideBooks?: number[];
  positionWeight: number;
  /** 是否继承收入分类（后端 is_income，旧 payload 可能缺失） */
  isIncome?: boolean;
}

export interface Tag {
  tagId: number;
  tagName: string;
  parentTagId: number;
  color: number; // 0=系统默认, -1=继承父标签, 其余32位ARGB
  hide?: boolean;
  hideBooks?: number[];
  positionWeight: number;
  updateTime?: number;
}

export interface RefundItem {
  refundItemId?: number;
  assetId: number;
  number: number; // 退款金额（正数）
  time: number;
  remark?: string;
  restoreCostNum?: number;
  relatedBillId?: number;
}

export interface Refund {
  refundId: number;
  billId: number;
  refundNum: number; // 累计已退金额
  refundInfos: RefundItem[];
}

export interface ReimbursementEntry {
  reimbItemId?: number;
  assetId: number;
  amount: number;
  time: number;
  remark?: string;
  addNum?: number;
}

export interface Reimbursement {
  reimbursementId: number;
  billId: number;
  reimbursementNum: number; // 累计已报销
  reimbursementNumbers: string; // "assetId:amount:time[:remark][:addNum]" 多条用 "," 或换行分隔
  entries?: ReimbursementEntry[];
}

export interface Bill {
  billId: number;
  accountBookId: number;
  assetId: number; // -1 或 0 表示无账户
  parentCategoryId: number; // 9=收入, 其他=支出
  childCategoryId: number;
  parentChildCategoryId?: number;
  billType: number;
  cost: number; // 支出通常为负或按 parentCategoryId !== 9 判定，统一存净额或按服务端约定
  grossAmount?: number;
  time: number; // 毫秒时间戳
  inTime?: number;
  billRemark?: string;
  poiAddress?: string;
  totalAddress?: string;
  tags: number[]; // tagId 列表
  notIntoTotal?: boolean;
  notIntoBudget?: boolean;
  reimbursement?: boolean;
  reimbursementEnd?: boolean;
  isRefund?: number; // 1=有退款
  discountNumber?: number;
  importBatchId?: number;
  /** P0 后端扩展字段（旧 payload 可能缺失，全部可选以保持向后兼容） */
  extSource?: string;
  extTxId?: string;
  matchedOrderId?: string;
  /** 渠道交易流水号（后端 channel_tx_no） */
  channelTxNo?: string;
  /** 多 SKU 子商品明细（后端 order_items），缺失时降级到 skuDetailJson */
  orderItems?: OrderItem[];
  /** 融合商品 SKU 明细 JSON 字符串，BillDetailPanel 安全解析展示 */
  skuDetailJson?: string;
  /** 账单附件列表（旧 payload 可能缺失） */
  attachments?: BillAttachment[];
  updateTime?: number;
}

export interface Transfer {
  transferId: number;
  accountBookId: number;
  fromAssetId: number;
  toAssetId: number;
  amount: number;
  serviceCharge?: number; // 可负表示优惠
  billId?: number; // 关联手续费账单
  time: number;
  remark?: string;
  tags?: number[];
  isRepayment?: boolean;
  /** P0 后端扩展字段（旧 payload 可能缺失） */
  bookId?: number;
  importBatchId?: number;
  extTxId?: string;
  updateTime?: number;
}

export interface Lend {
  lendId: number;
  accountBookId: number;
  type: LendType; // 1借出, 2收款, 3借入, 4还款
  assetId: number; // 借出/借入债务账户
  repaymentAssetId: number; // 实际收付款资金账户
  billId?: number; // 关联利息/手续费账单
  amount: number;
  interest?: number;
  time: number;
  inTime?: number;
  person?: string;
  remark?: string;
  updateTime?: number;
}

export interface StockAsset {
  stockAssetId: number;
  accountBookId?: number;
  name: string;
  code?: string;
  amount: number;
  profit?: number;
  hide?: boolean;
  showBook?: number[];
  positionWeight: number;
}

export interface StockInfo {
  stockInfoId: number;
  stockAssetId: number;
  accountBookId: number;
  type: number;
  amount: number;
  time: number;
  remark?: string;
}

export interface ImportBatch {
  importBatchId: number;
  source: string;
  fileName: string;
  count: number;
  accountBookId: number;
  createdAt: number;
}

export interface BootstrapData {
  accountBooks: AccountBook[];
  assets: Asset[];
  assetHistories: AssetHistory[];
  parentCategories: ParentCategory[];
  childCategories: ChildCategory[];
  tags: Tag[];
  bills: Bill[];
  transfers: Transfer[];
  lends: Lend[];
  reimbursements: Reimbursement[];
  refunds: Refund[];
  stockAssets: StockAsset[];
  stockInfos: StockInfo[];
  importBatches: ImportBatch[];
}

/** /api/summary 响应：stockTotal 为 P0 后端可选字段，旧后端不返回时保持 undefined */
export interface LedgerSummary {
  deposit: number;
  liabilities: number;
  net: number;
  stockTotal?: number;
}

export type TimelineItem =
  | { kind: 'bill'; id: number; time: number; data: Bill }
  | { kind: 'transfer'; id: number; time: number; data: Transfer }
  | { kind: 'lend'; id: number; time: number; data: Lend }
  | { kind: 'stock'; id: number; time: number; data: StockInfo };

export interface ParsedImportRow {
  rowIndex: number;
  rawRow: string[];
  time: number;
  dateStr: string;
  isIncome: boolean;
  amount: number; // 正数绝对值；传给后端或编辑时按 isIncome 决定正负
  parentCategoryName: string;
  childCategoryName: string;
  parentCategoryId: number;
  childCategoryId: number;
  assetName: string;
  assetId: number;
  bookName: string;
  accountBookId: number | null; // null 表示账本不存在需显式处理
  remark: string;
  tagNames: string[];
  location: string;
  isDuplicate: boolean;
  duplicateReason?: string;
  selected: boolean;
  bookAction?: 'create' | 'map' | 'skip';
  mappedBookId?: number;
}
