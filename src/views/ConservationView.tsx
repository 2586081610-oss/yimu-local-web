import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  Clock3,
  Database,
  Laptop,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  SmartphoneCharging,
  Wifi,
  X,
} from 'lucide-react';
import { useLedger } from '../store/LedgerContext';
import { CategoryBadge } from '../components/CategoryBadge';
import { BillDetailPanel } from '../components/home/BillDetailPanel';
import { formatMoney, round2 } from '../utils/format';

/* ------------------------------------------------------------------ *
 * 本地类型：后端 /api/ecosystem/* 契约仍在演进，全部做防御式归一化。
 * ------------------------------------------------------------------ */
const STATUS_LABEL: Record<string, string> = {
  matched: '一致',
  diff: '差异',
  only_yimu: '仅本地',
  only_family: '仅家庭账房',
  unavailable: '不可用',
};

interface ReconAccount {
  name: string;
  category: string;
  yimuBalance: number | null;
  familyLedgerBalance: number | null;
  delta: number | null;
  status: string;
}
interface ReconPool {
  platform: string;
  licaiFund: number;
  licaiCash: number;
  familyFund: number;
  familyCash: number;
  yimuStock: number;
  deltaLicaiVsFamilyFund: number;
  status: string;
}
interface ConservationData {
  generatedAt: string;
  yimu: { available: boolean; net: number; stock: number; total: number };
  familyLedger: {
    available: boolean;
    periodStart: string;
    periodEnd: string;
    status: string;
    netNoFund: number;
    fund: number;
    total: number;
  };
  licai: { available: boolean; fund: number; cash: number; total: number; officialIncome: number };
  reconciliation: {
    accountComparisons: ReconAccount[];
    fundPoolComparisons: ReconPool[];
    netNoFundDelta: number;
    fundDelta: number;
    totalNetDelta: number;
    isConserved: boolean;
    sources: { yimuAvailable: boolean; licaiAvailable: boolean; financeAvailable: boolean };
  };
}

interface TimelineDateInfo {
  date: string;
  hasLocation: boolean;
  hasScreenTime: boolean;
  billCount: number;
}
interface PlaceItem {
  id: string;
  name: string;
  start: number;
  end: number;
  wifi: string;
}
interface AlertItem {
  id: number;
  time: number;
  remark: string;
  parentCategoryId: number;
  amount: number;
  matchedPlace: string;
  nearbyApps: string[];
  suspected: boolean;
  alertReason: string;
}
interface TimelineEntry {
  kind: 'place' | 'bill';
  time: number;
  place?: PlaceItem;
  bill?: AlertItem;
}
interface TimelineData {
  entries: TimelineEntry[];
  billCount: number;
  expense: number;
  income: number;
  transferCount: number;
  visitCount: number;
  suspectedAutoDebitCount: number;
  sources: { bills: boolean; trace: boolean; screen: boolean; mac: boolean };
  traceSummary: string[];
  topApps: Array<{ name: string; minutes: number; source: string }>;
}

function asRecord(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function pick(r: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) {
    if (r[k] !== undefined && r[k] !== null) return r[k];
  }
  return undefined;
}
function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function str(v: unknown, fallback = ''): string {
  return v === undefined || v === null ? fallback : String(v);
}
function boolVal(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function notFalse(v: unknown): boolean {
  return v !== false && v !== 0 && v !== '0' && v !== 'false';
}
function nullableNum(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as Record<string, unknown>;
    return str(body.error ?? body.message, fallback);
  } catch {
    return fallback;
  }
}

function normalizeConservation(raw: unknown, localNet: number): ConservationData {
  const root = asRecord(raw);

  // yimu.summary = { deposit, liabilities, net, pendingReimbursement, stockTotal }
  const yimuRaw = asRecord(pick(root, 'yimu', 'yimuLocal', 'yimu_local', 'local'));
  const yimuSummary = asRecord(pick(yimuRaw, 'summary'));
  const yimuNet = num(pick(yimuSummary, 'net', 'netWorth', 'net_worth'), localNet);
  const yimuStock = num(pick(yimuSummary, 'stockTotal', 'stock_total', 'fundTotal'), 0);

  // 真实后端键名为 finance；同时兼容 familyLedger / family_ledger 别名
  const familyRaw = asRecord(pick(root, 'familyLedger', 'family_ledger', 'finance', 'family'));
  const period = asRecord(pick(familyRaw, 'period'));
  const familyNoFund = num(pick(familyRaw, 'netNoFund', 'net_no_fund'), 0);
  const familyFund = num(pick(familyRaw, 'fundTotal', 'fund_total'), 0);

  // licai = { fundTotal, cashTotal, grandTotal, officialSummaries, ... }
  const licaiRaw = asRecord(pick(root, 'licai', 'portfolio'));
  const licaiFund = num(pick(licaiRaw, 'fundTotal', 'fund_value', 'fundValue'), 0);
  const licaiCash = num(pick(licaiRaw, 'cashTotal', 'cash', 'cashBalance'), 0);
  const licaiTotal = num(pick(licaiRaw, 'grandTotal', 'total', 'marketValue'), round2(licaiFund + licaiCash));
  const officialSummaries = arr(pick(licaiRaw, 'officialSummaries', 'official_summaries'));
  const officialIncome = officialSummaries.length
    ? round2(
        officialSummaries.reduce<number>(
          (sum, x) => sum + num(pick(asRecord(x), 'official_total_income', 'officialTotalIncome'), 0),
          0
        )
      )
    : num(pick(licaiRaw, 'officialIncome', 'pnlTotal'), 0);

  // reconciliation = { accountComparisons, fundPoolComparisons, netNoFundDelta, fundDelta, totalNetDelta, isConserved, sources }
  const rec = asRecord(pick(root, 'reconciliation'));
  const accountComparisons: ReconAccount[] = arr(
    pick(rec, 'accountComparisons', 'account_comparisons')
  ).map((rawRow) => {
    const a = asRecord(rawRow);
    return {
      name: str(pick(a, 'name', 'accountName'), '未命名账户'),
      category: str(pick(a, 'category'), ''),
      yimuBalance: nullableNum(pick(a, 'yimuBalance', 'yimu_balance')),
      familyLedgerBalance: nullableNum(pick(a, 'familyLedgerBalance', 'family_ledger_balance')),
      delta: nullableNum(pick(a, 'delta')),
      status: str(pick(a, 'status'), 'unavailable'),
    };
  });
  const fundPoolComparisons: ReconPool[] = arr(
    pick(rec, 'fundPoolComparisons', 'fund_pool_comparisons')
  ).map((rawRow) => {
    const p = asRecord(rawRow);
    return {
      platform: str(pick(p, 'platform', 'name', 'pool'), '其他'),
      licaiFund: num(pick(p, 'licaiFund', 'licai_fund'), 0),
      licaiCash: num(pick(p, 'licaiCash', 'licai_cash'), 0),
      familyFund: num(pick(p, 'familyFund', 'family_fund'), 0),
      familyCash: num(pick(p, 'familyCash', 'family_cash'), 0),
      yimuStock: num(pick(p, 'yimuStock', 'yimu_stock'), 0),
      deltaLicaiVsFamilyFund: num(pick(p, 'deltaLicaiVsFamilyFund', 'delta_licai_vs_family_fund'), 0),
      status: str(pick(p, 'status'), 'unavailable'),
    };
  });
  const recSources = asRecord(pick(rec, 'sources'));
  const bothAvailable = notFalse(pick(recSources, 'licaiAvailable')) && notFalse(pick(recSources, 'financeAvailable'));
  const totalNetDelta = num(
    pick(rec, 'totalNetDelta', 'total_net_delta'),
    round2(yimuNet + yimuStock - num(pick(familyRaw, 'totalNetWithFund'), round2(familyNoFund + familyFund)))
  );

  return {
    generatedAt: str(pick(root, 'generatedAt', 'generated_at', 'checkedAt')),
    yimu: {
      available: notFalse(pick(yimuRaw, 'available')),
      net: yimuNet,
      stock: yimuStock,
      total: round2(yimuNet + yimuStock),
    },
    familyLedger: {
      available: notFalse(pick(familyRaw, 'available')) && Object.keys(familyRaw).length > 0,
      periodStart: str(pick(period, 'period_start', 'periodStart')),
      periodEnd: str(pick(period, 'period_end', 'periodEnd')),
      status: str(pick(period, 'status')),
      netNoFund: familyNoFund,
      fund: familyFund,
      total: num(pick(familyRaw, 'totalNetWithFund', 'total_net_with_fund'), round2(familyNoFund + familyFund)),
    },
    licai: {
      available: notFalse(pick(licaiRaw, 'available')) && Object.keys(licaiRaw).length > 0,
      fund: licaiFund,
      cash: licaiCash,
      total: licaiTotal,
      officialIncome,
    },
    reconciliation: {
      accountComparisons,
      fundPoolComparisons,
      netNoFundDelta: num(pick(rec, 'netNoFundDelta', 'net_no_fund_delta'), round2(yimuNet - familyNoFund)),
      fundDelta: num(pick(rec, 'fundDelta', 'fund_delta'), round2(yimuStock - familyFund)),
      totalNetDelta,
      isConserved:
        pick(rec, 'isConserved', 'is_conserved') === undefined
          ? bothAvailable && Math.abs(totalNetDelta) <= 1
          : boolVal(pick(rec, 'isConserved', 'is_conserved')),
      sources: {
        yimuAvailable: notFalse(pick(recSources, 'yimuAvailable')),
        licaiAvailable: notFalse(pick(recSources, 'licaiAvailable')),
        financeAvailable: notFalse(pick(recSources, 'financeAvailable')),
      },
    },
  };
}

function normalizeDateInfo(raw: unknown): TimelineDateInfo {
  if (typeof raw === 'string') return { date: raw, hasLocation: false, hasScreenTime: false, billCount: 0 };
  const d = asRecord(raw);
  return {
    date: str(pick(d, 'date', 'day', 'dateStr', 'date_str')),
    hasLocation: boolVal(pick(d, 'hasLocation', 'has_location', 'hasTrace', 'hasPlace')),
    hasScreenTime: boolVal(pick(d, 'hasScreenTime', 'has_screen_time', 'hasScreen')),
    billCount: num(pick(d, 'billCount', 'bill_count'), 0),
  };
}

/** /api/ecosystem/timeline 返回 { sources, daySummary, visits, bills, screenSummary, ... } */
function normalizeTimeline(raw: unknown): TimelineData {
  const root = asRecord(raw);
  const entries: TimelineEntry[] = [];
  const hhmm = (t: number) => (t > 0 ? dayjs(t).format('HH:mm') : '—');

  // visits = [{ arrival, departure, placeName, wifiSsid, arrivalMs, departureMs }]
  for (const rawVisit of arr(pick(root, 'visits'))) {
    const v = asRecord(rawVisit);
    const arrivalText = str(pick(v, 'arrival', 'start', 'start_time'));
    const departureText = str(pick(v, 'departure', 'end', 'end_time'));
    const start = num(pick(v, 'arrivalMs', 'startMs', 'startTime'), 0) || (arrivalText ? dayjs(arrivalText).valueOf() : 0);
    const end = num(pick(v, 'departureMs', 'endMs', 'endTime'), 0) || (departureText ? dayjs(departureText).valueOf() : start);
    entries.push({
      kind: 'place',
      time: start,
      place: {
        id: arrivalText || str(pick(v, 'id'), `${start}`),
        name: str(pick(v, 'placeName', 'place_name', 'name', 'place'), '未知地点'),
        start,
        end,
        wifi: str(pick(v, 'wifiSsid', 'wifi_ssid', 'wifi', 'ssid')),
      },
    });
  }

  // bills = enrichBills(...) + { matchedPlace: object, nearbyApps: [{app,title}], autoDebitAlert }
  for (const rawBill of arr(pick(root, 'bills'))) {
    const b = asRecord(rawBill);
    const billId = num(pick(b, 'id', 'billId', 'bill_id'), 0);
    if (!billId) continue;
    const placeRaw = pick(b, 'matchedPlace', 'matched_place');
    const matchedPlace =
      placeRaw && typeof placeRaw === 'object'
        ? str(pick(asRecord(placeRaw), 'placeName', 'place_name', 'name'), '')
        : str(placeRaw, '');
    const nearbyApps = arr(pick(b, 'nearbyApps', 'nearby_apps'))
      .map((a) => {
        if (typeof a === 'string') return a;
        const app = asRecord(a);
        return str(pick(app, 'title', 'app', 'appName', 'name'), ''); // title || app
      })
      .filter(Boolean);
    const alert = asRecord(pick(b, 'autoDebitAlert', 'auto_debit_alert'));
    const time = num(pick(b, 'time'), 0);
    entries.push({
      kind: 'bill',
      time,
      bill: {
        id: billId,
        time,
        remark: str(pick(b, 'remark', 'billRemark', 'bill_remark'), '（无备注）'),
        parentCategoryId: num(pick(b, 'parent_category_id', 'parentCategoryId'), 0),
        amount: Math.abs(num(pick(b, 'net_amount', 'netAmount', 'gross_amount', 'amount', 'cost'), 0)),
        matchedPlace,
        nearbyApps,
        suspected: boolVal(pick(alert, 'suspected')),
        alertReason: str(pick(alert, 'reason'), '扣款时间或免密授权异常'),
      },
    });
  }

  const daySummary = asRecord(pick(root, 'daySummary', 'day_summary', 'kpi', 'summary'));
  const billEntries = entries.filter((e) => e.kind === 'bill');
  const placeEntries = entries.filter((e) => e.kind === 'place');
  const billCount = num(pick(daySummary, 'billCount', 'bill_count'), billEntries.length);
  const expense = num(
    pick(daySummary, 'expense'),
    round2(billEntries.reduce((s, e) => s + (e.bill?.amount ?? 0), 0))
  );
  const income = num(pick(daySummary, 'income'), 0);
  const transferCount = num(pick(daySummary, 'transferCount', 'transfer_count'), arr(pick(root, 'transfers')).length);
  const visitCount = num(pick(daySummary, 'visitCount', 'visit_count'), placeEntries.length);
  const suspectedAutoDebitCount = num(
    pick(daySummary, 'suspectedAutoDebitCount', 'suspected_auto_debit_count'),
    billEntries.filter((e) => e.bill?.suspected).length
  );

  const sourcesRaw = asRecord(pick(root, 'sources'));
  const sources = {
    bills: Array.isArray(pick(root, 'bills')),
    trace: boolVal(pick(sourcesRaw, 'healthAvailable', 'health_available', 'trace')),
    screen: boolVal(pick(sourcesRaw, 'screenTimeAvailable', 'screen_time_available', 'screen')),
    mac: boolVal(pick(sourcesRaw, 'macSummaryAvailable', 'mac_summary_available', 'mac')),
  };

  // screenSummary.android.apps / screenSummary.mac.apps
  const screenSummary = asRecord(pick(root, 'screenSummary', 'screen_summary'));
  const android = asRecord(pick(screenSummary, 'android'));
  const mac = asRecord(pick(screenSummary, 'mac'));
  const appEntry = (rawApp: unknown, source: string) => {
    const a = asRecord(rawApp);
    const seconds = num(pick(a, 'durationSeconds', 'duration_seconds', 'duration'), 0);
    return {
      name: str(pick(a, 'title', 'app', 'name', 'label', 'package', 'bundleId'), '未知应用'),
      minutes: round2(num(pick(a, 'minutes', 'durationMin', 'usage'), seconds / 60)),
      source,
    };
  };
  const topApps = [
    ...arr(pick(android, 'apps')).map((a) => appEntry(a, 'Android')),
    ...arr(pick(mac, 'apps')).map((a) => appEntry(a, 'Mac')),
  ].sort((a, b) => b.minutes - a.minutes);

  const traceSummary = placeEntries.map((e) => {
    const p = e.place!;
    return `${p.name} ${hhmm(p.start)}–${hhmm(p.end)}${p.wifi ? ` · ${p.wifi}` : ''}`;
  });

  return {
    entries,
    billCount,
    expense,
    income,
    transferCount,
    visitCount,
    suspectedAutoDebitCount,
    sources,
    traceSummary,
    topApps,
  };
}

const fmtTime = (t: number) => (t > 0 ? dayjs(t).format('HH:mm') : '—');

export const ConservationView: React.FC = () => {
  const { data, summary, refreshAll, showToast } = useLedger();
  const parentCategoryMap = useMemo(
    () => new Map(data.parentCategories.map((p) => [p.categoryId, p])),
    [data.parentCategories]
  );
  const childCategoryMap = useMemo(
    () => new Map(data.childCategories.map((c) => [c.categoryId, c])),
    [data.childCategories]
  );

  const [tab, setTab] = useState<'conservation' | 'timeline'>('conservation');

  const [cons, setCons] = useState<ConservationData | null>(null);
  const [consLoading, setConsLoading] = useState(false);
  const [consError, setConsError] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [syncingLocations, setSyncingLocations] = useState(false);

  const [dates, setDates] = useState<TimelineDateInfo[]>([]);
  const [date, setDate] = useState(() => dayjs().format('YYYY-MM-DD'));
  const [timeline, setTimeline] = useState<TimelineData | null>(null);
  const [tlLoading, setTlLoading] = useState(false);
  const [tlError, setTlError] = useState('');
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [selectedBillId, setSelectedBillId] = useState<number | null>(null);

  const loadConservation = useCallback(async () => {
    setConsLoading(true);
    setConsError('');
    try {
      const res = await fetch('/api/ecosystem/conservation', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(await readError(res, `HTTP ${res.status}`));
      setCons(normalizeConservation(await res.json(), summary.net));
    } catch (e) {
      setConsError(e instanceof Error ? e.message : '守恒服务不可用（离线）');
      setCons(null);
    } finally {
      setConsLoading(false);
    }
  }, [summary.net]);

  const loadDates = useCallback(async () => {
    try {
      const res = await fetch('/api/ecosystem/timeline-dates', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const json = (await res.json()) as unknown;
      const rawList = Array.isArray(json) ? json : arr(pick(asRecord(json), 'items', 'dates', 'data'));
      const list = rawList.map(normalizeDateInfo).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date));
      setDates(list);
      if (list.length > 0 && !list.some((d) => d.date === date)) setDate(list[0].date);
    } catch {
      // 日期胶囊为增强功能，失败时保留手动输入
    }
  }, [date]);

  const loadTimeline = useCallback(async () => {
    setTlLoading(true);
    setTlError('');
    try {
      const res = await fetch(`/api/ecosystem/timeline?date=${encodeURIComponent(date)}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(await readError(res, `HTTP ${res.status}`));
      setTimeline(normalizeTimeline(await res.json()));
    } catch (e) {
      setTlError(e instanceof Error ? e.message : '时间轴服务不可用（离线）');
      setTimeline(null);
    } finally {
      setTlLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void loadConservation();
    void loadDates();
    // 挂载时拉取一次；loadDates 依赖 date，避免日期变化重复触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (tab === 'timeline') void loadTimeline();
  }, [tab, loadTimeline]);

  const handleBackfill = async () => {
    setBackfilling(true);
    try {
      const res = await fetch('/api/order-items/backfill-from-sku', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) throw new Error(await readError(res, `HTTP ${res.status}`));
      const rec = asRecord(await res.json());
      const count = num(
        pick(rec, 'insertedItems', 'inserted_items', 'processedBills', 'processed_bills', 'count'),
        0
      );
      showToast(`已回填 ${count} 条历史订单 SKU`, 'success');
      await refreshAll();
      await loadConservation();
    } catch (e) {
      showToast(`回填失败：${e instanceof Error ? e.message : '未知错误'}`, 'error');
    } finally {
      setBackfilling(false);
    }
  };

  /** 从 bot-8 健康足迹补全账单地址；只写地址，不动余额与账单分类 */
  const handleSyncLocations = async () => {
    setSyncingLocations(true);
    try {
      const res = await fetch('/api/ecosystem/backfill-locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) throw new Error(await readError(res, `HTTP ${res.status}`));
      const rec = asRecord(await res.json());
      if (rec.available === false || rec.available === 0 || rec.available === 'false') {
        showToast(`同步足迹地址不可用：${str(rec.reason, '未知原因')}`, 'error');
        return;
      }
      const updatedBills = num(pick(rec, 'updatedBills', 'updated_bills'), 0);
      const skippedExisting = num(pick(rec, 'skippedExisting', 'skipped_existing'), 0);
      await refreshAll();
      await loadDates();
      await loadTimeline();
      showToast(
        `已从 bot-8 足迹补全 ${updatedBills} 笔账单地址（已有 ${skippedExisting} 笔保留）`,
        'success'
      );
    } catch (e) {
      showToast(`同步足迹地址失败：${e instanceof Error ? e.message : '未知错误'}`, 'error');
    } finally {
      setSyncingLocations(false);
    }
  };

  const catName = (parentId: number, childId: number) => {
    const p = parentCategoryMap.get(parentId)?.categoryName;
    const c = childCategoryMap.get(childId)?.categoryName;
    if (p && c) return `${p} / ${c}`;
    return p || c || '未分类';
  };

  const diffCls = (d: number) => (Math.abs(d) >= 0.005 ? 'text-[var(--color-expense)] font-semibold' : 'text-[var(--bk-text-3)]');
  const cardCls = 'rounded-[10px] border border-[var(--bk-line)] bg-[var(--bk-surface)] p-3.5';
  const shownAccounts = cons
    ? cons.reconciliation.accountComparisons.filter(
        (a) => !onlyDiff || a.status === 'diff' || a.status === 'only_yimu' || a.status === 'only_family'
      )
    : [];
  const sortedEntries = timeline
    ? timeline.entries.slice().sort((a, b) => (order === 'asc' ? a.time - b.time : b.time - a.time))
    : [];

  return (
    <div className="relative h-full flex flex-col overflow-hidden bg-[var(--bk-bg)]">
      {/* 顶部双 Tab */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-3 border-b border-[var(--bk-line)] bg-[var(--bk-surface)]">
        <div className="flex gap-1 rounded-[9px] bg-[var(--bk-fill-1)] p-1">
          <button
            type="button"
            onClick={() => setTab('conservation')}
            className={`px-3.5 py-1.5 rounded-[7px] text-xs font-medium transition-colors ${
              tab === 'conservation'
                ? 'bg-[var(--bk-surface)] text-[var(--bk-primary)] shadow-sm'
                : 'text-[var(--bk-text-3)] hover:text-[var(--bk-text-1)]'
            }`}
          >
            三系统资金守恒
          </button>
          <button
            type="button"
            onClick={() => setTab('timeline')}
            className={`px-3.5 py-1.5 rounded-[7px] text-xs font-medium transition-colors ${
              tab === 'timeline'
                ? 'bg-[var(--bk-surface)] text-[var(--bk-primary)] shadow-sm'
                : 'text-[var(--bk-text-3)] hover:text-[var(--bk-text-1)]'
            }`}
          >
            消费 × 足迹 × 屏幕时间轴
          </button>
        </div>
        <div className="hidden md:flex items-center gap-1.5 text-[11px] text-[var(--bk-text-3)]">
          <ShieldAlert className="w-3.5 h-3.5" /> 只读对账 · 不发起任何交易
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-5">
        {/* ---------------- Tab 1：三系统资金守恒 ---------------- */}
        {tab === 'conservation' && (
          <div className="max-w-[1100px] mx-auto space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="text-xs text-[var(--bk-text-3)]">
                {cons?.generatedAt
                  ? `最近对账：${dayjs(cons.generatedAt).format('YYYY-MM-DD HH:mm:ss')}`
                  : 'yimu-local × 家庭账房 × licai 只读资金快照'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={backfilling}
                  onClick={() => void handleBackfill()}
                  className="h-8 px-3 rounded-[8px] text-xs font-medium bg-[#FFF3E8] text-[#E07A00] hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Database className="w-3.5 h-3.5" /> {backfilling ? '回填中…' : '回填历史订单 SKU 表'}
                </button>
                <button
                  type="button"
                  disabled={syncingLocations}
                  onClick={() => void handleSyncLocations()}
                  className="h-8 px-3 rounded-[8px] text-xs font-medium bg-[#E6F7F2] text-[#2E7D63] hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5" /> {syncingLocations ? '同步中…' : '同步足迹地址'}
                </button>
                <button
                  type="button"
                  disabled={consLoading}
                  onClick={() => void loadConservation()}
                  className="h-8 px-3 rounded-[8px] text-xs font-medium border border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)] hover:text-[var(--bk-primary)] disabled:opacity-50 flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${consLoading ? 'animate-spin' : ''}`} /> 刷新对账
                </button>
              </div>
            </div>

            {consError && (
              <div className="flex items-start gap-2 rounded-[9px] border border-[#F0A020]/40 bg-[#FFF7E8] px-3 py-2.5 text-xs text-[#7A5200]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">守恒数据不可用（离线）</div>
                  <div className="mt-0.5 break-all">{consError}</div>
                </div>
              </div>
            )}

            {/* 3 张 KPI 卡片 */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className={cardCls}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--bk-text-1)]">yimu-local 本地总账</span>
                  <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[#E6F7F2] text-[#48AB93]">
                    在线
                  </span>
                </div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--bk-text-1)]">
                  ¥{formatMoney(cons?.yimu.total ?? summary.net)}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[var(--bk-text-3)]">
                  <span>常规净资产 ¥{formatMoney(cons?.yimu.net ?? summary.net)}</span>
                  <span>理财持仓 ¥{formatMoney(cons?.yimu.stock ?? 0)}</span>
                  <span>含理财总净资产 ¥{formatMoney(cons?.yimu.total ?? summary.net)}</span>
                </div>
              </div>

              <div className={cardCls}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--bk-text-1)]">家庭账房 MySQL 快照</span>
                  {cons?.familyLedger.available ? (
                    <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[#E6F7F2] text-[#48AB93]">
                      已同步
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[var(--bk-fill-2)] text-[var(--bk-text-3)]">
                      离线
                    </span>
                  )}
                </div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--bk-text-1)]">
                  {cons?.familyLedger.available ? `¥${formatMoney(cons.familyLedger.total)}` : '—'}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[var(--bk-text-3)]">
                  <span>
                    账期{' '}
                    {cons?.familyLedger.periodStart || cons?.familyLedger.periodEnd
                      ? `${cons.familyLedger.periodStart || '—'} ~ ${cons.familyLedger.periodEnd || '—'}${
                          cons.familyLedger.status ? ` (${cons.familyLedger.status})` : ''
                        }`
                      : '—'}
                  </span>
                  <span>常规净资产 ¥{formatMoney(cons?.familyLedger.netNoFund ?? 0)}</span>
                  <span>基金持仓 ¥{formatMoney(cons?.familyLedger.fund ?? 0)}</span>
                  <span>总净资产 ¥{formatMoney(cons?.familyLedger.total ?? 0)}</span>
                </div>
              </div>

              <div className={cardCls}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--bk-text-1)]">licai 实盘持仓</span>
                  {cons?.licai.available ? (
                    <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[#E6F7F2] text-[#48AB93]">
                      已同步
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[var(--bk-fill-2)] text-[var(--bk-text-3)]">
                      离线
                    </span>
                  )}
                </div>
                {cons?.licai.available ? (
                  <>
                    <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--bk-text-1)]">
                      ¥{formatMoney(cons.licai.total)}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[var(--bk-text-3)]">
                      <span>基金估值 ¥{formatMoney(cons.licai.fund)}</span>
                      <span>活期现金 ¥{formatMoney(cons.licai.cash)}</span>
                      <span>合计市值 ¥{formatMoney(cons.licai.total)}</span>
                      <span>官方累计收益参考 ¥{formatMoney(cons.licai.officialIncome)}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--bk-text-4)]">—</div>
                    <div className="mt-1 text-[11px] text-[var(--bk-text-3)]">持仓服务暂不可用</div>
                  </>
                )}
              </div>
            </div>

            {/* 守恒核对结论横幅 */}
            {cons && (
              <div
                className={`flex items-center gap-2 rounded-[10px] px-4 py-3 text-sm font-medium ${
                  cons.reconciliation.isConserved
                    ? 'bg-[#E6F7F2] border border-[#48AB93]/30 text-[#2E7D63]'
                    : 'bg-[#FFF7E8] border border-[#F0A020]/40 text-[#7A5200]'
                }`}
              >
                {cons.reconciliation.isConserved ? (
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                )}
                {cons.reconciliation.isConserved ? (
                  <span>三系统资金守恒已对齐</span>
                ) : (
                  <span className="flex flex-wrap gap-x-4 gap-y-1">
                    <span>三系统资金存在差额：</span>
                    <span className="tabular-nums">常规净资产差额 ¥{formatMoney(cons.reconciliation.netNoFundDelta)}</span>
                    <span className="tabular-nums">理财持仓差额 ¥{formatMoney(cons.reconciliation.fundDelta)}</span>
                    <span className="tabular-nums">总净资产差额 ¥{formatMoney(cons.reconciliation.totalNetDelta)}</span>
                  </span>
                )}
              </div>
            )}

            {/* 表 1：账户逐项对账 */}
            <div className="rounded-[10px] border border-[var(--bk-line)] bg-[var(--bk-surface)] overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--bk-line-2)]">
                <div className="text-xs font-semibold text-[var(--bk-text-1)]">表 1 · 账户逐项对账</div>
                <div className="flex gap-1 rounded-[7px] bg-[var(--bk-fill-1)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setOnlyDiff(false)}
                    className={`px-2.5 py-1 rounded-[6px] text-[11px] ${
                      !onlyDiff ? 'bg-[var(--bk-surface)] text-[var(--bk-primary)] shadow-sm' : 'text-[var(--bk-text-3)]'
                    }`}
                  >
                    全部
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyDiff(true)}
                    className={`px-2.5 py-1 rounded-[6px] text-[11px] ${
                      onlyDiff ? 'bg-[var(--bk-surface)] text-[var(--bk-primary)] shadow-sm' : 'text-[var(--bk-text-3)]'
                    }`}
                  >
                    仅看差异
                  </button>
                </div>
              </div>
              {shownAccounts.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--bk-text-3)]">
                  {onlyDiff ? '所有账户余额一致，无差异项' : consLoading ? '正在对账…' : '暂无账户对账数据'}
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-[var(--bk-fill-1)] text-[var(--bk-text-3)]">
                    <tr>
                      <th className="text-left font-medium px-3.5 py-2">账户</th>
                      <th className="text-left font-medium px-3.5 py-2">类别</th>
                      <th className="text-right font-medium px-3.5 py-2">yimu-local</th>
                      <th className="text-right font-medium px-3.5 py-2">家庭账房</th>
                      <th className="text-right font-medium px-3.5 py-2">差额</th>
                      <th className="text-left font-medium px-3.5 py-2">状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownAccounts.map((a, idx) => (
                      <tr key={`${a.name}-${idx}`} className="border-t border-[var(--bk-line-2)]">
                        <td className="px-3.5 py-2 font-medium text-[var(--bk-text-1)]">{a.name}</td>
                        <td className="px-3.5 py-2 text-[var(--bk-text-3)]">{a.category || '—'}</td>
                        <td className="px-3.5 py-2 text-right tabular-nums">
                          {a.yimuBalance === null ? '—' : `¥${formatMoney(a.yimuBalance)}`}
                        </td>
                        <td className="px-3.5 py-2 text-right tabular-nums">
                          {a.familyLedgerBalance === null ? '—' : `¥${formatMoney(a.familyLedgerBalance)}`}
                        </td>
                        <td className={`px-3.5 py-2 text-right tabular-nums ${a.delta !== null ? diffCls(a.delta) : ''}`}>
                          {a.delta === null ? '—' : `${a.delta >= 0 ? '+' : ''}${formatMoney(a.delta)}`}
                        </td>
                        <td className="px-3.5 py-2 text-[var(--bk-text-3)]">
                          {STATUS_LABEL[a.status] || a.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* 表 2：理财资金池对账 */}
            <div className="rounded-[10px] border border-[var(--bk-line)] bg-[var(--bk-surface)] overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[var(--bk-line-2)] text-xs font-semibold text-[var(--bk-text-1)]">
                表 2 · 理财资金池对账
              </div>
              {!cons || cons.reconciliation.fundPoolComparisons.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--bk-text-3)]">暂无资金池对账数据</div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-[var(--bk-fill-1)] text-[var(--bk-text-3)]">
                    <tr>
                      <th className="text-left font-medium px-3.5 py-2">资金池</th>
                      <th className="text-right font-medium px-3.5 py-2">licai 基金</th>
                      <th className="text-right font-medium px-3.5 py-2">licai 现金</th>
                      <th className="text-right font-medium px-3.5 py-2">家庭基金</th>
                      <th className="text-right font-medium px-3.5 py-2">yimu 理财</th>
                      <th className="text-right font-medium px-3.5 py-2">差额(licai-家庭)</th>
                      <th className="text-left font-medium px-3.5 py-2">状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cons.reconciliation.fundPoolComparisons.map((p, idx) => (
                      <tr key={`${p.platform}-${idx}`} className="border-t border-[var(--bk-line-2)]">
                        <td className="px-3.5 py-2 font-medium text-[var(--bk-text-1)]">{p.platform}</td>
                        <td className="px-3.5 py-2 text-right tabular-nums">¥{formatMoney(p.licaiFund)}</td>
                        <td className="px-3.5 py-2 text-right tabular-nums">¥{formatMoney(p.licaiCash)}</td>
                        <td className="px-3.5 py-2 text-right tabular-nums">¥{formatMoney(p.familyFund)}</td>
                        <td className="px-3.5 py-2 text-right tabular-nums">¥{formatMoney(p.yimuStock)}</td>
                        <td className={`px-3.5 py-2 text-right tabular-nums ${diffCls(p.deltaLicaiVsFamilyFund)}`}>
                          {p.deltaLicaiVsFamilyFund >= 0 ? '+' : ''}
                          {formatMoney(p.deltaLicaiVsFamilyFund)}
                        </td>
                        <td className="px-3.5 py-2 text-[var(--bk-text-3)]">
                          {STATUS_LABEL[p.status] || p.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* ---------------- Tab 2：联合时间轴 ---------------- */}
        {tab === 'timeline' && (
          <div className="max-w-[1200px] mx-auto space-y-4">
            <div className="flex items-center flex-wrap gap-2">
              <span className="text-[11px] text-[var(--bk-text-3)] shrink-0">快捷日期</span>
              {dates.slice(0, 12).map((d) => (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => setDate(d.date)}
                  className={`h-7 px-2.5 rounded-full text-[11px] font-medium border transition-colors ${
                    d.date === date
                      ? 'bg-[var(--bk-primary)] text-white border-[var(--bk-primary)]'
                      : 'bg-[var(--bk-surface)] text-[var(--bk-text-2)] border-[var(--bk-line)] hover:border-[var(--bk-primary)]/50'
                  }`}
                  title={`${d.hasLocation ? '有停留轨迹 ' : ''}${d.hasScreenTime ? '有屏幕数据 ' : ''}${d.billCount > 0 ? `${d.billCount} 笔账单` : ''}`}
                >
                  {d.date.slice(5)}
                  {d.hasLocation && <span className="ml-1 opacity-80">轨</span>}
                  {d.hasScreenTime && <span className="ml-1 opacity-80">屏</span>}
                </button>
              ))}
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-7 px-2 rounded-[7px] text-[11px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] text-[var(--bk-text-1)]"
              />
              <button
                type="button"
                onClick={() => setOrder((o) => (o === 'asc' ? 'desc' : 'asc'))}
                className="h-7 px-2.5 rounded-[7px] text-[11px] border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)] flex items-center gap-1"
              >
                <ArrowDownUp className="w-3 h-3" /> {order === 'asc' ? '正序' : '倒序'}
              </button>
              <button
                type="button"
                disabled={syncingLocations}
                onClick={() => void handleSyncLocations()}
                className="h-7 px-2.5 rounded-[7px] text-[11px] font-medium bg-[#E6F7F2] text-[#2E7D63] hover:opacity-90 disabled:opacity-50 flex items-center gap-1"
              >
                <MapPin className="w-3 h-3" /> {syncingLocations ? '同步中…' : '同步足迹地址'}
              </button>
            </div>

            {tlError && (
              <div className="flex items-start gap-2 rounded-[9px] border border-[#F0A020]/40 bg-[#FFF7E8] px-3 py-2.5 text-xs text-[#7A5200]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="break-all">时间轴数据不可用（离线）：{tlError}</div>
              </div>
            )}

            {/* 顶部 KPI 条 */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              {[
                { label: '当日账单数', value: `${timeline?.billCount ?? 0} 笔`, Icon: Clock3 },
                { label: '当日支出', value: `¥${formatMoney(timeline?.expense ?? 0)}`, Icon: Database },
                { label: '停留地点数', value: `${timeline?.visitCount ?? 0} 处`, Icon: MapPin },
                { label: '疑似滞后/免密扣款', value: `${timeline?.suspectedAutoDebitCount ?? 0} 笔`, Icon: ShieldAlert },
              ].map(({ label, value, Icon }) => (
                <div key={label} className="rounded-[9px] border border-[var(--bk-line)] bg-[var(--bk-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--bk-text-3)]">
                    <Icon className="w-3.5 h-3.5" /> {label}
                  </div>
                  <div className="mt-1 text-lg font-bold tabular-nums text-[var(--bk-text-1)]">{value}</div>
                </div>
              ))}
            </div>
            <div className="text-[11px] text-[var(--bk-text-3)]">
              当日收入 ¥{formatMoney(timeline?.income ?? 0)} · 转账 {timeline?.transferCount ?? 0} 笔
            </div>

            <div className="flex items-center flex-wrap gap-1.5 text-[11px]">
              <span className="text-[var(--bk-text-3)] mr-1">数据源状态</span>
              {[
                { label: '账单', ok: timeline?.sources.bills ?? false },
                { label: '健康足迹', ok: timeline?.sources.trace ?? false },
                { label: '屏幕时间', ok: timeline?.sources.screen ?? false },
                { label: 'Mac 汇总', ok: timeline?.sources.mac ?? false },
              ].map((s) => (
                <span
                  key={s.label}
                  className={`px-2 py-0.5 rounded-full font-medium ${
                    s.ok ? 'bg-[#E6F7F2] text-[#2E7D63]' : 'bg-[var(--bk-fill-2)] text-[var(--bk-text-3)]'
                  }`}
                >
                  {s.ok ? '●' : '○'} {s.label}
                </span>
              ))}
            </div>

            {/* 主列 + 右侧辅助栏 */}
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
              <div className="space-y-2.5">
                {tlLoading ? (
                  <div className="rounded-[9px] bg-[var(--bk-fill-1)] py-16 text-center text-xs text-[var(--bk-text-3)]">
                    正在加载 {date} 的联合时间轴…
                  </div>
                ) : sortedEntries.length === 0 ? (
                  <div className="rounded-[9px] bg-[var(--bk-fill-1)] py-16 text-center text-xs text-[var(--bk-text-3)]">
                    {date} 暂无停留轨迹或消费记录
                  </div>
                ) : (
                  sortedEntries.map((entry, idx) =>
                    entry.kind === 'place' && entry.place ? (
                      <div key={`place-${entry.place.id}-${idx}`} className="relative pl-7">
                        <div className="absolute left-[7px] top-3 bottom-[-10px] w-px bg-[var(--bk-line)]" />
                        <div className="absolute left-[3px] top-2.5 w-2.5 h-2.5 rounded-full bg-[#3498DB] ring-4 ring-[#EBF4FF]" />
                        <div className="rounded-[10px] border border-[#3498DB]/30 bg-[#EBF4FF]/50 p-3">
                          <div className="flex items-center flex-wrap gap-2">
                            <MapPin className="w-4 h-4 text-[#3498DB]" />
                            <span className="text-sm font-semibold text-[var(--bk-text-1)]">{entry.place.name}</span>
                            <span className="text-[11px] text-[var(--bk-text-3)] tabular-nums">
                              {fmtTime(entry.place.start)} – {fmtTime(entry.place.end)}
                            </span>
                          </div>
                          {entry.place.wifi && (
                            <div className="mt-1.5 flex items-center gap-1 text-[11px] text-[var(--bk-text-3)]">
                              <Wifi className="w-3 h-3" /> Wi-Fi：{entry.place.wifi}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : entry.bill ? (
                      <div key={`bill-${entry.bill.id}-${idx}`} className="relative pl-7">
                        <div className="absolute left-[5px] top-3 w-2.5 h-2.5 rounded-full bg-[var(--color-expense)] ring-4 ring-[var(--bk-bg)]" />
                        <button
                          type="button"
                          onClick={() => setSelectedBillId(entry.bill!.id)}
                          className="w-full text-left rounded-[10px] border border-[var(--bk-line)] bg-[var(--bk-surface)] p-3 hover:border-[var(--bk-primary)] transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            <CategoryBadge parentCategoryId={entry.bill.parentCategoryId} size="sm" />
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium text-[var(--bk-text-1)] truncate">
                                {entry.bill.remark}
                              </div>
                              <div className="text-[11px] text-[var(--bk-text-3)]">
                                {fmtTime(entry.bill.time)} · {catName(entry.bill.parentCategoryId, 0)} · #{entry.bill.id}
                              </div>
                            </div>
                            <div className="text-sm font-bold tabular-nums text-[var(--color-expense)] shrink-0">
                              -¥{formatMoney(entry.bill.amount)}
                            </div>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--bk-text-3)]">
                            {entry.bill.matchedPlace && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3" /> 匹配地点：{entry.bill.matchedPlace}
                              </span>
                            )}
                            {entry.bill.nearbyApps.length > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <Smartphone className="w-3 h-3" /> 伴随活跃 App：{entry.bill.nearbyApps.join('、')}
                              </span>
                            )}
                          </div>
                          {entry.bill.suspected && (
                            <div className="mt-2 flex items-start gap-1.5 rounded-[7px] border border-[#F0A020]/40 bg-[#FFF7E8] px-2.5 py-1.5 text-[11px] text-[#7A5200]">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>
                                <strong>疑似滞后/免密扣款</strong> · {entry.bill.alertReason}
                              </span>
                            </div>
                          )}
                        </button>
                      </div>
                    ) : null
                  )
                )}
              </div>

              {/* 右侧辅助栏 */}
              <aside className="space-y-3">
                <div className="rounded-[10px] border border-[var(--bk-line)] bg-[var(--bk-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bk-text-1)]">
                    <MapPin className="w-3.5 h-3.5 text-[#3498DB]" /> 当日停留轨迹摘要
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {timeline?.traceSummary.length ? (
                      timeline.traceSummary.map((s, i) => (
                        <div key={i} className="text-[11px] text-[var(--bk-text-2)] flex items-start gap-1.5">
                          <span className="mt-[5px] w-1 h-1 rounded-full bg-[#3498DB] shrink-0" /> {s}
                        </div>
                      ))
                    ) : (
                      <div className="text-[11px] text-[var(--bk-text-4)]">当日无停留轨迹数据</div>
                    )}
                  </div>
                </div>

                <div className="rounded-[10px] border border-[var(--bk-line)] bg-[var(--bk-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bk-text-1)]">
                    <Laptop className="w-3.5 h-3.5 text-[#833DFF]" /> 当日屏幕使用 Top Apps
                  </div>
                  <div className="mt-2 text-[10px] text-[var(--bk-text-4)]">来源：mac_fused / Android</div>
                  <div className="mt-2 space-y-2">
                    {timeline?.topApps.length ? (
                      timeline.topApps.slice(0, 8).map((a, i) => (
                        <div key={`${a.name}-${i}`}>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1 text-[var(--bk-text-2)] truncate">
                              <SmartphoneCharging className="w-3 h-3 text-[#833DFF]" /> {a.name}
                              {a.source && <span className="text-[var(--bk-text-4)]">· {a.source}</span>}
                            </span>
                            <span className="tabular-nums text-[var(--bk-text-3)] shrink-0">{a.minutes} 分钟</span>
                          </div>
                          <div className="mt-1 h-1 rounded-full bg-[var(--bk-fill-2)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#833DFF]"
                              style={{
                                width: `${Math.min(
                                  100,
                                  timeline.topApps[0]?.minutes
                                    ? (a.minutes / timeline.topApps[0].minutes) * 100
                                    : 0
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-[11px] text-[var(--bk-text-4)]">当日无屏幕使用数据</div>
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        )}
      </div>

      {/* 账单详情抽屉 */}
      {selectedBillId !== null && (
        <div
          className="absolute inset-0 z-30 flex justify-end bg-black/30"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedBillId(null);
          }}
        >
          <div className="w-[430px] max-w-[92vw] h-full bg-[var(--bk-surface)] shadow-2xl flex flex-col">
            <div className="shrink-0 h-11 flex items-center justify-between px-3 border-b border-[var(--bk-line)]">
              <span className="text-xs font-semibold text-[var(--bk-text-1)]">账单详情</span>
              <button
                type="button"
                onClick={() => setSelectedBillId(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--bk-fill-1)] text-[var(--bk-text-3)]"
                aria-label="关闭详情"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <BillDetailPanel overrideItem={{ kind: 'bill', id: selectedBillId }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
