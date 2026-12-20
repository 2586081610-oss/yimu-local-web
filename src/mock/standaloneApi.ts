import rawDataset from './anonymizedDataset.json';

/* ------------------------------------------------------------------ *
 * 独立前端演示模式的浏览器内存 Mock API 层。
 * 默认拦截 /api/* 请求，直接基于脱敏后的 1 年抽样数据集运行全部页面与弹窗；
 * 若地址栏带 ?live=1，则跳过拦截并直连真实本地后端服务（127.0.0.1:20020）。
 * ------------------------------------------------------------------ */

type Rec = Record<string, unknown>;

const CHINA_OFFSET_MS = 8 * 60 * 60 * 1000;

function round2(n: unknown): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function chinaMonthNow(): { month: string; day: number } {
  const d = new Date(Date.now() + CHINA_OFFSET_MS);
  return {
    month: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
    day: d.getUTCDate(),
  };
}

function chinaMonthRange(month: string): { startMs: number; endMs: number; daysInMonth: number } {
  const [yStr, mStr] = month.split('-');
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 12;
  const startMs = Date.UTC(y, m - 1, 1) - CHINA_OFFSET_MS;
  const endMs = Date.UTC(y, m, 1) - CHINA_OFFSET_MS - 1;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { startMs, endMs, daysInMonth };
}

function formatDateKey(ms: number): string {
  const d = new Date(ms + CHINA_OFFSET_MS);
  return d.toISOString().slice(0, 10);
}

function jsonResp(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function toBoolInt(v: unknown, fallback = 0): number {
  if (v === undefined || v === null) return fallback;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = String(v).toLowerCase();
  if (s === 'true' || s === '1') return 1;
  if (s === 'false' || s === '0') return 0;
  return Number(v) ? 1 : 0;
}

interface MockState {
  accountBooks: Rec[];
  assets: Rec[];
  assetHistories: Rec[];
  parentCategories: Rec[];
  childCategories: Rec[];
  tags: Rec[];
  bills: Rec[];
  transfers: Rec[];
  lends: Rec[];
  refunds: Rec[];
  reimbursements: Rec[];
  budgets: Rec[];
  cycleTemplates: Rec[];
  autoRules: Rec[];
  importBatches: Rec[];
  preferences: Rec;
  ecosystem: {
    timelineDates: string[];
    timelines: Record<string, Rec>;
  };
  nextId: number;
}

const EXPENSE_PALETTE = [
  '#FFC912', '#FF8E37', '#FF4E4E', '#FF3F8C', '#F7C037', '#F3DF3E', '#F3852F',
  '#F25A28', '#ED2079', '#EC1212', '#E03BE4', '#D70202', '#D63AFF', '#AED302',
  '#A423ED', '#833DFF', '#6B70E5', '#67D302', '#4EEDCF', '#05AA20', '#02D39E',
];

const INCOME_PALETTE = [
  '#0081FF', '#00B0FF', '#00D47F', '#02C29D', '#05AA20', '#0ACAFF', '#183EFF',
  '#241AE4', '#27CCD0', '#32E4E9', '#47EFCF', '#5B38FF', '#67D302', '#78C500',
];

function initState(): MockState {
  const ds = clone(rawDataset) as unknown as {
    accountBooks: Rec[];
    assets: Rec[];
    parentCategories: Rec[];
    childCategories: Rec[];
    tags: Rec[];
    bills: Rec[];
    transfers: Rec[];
    lends: Rec[];
    refunds: Rec[];
    budgets: Rec[];
    cycleTemplates: Rec[];
    autoRules: Rec[];
    ecosystem: { timelineDates: string[]; timelines: Record<string, Rec> };
  };
  return {
    accountBooks: ds.accountBooks,
    assets: ds.assets,
    assetHistories: [],
    parentCategories: ds.parentCategories,
    childCategories: ds.childCategories,
    tags: ds.tags,
    bills: ds.bills,
    transfers: ds.transfers,
    lends: ds.lends,
    refunds: ds.refunds,
    reimbursements: [],
    budgets: ds.budgets,
    cycleTemplates: ds.cycleTemplates,
    autoRules: ds.autoRules,
    importBatches: [],
    preferences: { theme: 'mint', swapColors: false },
    ecosystem: ds.ecosystem,
    nextId: 90000,
  };
}

function createHandler(state: MockState) {
  const genId = () => {
    state.nextId += 1;
    return state.nextId;
  };

  const enrichBill = (b: Rec): Rec => {
    const id = Number(b.id);
    const refunds = state.refunds.filter((r) => Number(r.bill_id) === id);
    const reimbursements = state.reimbursements.filter((r) => Number(r.bill_id) === id);
    const refundTotal = round2(refunds.reduce((s, r) => s + Number(r.amount || 0), 0));
    const reimbTotal = round2(reimbursements.reduce((s, r) => s + Number(r.amount || 0), 0));
    const gross = round2(b.gross_amount);
    const netAmount = Math.max(0, round2(gross - refundTotal));
    const tagIds = Array.isArray(b.tag_ids) ? (b.tag_ids as number[]) : [];
    const tags = tagIds
      .map((tid) => state.tags.find((t) => Number(t.id) === Number(tid)))
      .filter((t): t is Rec => Boolean(t))
      .map((t) => ({ id: t.id, name: t.name, parent_tag_id: t.parent_tag_id, color: t.color }));
    return {
      ...b,
      gross_amount: gross,
      discount_amount: round2(b.discount_amount),
      net_amount: netAmount,
      refund_total: refundTotal,
      reimb_total: reimbTotal,
      tag_ids: tagIds,
      tags,
      refunds,
      reimbursements,
      order_items: Array.isArray(b.order_items) ? b.order_items : [],
      attachments: Array.isArray(b.attachments) ? b.attachments : [],
    };
  };

  const computeSummary = () => {
    let deposit = 0;
    let liabilities = 0;
    let stockTotal = 0;
    for (const a of state.assets) {
      if (Number(a.hide) === 1 || Number(a.into_total_asset) === 0) continue;
      const t = Number(a.asset_type);
      const bal = round2(a.balance);
      if (t === 11 || t === 4) {
        stockTotal = round2(stockTotal + bal);
      } else if (bal >= 0) {
        deposit = round2(deposit + bal);
      } else {
        liabilities = round2(liabilities + Math.abs(bal));
      }
    }
    const pendingReimbursement = round2(
      state.bills
        .filter((b) => Number(b.is_reimbursement) === 1 && Number(b.reimbursement_end) === 0 && Number(b.is_income) === 0)
        .reduce((s, b) => s + Number(b.gross_amount || 0), 0)
    );
    return {
      deposit,
      liabilities,
      net: round2(deposit - liabilities),
      pendingReimbursement,
      stockTotal,
    };
  };

  const computeBudgetStatus = (bookId: number, month: string) => {
    const { startMs, endMs, daysInMonth } = chinaMonthRange(month);
    const now = chinaMonthNow();
    const daysRemaining = month === now.month ? daysInMonth - now.day + 1 : month > now.month ? daysInMonth : 0;
    const spentByCat = new Map<number, number>();
    let totalSpent = 0;
    for (const b of state.bills) {
      const t = Number(b.time);
      if (
        Number(b.book_id) !== bookId ||
        t < startMs ||
        t > endMs ||
        Number(b.is_income) === 1 ||
        Number(b.not_into_total) === 1 ||
        Number(b.not_into_budget) === 1 ||
        Number(b.is_reimbursement) === 1
      ) {
        continue;
      }
      const enriched = enrichBill(b);
      const net = Number(enriched.net_amount);
      totalSpent = round2(totalSpent + net);
      const pid = Number(b.parent_category_id);
      spentByCat.set(pid, round2((spentByCat.get(pid) || 0) + net));
    }

    const activeBudgets = state.budgets.filter((bg) => Number(bg.book_id) === bookId && Number(bg.enabled) === 1);
    let totalBudget: Rec | null = null;
    const categories: Rec[] = [];
    for (const bg of activeBudgets) {
      const amount = round2(bg.amount);
      const alertThreshold = Number(bg.alert_threshold ?? 0.8);
      const warnThreshold = Math.round(alertThreshold * 100);
      const pid = Number(bg.parent_category_id);
      const spent = pid === 0 ? totalSpent : round2(spentByCat.get(pid) || 0);
      const remaining = round2(amount - spent);
      const percent = amount > 0 ? round2((spent / amount) * 100) : 0;
      const status = percent >= 100 ? 'exceeded' : percent >= warnThreshold ? 'warning' : 'ok';
      if (pid === 0) {
        totalBudget = {
          id: bg.id,
          parentCategoryId: 0,
          amount,
          budget: amount,
          spent,
          used: spent,
          remaining,
          percent,
          dailyAllowance: daysRemaining > 0 ? round2(remaining / daysRemaining) : 0,
          alertThreshold,
          warnThreshold,
          status,
        };
      } else {
        const cat = state.parentCategories.find((c) => Number(c.id) === pid);
        categories.push({
          id: bg.id,
          parentCategoryId: pid,
          categoryName: String(cat?.name ?? '其他'),
          amount,
          budget: amount,
          spent,
          used: spent,
          remaining,
          percent,
          alertThreshold,
          warnThreshold,
          status,
        });
      }
    }
    categories.sort((a, b) => Number(b.percent) - Number(a.percent));
    return {
      month,
      bookId,
      daysInMonth,
      daysRemaining,
      totalSpent,
      totalBudget,
      total: totalBudget,
      categories,
    };
  };

  const formatBudget = (bg: Rec) => ({
    ...bg,
    bookId: bg.book_id,
    parentCategoryId: bg.parent_category_id,
    alertThreshold: bg.alert_threshold,
    warnThreshold: Math.round(Number(bg.alert_threshold ?? 0.8) * 100),
  });

  const formatCycle = (c: Rec) => {
    const now = chinaMonthNow();
    const executedThisMonth = c.last_executed_month === now.month;
    const tagIds = (() => {
      try {
        return JSON.parse(String(c.tag_ids_json || '[]')) as number[];
      } catch {
        return [];
      }
    })();
    return {
      ...c,
      bookId: c.book_id,
      dayOfMonth: c.day_of_month,
      day: c.day_of_month,
      isIncome: c.is_income,
      type: Number(c.is_income) === 1 ? 'income' : 'expense',
      assetId: c.asset_id,
      parentCategoryId: c.parent_category_id,
      childCategoryId: c.child_category_id,
      tagIds,
      notIntoTotal: c.not_into_total,
      notIntoBudget: c.not_into_budget,
      executedMonth: c.last_executed_month,
      lastExecutedMonth: c.last_executed_month,
      executedThisMonth,
      isDueThisMonth: Boolean(Number(c.enabled) && !executedThisMonth && now.day >= Number(c.day_of_month || 1)),
    };
  };

  const formatRule = (r: Rec) => ({
    ...r,
    tagIds: (() => {
      try {
        return JSON.parse(String(r.action_tag_ids_json || '[]')) as number[];
      } catch {
        return [];
      }
    })(),
  });

  const matchRule = (rule: Rec, bill: Rec): boolean => {
    const dir = String(rule.direction || 'all');
    if (dir === 'expense' && Number(bill.is_income) === 1) return false;
    if (dir === 'income' && Number(bill.is_income) === 0) return false;
    const amt = Number(bill.gross_amount || 0);
    if (rule.min_amount !== null && rule.min_amount !== undefined && amt < Number(rule.min_amount)) return false;
    if (rule.max_amount !== null && rule.max_amount !== undefined && amt > Number(rule.max_amount)) return false;
    const pat = String(rule.match_pattern || '').trim();
    if (!pat) return true;
    const text = String(bill.remark || '').toLowerCase();
    return text.includes(pat.toLowerCase());
  };

  const computeStats = (params: URLSearchParams) => {
    const mode = params.get('mode') || 'month';
    const now = new Date();
    const year = Number(params.get('year') || now.getFullYear());
    const month = Number(params.get('month') || now.getMonth() + 1);
    const subCategory = params.get('subCategory') === '1';
    const filterLt1 = params.get('filterLt1') === '1';
    const bookIdsRaw = params.get('bookIds') || '';
    const bookIds = bookIdsRaw ? bookIdsRaw.split(',').map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];

    let start: number;
    let end: number;
    if (mode === 'year') {
      start = Date.UTC(year, 0, 1) - CHINA_OFFSET_MS;
      end = Date.UTC(year + 1, 0, 1) - CHINA_OFFSET_MS - 1;
    } else if (mode === 'custom') {
      start = Number(params.get('startTime') || Date.UTC(year, month - 1, 1) - CHINA_OFFSET_MS);
      end = Number(params.get('endTime') || Date.UTC(year, month, 1) - CHINA_OFFSET_MS - 1);
    } else {
      const r = chinaMonthRange(`${year}-${String(month).padStart(2, '0')}`);
      start = r.startMs;
      end = r.endMs;
    }

    const inRange = state.bills
      .filter((b) => Number(b.time) >= start && Number(b.time) <= end)
      .filter((b) => bookIds.length === 0 || bookIds.includes(Number(b.book_id)))
      .map(enrichBill);

    const counted = inRange.filter((b) => !Number(b.is_reimbursement) && !Number(b.not_into_total));
    const totalIncome = round2(counted.filter((b) => Number(b.is_income) === 1).reduce((s, b) => s + Number(b.net_amount), 0));
    const totalExpense = round2(counted.filter((b) => Number(b.is_income) === 0).reduce((s, b) => s + Number(b.net_amount), 0));
    const totalBalance = round2(totalIncome - totalExpense);
    const divisor = mode === 'year' ? 12 : Math.max(1, Math.ceil((end - start) / 86400000));

    const trendMap = new Map<string, { key: string; label: string; income: number; expense: number; balance: number }>();
    if (mode === 'year') {
      for (let m = 1; m <= 12; m += 1) {
        const key = `${year}-${String(m).padStart(2, '0')}`;
        trendMap.set(key, { key, label: `${m}月`, income: 0, expense: 0, balance: 0 });
      }
      for (const b of counted) {
        const key = formatDateKey(Number(b.time)).slice(0, 7);
        const bucket = trendMap.get(key);
        if (bucket) {
          if (Number(b.is_income) === 1) bucket.income = round2(bucket.income + Number(b.net_amount));
          else bucket.expense = round2(bucket.expense + Number(b.net_amount));
          bucket.balance = round2(bucket.income - bucket.expense);
        }
      }
    } else {
      const cur = new Date(start + CHINA_OFFSET_MS);
      const endD = new Date(end + CHINA_OFFSET_MS);
      while (cur <= endD) {
        const key = cur.toISOString().slice(0, 10);
        const label = mode === 'month' ? `${cur.getUTCDate()}日` : `${key.slice(5, 7)}/${key.slice(8, 10)}`;
        trendMap.set(key, { key, label, income: 0, expense: 0, balance: 0 });
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      for (const b of counted) {
        const key = formatDateKey(Number(b.time));
        const bucket = trendMap.get(key);
        if (bucket) {
          if (Number(b.is_income) === 1) bucket.income = round2(bucket.income + Number(b.net_amount));
          else bucket.expense = round2(bucket.expense + Number(b.net_amount));
          bucket.balance = round2(bucket.income - bucket.expense);
        }
      }
    }

    const buildCat = (isInc: number, palette: string[]) => {
      const filtered = counted.filter((b) => Number(b.is_income) === isInc);
      const grand = round2(filtered.reduce((s, b) => s + Number(b.net_amount), 0));
      const map = new Map<string, { name: string; parentCategoryId: number; childCategoryId: number; amount: number; count: number }>();
      for (const b of filtered) {
        const pName = String(state.parentCategories.find((c) => Number(c.id) === Number(b.parent_category_id))?.name ?? '其他');
        const cName = String(state.childCategories.find((c) => Number(c.id) === Number(b.child_category_id))?.name ?? '');
        const key = isInc === 1
          ? (subCategory ? (cName ? `${pName}-${cName}` : `${pName}-其他`) : (cName || '其他'))
          : (subCategory && cName ? `${pName}-${cName}` : pName);
        const prev = map.get(key) || {
          name: key,
          parentCategoryId: Number(b.parent_category_id),
          childCategoryId: subCategory ? Number(b.child_category_id) : 0,
          amount: 0,
          count: 0,
        };
        prev.amount = round2(prev.amount + Number(b.net_amount));
        prev.count += 1;
        map.set(key, prev);
      }
      let arr = [...map.values()]
        .sort((a, b) => b.amount - a.amount)
        .map((x, idx) => ({
          ...x,
          percent: grand > 0 ? round2((x.amount / grand) * 100) : 0,
          color: palette[idx % palette.length],
        }));
      if (filterLt1) arr = arr.filter((x) => x.percent >= 1);
      return arr;
    };

    const transferTotal = round2(
      state.transfers
        .filter((t) => Number(t.time) >= start && Number(t.time) <= end)
        .reduce((s, t) => s + Number(t.amount || 0), 0)
    );

    const trend = [...trendMap.values()];
    return {
      totals: {
        income: totalIncome,
        expense: totalExpense,
        balance: totalBalance,
        count: counted.length,
        fundFlow: { transferTotal, transferFeeTotal: 0, lend: 0, collect: 0, borrow: 0, repay: 0, interest: 0 },
        reimbRefund: {
          reimbTotal: round2(inRange.filter((b) => Number(b.is_reimbursement) === 1).reduce((s, b) => s + Number(b.net_amount), 0)),
          reimbSettled: 0,
          reimbPending: round2(inRange.filter((b) => Number(b.is_reimbursement) === 1 && Number(b.reimbursement_end) === 0).reduce((s, b) => s + Number(b.net_amount), 0)),
          refundTotal: round2(inRange.reduce((s, b) => s + Number(b.refund_total || 0), 0)),
        },
        discountTotal: round2(inRange.reduce((s, b) => s + Number(b.discount_amount || 0), 0)),
      },
      averages: {
        type: mode === 'year' ? 'monthly' : 'daily',
        divisor,
        income: round2(totalIncome / divisor),
        expense: round2(totalExpense / divisor),
        balance: round2(totalBalance / divisor),
      },
      trend,
      expenseCategories: buildCat(0, EXPENSE_PALETTE),
      incomeCategories: buildCat(1, INCOME_PALETTE),
      tagStats: [],
      report: mode === 'custom' ? null : trend.map(({ key, label, income, expense, balance }) => ({ date: key, label, income, expense, balance })),
    };
  };

  const computeConservation = () => {
    const sum = computeSummary();
    const accounts = state.assets.map((a) => {
      const bal = round2(a.balance);
      const t = Number(a.asset_type);
      const bucket = Number(a.into_total_asset) === 0
        ? 'excluded'
        : t === 11 || t === 4
        ? 'wealth'
        : bal < 0
        ? 'regularLiability'
        : 'regularAsset';
      return { id: a.id, name: a.name, assetType: t, balance: bal, bucket, normalizedName: String(a.name) };
    });
    const fundTotal = sum.stockTotal;
    const cashPool = round2(
      state.assets
        .filter((a) => [17, 18, 19].includes(Number(a.id)))
        .reduce((s, a) => s + Number(a.balance || 0), 0)
    );
    const byId = (id: number) => round2(state.assets.find((a) => Number(a.id) === id)?.balance || 0);
    return {
      generatedAt: new Date().toISOString(),
      yimu: {
        available: true,
        summary: sum,
        buckets: {
          regularAssets: sum.deposit,
          regularLiabilities: sum.liabilities,
          wealthAssets: fundTotal,
          excludedAssets: 0,
        },
        accounts,
        cashFlow: {
          month: { income: 0, expense: 0, net: 0, transferVolume: 0, billCount: state.bills.length },
          year: { income: 0, expense: 0, net: 0, transferVolume: 0, billCount: state.bills.length },
        },
      },
      licai: {
        available: true,
        path: 'mock://portfolio-demo.db',
        activeCount: 12,
        groups: [
          { platform: '理财平台A', assetType: 'FUND', count: 5, costTotal: round2(byId(5) * 0.92), marketValue: byId(5), pnl: round2(byId(5) * 0.08) },
          { platform: '理财平台B', assetType: 'FUND', count: 5, costTotal: round2(byId(26) * 1.05), marketValue: byId(26), pnl: round2(-byId(26) * 0.05) },
          { platform: '理财平台C', assetType: 'FUND', count: 2, costTotal: round2(byId(27) * 1.02), marketValue: byId(27), pnl: round2(-byId(27) * 0.02) },
        ],
        totalFund: fundTotal,
        totalCash: cashPool,
        totalMarketValue: round2(fundTotal + cashPool),
      },
      finance: {
        available: true,
        periodId: 20,
        periodName: '2026-12 (脱敏演示)',
        summary: { deposit: sum.deposit, liabilities: sum.liabilities, net: sum.net, stockTotal: fundTotal },
      },
      familyLedger: {
        available: true,
        periodId: 20,
        periodName: '2026-12 (脱敏演示)',
        summary: { deposit: sum.deposit, liabilities: sum.liabilities, net: sum.net, stockTotal: fundTotal },
      },
      comparisons: accounts
        .filter((a) => a.bucket !== 'excluded')
        .map((a) => ({
          name: a.name,
          category: a.bucket === 'wealth' ? 'fund' : a.bucket === 'regularLiability' ? 'liability' : 'cash',
          yimuBalance: a.balance,
          familyLedgerBalance: a.balance,
          delta: 0,
          status: 'matched',
        })),
      fundPoolComparisons: [
        { platform: '理财平台A', licaiFund: byId(5), licaiCash: byId(4), familyFund: byId(5), familyCash: byId(4), yimuStock: byId(5), deltaLicaiVsFamilyFund: 0, status: 'matched' },
        { platform: '理财平台B', licaiFund: byId(26), licaiCash: round2(byId(17) + byId(18)), familyFund: byId(26), familyCash: round2(byId(17) + byId(18)), yimuStock: byId(26), deltaLicaiVsFamilyFund: 0, status: 'matched' },
        { platform: '理财平台C', licaiFund: byId(27), licaiCash: byId(19), familyFund: byId(27), familyCash: byId(19), yimuStock: byId(27), deltaLicaiVsFamilyFund: 0, status: 'matched' },
      ],
      netNoFundDelta: 0,
      fundDelta: 0,
      totalNetDelta: 0,
      isConserved: true,
      sources: { yimuAvailable: true, licaiAvailable: true, financeAvailable: true },
    };
  };

  return async (url: URL, method: string, body: Rec): Promise<Response> => {
    const p = url.pathname;
    const q = url.searchParams;
    let m: RegExpMatchArray | null;

    if (method === 'GET' && p === '/api/health') {
      return jsonResp({ ok: true, mode: 'standalone-mock', dbPath: 'in-memory://anonymizedDataset.json' });
    }
    if (method === 'GET' && p === '/api/bootstrap') {
      return jsonResp({
        books: state.accountBooks,
        assets: state.assets,
        parentCategories: state.parentCategories,
        childCategories: state.childCategories,
        tags: state.tags,
        preferences: state.preferences,
      });
    }
    if (method === 'GET' && p === '/api/summary') return jsonResp(computeSummary());
    if (method === 'PUT' && p === '/api/preferences') {
      state.preferences = { ...state.preferences, ...body };
      return jsonResp(state.preferences);
    }

    // Books
    if (method === 'GET' && p === '/api/books') return jsonResp({ items: state.accountBooks });
    if (method === 'POST' && p === '/api/books') {
      const book: Rec = {
        id: genId(),
        name: String(body.name || '新账本'),
        type: 2,
        not_show_transfer: toBoolInt(body.notShowTransfer),
        not_show_stock: toBoolInt(body.notShowStock),
        hide: toBoolInt(body.hide),
        position_weight: 50,
        created_at: Date.now(),
      };
      state.accountBooks.push(book);
      return jsonResp(book, 201);
    }
    if ((m = p.match(/^\/api\/books\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const b = state.accountBooks.find((x) => Number(x.id) === id);
        if (!b) return jsonResp({ error: 'Not found' }, 404);
        if (body.name !== undefined) b.name = body.name;
        if (body.hide !== undefined) b.hide = toBoolInt(body.hide);
        if (body.notShowTransfer !== undefined) b.not_show_transfer = toBoolInt(body.notShowTransfer);
        if (body.notShowStock !== undefined) b.not_show_stock = toBoolInt(body.notShowStock);
        return jsonResp(b);
      }
      if (method === 'DELETE') {
        state.accountBooks = state.accountBooks.filter((x) => Number(x.id) !== id);
        return jsonResp({ deletedId: id });
      }
    }

    // Assets
    if (method === 'GET' && p === '/api/assets') return jsonResp({ items: state.assets });
    if (method === 'POST' && p === '/api/assets') {
      const a: Rec = {
        id: genId(),
        name: String(body.name || '新账户'),
        asset_type: Number(body.asset_type ?? body.assetType ?? 1),
        balance: round2(body.balance),
        opening_balance: round2(body.balance),
        group_name: String(body.group_name ?? ''),
        total_quota: round2(body.total_quota ?? body.creditLimit ?? 0),
        out_account_date: Number(body.out_account_date ?? body.billingDay ?? 0),
        in_account_date: Number(body.in_account_date ?? body.repaymentDay ?? 0),
        hide: toBoolInt(body.hide),
        into_total_asset: toBoolInt(body.into_total_asset ?? body.intoTotalAsset, 1),
        show_book_json: '[]',
        remark: String(body.remark ?? ''),
        position_weight: 50,
      };
      state.assets.push(a);
      return jsonResp(a, 201);
    }
    if ((m = p.match(/^\/api\/assets\/(\d+)\/history$/)) && method === 'GET') {
      const id = Number(m[1]);
      return jsonResp({ items: state.assetHistories.filter((h) => Number(h.asset_id) === id) });
    }
    if ((m = p.match(/^\/api\/assets\/(\d+)\/calibrate$/)) && method === 'POST') {
      const id = Number(m[1]);
      const a = state.assets.find((x) => Number(x.id) === id);
      if (!a) return jsonResp({ error: 'Not found' }, 404);
      a.balance = round2(body.targetBalance ?? a.balance);
      if (body.intoTotalAsset !== undefined) a.into_total_asset = toBoolInt(body.intoTotalAsset, 1);
      state.assetHistories.unshift({ id: genId(), asset_id: id, current_num: a.balance, time: Date.now(), remark: '余额校准(演示)' });
      return jsonResp(a);
    }
    if ((m = p.match(/^\/api\/assets\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const a = state.assets.find((x) => Number(x.id) === id);
        if (!a) return jsonResp({ error: 'Not found' }, 404);
        Object.assign(a, body);
        if (body.assetType !== undefined) a.asset_type = body.assetType;
        if (body.intoTotalAsset !== undefined) a.into_total_asset = toBoolInt(body.intoTotalAsset, 1);
        return jsonResp(a);
      }
      if (method === 'DELETE') {
        state.assets = state.assets.filter((x) => Number(x.id) !== id);
        if (q.get('deleteBills') === '1') state.bills = state.bills.filter((b) => Number(b.asset_id) !== id);
        return jsonResp({ deletedId: id });
      }
    }

    // Tags & Categories
    if (method === 'POST' && p === '/api/tags') {
      const t: Rec = { id: genId(), name: String(body.name || '新标签'), parent_tag_id: Number(body.parent_tag_id ?? body.parentTagId ?? 0), color: Number(body.color ?? 3447003), hide: 0, hide_books_json: '[]', position_weight: 50 };
      state.tags.push(t);
      return jsonResp(t, 201);
    }
    if ((m = p.match(/^\/api\/tags\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const t = state.tags.find((x) => Number(x.id) === id);
        if (t) Object.assign(t, body);
        return jsonResp(t ?? {});
      }
      if (method === 'DELETE') {
        state.tags = state.tags.filter((x) => Number(x.id) !== id);
        return jsonResp({ deletedId: id });
      }
    }
    if (method === 'POST' && p === '/api/categories/parent') {
      const c: Rec = { id: genId(), name: String(body.name || '新分类'), icon: String(body.icon || ''), is_income: toBoolInt(body.isIncome), hide: 0, hide_books_json: '[]', position_weight: 50 };
      state.parentCategories.push(c);
      return jsonResp(c, 201);
    }
    if ((m = p.match(/^\/api\/categories\/parent\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const c = state.parentCategories.find((x) => Number(x.id) === id);
        if (c) Object.assign(c, body);
        return jsonResp(c ?? {});
      }
      if (method === 'DELETE') {
        state.parentCategories = state.parentCategories.filter((x) => Number(x.id) !== id);
        return jsonResp({ deletedId: id });
      }
    }
    if (method === 'POST' && p === '/api/categories/child') {
      const c: Rec = { id: genId(), parent_id: Number(body.parentId ?? body.parent_id ?? 99), name: String(body.name || '新子分类'), icon: String(body.icon || ''), is_income: toBoolInt(body.isIncome), hide: 0, hide_books_json: '[]', position_weight: 50 };
      state.childCategories.push(c);
      return jsonResp(c, 201);
    }
    if ((m = p.match(/^\/api\/categories\/child\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const c = state.childCategories.find((x) => Number(x.id) === id);
        if (c) Object.assign(c, body);
        return jsonResp(c ?? {});
      }
      if (method === 'DELETE') {
        state.childCategories = state.childCategories.filter((x) => Number(x.id) !== id);
        return jsonResp({ deletedId: id });
      }
    }

    // Bills
    if (method === 'GET' && p === '/api/bills') {
      const limit = Number(q.get('limit') || 200);
      const offset = Number(q.get('offset') || 0);
      const sorted = [...state.bills].sort((a, b) => Number(b.time) - Number(a.time));
      return jsonResp({ items: sorted.slice(offset, offset + limit).map(enrichBill), total: sorted.length });
    }
    if (method === 'POST' && p === '/api/bills') {
      const pid = Number(body.parent_category_id ?? body.parentCategoryId ?? 99);
      const bill: Rec = {
        id: genId(),
        gross_amount: Math.abs(round2(body.gross_amount ?? body.amount ?? 0)),
        is_income: pid === 9 ? 1 : 0,
        book_id: Number(body.book_id ?? body.bookId ?? 2),
        asset_id: Number(body.asset_id ?? body.assetId ?? 1),
        parent_category_id: pid,
        child_category_id: Number(body.child_category_id ?? body.childCategoryId ?? 0),
        bill_type: Number(body.bill_type ?? 2),
        time: Number(body.time ?? Date.now()),
        remark: String(body.remark ?? ''),
        location: String(body.location ?? ''),
        discount_amount: round2(body.discount_amount ?? 0),
        not_into_total: toBoolInt(body.not_into_total ?? body.notIntoTotal),
        not_into_budget: toBoolInt(body.not_into_budget ?? body.notIntoBudget),
        is_reimbursement: toBoolInt(body.is_reimbursement ?? body.reimbursement),
        reimbursement_end: toBoolInt(body.reimbursement_end),
        reimbursement_asset_id: 0,
        import_batch_id: 0,
        ext_source: 'manual',
        ext_tx_id: '',
        matched_order_id: '',
        channel_tx_no: '',
        sku_detail_json: '',
        created_at: Date.now(),
        updated_at: Date.now(),
        tag_ids: Array.isArray(body.tag_ids ?? body.tagIds) ? (body.tag_ids ?? body.tagIds) : [],
        order_items: [],
        attachments: [],
      };
      state.bills.unshift(bill);
      return jsonResp(enrichBill(bill), 201);
    }
    if (method === 'POST' && p === '/api/bills/batch-update') {
      const ids = Array.isArray(body.billIds) ? (body.billIds as number[]).map(Number) : [];
      const patch = (body.patch && typeof body.patch === 'object' ? body.patch : body) as Rec;
      let updatedCount = 0;
      for (const id of ids) {
        const b = state.bills.find((x) => Number(x.id) === id);
        if (!b) continue;
        if (patch.parentCategoryId !== undefined) {
          b.parent_category_id = Number(patch.parentCategoryId);
          b.is_income = Number(patch.parentCategoryId) === 9 ? 1 : 0;
        }
        if (patch.childCategoryId !== undefined) b.child_category_id = Number(patch.childCategoryId);
        if (patch.bookId !== undefined) b.book_id = Number(patch.bookId);
        if (patch.assetId !== undefined) b.asset_id = Number(patch.assetId);
        if (patch.notIntoTotal !== undefined) b.not_into_total = toBoolInt(patch.notIntoTotal);
        if (patch.notIntoBudget !== undefined) b.not_into_budget = toBoolInt(patch.notIntoBudget);
        const cur = Array.isArray(b.tag_ids) ? [...(b.tag_ids as number[])] : [];
        const addIds = Array.isArray(patch.addTagIds) ? (patch.addTagIds as number[]) : [];
        const remIds = new Set(Array.isArray(patch.removeTagIds) ? (patch.removeTagIds as number[]) : []);
        if (addIds.length || remIds.size) b.tag_ids = [...new Set([...cur.filter((t) => !remIds.has(t)), ...addIds])];
        updatedCount += 1;
      }
      return jsonResp({ requestedCount: ids.length, updatedCount, skippedLockedDirection: 0, skipped: 0 });
    }
    if (method === 'POST' && p === '/api/bills/batch-delete') {
      const idSet = new Set((Array.isArray(body.billIds) ? (body.billIds as number[]) : []).map(Number));
      const before = state.bills.length;
      state.bills = state.bills.filter((b) => !idSet.has(Number(b.id)));
      return jsonResp({ requestedCount: idSet.size, deletedCount: before - state.bills.length });
    }
    if ((m = p.match(/^\/api\/bills\/(\d+)\/order-items$/))) {
      const id = Number(m[1]);
      const b = state.bills.find((x) => Number(x.id) === id);
      if (!b) return jsonResp({ error: 'Not found' }, 404);
      if (method === 'PUT') {
        const items = Array.isArray(body.items) ? body.items : [];
        b.order_items = items;
        return jsonResp({ items, total: items.length });
      }
      const items = Array.isArray(b.order_items) ? b.order_items : [];
      return jsonResp({ items, total: items.length });
    }
    if ((m = p.match(/^\/api\/bills\/(\d+)\/refunds$/)) && method === 'POST') {
      const billId = Number(m[1]);
      const rf: Rec = { id: genId(), bill_id: billId, asset_id: Number(body.asset_id ?? body.assetId ?? 1), amount: round2(body.amount), time: Number(body.time ?? Date.now()), remark: String(body.remark ?? '') };
      state.refunds.push(rf);
      return jsonResp(rf, 201);
    }
    if ((m = p.match(/^\/api\/refunds\/(\d+)$/)) && method === 'DELETE') {
      const id = Number(m[1]);
      state.refunds = state.refunds.filter((r) => Number(r.id) !== id);
      return jsonResp({ deletedId: id });
    }
    if ((m = p.match(/^\/api\/bills\/(\d+)\/reimburse$/)) && method === 'POST') {
      const billId = Number(m[1]);
      const rb: Rec = { id: genId(), bill_id: billId, target_asset_id: Number(body.targetAssetId ?? body.target_asset_id ?? 1), amount: round2(body.amount), time: Number(body.time ?? Date.now()), remark: String(body.remark ?? '') };
      state.reimbursements.push(rb);
      const b = state.bills.find((x) => Number(x.id) === billId);
      if (b && body.end) b.reimbursement_end = 1;
      return jsonResp(rb, 201);
    }
    if (method === 'POST' && p === '/api/reimbursements/batch') {
      return jsonResp({ count: Array.isArray(body.billIds) ? body.billIds.length : 0 }, 201);
    }
    if ((m = p.match(/^\/api\/reimbursements\/(\d+)$/)) && method === 'DELETE') {
      const id = Number(m[1]);
      state.reimbursements = state.reimbursements.filter((r) => Number(r.id) !== id);
      return jsonResp({ deletedId: id });
    }
    if ((m = p.match(/^\/api\/bills\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const b = state.bills.find((x) => Number(x.id) === id);
        if (!b) return jsonResp({ error: 'Not found' }, 404);
        Object.assign(b, body, { updated_at: Date.now() });
        if (body.parentCategoryId !== undefined) {
          b.parent_category_id = Number(body.parentCategoryId);
          b.is_income = Number(body.parentCategoryId) === 9 ? 1 : 0;
        }
        if (body.childCategoryId !== undefined) b.child_category_id = Number(body.childCategoryId);
        if (body.tagIds !== undefined) b.tag_ids = body.tagIds;
        return jsonResp(enrichBill(b));
      }
      if (method === 'DELETE') {
        state.bills = state.bills.filter((x) => Number(x.id) !== id);
        return jsonResp({ deletedId: id });
      }
    }

    // Transfers & Lends
    if (method === 'GET' && p === '/api/transfers') return jsonResp({ items: state.transfers });
    if (method === 'POST' && p === '/api/transfers') {
      const t: Rec = { id: genId(), ...body, amount: round2(body.amount), time: Number(body.time ?? Date.now()) };
      state.transfers.unshift(t);
      return jsonResp(t, 201);
    }
    if ((m = p.match(/^\/api\/transfers\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const t = state.transfers.find((x) => Number(x.id) === id);
        if (t) Object.assign(t, body);
        return jsonResp(t ?? {});
      }
      if (method === 'DELETE') {
        state.transfers = state.transfers.filter((x) => Number(x.id) !== id);
        return jsonResp({ deletedId: id });
      }
    }
    if (method === 'GET' && p === '/api/lends') return jsonResp({ items: state.lends });
    if (method === 'POST' && p === '/api/lends') {
      const l: Rec = { id: genId(), ...body, amount: round2(body.amount), out_time: Number(body.time ?? Date.now()) };
      state.lends.unshift(l);
      return jsonResp(l, 201);
    }
    if ((m = p.match(/^\/api\/lends\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const l = state.lends.find((x) => Number(x.id) === id);
        if (l) Object.assign(l, body);
        return jsonResp(l ?? {});
      }
      if (method === 'DELETE') {
        state.lends = state.lends.filter((x) => Number(x.id) !== id);
        return jsonResp({ deletedId: id });
      }
    }

    // Budgets
    if (method === 'GET' && p === '/api/budgets') {
      const bid = q.get('bookId');
      const items = bid ? state.budgets.filter((bg) => Number(bg.book_id) === Number(bid)) : state.budgets;
      return jsonResp({ items: items.map(formatBudget) });
    }
    if (method === 'GET' && p === '/api/budgets/status') {
      return jsonResp(computeBudgetStatus(Number(q.get('bookId') || 2), q.get('month') || chinaMonthNow().month));
    }
    if (method === 'POST' && p === '/api/budgets') {
      const bookId = Number(body.bookId ?? body.book_id ?? 2);
      const pid = Number(body.parentCategoryId ?? body.parent_category_id ?? 0);
      const rawWarn = body.warnThreshold ?? body.warn_threshold;
      const alertThreshold = body.alertThreshold !== undefined
        ? Number(body.alertThreshold)
        : rawWarn !== undefined
        ? (Number(rawWarn) > 1 ? round2(Number(rawWarn) / 100) : Number(rawWarn))
        : 0.8;
      let existing = state.budgets.find((bg) => Number(bg.book_id) === bookId && Number(bg.parent_category_id) === pid);
      if (existing) {
        existing.amount = round2(body.amount);
        existing.alert_threshold = alertThreshold;
        existing.updated_at = Date.now();
      } else {
        existing = { id: genId(), book_id: bookId, parent_category_id: pid, amount: round2(body.amount), alert_threshold: alertThreshold, enabled: 1, created_at: Date.now(), updated_at: Date.now() };
        state.budgets.push(existing);
      }
      return jsonResp(formatBudget(existing), 201);
    }
    if ((m = p.match(/^\/api\/budgets\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'DELETE') {
        state.budgets = state.budgets.filter((bg) => Number(bg.id) !== id);
        return jsonResp({ deletedId: id });
      }
      if (method === 'PUT') {
        const bg = state.budgets.find((x) => Number(x.id) === id);
        if (bg) Object.assign(bg, body, { updated_at: Date.now() });
        return jsonResp(bg ? formatBudget(bg) : {});
      }
    }

    // Cycle templates
    if (method === 'GET' && p === '/api/cycles') {
      return jsonResp({ currentMonth: chinaMonthNow().month, items: state.cycleTemplates.map(formatCycle) });
    }
    if (method === 'POST' && p === '/api/cycles') {
      const c: Rec = {
        id: genId(),
        name: String(body.name || '新模板'),
        enabled: toBoolInt(body.enabled, 0),
        frequency: String(body.frequency || 'monthly'),
        day_of_month: Number(body.day ?? body.dayOfMonth ?? body.day_of_month ?? 1),
        day_of_week: 1,
        is_income: body.type === 'income' || toBoolInt(body.isIncome) === 1 ? 1 : 0,
        amount: round2(body.amount),
        book_id: Number(body.bookId ?? body.book_id ?? 2),
        asset_id: Number(body.assetId ?? body.asset_id ?? 1),
        parent_category_id: Number(body.parentCategoryId ?? body.parent_category_id ?? 99),
        child_category_id: Number(body.childCategoryId ?? body.child_category_id ?? 0),
        tag_ids_json: JSON.stringify(Array.isArray(body.tagIds) ? body.tagIds : []),
        remark: String(body.remark ?? ''),
        not_into_total: toBoolInt(body.notIntoTotal),
        not_into_budget: toBoolInt(body.notIntoBudget),
        last_executed_month: '',
        last_executed_at: 0,
        created_at: Date.now(),
        updated_at: Date.now(),
      };
      state.cycleTemplates.push(c);
      return jsonResp(formatCycle(c), 201);
    }
    if (method === 'POST' && p === '/api/cycles/execute-due') {
      return jsonResp({ executedCount: 0, skippedCount: state.cycleTemplates.length, bills: [] });
    }
    if ((m = p.match(/^\/api\/cycles\/(\d+)\/execute$/)) && method === 'POST') {
      const id = Number(m[1]);
      const c = state.cycleTemplates.find((x) => Number(x.id) === id);
      if (!c) return jsonResp({ error: 'Not found' }, 404);
      if (Number(c.amount) <= 0) return jsonResp({ error: '请先补全模板金额后再入账' }, 400);
      c.last_executed_month = chinaMonthNow().month;
      c.last_executed_at = Date.now();
      return jsonResp({ cycle: formatCycle(c), bill: null }, 201);
    }
    if ((m = p.match(/^\/api\/cycles\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const c = state.cycleTemplates.find((x) => Number(x.id) === id);
        if (c) {
          if (body.name !== undefined) c.name = body.name;
          if (body.enabled !== undefined) c.enabled = toBoolInt(body.enabled);
          if (body.day !== undefined) c.day_of_month = Number(body.day);
          if (body.amount !== undefined) c.amount = round2(body.amount);
          if (body.remark !== undefined) c.remark = body.remark;
        }
        return jsonResp(c ? formatCycle(c) : {});
      }
      if (method === 'DELETE') {
        state.cycleTemplates = state.cycleTemplates.filter((x) => Number(x.id) !== id);
        return jsonResp({ deletedId: id });
      }
    }

    // Auto rules
    if (method === 'GET' && p === '/api/rules') return jsonResp({ items: state.autoRules.map(formatRule) });
    if (method === 'POST' && p === '/api/rules/preview') {
      const samples = state.bills.filter((b) => matchRule(body, b)).slice(0, 15).map(enrichBill);
      return jsonResp({ matchedCount: samples.length, totalScanned: state.bills.length, samples });
    }
    if (method === 'POST' && p === '/api/rules/apply') {
      return jsonResp({ updatedCount: 0, matchedCount: 0, mode: 'demo-preview' });
    }
    if (method === 'POST' && p === '/api/rules') {
      const r: Rec = { id: genId(), ...body, created_at: Date.now(), updated_at: Date.now() };
      state.autoRules.push(r);
      return jsonResp(formatRule(r), 201);
    }
    if ((m = p.match(/^\/api\/rules\/(\d+)$/))) {
      const id = Number(m[1]);
      if (method === 'PUT') {
        const r = state.autoRules.find((x) => Number(x.id) === id);
        if (r) Object.assign(r, body);
        return jsonResp(r ? formatRule(r) : {});
      }
      if (method === 'DELETE') {
        state.autoRules = state.autoRules.filter((x) => Number(x.id) !== id);
        return jsonResp({ deletedId: id });
      }
    }

    // Search & Stats
    if (method === 'POST' && p === '/api/search') {
      const kw = String(body.keywords || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      const qf = Array.isArray(body.quickFilters) ? (body.quickFilters as string[]) : [];
      if (qf.includes('转账')) {
        return jsonResp({ mode: 'transfers', items: state.transfers, total: state.transfers.length });
      }
      const items = state.bills.map(enrichBill).filter((b) => {
        if (body.startTime && Number(b.time) < Number(body.startTime)) return false;
        if (body.endTime && Number(b.time) > Number(body.endTime)) return false;
        if (body.minAmount && Number(b.net_amount) < Number(body.minAmount)) return false;
        if (body.maxAmount && Number(b.net_amount) > Number(body.maxAmount)) return false;
        if (qf.includes('支出') && Number(b.is_income) !== 0) return false;
        if (qf.includes('收入') && Number(b.is_income) !== 1) return false;
        if (qf.includes('待报销') && !(Number(b.is_reimbursement) === 1 && Number(b.reimbursement_end) === 0)) return false;
        if (qf.includes('退款') && Number(b.refund_total) <= 0) return false;
        if (kw.length) {
          const blob = `${b.remark} ${b.location} ${b.net_amount}`.toLowerCase();
          if (!kw.every((k) => blob.includes(k))) return false;
        }
        return true;
      });
      const income = round2(items.filter((b) => Number(b.is_income) === 1).reduce((s, b) => s + Number(b.net_amount), 0));
      const expense = round2(items.filter((b) => Number(b.is_income) === 0).reduce((s, b) => s + Number(b.net_amount), 0));
      return jsonResp({ mode: 'bills', items, total: items.length, summary: { income, expense, net: round2(income - expense), count: items.length } });
    }
    if (method === 'GET' && p === '/api/stats') return jsonResp(computeStats(q));

    // Import batches (demo stubs)
    if (method === 'GET' && p === '/api/import/batches') return jsonResp(state.importBatches);
    if (method === 'POST' && p === '/api/import/preview') return jsonResp({ rows: body.rows ?? [], total: 0, duplicates: 0 });
    if (method === 'POST' && p === '/api/import/commit') return jsonResp({ insertedCount: 0, mode: 'demo-readonly' });
    if ((m = p.match(/^\/api\/import\/batches\/(\d+)$/)) && method === 'DELETE') return jsonResp({ deletedBatchId: Number(m[1]) });

    // Ecosystem
    if (method === 'GET' && p === '/api/ecosystem/conservation') return jsonResp(computeConservation());
    if (method === 'GET' && p === '/api/ecosystem/timeline-dates') return jsonResp({ dates: state.ecosystem.timelineDates });
    if (method === 'GET' && p === '/api/ecosystem/timeline') {
      const date = q.get('date') || state.ecosystem.timelineDates[0];
      return jsonResp(state.ecosystem.timelines[date] || { date, sources: {}, visits: [], bills: [], daySummary: {}, screenSummary: { totalMinutes: 0, topApps: [] } });
    }
    if (method === 'POST' && p === '/api/ecosystem/backfill-locations') {
      return jsonResp({ updatedBills: 0, skippedExisting: state.bills.filter((b) => Boolean(b.location)).length, message: '演示模式：当前脱敏数据已含示例足迹地址' });
    }
    if (method === 'POST' && p === '/api/order-items/backfill-from-sku') {
      return jsonResp({ processed: 0, inserted: 0, message: '演示模式：SKU 明细已预置' });
    }

    return jsonResp({ error: `Mock endpoint not implemented: ${method} ${p}` }, 404);
  };
}

let installed = false;

export function installStandaloneMockApi(): void {
  if (installed || typeof window === 'undefined') return;
  if (window.location.search.includes('live=1')) return;
  installed = true;

  const originalFetch = window.fetch.bind(window);
  const handle = createHandler(initState());

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl, window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) {
      return originalFetch(input, init);
    }
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    let body: Rec = {};
    if (init?.body && typeof init.body === 'string') {
      try {
        body = JSON.parse(init.body) as Rec;
      } catch {
        body = {};
      }
    }
    return handle(url, method, body);
  };
}
