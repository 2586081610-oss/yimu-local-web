import React, { useCallback, useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { Check, Pencil, Play, Plus, Sparkles, Tag as TagIcon, Trash2, X, Zap } from 'lucide-react';
import { useLedger } from '../../store/LedgerContext';
import { TagPickerPopover } from '../TagPickerPopover';
import { formatMoney, round2 } from '../../utils/format';

/* ------------------------------------------------------------------ *
 * 周期记账模板双栏工作台。
 * 读取端兼容 snake_case / camelCase；推荐模板只创建模板本身，绝不入账。
 * ------------------------------------------------------------------ */

type Frequency = 'monthly' | 'weekly' | 'yearly';
type BillType = 'expense' | 'income';

interface CycleTemplate {
  id: number;
  name: string;
  frequency: Frequency;
  day: number;
  type: BillType;
  amount: number;
  bookId: number;
  assetId: number;
  parentCategoryId: number;
  childCategoryId: number;
  tagIds: number[];
  remark: string;
  notIntoTotal: boolean;
  notIntoBudget: boolean;
  enabled: boolean;
  executedMonth: string;
}

interface Draft {
  name: string;
  frequency: Frequency;
  day: string;
  type: BillType;
  amount: string;
  bookId: number;
  assetId: number;
  parentCategoryId: number;
  childCategoryId: number;
  tagIds: number[];
  remark: string;
  notIntoTotal: boolean;
  notIntoBudget: boolean;
  enabled: boolean;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
}

function strList(v: unknown): number[] {
  if (Array.isArray(v)) {
    return v
      .map((x) => num(typeof x === 'object' ? (asRecord(x)?.tagId ?? asRecord(x)?.id) : x, -1))
      .filter((n) => n > 0);
  }
  return [];
}

function normalizeTemplate(r: Record<string, unknown>): CycleTemplate {
  const freqRaw = String(r.frequency ?? r.freq ?? 'monthly');
  const frequency: Frequency = freqRaw === 'weekly' || freqRaw === 'yearly' ? freqRaw : 'monthly';
  const typeRaw = String(r.type ?? r.billType ?? r.bill_type ?? 'expense').toLowerCase();
  const type: BillType = typeRaw === 'income' || typeRaw === 'in' || typeRaw === '1' ? 'income' : 'expense';
  return {
    id: num(r.id ?? r.templateId ?? r.cycleId),
    name: String(r.name ?? r.templateName ?? '未命名模板'),
    frequency,
    day: Math.min(31, Math.max(1, num(r.day ?? r.executeDay ?? r.execute_day ?? r.dayOfMonth, 1))),
    type,
    amount: num(r.amount ?? r.money),
    bookId: num(r.bookId ?? r.book_id),
    assetId: num(r.assetId ?? r.asset_id),
    parentCategoryId: num(r.parentCategoryId ?? r.parent_category_id),
    childCategoryId: num(r.childCategoryId ?? r.child_category_id),
    tagIds: strList(r.tagIds ?? r.tag_ids ?? r.tags),
    remark: String(r.remark ?? r.note ?? ''),
    notIntoTotal: Boolean(r.notIntoTotal ?? r.not_into_total),
    notIntoBudget: Boolean(r.notIntoBudget ?? r.not_into_budget),
    enabled: r.enabled === undefined ? true : Boolean(r.enabled),
    executedMonth: String(r.executedMonth ?? r.executed_month ?? r.lastExecuted ?? r.last_executed ?? ''),
  };
}

interface PayloadSource {
  name: string;
  frequency: Frequency;
  day: number | string;
  type: BillType;
  amount: number | string;
  bookId: number;
  assetId: number;
  parentCategoryId: number;
  childCategoryId: number;
  tagIds: number[];
  remark: string;
  notIntoTotal: boolean;
  notIntoBudget: boolean;
  enabled: boolean;
}

function toPayload(t: PayloadSource): Record<string, unknown> {
  return {
    name: t.name,
    frequency: t.frequency,
    day: Number(t.day),
    type: t.type,
    amount: round2(Number(t.amount) || 0),
    bookId: t.bookId,
    assetId: t.assetId,
    parentCategoryId: t.parentCategoryId,
    childCategoryId: t.childCategoryId,
    tagIds: t.tagIds,
    remark: t.remark,
    notIntoTotal: t.notIntoTotal,
    notIntoBudget: t.notIntoBudget,
    enabled: t.enabled,
  };
}

function emptyDraft(bookId: number): Draft {
  return {
    name: '',
    frequency: 'monthly',
    day: '1',
    type: 'expense',
    amount: '',
    bookId,
    assetId: 0,
    parentCategoryId: 0,
    childCategoryId: 0,
    tagIds: [],
    remark: '',
    notIntoTotal: false,
    notIntoBudget: false,
    enabled: true,
  };
}

function draftFromTemplate(t: CycleTemplate): Draft {
  return {
    name: t.name,
    frequency: t.frequency,
    day: String(t.day),
    type: t.type,
    amount: String(t.amount),
    bookId: t.bookId,
    assetId: t.assetId,
    parentCategoryId: t.parentCategoryId,
    childCategoryId: t.childCategoryId,
    tagIds: [...t.tagIds],
    remark: t.remark,
    notIntoTotal: t.notIntoTotal,
    notIntoBudget: t.notIntoBudget,
    enabled: t.enabled,
  };
}

const inputCls =
  'h-8 w-full px-2.5 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] outline-none focus:border-[var(--bk-primary)]';

const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({
  label,
  children,
  className = '',
}) => (
  <label className={`block ${className}`}>
    <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">{label}</span>
    {children}
  </label>
);

export const CycleTemplatesModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const {
    data,
    currentBookId,
    parentCategoryMap,
    childCategoryMap,
    assetMap,
    refreshAll,
    showToast,
  } = useLedger();

  const [templates, setTemplates] = useState<CycleTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(currentBookId));
  const [tagPickerOpen, setTagPickerOpen] = useState(false);

  const visibleBooks = data.accountBooks.filter((b) => !b.hide);
  const accounts = data.assets.filter((a) => !a.hide);
  const expenseParents = data.parentCategories
    .filter((p) => !p.hide)
    .slice()
    .sort((a, b) => b.positionWeight - a.positionWeight);
  const childrenOf = (pid: number) =>
    data.childCategories
      .filter((c) => c.parentCategoryId === pid && !c.hide)
      .slice()
      .sort((a, b) => b.positionWeight - a.positionWeight);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/cycles', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const obj = asRecord(json);
      const list = Array.isArray(json) ? json : (obj?.items ?? obj?.templates ?? obj?.cycles ?? []) as Record<string, unknown>[];
      setTemplates(list.map((r) => normalizeTemplate(asRecord(r) ?? {})));
    } catch {
      showToast('周期模板加载失败，请确认本地服务在线', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!open) return;
    setDraft(emptyDraft(currentBookId));
    setEditingId(null);
    setTagPickerOpen(false);
    void load();
  }, [open, currentBookId, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (tagPickerOpen) setTagPickerOpen(false);
        else onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, tagPickerOpen]);

  const patchDraft = (patch: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...patch }));

  const newTemplate = () => {
    setEditingId(null);
    setDraft(emptyDraft(currentBookId));
    setTagPickerOpen(false);
  };

  const editTemplate = (t: CycleTemplate) => {
    setEditingId(t.id);
    setDraft(draftFromTemplate(t));
    setTagPickerOpen(false);
  };

  const saveTemplate = async () => {
    if (!draft.name.trim()) {
      showToast('请填写模板名称', 'error');
      return;
    }
    const day = Math.min(31, Math.max(1, num(draft.day, 1)));
    setBusy(true);
    try {
      const payload = { ...toPayload(draft), day };
      const url = editingId ? `/api/cycles/${editingId}` : '/api/cycles';
      const res = await fetch(url, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast(editingId ? '模板已更新' : '模板已创建', 'success');
      setEditingId(null);
      setDraft(emptyDraft(currentBookId));
      await load();
    } catch {
      showToast('模板保存失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeNow = async (t: CycleTemplate) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/cycles/${t.id}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast(`「${t.name}」已立即入账`, 'success');
      await refreshAll();
      await load();
    } catch {
      showToast('立即入账失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeDue = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/cycles/execute-due', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = asRecord(await res.json());
      const count = num(json?.executed ?? json?.count ?? json?.createdBills ?? json?.executedCount);
      showToast(`已入账 ${count} 项本月到期模板`, 'success');
      await refreshAll();
      await load();
    } catch {
      showToast('一键入账失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleEnabled = async (t: CycleTemplate) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/cycles/${t.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...toPayload(t), enabled: !t.enabled }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast(t.enabled ? '模板已停用' : '模板已启用', 'success');
      await load();
    } catch {
      showToast('启用状态更新失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const deleteTemplate = async (t: CycleTemplate) => {
    if (!window.confirm(`确定删除模板「${t.name}」吗？此操作不会回滚已生成的账单。`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/cycles/${t.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast('模板已删除', 'success');
      if (editingId === t.id) newTemplate();
      await load();
    } catch {
      showToast('模板删除失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const matchAsset = (keywords: string[]): number => {
    for (const kw of keywords) {
      const found = accounts.find((a) => a.assetName.toLowerCase().includes(kw.toLowerCase()));
      if (found) return found.assetId;
    }
    return 0;
  };

  const importRecommended = async () => {
    const recommendations: Array<Omit<CycleTemplate, 'id' | 'amount' | 'executedMonth'>> = [
      {
        name: '住房公积金',
        frequency: 'monthly',
        day: 7,
        type: 'income',
        bookId: currentBookId,
        assetId: matchAsset(['公积金']),
        parentCategoryId: 9,
        childCategoryId: 902,
        tagIds: [],
        remark: '每月 7 号 · 住房公积金',
        notIntoTotal: false,
        notIntoBudget: true,
        enabled: false,
      },
      {
        name: '工资到账(工资储蓄卡)',
        frequency: 'monthly',
        day: 10,
        type: 'income',
        bookId: currentBookId,
        assetId: matchAsset(['工资储蓄卡', '储蓄卡']),
        parentCategoryId: 9,
        childCategoryId: 904,
        tagIds: [],
        remark: '每月 10 号 · 工资到账(工资储蓄卡)',
        notIntoTotal: false,
        notIntoBudget: true,
        enabled: false,
      },
    ];

    setBusy(true);
    let created = 0;
    let prefilled = 0;
    try {
      for (const rec of recommendations) {
        const existing = templates.find((t) => t.name.includes(rec.name) || rec.name.includes(t.name));
        if (existing) {
          setEditingId(existing.id);
          setDraft(draftFromTemplate(existing));
          prefilled += 1;
          continue;
        }
        // 只创建模板，金额留空、默认停用，绝不自动入账/生成假账单
        const res = await fetch('/api/cycles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...toPayload({ ...rec, amount: 0 }), remark: `${rec.remark}（请补全金额后启用）` }),
        });
        if (res.ok) created += 1;
      }
      await load();
      showToast(
        `已创建 ${created} 个推荐模板${prefilled ? `，${prefilled} 个已存在并预填到编辑器` : ''}（默认停用，请补全金额后启用；未生成任何账单）`,
        'success'
      );
    } catch {
      showToast('导入推荐模板失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const currentMonth = dayjs().format('YYYY-MM');
  const cycleLabel = (t: CycleTemplate) => {
    if (t.frequency === 'weekly') return `每周 ${['日', '一', '二', '三', '四', '五', '六'][t.day % 7]}`;
    if (t.frequency === 'yearly') return `每年 ${t.day} 号`;
    return `每月 ${t.day} 号`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[1100px] max-w-[96vw] h-[82vh] flex flex-col rounded-[14px] bg-[var(--bk-surface)] shadow-2xl border border-[var(--bk-line)]">
        {/* 头部 */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3 border-b border-[var(--bk-line-2)]">
          <div>
            <h3 className="text-base font-semibold text-[var(--bk-text-1)]">周期记账模板</h3>
            <div className="text-[11px] text-[var(--bk-text-3)] mt-0.5">固定收支自动排期 · 手动确认入账，绝不暗中生成账单</div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭周期模板弹窗" className="text-[var(--bk-text-3)] hover:text-[var(--bk-text-1)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 双栏 */}
        <div className="flex-1 min-h-0 flex">
          {/* 左栏：模板列表 */}
          <div className="w-[44%] shrink-0 flex flex-col border-r border-[var(--bk-line)]">
            <div className="shrink-0 flex flex-wrap gap-1.5 px-3 py-2.5 border-b border-[var(--bk-line-2)] bg-[var(--bk-fill-1)]/40">
              <button
                type="button"
                onClick={newTemplate}
                className="h-7 px-2.5 rounded-[7px] text-[11px] font-medium bg-[var(--bk-primary)] text-white hover:opacity-90 flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> 新建模板
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void executeDue()}
                className="h-7 px-2.5 rounded-[7px] text-[11px] font-medium bg-[#E6F7F2] text-[#2E7D63] hover:opacity-90 disabled:opacity-50 flex items-center gap-1"
              >
                <Zap className="w-3 h-3" /> 一键入账本月到期项
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void importRecommended()}
                className="h-7 px-2.5 rounded-[7px] text-[11px] font-medium border border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)] hover:text-[var(--bk-primary)] disabled:opacity-50 flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" /> 导入推荐模板
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-2">
              {loading ? (
                <div className="py-16 text-center text-xs text-[var(--bk-text-4)]">加载中…</div>
              ) : templates.length === 0 ? (
                <div className="py-16 text-center text-xs text-[var(--bk-text-4)]">
                  暂无周期模板，点击「新建模板」或「导入推荐模板」开始
                </div>
              ) : (
                templates.map((t) => {
                  const executed = t.executedMonth === currentMonth;
                  const catText = parentCategoryMap.get(t.parentCategoryId)?.categoryName ?? '未分类';
                  const childText = childCategoryMap.get(t.childCategoryId)?.categoryName;
                  const assetName = t.assetId > 0 ? assetMap.get(t.assetId)?.assetName ?? '未知账户' : '未指定账户';
                  const amountColor = t.type === 'income' ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]';
                  return (
                    <div
                      key={t.id}
                      className={`rounded-[10px] border p-3 space-y-2 transition-colors ${
                        editingId === t.id
                          ? 'border-[var(--bk-primary)] bg-[var(--bk-primary)]/5'
                          : 'border-[var(--bk-line)] hover:border-[var(--bk-primary)]/50'
                      } ${!t.enabled ? 'opacity-60' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--bk-text-1)] truncate">{t.name}</div>
                          <div className="text-[11px] text-[var(--bk-text-3)] mt-0.5">
                            {cycleLabel(t)} · {t.type === 'income' ? '收入' : '支出'}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                            executed ? 'bg-[#E6F7F2] text-[#2E7D63]' : 'bg-[#FFF3E8] text-[#E07A00]'
                          }`}
                        >
                          {executed ? '本月已入账' : '本月待入账'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className={`text-sm font-bold tabular-nums ${amountColor}`}>
                          {t.type === 'income' ? '+' : '-'}¥{formatMoney(t.amount)}
                        </div>
                        <div className="text-[11px] text-[var(--bk-text-3)] truncate">
                          {catText}{childText ? ` / ${childText}` : ''} · {assetName}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--bk-line-2)]">
                        <label className="flex items-center gap-1 text-[11px] text-[var(--bk-text-3)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={t.enabled}
                            onChange={() => void toggleEnabled(t)}
                            className="accent-[var(--bk-primary)] w-3.5 h-3.5"
                          />
                          启用
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void executeNow(t)}
                            className="flex items-center gap-1 text-[11px] font-medium text-[#2E7D63] hover:opacity-80 disabled:opacity-50"
                          >
                            <Play className="w-3 h-3" /> 立即入账
                          </button>
                          <button
                            type="button"
                            onClick={() => editTemplate(t)}
                            className="flex items-center gap-1 text-[11px] text-[var(--bk-primary)] hover:opacity-80"
                          >
                            <Pencil className="w-3 h-3" /> 编辑
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deleteTemplate(t)}
                            className="flex items-center gap-1 text-[11px] text-[var(--color-expense)] hover:opacity-80 disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" /> 删除
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 右栏：模板编辑器 */}
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="shrink-0 flex items-center justify-between px-4 py-2.5 border-b border-[var(--bk-line-2)]">
              <div className="text-xs font-semibold text-[var(--bk-text-1)]">
                {editingId ? '编辑模板' : '新建模板'}
                {editingId && (
                  <button
                    type="button"
                    onClick={newTemplate}
                    className="ml-2 text-[11px] font-normal text-[var(--bk-text-3)] hover:text-[var(--bk-primary)]"
                  >
                    取消编辑
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveTemplate()}
                className="h-7 px-3 rounded-[7px] text-[11px] font-medium bg-[var(--bk-primary)] text-white hover:opacity-90 disabled:opacity-50"
              >
                {editingId ? '保存修改' : '保存模板'}
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
              <Field label="模板名称">
                <input
                  value={draft.name}
                  onChange={(e) => patchDraft({ name: e.target.value })}
                  placeholder="如：每月房租"
                  className={inputCls}
                />
              </Field>

              <div className="grid grid-cols-3 gap-2">
                <Field label="频率">
                  <select
                    value={draft.frequency}
                    onChange={(e) => patchDraft({ frequency: e.target.value as Frequency })}
                    className={inputCls}
                  >
                    <option value="monthly">每月</option>
                    <option value="weekly">每周</option>
                    <option value="yearly">每年</option>
                  </select>
                </Field>
                <Field label="执行日（1~31）">
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={draft.day}
                    onChange={(e) => patchDraft({ day: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="收支类型">
                  <select
                    value={draft.type}
                    onChange={(e) => patchDraft({ type: e.target.value as BillType })}
                    className={inputCls}
                  >
                    <option value="expense">支出</option>
                    <option value="income">收入</option>
                  </select>
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Field label="金额">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.amount}
                    onChange={(e) => patchDraft({ amount: e.target.value })}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </Field>
                <Field label="账本">
                  <select
                    value={draft.bookId}
                    onChange={(e) => patchDraft({ bookId: Number(e.target.value) })}
                    className={inputCls}
                  >
                    {visibleBooks.map((b) => (
                      <option key={b.accountBookId} value={b.accountBookId}>
                        {b.bookName}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <Field label="账户">
                <select
                  value={draft.assetId}
                  onChange={(e) => patchDraft({ assetId: Number(e.target.value) })}
                  className={inputCls}
                >
                  <option value={0}>未指定账户</option>
                  {accounts.map((a) => (
                    <option key={a.assetId} value={a.assetId}>
                      {a.assetName}
                    </option>
                  ))}
                </select>
              </Field>

              <div className="grid grid-cols-2 gap-2">
                <Field label="一级分类">
                  <select
                    value={draft.parentCategoryId}
                    onChange={(e) => patchDraft({ parentCategoryId: Number(e.target.value), childCategoryId: 0 })}
                    className={inputCls}
                  >
                    <option value={0}>未分类</option>
                    {expenseParents.map((p) => (
                      <option key={p.categoryId} value={p.categoryId}>
                        {p.categoryName}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="二级分类">
                  <select
                    value={draft.childCategoryId}
                    onChange={(e) => patchDraft({ childCategoryId: Number(e.target.value) })}
                    className={inputCls}
                  >
                    <option value={0}>无</option>
                    {childrenOf(draft.parentCategoryId).map((c) => (
                      <option key={c.categoryId} value={c.categoryId}>
                        {c.categoryName}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {/* 标签 */}
              <div>
                <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">标签</span>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setTagPickerOpen((v) => !v)}
                    className="h-8 w-full px-2.5 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] flex items-center gap-1.5 hover:border-[var(--bk-primary)]"
                  >
                    <TagIcon className="w-3.5 h-3.5 text-[var(--bk-primary)]" />
                    {draft.tagIds.length ? `已选 ${draft.tagIds.length} 个标签` : '选择标签'}
                  </button>
                  <TagPickerPopover
                    tags={data.tags}
                    selectedTagIds={draft.tagIds}
                    onChange={(ids) => patchDraft({ tagIds: ids })}
                    open={tagPickerOpen}
                    onClose={() => setTagPickerOpen(false)}
                  />
                </div>
              </div>

              <Field label="备注">
                <input
                  value={draft.remark}
                  onChange={(e) => patchDraft({ remark: e.target.value })}
                  placeholder="可选备注"
                  className={inputCls}
                />
              </Field>

              <div className="space-y-2 pt-1">
                <label className="flex items-center justify-between px-3 py-2 rounded-[8px] bg-[var(--bk-fill-1)] cursor-pointer">
                  <span className="text-xs text-[var(--bk-text-2)]">不计入收支统计</span>
                  <input
                    type="checkbox"
                    checked={draft.notIntoTotal}
                    onChange={(e) => patchDraft({ notIntoTotal: e.target.checked })}
                    className="accent-[var(--bk-primary)] w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between px-3 py-2 rounded-[8px] bg-[var(--bk-fill-1)] cursor-pointer">
                  <span className="text-xs text-[var(--bk-text-2)]">不计入预算</span>
                  <input
                    type="checkbox"
                    checked={draft.notIntoBudget}
                    onChange={(e) => patchDraft({ notIntoBudget: e.target.checked })}
                    className="accent-[var(--bk-primary)] w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between px-3 py-2 rounded-[8px] bg-[var(--bk-fill-1)] cursor-pointer">
                  <span className="text-xs text-[var(--bk-text-2)] flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-[var(--bk-primary)]" /> 启用该模板
                  </span>
                  <input
                    type="checkbox"
                    checked={draft.enabled}
                    onChange={(e) => patchDraft({ enabled: e.target.checked })}
                    className="accent-[var(--bk-primary)] w-4 h-4"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
