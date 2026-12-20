/**
 * 四套精确色板（严格对应设计规格）
 */

/** 支出分类环图 21 色板 (Us) */
export const EXPENSE_PALETTE: readonly string[] = [
  '#FFC912',
  '#FF8E37',
  '#FF4E4E',
  '#FF3F8C',
  '#F7C037',
  '#F3DF3E',
  '#F3852F',
  '#F25A28',
  '#ED2079',
  '#EC1212',
  '#E03BE4',
  '#D70202',
  '#D63AFF',
  '#AED302',
  '#A423ED',
  '#833DFF',
  '#6B70E5',
  '#67D302',
  '#4EEDCF',
  '#05AA20',
  '#02D39E',
];

/** 收入分类环图 22 色板 (Hs) */
export const INCOME_PALETTE: readonly string[] = [
  '#0081FF',
  '#00B0FF',
  '#00D47F',
  '#02C29D',
  '#05AA20',
  '#0ACAFF',
  '#183EFF',
  '#241AE4',
  '#27CCD0',
  '#32E4E9',
  '#47EFCF',
  '#5B38FF',
  '#67D302',
  '#78C500',
  '#8FDC47',
  '#9153FF',
  '#A0DFFA',
  '#AED302',
  '#C0E515',
  '#C640FF',
  '#FAFF12',
  '#FFD117',
];

/** 标签占比环图默认 17 色板 (_s) */
export const TAG_DEFAULT_PALETTE: readonly string[] = [
  '#00B0FF',
  '#02C29D',
  '#05AA20',
  '#0E88FF',
  '#185BFF',
  '#32E4E9',
  '#47EFCF',
  '#67D302',
  '#833DFF',
  '#8FDC47',
  '#C0E515',
  '#D63AFF',
  '#F3DF3E',
  '#FF2626',
  '#FF599C',
  '#FF7829',
  '#FFC32C',
];

/** 标签新建/编辑弹窗预设 20 色板 (z0) */
export const TAG_PRESET_PALETTE: readonly string[] = [
  '#48ab93',
  '#3498db',
  '#9b59b6',
  '#e67e22',
  '#e74c3c',
  '#1abc9c',
  '#2980b9',
  '#8e44ad',
  '#f39c12',
  '#c0392b',
  '#16a085',
  '#2ecc71',
  '#27ae60',
  '#f1c40f',
  '#d35400',
  '#34495e',
  '#7f8c8d',
  '#e91e63',
  '#00bcd4',
  '#ff5722',
];

/** 将 32 位 ARGB/24 位 RGB 整数转换为 Hex 颜色 */
export function colorIntToHex(color: number | string | null | undefined, fallback = '#48ab93'): string {
  if (typeof color === 'string') {
    return color.startsWith('#') ? color : fallback;
  }
  if (color === null || color === undefined || color === 0 || color === -1) {
    return fallback;
  }
  const rgb = (color >>> 0) & 0xffffff;
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

/** 将 Hex 颜色转为 32 位 ARGB 整数（含不透明 Alpha） */
export function hexToColorInt(hex: string): number {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return 0;
  const val = parseInt(clean, 16);
  if (Number.isNaN(val)) return 0;
  return (0xff000000 | val) >> 0;
}

/** 计算相对亮度 [0, 1]，> 0.6 时适合深色文字 */
export function getColorLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}
