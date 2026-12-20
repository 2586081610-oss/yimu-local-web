import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import * as XLSX from 'xlsx';
import {
  AccountBook,
  Asset,
  Bill,
  ChildCategory,
  ParentCategory,
  ParsedImportRow,
  Refund,
  Reimbursement,
  Tag,
  Transfer,
} from '../types/domain';
import {
  DEFAULT_EXPENSE_PARENT_CATEGORY_ID,
  INCOME_OTHER_CHILD_CATEGORY_ID,
  INCOME_PARENT_CATEGORY_ID,
} from '../constants/categories';
import { parseNaturalBillInput } from './nlpParser';
import { getCategoryDisplayName, parseReimbursementEntries, round2 } from './format';

dayjs.extend(customParseFormat);

/** 18 种严格日期格式 */
const DATE_FORMATS = [
  'YYYY-MM-DD HH:mm:ss',
  'YYYY/MM/DD HH:mm:ss',
  'YYYY年MM月DD日 HH:mm:ss',
  'YYYY-M-D HH:mm:ss',
  'YYYY/M/D HH:mm:ss',
  'YYYY年M月D日 HH:mm:ss',
  'YYYY-MM-DD HH:mm',
  'YYYY/MM/DD HH:mm',
  'YYYY年MM月DD日 HH:mm',
  'YYYY-M-D HH:mm',
  'YYYY/M/D HH:mm',
  'YYYY年M月D日 HH:mm',
  'YYYY-MM-DD',
  'YYYY/MM/DD',
  'YYYY年MM月DD日',
  'YYYY-M-D',
  'YYYY/M/D',
  'YYYY年M月D日',
];

export type ImportSourceType =
  | 'wechat'
  | 'alipay'
  | 'alipay_mobile'
  | 'alipay_mobile_two'
  | 'yimu'
  | 'yimu_export'
  | 'yimu_transfer'
  | 'qianji'
  | 'qianji_new'
  | 'koudai'
  | 'xiongmao'
  | 'shayu'
  | 'json'
  | 'generic';

export function parseDateStrict(raw: string): number {
  const clean = raw.replace(/^\uFEFF/, '').replace(/^["']|["']$/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return NaN;
  for (const fmt of DATE_FORMATS) {
    const d = dayjs(clean, fmt, true);
    if (d.isValid()) return d.valueOf();
  }
  const loose = dayjs(clean);
  return loose.isValid() ? loose.valueOf() : NaN;
}

export function parseAmountNumber(raw: string | number): number {
  if (typeof raw === 'number') return raw;
  const clean = String(raw).replace(/[¥￥,+\s"\uFEFF]/g, '').trim();
  if (!clean) return NaN;
  const n = parseFloat(clean);
  return Number.isNaN(n) ? NaN : n;
}

/** RFC 4180 风格 CSV/TSV 解析器（纯前端无外部依赖） */
export function parseDelimitedText(text: string, delimiter: ',' | '\t'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

/** 自动检测 UTF-8 / GBK 文本解码 */
export function decodeFileBuffer(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.slice(3));
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gbk').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

/** 识别专有来源指纹 (Ix) */
function detectSourceFingerprint(rows: string[][]): { source: ImportSourceType; headerRowIndex: number } {
  const top30 = rows.slice(0, 30);
  const top6 = rows.slice(0, 6);
  const top5 = rows.slice(0, 5);

  const rowHas = (r: string[], kw: string) => r.some((c) => c.includes(kw));

  // 微信支付
  for (let i = 0; i < top30.length; i++) {
    if (rowHas(top30[i], '微信支付账单明细')) {
      const hdrIdx = rows.findIndex((r, idx) => idx > i && r[0]?.includes('交易时间'));
      return { source: 'wechat', headerRowIndex: hdrIdx >= 0 ? hdrIdx : i + 1 };
    }
  }

  // 支付宝新版/网页/移动端
  for (let i = 0; i < top30.length; i++) {
    if (rowHas(top30[i], '支付宝交易记录明细查询')) {
      const hdrIdx = rows.findIndex((r, idx) => idx > i && r.some((c) => c.includes('交易号')));
      return { source: 'alipay', headerRowIndex: hdrIdx >= 0 ? hdrIdx : i + 1 };
    }
  }
  if (top6.some((r) => rowHas(r, '支付宝（中国）网络技术有限公司'))) {
    const hdrIdx = rows.findIndex((r) => r[0] === '收/支' || r.includes('交易时间'));
    return { source: 'alipay_mobile', headerRowIndex: hdrIdx >= 0 ? hdrIdx : 4 };
  }
  if (rows.slice(20, 32).some((r) => rowHas(r, '支付宝（中国）网络技术有限公司') || rowHas(r, '支付宝支付科技有限公司'))) {
    const hdrIdx = rows.findIndex((r) => r[0] === '交易时间');
    return { source: 'alipay_mobile_two', headerRowIndex: hdrIdx >= 0 ? hdrIdx : 24 };
  }

  // 前 5 行模板检测
  for (let i = 0; i < top5.length; i++) {
    const r = top5[i];
    if (r[0] === '日期' && r[1] === '收支类型' && r[2] === '金额' && r[3] === '类别') {
      if (r[4] === '二级分类' && (r[5] === '账户' || r[5] === '所属账本')) {
        if (r[5] === '账户' && r[6] === '账本') {
          return { source: 'yimu_export', headerRowIndex: i };
        }
        return { source: 'yimu', headerRowIndex: i };
      }
    }
    // 转账表头由 detectTransferSheet 在解析入口统一处理，此处不再抛错
    if (r[0] === 'ID' && r[3] === '收支' && r[4] === '金额') {
      return { source: 'qianji', headerRowIndex: i };
    }
    if (r[0] === 'ID' && r[4] === '收支' && r[5] === '金额') {
      return { source: 'qianji_new', headerRowIndex: i };
    }
    if (r[0] === '时间' && r[1] === '类型' && r[2] === '分类' && r[3] === '金额') {
      return { source: 'koudai', headerRowIndex: i };
    }
    if (r[0] === '时间' && r[2] === '收支' && r[3] === '一级分类' && r[5] === '金额') {
      return { source: 'xiongmao', headerRowIndex: i };
    }
    if (r[0] === '日期' && r[1] === '收支类型' && r[2] === '类别' && r[3] === '账户') {
      return { source: 'shayu', headerRowIndex: i };
    }
  }

  return { source: 'generic', headerRowIndex: -1 };
}

/** 通用表头打分词表 (Zx) */
const HEADER_KEYWORDS: Record<string, string[]> = {
  time: ['日期', '时间', '交易时间', '记账日期', '记录时间', '消费时间', '付款时间', 'date', 'time'],
  amount: ['金额', '消费金额', '交易金额', '花费', '数额', 'amount', 'money', '数量'],
  type: ['收支类型', '收支', '类型', '收/支', '交易类型', '账单类型', '方向', 'type'],
  parentCategory: ['一级分类', '大类', '主分类', '分类', '类别'],
  childCategory: ['二级分类', '子分类', '类别名称', '小类', 'category'],
  asset: ['账户', '收支账户', '支付方式', '支付账户', '付款方式', '资金账户', 'account'],
  book: ['账本', '所属账本', '记账本', 'book'],
  remark: ['备注', '摘要', '说明', '描述', '交易说明', '商品说明', '用途', 'remark', 'note', 'memo'],
  tags: ['标签', '标记', 'tag', 'label'],
  location: ['地点', '地址', 'location', 'address'],
};

function detectGenericHeader(rows: string[][]): { headerRowIndex: number; colMap: Record<string, number> } {
  let bestRow = -1;
  let bestScore = 0;
  let bestMap: Record<string, number> = {};

  for (let i = 0; i < Math.min(20, rows.length); i++) {
    const r = rows[i];
    if (r.filter(Boolean).length < 2) continue;
    let totalScore = 0;
    const colMap: Record<string, number> = {};

    for (let c = 0; c < r.length; c++) {
      const cell = r[c].toLowerCase().trim();
      if (!cell) continue;
      for (const [field, kws] of Object.entries(HEADER_KEYWORDS)) {
        if (colMap[field] !== undefined) continue;
        for (const kw of kws) {
          const kwL = kw.toLowerCase();
          if (cell === kwL) {
            totalScore += 3;
            colMap[field] = c;
            break;
          } else if (cell.includes(kwL) || kwL.includes(cell)) {
            totalScore += 1;
            colMap[field] = c;
            break;
          }
        }
      }
    }

    if (colMap.time !== undefined && colMap.amount !== undefined && totalScore > bestScore) {
      bestScore = totalScore;
      bestRow = i;
      bestMap = colMap;
    }
  }

  if (bestMap.parentCategory === undefined && bestMap.childCategory !== undefined) {
    bestMap.parentCategory = bestMap.childCategory;
    delete bestMap.childCategory;
  }

  return { headerRowIndex: bestRow, colMap: bestMap };
}

export interface ParseFileContext {
  books: AccountBook[];
  assets: Asset[];
  parentCategories: ParentCategory[];
  childCategories: ChildCategory[];
  existingBills: Bill[];
  currentBookId: number;
  /** 已有转账记录（用于转账导入去重与账户名匹配），可选，向后兼容 */
  existingTransfers?: Transfer[];
}

/** 转账导入解析后的单行结构 */
export interface ParsedTransferRow {
  rowIndex: number;
  rawRow: string[];
  time: number;
  dateStr: string;
  fromAssetName: string;
  toAssetName: string;
  fromAssetId: number | null;
  toAssetId: number | null;
  amount: number;
  serviceCharge: number;
  bookName: string;
  accountBookId: number | null;
  remark: string;
  tagNames: string[];
  isDuplicate: boolean;
  selected: boolean;
}

export interface ParseFileResult {
  source: ImportSourceType;
  importKind: 'bill' | 'transfer';
  rows: ParsedImportRow[];
  transferRows: ParsedTransferRow[];
  headers: string[];
  missingBookNames: string[];
}

function matchCategoryByNames(
  isIncome: boolean,
  pName: string,
  cName: string,
  remarkText: string,
  ctx: ParseFileContext
): { parentCategoryId: number; childCategoryId: number; parentName: string; childName: string } {
  const cleanP = pName.trim();
  const cleanC = cName.trim();

  if (isIncome) {
    const cMatch = ctx.childCategories.find(
      (c) => c.parentCategoryId === INCOME_PARENT_CATEGORY_ID && (c.categoryName === cleanC || c.categoryName === cleanP)
    );
    return {
      parentCategoryId: INCOME_PARENT_CATEGORY_ID,
      childCategoryId: cMatch?.categoryId ?? INCOME_OTHER_CHILD_CATEGORY_ID,
      parentName: '收入',
      childName: cMatch?.categoryName ?? (cleanC || '其他'),
    };
  }

  const pMatch = ctx.parentCategories.find((p) => p.categoryId !== INCOME_PARENT_CATEGORY_ID && p.categoryName === cleanP);
  if (pMatch) {
    const cMatch = ctx.childCategories.find(
      (c) => c.parentCategoryId === pMatch.categoryId && c.categoryName === cleanC
    );
    if (cMatch) {
      return {
        parentCategoryId: pMatch.categoryId,
        childCategoryId: cMatch.categoryId,
        parentName: pMatch.categoryName,
        childName: cMatch.categoryName,
      };
    }
    const firstChild = ctx.childCategories.find((c) => c.parentCategoryId === pMatch.categoryId);
    return {
      parentCategoryId: pMatch.categoryId,
      childCategoryId: firstChild?.categoryId ?? 0,
      parentName: pMatch.categoryName,
      childName: cleanC || firstChild?.categoryName || '',
    };
  }

  // 直接按二级分类名匹配
  const directChild = ctx.childCategories.find(
    (c) => c.parentCategoryId !== INCOME_PARENT_CATEGORY_ID && (c.categoryName === cleanC || c.categoryName === cleanP)
  );
  if (directChild) {
    const parent = ctx.parentCategories.find((p) => p.categoryId === directChild.parentCategoryId);
    return {
      parentCategoryId: directChild.parentCategoryId,
      childCategoryId: directChild.categoryId,
      parentName: parent?.categoryName || cleanP,
      childName: directChild.categoryName,
    };
  }

  // 使用本地 NLP 分类推理引擎兜底
  const nlp = parseNaturalBillInput(
    `${cleanP} ${cleanC} ${remarkText}`.trim(),
    ctx.assets,
    ctx.parentCategories,
    ctx.childCategories
  );
  const np = ctx.parentCategories.find((p) => p.categoryId === nlp.parentCategoryId);
  const nc = ctx.childCategories.find((c) => c.categoryId === nlp.childCategoryId);
  return {
    parentCategoryId: nlp.parentCategoryId || DEFAULT_EXPENSE_PARENT_CATEGORY_ID,
    childCategoryId: nlp.childCategoryId || 706,
    parentName: cleanP || np?.categoryName || '食品餐饮',
    childName: cleanC || nc?.categoryName || '晚餐',
  };
}

function matchAssetByName(rawAsset: string, assets: Asset[]): { assetId: number; assetName: string } {
  let name = rawAsset.trim();
  if (name === '零钱') name = '微信零钱';
  if (!name) return { assetId: -1, assetName: '无账户' };
  const exact = assets.find((a) => a.assetName === name);
  if (exact) return { assetId: exact.assetId, assetName: exact.assetName };
  const fuzzy = assets.find(
    (a) => a.assetName.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(a.assetName.toLowerCase())
  );
  if (fuzzy) return { assetId: fuzzy.assetId, assetName: fuzzy.assetName };
  return { assetId: -1, assetName: name };
}

/** SheetJS 单元格值安全转字符串：Date 实例按 UTC 格式化为 YYYY-MM-DD HH:mm:ss */
function formatXlsxCellString(v: unknown): string {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${v.getUTCFullYear()}-${p(v.getUTCMonth() + 1)}-${p(v.getUTCDate())} ${p(v.getUTCHours())}:${p(v.getUTCMinutes())}:${p(v.getUTCSeconds())}`;
  }
  if (v === null || v === undefined) return '';
  return String(v);
}

/** sheet_to_json(header:1) 结果归一化为二维字符串数组，过滤全空行 */
function normalizeXlsxRows(matrix: unknown[][]): string[][] {
  const rows: string[][] = [];
  for (const raw of matrix) {
    if (!Array.isArray(raw)) continue;
    const row = raw.map(formatXlsxCellString);
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

/** 检测转账工作表：固定表名 yimu_transfer，或前 10 行表头同时含「转出账户+转入账户+金额+日期/时间」 */
function detectTransferSheet(
  sheetName: string,
  rows: string[][]
): { headerRowIndex: number; headers: string[] } | null {
  if (sheetName === 'yimu_transfer' && rows.length > 0) {
    return { headerRowIndex: 0, headers: rows[0] };
  }
  const top = rows.slice(0, 10);
  for (let i = 0; i < top.length; i++) {
    const joined = top[i].join('|');
    if (
      joined.includes('转出账户') &&
      joined.includes('转入账户') &&
      joined.includes('金额') &&
      (joined.includes('日期') || joined.includes('时间'))
    ) {
      return { headerRowIndex: i, headers: top[i] };
    }
  }
  return null;
}

/** 按账户名匹配已有账户 ID（找不到返回 null） */
function matchAssetIdByName(name: string, assets: Asset[]): { assetId: number | null; assetName: string } {
  const cleaned = name.trim();
  if (!cleaned) return { assetId: null, assetName: '' };
  const found = matchAssetByName(cleaned, assets);
  return { assetId: found.assetId >= 0 ? found.assetId : null, assetName: found.assetName };
}

/** 解析转账工作表为 ParsedTransferRow[]（含本地去重与账户名匹配） */
function buildTransferResult(
  rows: string[][],
  headerRowIndex: number,
  headers: string[],
  ctx: ParseFileContext
): ParseFileResult {
  const findCol = (kws: string[]): number => headers.findIndex((h) => kws.some((kw) => h.includes(kw)));
  const dateCol = findCol(['日期', '时间']);
  const fromCol = findCol(['转出账户']);
  const toCol = findCol(['转入账户']);
  const amountCol = findCol(['金额']);
  const feeCol = findCol(['手续费']);
  const bookCol = findCol(['账本']);
  const tagsCol = findCol(['标签']);
  const remarkCol = findCol(['备注']);

  const assetNameById = new Map(ctx.assets.map((a) => [a.assetId, a.assetName]));
  const dupSet = new Set<string>();
  for (const t of ctx.existingTransfers || []) {
    dupSet.add(
      `${t.time}|${assetNameById.get(t.fromAssetId) || ''}|${assetNameById.get(t.toAssetId) || ''}|${Math.abs(t.amount).toFixed(2)}`
    );
  }

  const transferRows: ParsedTransferRow[] = [];
  const body = rows.slice(headerRowIndex + 1);
  for (let i = 0; i < body.length && transferRows.length < 1000; i++) {
    const raw = body[i];
    const cell = (c: number) => (c >= 0 ? raw[c] || '' : '');
    const time = parseDateStrict(cell(dateCol));
    const amountRaw = parseAmountNumber(cell(amountCol));
    if (Number.isNaN(time) || Number.isNaN(amountRaw) || amountRaw === 0) continue;

    const amount = round2(Math.abs(amountRaw));
    const fromName = cell(fromCol).trim();
    const toName = cell(toCol).trim();
    const feeRaw = parseAmountNumber(cell(feeCol));
    const serviceCharge = Number.isNaN(feeRaw) ? 0 : round2(feeRaw);
    const from = matchAssetIdByName(fromName, ctx.assets);
    const to = matchAssetIdByName(toName, ctx.assets);

    const bookName = cell(bookCol).trim();
    let accountBookId: number | null = ctx.currentBookId;
    if (bookName) {
      const matchedBook = ctx.books.find((b) => b.bookName === bookName);
      accountBookId = matchedBook ? matchedBook.accountBookId : null;
    }

    const tagNames = cell(tagsCol)
      .split(/[\s,，]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const key = `${time}|${fromName}|${toName}|${amount.toFixed(2)}`;
    const isDuplicate = dupSet.has(key);
    dupSet.add(key);

    transferRows.push({
      rowIndex: headerRowIndex + 1 + i,
      rawRow: raw,
      time,
      dateStr: dayjs(time).format('YYYY-MM-DD HH:mm:ss'),
      fromAssetName: fromName,
      toAssetName: toName,
      fromAssetId: from.assetId,
      toAssetId: to.assetId,
      amount,
      serviceCharge,
      bookName,
      accountBookId,
      remark: cell(remarkCol).trim(),
      tagNames,
      isDuplicate,
      selected: true,
    });
  }

  return {
    source: 'yimu_transfer',
    importKind: 'transfer',
    rows: [],
    transferRows,
    headers,
    missingBookNames: [],
  };
}

/** 解析本地 .xlsx / .xls / .csv / .tsv / .json 文件并完成本地预匹配与去重标注 */
export function parseImportFileContent(
  fileName: string,
  buffer: ArrayBuffer,
  ctx: ParseFileContext
): ParseFileResult {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  let sheetName = '';
  let rows: string[][];

  if (ext === 'xlsx' || ext === 'xls') {
    // 完全离线的原生 Excel 二进制解析（SheetJS 本地打包，无 CDN）
    const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
    sheetName = wb.SheetNames[0] || '';
    const sheet = wb.Sheets[sheetName];
    const matrix = sheet
      ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: false })
      : [];
    rows = normalizeXlsxRows(matrix);
  } else {
    const text = decodeFileBuffer(buffer);

    // 支持 .json
    if (ext === 'json') {
      const json = JSON.parse(text);
      const arr: Record<string, unknown>[] = Array.isArray(json)
        ? json
        : Array.isArray(json?.bills)
        ? json.bills
        : Array.isArray(json?.data)
        ? json.data
        : [];
      const headers = ['日期', '收支类型', '金额', '一级分类', '二级分类', '账户', '账本', '备注', '标签', '地点'];
      const rawRows = arr.map((item) => [
        String(item.date ?? item.time ?? item.日期 ?? ''),
        String(item.type ?? item.收支类型 ?? (Number(item.parentCategoryId) === 9 ? '收入' : '支出')),
        String(item.amount ?? item.cost ?? item.金额 ?? 0),
        String(item.parentCategory ?? item.parentCategoryName ?? item.一级分类 ?? item.类别 ?? ''),
        String(item.childCategory ?? item.childCategoryName ?? item.二级分类 ?? ''),
        String(item.asset ?? item.assetName ?? item.账户 ?? ''),
        String(item.book ?? item.bookName ?? item.账本 ?? ''),
        String(item.remark ?? item.billRemark ?? item.备注 ?? ''),
        Array.isArray(item.tags) ? item.tags.join(' ') : String(item.tags ?? item.标签 ?? ''),
        String(item.location ?? item.poiAddress ?? item.地点 ?? ''),
      ]);
      return buildParsedResult('json', headers, rawRows, (r) => ({
        dateRaw: r[0],
        typeRaw: r[1],
        amountRaw: r[2],
        pCatRaw: r[3],
        cCatRaw: r[4],
        assetRaw: r[5],
        bookRaw: r[6],
        remarkRaw: r[7],
        tagsRaw: r[8],
        locRaw: r[9],
      }), ctx);
    }

    const delimiter: '\t' | ',' = ext === 'tsv' ? '\t' : ',';
    rows = parseDelimitedText(text, delimiter);
  }

  if (rows.length === 0) {
    throw new Error('文件内容为空');
  }

  // 转账工作表/表头检测（xlsx 与文本通用，优先级高于普通账单识别）
  const transferSheet = detectTransferSheet(sheetName, rows);
  if (transferSheet) {
    return buildTransferResult(rows, transferSheet.headerRowIndex, transferSheet.headers, ctx);
  }

  const fp = detectSourceFingerprint(rows);
  if (fp.source !== 'generic') {
    const hdrIdx = fp.headerRowIndex;
    const headers = rows[hdrIdx] || [];
    const body = rows.slice(hdrIdx + 1);
    const hasRefundCol = fp.source === 'yimu_export' && headers.includes('退款明细');
    const rOffset = hasRefundCol ? 1 : 0;

    return buildParsedResult(fp.source, headers, body, (a) => {
      switch (fp.source) {
        case 'wechat':
          return {
            dateRaw: a[0] || '',
            typeRaw: a[4] || '',
            amountRaw: a[5] || '',
            pCatRaw: a[4] === '收入' ? '收入' : '微信支付',
            cCatRaw: a[3] || a[2] || a[1] || '',
            assetRaw: a[6] || '',
            bookRaw: '',
            remarkRaw: [a[2], a[3]].filter((x) => x && x !== '/').join(' '),
            tagsRaw: '',
            locRaw: '',
          };
        case 'alipay':
          return {
            dateRaw: a[3] || a[4] || '',
            typeRaw: a[10] || '',
            amountRaw: a[9] || '',
            pCatRaw: a[10] === '收入' ? '收入' : '支付宝',
            cCatRaw: '其他',
            assetRaw: '',
            bookRaw: '',
            remarkRaw: a[8] || '',
            tagsRaw: '',
            locRaw: '',
          };
        case 'alipay_mobile':
          return {
            dateRaw: a[10] || '',
            typeRaw: a[0] || '',
            amountRaw: a[5] || '',
            pCatRaw: a[0] === '收入' ? '收入' : '支付宝',
            cCatRaw: a[7] || '其他',
            assetRaw: a[4] || '',
            bookRaw: '',
            remarkRaw: a[3] || '',
            tagsRaw: '',
            locRaw: '',
          };
        case 'alipay_mobile_two':
          return {
            dateRaw: a[0] || '',
            typeRaw: a[5] || '',
            amountRaw: a[6] || '',
            pCatRaw: a[5] === '收入' ? '收入' : a[1] || '',
            cCatRaw: a[4] || a[1] || '',
            assetRaw: a[7] || '',
            bookRaw: '',
            remarkRaw: a[4] || '',
            tagsRaw: '',
            locRaw: '',
          };
        case 'yimu':
          return {
            dateRaw: a[0] || '',
            typeRaw: a[1] || '',
            amountRaw: a[2] || '',
            pCatRaw: a[3] || '',
            cCatRaw: a[4] || '',
            assetRaw: a[6] || '',
            bookRaw: a[5] || '',
            remarkRaw: a[7] || '',
            tagsRaw: a[8] || '',
            locRaw: a[9] || '',
          };
        case 'yimu_export':
          return {
            dateRaw: a[0] || '',
            typeRaw: a[1] || '',
            amountRaw: a[2] || '',
            pCatRaw: a[3] || '',
            cCatRaw: a[4] || '',
            assetRaw: a[5] || '',
            bookRaw: a[6] || '',
            remarkRaw: a[9 + rOffset] || '',
            tagsRaw: (a[10 + rOffset] || '').replace(/,/g, ' '),
            locRaw: '',
          };
        case 'qianji':
          return {
            dateRaw: a[1] || '',
            typeRaw: a[3] || '',
            amountRaw: a[4] || '',
            pCatRaw: a[3] === '收入' ? '收入' : '钱迹',
            cCatRaw: a[2] || '',
            assetRaw: a[6] || '',
            bookRaw: '',
            remarkRaw: a[8] || '',
            tagsRaw: '',
            locRaw: '',
          };
        case 'qianji_new':
          return {
            dateRaw: a[1] || '',
            typeRaw: a[4] || '',
            amountRaw: a[5] || '',
            pCatRaw: a[4] === '收入' ? '收入' : a[2] || '',
            cCatRaw: a[3] || a[2] || '',
            assetRaw: a[7] || '',
            bookRaw: '',
            remarkRaw: a[9] || '',
            tagsRaw: a[15] || '',
            locRaw: '',
          };
        case 'koudai':
          return {
            dateRaw: a[0] || '',
            typeRaw: a[1] || '',
            amountRaw: a[3] || '',
            pCatRaw: a[1] === '收入' ? '收入' : '口袋记账',
            cCatRaw: a[2] || '',
            assetRaw: '',
            bookRaw: '',
            remarkRaw: a[8] || '',
            tagsRaw: '',
            locRaw: '',
          };
        case 'xiongmao':
          return {
            dateRaw: a[0] || '',
            typeRaw: a[2] || '',
            amountRaw: a[5] || '',
            pCatRaw: a[2] === '收入' ? '收入' : '熊猫记账',
            cCatRaw: a[4] || a[3] || '',
            assetRaw: '',
            bookRaw: '',
            remarkRaw: a[6] || '',
            tagsRaw: '',
            locRaw: '',
          };
        case 'shayu':
          return {
            dateRaw: a[0] || '',
            typeRaw: a[1] || '',
            amountRaw: a[4] || '',
            pCatRaw: a[1] === '收入' ? '收入' : '鲨鱼记账',
            cCatRaw: a[2] || '',
            assetRaw: a[3] || '',
            bookRaw: '',
            remarkRaw: a[5] || '',
            tagsRaw: '',
            locRaw: '',
          };
        default:
          return null;
      }
    }, ctx);
  }

  // 通用表头解析器
  const gen = detectGenericHeader(rows);
  if (gen.headerRowIndex === -1) {
    throw new Error('无法识别表头，请确保文件包含「日期/时间」与「金额」列');
  }
  const headers = rows[gen.headerRowIndex];
  const body = rows.slice(gen.headerRowIndex + 1);
  const m = gen.colMap;

  return buildParsedResult('generic', headers, body, (a) => ({
    dateRaw: a[m.time] || '',
    typeRaw: m.type !== undefined ? a[m.type] || '' : '',
    amountRaw: a[m.amount] || '',
    pCatRaw: m.parentCategory !== undefined ? a[m.parentCategory] || '' : '',
    cCatRaw: m.childCategory !== undefined ? a[m.childCategory] || '' : '',
    assetRaw: m.asset !== undefined ? a[m.asset] || '' : '',
    bookRaw: m.book !== undefined ? a[m.book] || '' : '',
    remarkRaw: m.remark !== undefined ? a[m.remark] || '' : '',
    tagsRaw: m.tags !== undefined ? a[m.tags] || '' : '',
    locRaw: m.location !== undefined ? a[m.location] || '' : '',
  }), ctx);
}

interface ExtractedFields {
  dateRaw: string;
  typeRaw: string;
  amountRaw: string;
  pCatRaw: string;
  cCatRaw: string;
  assetRaw: string;
  bookRaw: string;
  remarkRaw: string;
  tagsRaw: string;
  locRaw: string;
}

function buildParsedResult(
  source: ImportSourceType,
  headers: string[],
  rawRows: string[][],
  extractor: (row: string[]) => ExtractedFields | null,
  ctx: ParseFileContext
): ParseFileResult {
  // 现有账单毫秒级去重键: `${time}|${abs(cost).toFixed(2)}`
  const dupSet = new Set<string>(
    ctx.existingBills.map((b) => `${b.time}|${Math.abs(b.cost).toFixed(2)}`)
  );
  const missingBookSet = new Set<string>();
  const parsedRows: ParsedImportRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const f = extractor(raw);
    if (!f) continue;

    // 跳过“不计收支”或“转账”
    const tNorm = f.typeRaw.trim();
    if (tNorm === '不计收支' || tNorm === '转账') continue;

    const time = parseDateStrict(f.dateRaw);
    const num = parseAmountNumber(f.amountRaw);
    if (Number.isNaN(time) || Number.isNaN(num) || num === 0) continue;

    const isIncome = tNorm ? tNorm === '收入' : num > 0;
    const absAmount = round2(Math.abs(num));

    const cat = matchCategoryByNames(isIncome, f.pCatRaw, f.cCatRaw, f.remarkRaw, ctx);
    const assetMatch = matchAssetByName(f.assetRaw, ctx.assets);

    let accountBookId: number | null = ctx.currentBookId;
    const bookName = f.bookRaw.trim();
    if (bookName) {
      const matchedBook = ctx.books.find((b) => b.bookName === bookName);
      if (matchedBook) {
        accountBookId = matchedBook.accountBookId;
      } else {
        accountBookId = null;
        missingBookSet.add(bookName);
      }
    }

    const tagNames = f.tagsRaw
      .split(/[\s,，]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const dupKey = `${time}|${absAmount.toFixed(2)}`;
    const isDuplicate = dupSet.has(dupKey);

    parsedRows.push({
      rowIndex: i,
      rawRow: raw,
      time,
      dateStr: dayjs(time).format('YYYY-MM-DD HH:mm:ss'),
      isIncome,
      amount: absAmount,
      parentCategoryName: cat.parentName,
      childCategoryName: cat.childName,
      parentCategoryId: cat.parentCategoryId,
      childCategoryId: cat.childCategoryId,
      assetName: assetMatch.assetName,
      assetId: assetMatch.assetId,
      bookName,
      accountBookId,
      remark: f.remarkRaw.trim(),
      tagNames,
      location: f.locRaw.trim(),
      isDuplicate,
      duplicateReason: isDuplicate ? '与现有账单时间及金额完全一致' : undefined,
      selected: true,
      bookAction: accountBookId === null ? 'map' : undefined,
      mappedBookId: accountBookId ?? ctx.currentBookId,
    });

    if (parsedRows.length > 1000) {
      break;
    }
  }

  return {
    source,
    importKind: 'bill',
    rows: parsedRows,
    transferRows: [],
    headers,
    missingBookNames: Array.from(missingBookSet),
  };
}

/** 24 列导出表头（与一木导出列顺序完全对齐） */
const BILL_EXPORT_HEADERS = [
  '日期', '收支类型', '金额', '类别', '二级分类', '账户', '账本',
  '退款', '退款明细', '优惠', '备注', '标签', '报销账户', '报销金额',
  '报销明细', '多币种', '地址', '创建用户', '其他',
  '附件1', '附件2', '附件3', '附件4', '附件5',
];

type AttachmentLike = { fileName?: string; file_name?: string };

/** 构建 24 列账单导出行数据（CSV 与 XLSX 共用），可选回填真实退款/报销明细 */
function buildBillExportRows(
  bills: Bill[],
  books: AccountBook[],
  assets: Asset[],
  parentCategories: ParentCategory[],
  childCategories: ChildCategory[],
  tags: Tag[],
  refunds?: Refund[],
  reimbursements?: Reimbursement[]
): string[][] {
  const bookMap = new Map(books.map((b) => [b.accountBookId, b.bookName]));
  const assetMap = new Map(assets.map((a) => [a.assetId, a.assetName]));
  const pMap = new Map(parentCategories.map((p) => [p.categoryId, p]));
  const cMap = new Map(childCategories.map((c) => [c.categoryId, c]));
  const tagMap = new Map(tags.map((t) => [t.tagId, t.tagName]));
  const refundMap = new Map((refunds || []).map((r) => [r.billId, r]));
  const reimbMap = new Map((reimbursements || []).map((r) => [r.billId, r]));

  const sorted = [...bills].sort((a, b) => b.time - a.time);
  const data: string[][] = [];

  for (const b of sorted) {
    const isInc = b.parentCategoryId === INCOME_PARENT_CATEGORY_ID;
    const pName = pMap.get(b.parentCategoryId)?.categoryName || (isInc ? '收入' : '其他');
    const cName =
      cMap.get(b.childCategoryId)?.categoryName ||
      getCategoryDisplayName(b.parentCategoryId, b.childCategoryId, pMap, cMap, true);
    const tagStr = (b.tags || []).map((id) => tagMap.get(id)).filter(Boolean).join(',');

    const refund = refundMap.get(b.billId);
    const refundNum = refund?.refundNum ?? 0;
    const refundVal = refundNum > 0 ? round2(refundNum).toFixed(2) : b.isRefund ? '有退款' : '';
    const refundDetail = (refund?.refundInfos || [])
      .map((i) => {
        const an = assetMap.get(i.assetId) || '';
        const ts = dayjs(i.time).format('YYYY-MM-DD HH:mm:ss');
        return `${an}:${round2(i.number).toFixed(2)}:${ts}${i.remark ? `:${i.remark}` : ''}`;
      })
      .join('; ');

    const reimb = reimbMap.get(b.billId);
    const reimbEntries = reimb ? parseReimbursementEntries(reimb.reimbursementNumbers) : [];
    const reimbAccount = reimbEntries
      .map((e) => assetMap.get(e.assetId) || '')
      .filter(Boolean)
      .join(',');
    const reimbAmount = reimbEntries.length
      ? round2(reimbEntries.reduce((s, e) => s + e.amount, 0)).toFixed(2)
      : reimb
      ? round2(reimb.reimbursementNum).toFixed(2)
      : '';
    const reimbDetail = reimbEntries
      .map(
        (e) =>
          `${assetMap.get(e.assetId) || ''}:${round2(e.amount).toFixed(2)}:${dayjs(e.time).format('YYYY-MM-DD HH:mm:ss')}`
      )
      .join('; ');

    // 附件字段仅做安全可选读取，不依赖 domain.ts 的类型改动
    const attachments = (b as { attachments?: AttachmentLike[] }).attachments || [];
    const attachmentNames = Array.from({ length: 5 }, (_, i) => attachments[i]?.fileName || attachments[i]?.file_name || '');

    data.push([
      dayjs(b.time).format('YYYY-MM-DD HH:mm:ss'),
      isInc ? '收入' : '支出',
      Math.abs(b.cost).toFixed(2),
      pName,
      cName,
      assetMap.get(b.assetId) || '',
      bookMap.get(b.accountBookId) || '',
      refundVal,
      refundDetail,
      b.discountNumber ? String(b.discountNumber) : '',
      b.billRemark || '',
      tagStr,
      reimbAccount,
      reimbAmount,
      reimbDetail,
      '',
      b.totalAddress || b.poiAddress || '',
      '本地用户',
      b.notIntoTotal ? '不计入收支' : b.notIntoBudget ? '不计入预算' : '',
      ...attachmentNames,
    ]);
  }
  return data;
}

/** 24 列 CSV 导出（与一木导出列顺序完全对齐，纯本地生成 Blob） */
export function exportBillsToCsv(
  bills: Bill[],
  books: AccountBook[],
  assets: Asset[],
  parentCategories: ParentCategory[],
  childCategories: ChildCategory[],
  tags: Tag[],
  refunds?: Refund[],
  reimbursements?: Reimbursement[]
): void {
  const escapeCsv = (val: string) => {
    if (/[",\n\r]/.test(val)) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const data = buildBillExportRows(
    bills, books, assets, parentCategories, childCategories, tags, refunds, reimbursements
  );
  const lines = [
    BILL_EXPORT_HEADERS.map(escapeCsv).join(','),
    ...data.map((row) => row.map((v) => escapeCsv(String(v))).join(',')),
  ];

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `一木记账导出_${dayjs().format('YYYYMMDD_HHmmss')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** 24 列原生 xlsx 导出：单 Sheet「账单」，按 time 降序，完全本地下载 */
export function exportBillsToXlsx(
  bills: Bill[],
  books: AccountBook[],
  assets: Asset[],
  parentCategories: ParentCategory[],
  childCategories: ChildCategory[],
  tags: Tag[],
  refunds?: Refund[],
  reimbursements?: Reimbursement[]
): void {
  const data = buildBillExportRows(
    bills, books, assets, parentCategories, childCategories, tags, refunds, reimbursements
  );
  const ws = XLSX.utils.aoa_to_sheet([BILL_EXPORT_HEADERS, ...data]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '账单');
  XLSX.writeFile(wb, `一木记账导出_${dayjs().format('YYYYMMDD_HHmmss')}.xlsx`);
}

/** 下载账单导入模板（「账单」工作表，标准 24 列表头 + 2 条简洁示例） */
export function downloadBillTemplateXlsx(): void {
  const example1 = [
    '2026-01-01 12:00:00', '支出', '35.00', '食品餐饮', '午餐', '微信零钱', '日常',
    '', '', '', '工作餐', '', '', '', '', '', '', '本地用户', '', '', '', '', '', '',
  ];
  const example2 = [
    '2026-01-02 09:30:00', '收入', '8000.00', '收入', '工资', '招商银行', '日常',
    '', '', '', '一月工资', '', '', '', '', '', '', '本地用户', '', '', '', '', '', '',
  ];
  const ws = XLSX.utils.aoa_to_sheet([BILL_EXPORT_HEADERS, example1, example2]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '账单');
  XLSX.writeFile(wb, '一木账单导入模板.xlsx');
}

/** 下载转账导入模板（「转账」工作表 + 1 条示例） */
export function downloadTransferTemplateXlsx(): void {
  const headers = ['日期', '转出账户', '转入账户', '金额', '手续费', '账本', '标签', '备注'];
  const example = ['2026-01-01 10:00:00', '招商银行', '支付宝', '500.00', '0.00', '日常', '转账', '示例转账'];
  const ws = XLSX.utils.aoa_to_sheet([headers, example]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '转账');
  XLSX.writeFile(wb, '一木转账导入模板.xlsx');
}
