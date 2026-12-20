import dayjs from 'dayjs';
import {
  Bill,
  ChildCategory,
  ParentCategory,
  Preferences,
  Reimbursement,
  ReimbursementEntry,
} from '../types/domain';
import { INCOME_PARENT_CATEGORY_ID } from '../constants/categories';

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatMoney(n: number, showSign = false): string {
  const abs = Math.abs(n);
  const str = abs.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (n < 0) return `-${str}`;
  if (showSign && n > 0) return `+${str}`;
  return str;
}

export function formatDayHeader(dateKey: string): string {
  const d = dayjs(dateKey, 'YYYY-MM-DD');
  const now = dayjs();
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const wd = weekdays[d.day()] ?? '';
  if (d.year() === now.year()) {
    return `${d.format('M月D日')} ${wd}`;
  }
  return `${d.format('YYYY年M月D日')} ${wd}`;
}

export function isIncomeBill(bill: Pick<Bill, 'parentCategoryId'>): boolean {
  return bill.parentCategoryId === INCOME_PARENT_CATEGORY_ID;
}

/** 根据偏好设置获取分类展示文本 */
export function getCategoryDisplayName(
  parentCategoryId: number,
  childCategoryId: number,
  parentMap: Map<number, ParentCategory>,
  childMap: Map<number, ChildCategory>,
  simplified: boolean
): string {
  const p = parentMap.get(parentCategoryId);
  const c = childMap.get(childCategoryId);
  if (c) {
    if (simplified && c.categoryName !== '其他') {
      return c.categoryName;
    }
    return p ? `${p.categoryName}-${c.categoryName}` : c.categoryName;
  }
  return p ? p.categoryName : '未分类';
}

/** 根据偏好设置获取流水条目标题与副标题分类 */
export function getBillDisplayTexts(
  bill: Bill,
  parentMap: Map<number, ParentCategory>,
  childMap: Map<number, ChildCategory>,
  prefs: Preferences
): { title: string; subCategory: string; timeText: string } {
  const catText = getCategoryDisplayName(
    bill.parentCategoryId,
    bill.childCategoryId,
    parentMap,
    childMap,
    prefs.categorySimplified
  );
  const remark = (bill.billRemark || '').trim();
  const timeText = prefs.showBillTime ? dayjs(bill.time).format('HH:mm') : '';
  if (prefs.remarkFirst && remark) {
    return { title: remark, subCategory: catText, timeText };
  }
  return { title: catText, subCategory: remark, timeText };
}

/** 解析 reimbursementNumbers 编码串: assetId:amount:time[:escapedRemark][:addNum] */
export function parseReimbursementEntries(raw?: string): ReimbursementEntry[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((seg) => {
      const parts = seg.split(':');
      const assetId = Number(parts[0]) || 0;
      const amount = Number(parts[1]) || 0;
      const time = Number(parts[2]) || 0;
      const remark = parts[3] ? decodeURIComponent(parts[3]) : '';
      const addNum = parts[4] !== undefined ? Number(parts[4]) : amount;
      return { assetId, amount, time, remark, addNum };
    });
}

export function encodeReimbursementEntries(entries: ReimbursementEntry[]): string {
  return entries
    .map((e) => {
      const r = e.remark ? encodeURIComponent(e.remark) : '';
      const add = e.addNum ?? e.amount;
      return `${e.assetId}:${round2(e.amount)}:${e.time}:${r}:${round2(add)}`;
    })
    .join(',');
}

export function getBillReimbursedAmount(
  bill: Bill,
  reimbursementMap: Map<number, Reimbursement>
): number {
  const r = reimbursementMap.get(bill.billId);
  return r ? round2(r.reimbursementNum || 0) : 0;
}
