import React, { useCallback, useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { AlertTriangle, Pencil, Plus, Trash2, Wallet, X } from 'lucide-react';
import { useLedger } from '../../store/LedgerContext';
import { formatMoney, round2 } from '../../utils/format';
import { INCOME_PARENT_CATEGORY_ID } from '../../constants/categories';

/* ------------------------------------------------------------------ *
 * 预算弹窗：月总预算（parentCategoryId = 0）+ 一级支出分类预算。
 * 后端契约仍在演进，读取端一律做 snake_case / camelCase 兼容归一化。
 * ------------------------------------------------------------------ */

interface Budget {
  id: number;
  bookId: number;
  parentCategoryId: number;
  amount: number;
  warnThreshold: number;
}

interface BudgetStatusItem {
  parentCategoryId: number;
  budget: number;
  used: number;
  warnThreshold: number;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
}

function normalizeBudget(r: Record<string, unknown>): Budget {
  return {
    id: num(r.id ?? r.budgetId ?? r.budget_id),
    bookId: num(r.bookId ?? r.book_id),
    parentCategoryId: num(r.parentCategoryId ?? r.parent_category_id),
    amount: num(r.amount ?? r.budget ?? r.limit),
    warnThreshold: num(r.warnThreshold ?? r.warn_threshold ?? r.warnPercent ?? r.threshold, 80),
  };
}

function normalizeStatusItem(r: Record<string, unknown>): BudgetStatusItem {
  return {
    parentCategoryId: num(r.parentCategoryId ?? r.parent_category_id),
    budget: num(r.budget ?? r.amount ?? r.limit),
    used: num(r.used ?? r.spent ?? r.expense ?? r.actual),
    warnThreshold: num(r.warnThreshold ?? r.warn_threshold ?? r.warnPercent ?? r.threshold, 80),
  };
}

function barColor(ratio: number, budget: number, warn: number): string {
  if (budget <= 0) return 'var(--bk-text-4)';
  if (ratio >= 1) return '#E5484D';
  if (ratio * 100 >= warn) return '#F0A020';
  return '#2E7D63';
}

const ProgressBar: React.FC<{ used: number; budget: number; warn: number }> = ({ used, budget, warn }) => {
  const ratio = budget > 0 ? used / budget : 0;
  const pct = Math.min(100, Math.max(0, ratio * 100));
  return (
    <div className="h-2 rounded-full bg-[var(--bk-fill-2)] overflow-hidden">
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${pct}%`, background: barColor(ratio, budget, warn) }}
      />
    </div>
  );
};

export const BudgetModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { data, currentBookId, parentCategoryMap, showToast } = useLedger();

  const [bookId, setBookId] = useState<number>(currentBookId);
  const [month, setMonth] = useState<string>(() => dayjs().format('YYYY-MM'));
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [statusMap, setStatusMap] = useState<Map<number, BudgetStatusItem>>(new Map());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // 总预算表单
  const [totalAmount, setTotalAmount] = useState('');
  const [totalWarn, setTotalWarn] = useState('80');

  // 分类预算表单
  const [catParentId, setCatParentId] = useState('');
  const [catAmount, setCatAmount] = useState('');
  const [catWarn, setCatWarn] = useState('80');
  const [editingId, setEditingId] = useState<number | null>(null);

  const visibleBooks = data.accountBooks.filter((b) => !b.hide);
  const expenseParents = data.parentCategories
    .filter((p) => !p.hide && !p.isIncome && p.categoryId !== INCOME_PARENT_CATEGORY_ID)
    .slice()
    .sort((a, b) => b.positionWeight - a.positionWeight);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, sRes] = await Promise.all([
        fetch(`/api/budgets?bookId=${bookId}`, { headers: { Accept: 'application/json' } }),
        fetch(`/api/budgets/status?bookId=${bookId}&month=${month}`, { headers: { Accept: 'application/json' } }),
      ]);

      const bJson = bRes.ok ? await bRes.json() : [];
      const sJson = sRes.ok ? await sRes.json() : [];

      const bObj = asRecord(bJson);
      const bList = Array.isArray(bJson) ? bJson : (bObj?.items ?? bObj?.budgets ?? []) as Record<string, unknown>[];
      const list = bList
        .map((r) => normalizeBudget(asRecord(r) ?? {}))
        .filter((b) => b.id > 0 || b.parentCategoryId >= 0);
      setBudgets(list);

      const sObj = asRecord(sJson);
      let sList = Array.isArray(sJson) ? sJson : (sObj?.items ?? sObj?.categories ?? sObj?.list ?? []) as Record<string, unknown>[];
      const map = new Map<number, BudgetStatusItem>();
      for (const raw of sList) {
        const item = normalizeStatusItem(asRecord(raw) ?? {});
        map.set(item.parentCategoryId, item);
      }
      const total = asRecord(sObj?.total);
      if (total) map.set(0, normalizeStatusItem(total));
      setStatusMap(map);

      // 同步表单默认值
      const totalBudget = list.find((b) => b.parentCategoryId === 0);
      setTotalAmount(totalBudget ? String(totalBudget.amount) : '');
      setTotalWarn(totalBudget ? String(totalBudget.warnThreshold) : '80');
    } catch {
      showToast('预算数据加载失败，请确认本地服务在线', 'error');
    } finally {
      setLoading(false);
    }
  }, [bookId, month, showToast]);

  useEffect(() => {
    if (!open) return;
    setBookId(currentBookId);
    setMonth(dayjs().format('YYYY-MM'));
    setEditingId(null);
    setCatParentId('');
    setCatAmount('');
    setCatWarn('80');
  }, [open, currentBookId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const dispatchChanged = () => window.dispatchEvent(new CustomEvent('yimu:budget-changed'));

  const saveBudget = async (payload: {
    id?: number;
    parentCategoryId: number;
    amount: number;
    warnThreshold: number;
  }) => {
    setSaving(true);
    try {
      const res = await fetch('/api/budgets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(payload.id ? { id: payload.id } : {}),
          bookId,
          parentCategoryId: payload.parentCategoryId,
          amount: round2(payload.amount),
          warnThreshold: payload.warnThreshold,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast('预算已保存', 'success');
      dispatchChanged();
      await load();
      return true;
    } catch {
      showToast('预算保存失败', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const removeBudget = async (id: number) => {
    if (!window.confirm('确定删除该预算吗？')) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/budgets/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast('预算已删除', 'success');
      dispatchChanged();
      await load();
    } catch {
      showToast('预算删除失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const submitTotal = async () => {
    const amt = Number(totalAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('请输入有效的月总预算金额', 'error');
      return;
    }
    const existing = budgets.find((b) => b.parentCategoryId === 0);
    const warn = Number(totalWarn);
    await saveBudget({
      ...(existing ? { id: existing.id } : {}),
      parentCategoryId: 0,
      amount: amt,
      warnThreshold: Number.isFinite(warn) && warn > 0 ? warn : 80,
    });
  };

  const submitCategory = async () => {
    const pid = Number(catParentId);
    const amt = Number(catAmount);
    if (!Number.isFinite(pid) || pid <= 0) {
      showToast('请选择一级支出分类', 'error');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('请输入有效的分类预算金额', 'error');
      return;
    }
    const warn = Number(catWarn);
    const ok = await saveBudget({
      ...(editingId ? { id: editingId } : {}),
      parentCategoryId: pid,
      amount: amt,
      warnThreshold: Number.isFinite(warn) && warn > 0 ? warn : 80,
    });
    if (ok) {
      setEditingId(null);
      setCatParentId('');
      setCatAmount('');
      setCatWarn('80');
    }
  };

  const startEdit = (b: Budget) => {
    setEditingId(b.id);
    setCatParentId(String(b.parentCategoryId));
    setCatAmount(String(b.amount));
    setCatWarn(String(b.warnThreshold));
  };

  if (!open) return null;

  const totalStatus = statusMap.get(0) ?? { parentCategoryId: 0, budget: 0, used: 0, warnThreshold: 80 };
  const totalBudgetVal = Number(totalAmount) || 0;
  const used = totalStatus.used;
  const remaining = round2(totalBudgetVal - used);
  const daysInMonth = dayjs(`${month}-01`).daysInMonth();
  const isCurrentMonth = month === dayjs().format('YYYY-MM');
  const daysLeft = isCurrentMonth ? Math.max(1, daysInMonth - dayjs().date() + 1) : daysInMonth;
  const dailyAvailable = remaining > 0 ? round2(remaining / daysLeft) : 0;
  const warnThreshold = Number(totalWarn) || 80;

  const catBudgets = budgets.filter(
    (b) => b.parentCategoryId !== 0 && b.parentCategoryId !== INCOME_PARENT_CATEGORY_ID
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[720px] max-w-[94vw] max-h-[88vh] flex flex-col rounded-[14px] bg-[var(--bk-surface)] shadow-2xl border border-[var(--bk-line)]">
        {/* 头部 */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-[var(--bk-line-2)]">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[var(--bk-primary)]" />
            <h3 className="text-base font-semibold text-[var(--bk-text-1)]">预算管理</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭预算弹窗" className="text-[var(--bk-text-3)] hover:text-[var(--bk-text-1)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 账本 + 月份工具条 */}
        <div className="shrink-0 flex items-center gap-3 px-5 py-2.5 border-b border-[var(--bk-line-2)] bg-[var(--bk-fill-1)]/40">
          <label className="flex items-center gap-1.5 text-xs text-[var(--bk-text-3)]">
            账本
            <select
              value={bookId}
              onChange={(e) => setBookId(Number(e.target.value))}
              className="h-7 px-2 rounded-[7px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] outline-none"
            >
              {visibleBooks.map((b) => (
                <option key={b.accountBookId} value={b.accountBookId}>
                  {b.bookName}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-[var(--bk-text-3)]">
            月份
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value || dayjs().format('YYYY-MM'))}
              className="h-7 px-2 rounded-[7px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] outline-none"
            />
          </label>
          {loading && <span className="text-[11px] text-[var(--bk-text-4)]">加载中…</span>}
        </div>

        {/* 主体 */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5">
          {/* 月总预算卡片 */}
          <section className="rounded-[12px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]/30 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[var(--bk-text-1)]">月总预算</div>
              {budgets.some((b) => b.parentCategoryId === 0) && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const t = budgets.find((b) => b.parentCategoryId === 0);
                    if (t) void removeBudget(t.id);
                  }}
                  className="flex items-center gap-1 text-[11px] text-[var(--color-expense)] hover:opacity-80 disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" /> 删除
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <div className="text-[11px] text-[var(--bk-text-3)] mb-1">预算金额</div>
                <div className="text-base font-bold tabular-nums text-[var(--bk-text-1)]">¥{formatMoney(totalBudgetVal)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--bk-text-3)] mb-1">已用</div>
                <div className="text-base font-bold tabular-nums text-[var(--bk-text-1)]">¥{formatMoney(used)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--bk-text-3)] mb-1">剩余</div>
                <div className={`text-base font-bold tabular-nums ${remaining < 0 ? 'text-[var(--color-expense)]' : 'text-[var(--bk-text-1)]'}`}>
                  ¥{formatMoney(remaining)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--bk-text-3)] mb-1">日均可用（剩 {daysLeft} 天）</div>
                <div className="text-base font-bold tabular-nums text-[var(--bk-text-1)]">¥{formatMoney(dailyAvailable)}</div>
              </div>
            </div>

            <ProgressBar used={used} budget={totalBudgetVal} warn={warnThreshold} />

            {used >= totalBudgetVal && totalBudgetVal > 0 && (
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--color-expense)]">
                <AlertTriangle className="w-3.5 h-3.5" /> 已超出月总预算，请关注支出节奏
              </div>
            )}

            <div className="flex flex-wrap items-end gap-2 pt-1">
              <label className="flex-1 min-w-[140px]">
                <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">金额</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  placeholder="月总预算金额"
                  className="h-8 w-full px-2.5 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] outline-none focus:border-[var(--bk-primary)]"
                />
              </label>
              <label className="w-[120px]">
                <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">预警阈值 %</span>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={totalWarn}
                  onChange={(e) => setTotalWarn(e.target.value)}
                  className="h-8 w-full px-2.5 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] outline-none focus:border-[var(--bk-primary)]"
                />
              </label>
              <button
                type="button"
                disabled={saving}
                onClick={() => void submitTotal()}
                className="h-8 px-4 rounded-[8px] text-xs font-medium bg-[var(--bk-primary)] text-white hover:opacity-90 disabled:opacity-50"
              >
                保存月总预算
              </button>
            </div>
          </section>

          {/* 一级支出分类预算区 */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[var(--bk-text-1)]">一级支出分类预算</div>
              <span className="text-[11px] text-[var(--bk-text-3)]">共 {catBudgets.length} 项</span>
            </div>

            {catBudgets.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-[var(--bk-line)] py-8 text-center text-xs text-[var(--bk-text-4)]">
                暂无分类预算，可在下方添加
              </div>
            ) : (
              <div className="space-y-2">
                {catBudgets.map((b) => {
                  const st = statusMap.get(b.parentCategoryId);
                  const bUsed = st?.used ?? 0;
                  const bBudget = b.amount;
                  const bWarn = b.warnThreshold;
                  const bRemaining = round2(bBudget - bUsed);
                  const catName = parentCategoryMap.get(b.parentCategoryId)?.categoryName ?? `分类 ${b.parentCategoryId}`;
                  return (
                    <div key={b.id} className="rounded-[10px] border border-[var(--bk-line)] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-[var(--bk-text-1)]">{catName}</div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(b)}
                            className="flex items-center gap-1 text-[11px] text-[var(--bk-primary)] hover:opacity-80"
                          >
                            <Pencil className="w-3 h-3" /> {editingId === b.id ? '编辑中' : '编辑'}
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void removeBudget(b.id)}
                            className="flex items-center gap-1 text-[11px] text-[var(--color-expense)] hover:opacity-80 disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" /> 删除
                          </button>
                        </div>
                      </div>
                      <ProgressBar used={bUsed} budget={bBudget} warn={bWarn} />
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--bk-text-3)] tabular-nums">
                        <span>已用 ¥{formatMoney(bUsed)}</span>
                        <span>预算 ¥{formatMoney(bBudget)}</span>
                        <span className={bRemaining < 0 ? 'text-[var(--color-expense)]' : ''}>剩余 ¥{formatMoney(bRemaining)}</span>
                        <span>预警 {bWarn}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 添加/编辑分类预算表单 */}
            <div className="rounded-[10px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]/30 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--bk-text-2)]">
                <Plus className="w-3.5 h-3.5 text-[var(--bk-primary)]" />
                {editingId ? '修改分类预算' : '添加分类预算'}
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex-1 min-w-[150px]">
                  <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">一级分类</span>
                  <select
                    value={catParentId}
                    onChange={(e) => setCatParentId(e.target.value)}
                    className="h-8 w-full px-2 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] outline-none"
                  >
                    <option value="">请选择</option>
                    {expenseParents.map((p) => (
                      <option key={p.categoryId} value={p.categoryId}>
                        {p.categoryName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="w-[120px]">
                  <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">金额</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={catAmount}
                    onChange={(e) => setCatAmount(e.target.value)}
                    className="h-8 w-full px-2 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] outline-none"
                  />
                </label>
                <label className="w-[100px]">
                  <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">预警 %</span>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={catWarn}
                    onChange={(e) => setCatWarn(e.target.value)}
                    className="h-8 w-full px-2 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] outline-none"
                  />
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void submitCategory()}
                  className="h-8 px-4 rounded-[8px] text-xs font-medium bg-[var(--bk-primary)] text-white hover:opacity-90 disabled:opacity-50"
                >
                  {editingId ? '保存修改' : '添加'}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setCatParentId('');
                      setCatAmount('');
                      setCatWarn('80');
                    }}
                    className="h-8 px-3 rounded-[8px] text-xs border border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)]"
                  >
                    取消
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* 底部 */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3 border-t border-[var(--bk-line-2)]">
          <span className="text-[11px] text-[var(--bk-text-4)]">保存/删除后侧栏与统计页将实时刷新</span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-5 rounded-[8px] text-xs font-medium border border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)] hover:text-[var(--bk-primary)]"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
