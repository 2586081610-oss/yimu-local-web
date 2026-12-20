import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Braces,
  Check,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useLedger } from '../../store/LedgerContext';
import { TagPickerPopover, resolveTagHex } from '../TagPickerPopover';

/* ------------------------------------------------------------------ *
 * 本地类型：后端 /api/rules 契约仍在演进，全部做防御式归一化。
 * ------------------------------------------------------------------ */
type MatchField = 'all' | 'remark' | 'location' | 'category' | 'asset' | 'order';
type MatchMode = 'contains' | 'regex';
type Direction = 'all' | 'expense' | 'income';
type TriState = 'keep' | 'exclude' | 'include';

interface RuleDraft {
  id?: number;
  name: string;
  priority: number;
  enabled: boolean;
  matchField: MatchField;
  matchMode: MatchMode;
  pattern: string;
  direction: Direction;
  amountMin: string;
  amountMax: string;
  assetIds: number[];
  actionParentId: number;
  actionChildId: number;
  addTagIds: number[];
  notIntoTotal: TriState;
  notIntoBudget: TriState;
  hitCount: number;
}

interface PreviewRow {
  billId: number;
  remark: string;
  ruleName: string;
  oldParentId: number;
  oldChildId: number;
  newParentId: number;
  newChildId: number;
  addedTagIds: number[];
  flagChanges: string[];
}

interface PreviewResult {
  hitCount: number;
  totalScanned: number;
  rows: PreviewRow[];
}

/** 仅用于把预览样例中的分类/标签名称还原成 ID */
interface PreviewLookup {
  parentCategoryMap: ReadonlyMap<number, { categoryId: number; categoryName: string }>;
  childCategoryMap: ReadonlyMap<number, { categoryId: number; categoryName: string }>;
  tagMap: ReadonlyMap<number, { tagId: number; tagName: string }>;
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
function numList(v: unknown): number[] {
  return arr(v)
    .map((x) => num(x, NaN))
    .filter((n) => Number.isFinite(n) && n > 0);
}
function triState(v: unknown): TriState {
  if (v === undefined || v === null || v === '') return 'keep';
  if (v === true || v === 'exclude' || v === 'not_count' || v === '1') return 'exclude';
  if (v === false || v === 'include' || v === 'count' || v === '0') return 'include';
  return 'keep';
}
function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  const s = str(v);
  return (allowed as readonly string[]).includes(s) ? (s as T) : fallback;
}

const MATCH_FIELDS: Array<{ value: MatchField; label: string }> = [
  { value: 'all', label: '全部文本' },
  { value: 'remark', label: '备注' },
  { value: 'location', label: '地点' },
  { value: 'category', label: '分类' },
  { value: 'asset', label: '账户' },
  { value: 'order', label: '订单SKU' },
];
const DIRECTIONS: Array<{ value: Direction; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' },
];
const TRI_OPTIONS: Array<{ value: TriState; label: string }> = [
  { value: 'keep', label: '保持不变' },
  { value: 'exclude', label: '不计入' },
  { value: 'include', label: '计入' },
];
const TRI_SHORT: Record<TriState, string> = { keep: '不变', exclude: '不计入', include: '计入' };

function normalizeRule(raw: unknown): RuleDraft {
  const r = asRecord(raw);
  const idVal = pick(r, 'id', 'ruleId', 'rule_id');
  const amountMin = pick(r, 'amountMin', 'amount_min', 'minAmount', 'min_amount');
  const amountMax = pick(r, 'amountMax', 'amount_max', 'maxAmount', 'max_amount');
  const rawMode = pick(r, 'matchMode', 'match_mode', 'mode');
  const matchMode: MatchMode =
    rawMode !== undefined
      ? oneOf<MatchMode>(rawMode, ['contains', 'regex'], 'contains')
      : boolVal(pick(r, 'is_regex', 'isRegex'))
      ? 'regex'
      : 'contains';
  const rawAssets = pick(r, 'assetIds', 'asset_ids', 'limitAssets', 'asset_id');
  const assetIds = numList(rawAssets);
  if (assetIds.length === 0 && num(rawAssets, 0) > 0) assetIds.push(num(rawAssets));
  return {
    id: idVal !== undefined ? num(idVal, 0) || undefined : undefined,
    name: str(pick(r, 'name', 'ruleName', 'rule_name'), '未命名规则'),
    priority: num(pick(r, 'priority', 'positionWeight'), 0),
    enabled: boolVal(pick(r, 'enabled', 'isEnabled', 'active', 'status')),
    matchField: oneOf<MatchField>(
      pick(r, 'matchField', 'match_field', 'field'),
      ['all', 'remark', 'location', 'category', 'asset', 'order'],
      'all'
    ),
    matchMode,
    pattern: str(pick(r, 'pattern', 'content', 'keyword', 'expression')),
    direction: oneOf<Direction>(pick(r, 'direction', 'flow', 'incomeExpense'), ['all', 'expense', 'income'], 'all'),
    amountMin: amountMin === undefined || amountMin === null || amountMin === '' ? '' : String(amountMin),
    amountMax: amountMax === undefined || amountMax === null || amountMax === '' ? '' : String(amountMax),
    assetIds,
    actionParentId: num(
      pick(r, 'actionParentId', 'action_parent_id', 'targetParentId', 'action_parent_category_id'),
      0
    ),
    actionChildId: num(
      pick(r, 'actionChildId', 'action_child_id', 'targetChildId', 'action_child_category_id'),
      0
    ),
    addTagIds: numList(pick(r, 'addTagIds', 'add_tag_ids', 'tagIds', 'action_tag_ids', 'actionTagIds')),
    notIntoTotal: triState(pick(r, 'notIntoTotal', 'not_into_total', 'action_not_into_total')),
    notIntoBudget: triState(pick(r, 'notIntoBudget', 'not_into_budget', 'action_not_into_budget')),
    hitCount: num(pick(r, 'hitCount', 'hit_count', 'matchCount', 'matched_count'), 0),
  };
}

/** 后端 oldCategory/newCategory 可能是 { parent_category_id, child_category_id } 或名称字符串 */
function categoryIds(v: unknown, lookup?: PreviewLookup): [number, number] {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    return [
      num(pick(o, 'parent_category_id', 'parentCategoryId', 'parent_id', 'parentId'), 0),
      num(pick(o, 'child_category_id', 'childCategoryId', 'child_id', 'childId'), 0),
    ];
  }
  const s = str(v).trim();
  if (!s) return [0, 0];
  if (/^\d+$/.test(s)) return [num(s), 0];
  const parts = s.split(/[\/>·\-—]/).map((x) => x.trim()).filter(Boolean);
  let parentId = 0;
  let childId = 0;
  if (lookup && parts.length > 0) {
    for (const c of lookup.parentCategoryMap.values()) {
      if (c.categoryName === parts[0] || c.categoryName.includes(parts[0])) { parentId = c.categoryId; break; }
    }
    if (parts.length > 1) {
      for (const c of lookup.childCategoryMap.values()) {
        if (c.categoryName === parts[1] || c.categoryName.includes(parts[1])) { childId = c.categoryId; break; }
      }
    }
  }
  return [parentId, childId];
}

/** 后端 addedTags 可能是 ID 数组，也可能是名称字符串 */
function addedTagIds(v: unknown, lookup?: PreviewLookup): number[] {
  if (Array.isArray(v)) {
    const ids = numList(v);
    if (ids.length > 0) return ids;
    return v
      .map((x) => str(x).trim())
      .map((name) => {
        if (!lookup) return 0;
        for (const t of lookup.tagMap.values()) {
          if (t.tagName === name || t.tagName.includes(name)) return t.tagId;
        }
        return 0;
      })
      .filter((n) => n > 0);
  }
  const s = str(v).trim();
  if (!s) return [];
  const numeric = s.match(/\d+/g);
  if (numeric) return numeric.map(Number).filter((n) => n > 0);
  if (!lookup) return [];
  return s
    .split(/[,，、\s]+/)
    .map((name) => {
      for (const t of lookup.tagMap.values()) {
        if (t.tagName === name || t.tagName.includes(name)) return t.tagId;
      }
      return 0;
    })
    .filter((n) => n > 0);
}

function normalizePreviewRow(raw: unknown, lookup?: PreviewLookup): PreviewRow {
  const r = asRecord(raw);
  const [oldParentId, oldChildId] = categoryIds(pick(r, 'oldCategory', 'old_category', 'before'), lookup);
  const [newParentId, newChildId] = categoryIds(pick(r, 'newCategory', 'new_category', 'after'), lookup);
  const flags = arr(pick(r, 'flagChanges', 'flag_changes', 'changes'))
    .map((f) => str(f))
    .filter(Boolean);
  if (flags.length === 0) {
    const nt = pick(r, 'setNotIntoTotal', 'action_not_into_total');
    const nb = pick(r, 'setNotIntoBudget', 'action_not_into_budget');
    if (nt !== undefined && nt !== null && nt !== '') flags.push(`不计入收支 → ${TRI_SHORT[triState(nt)]}`);
    if (nb !== undefined && nb !== null && nb !== '') flags.push(`不计入预算 → ${TRI_SHORT[triState(nb)]}`);
  }
  return {
    billId: num(pick(r, 'billId', 'bill_id', 'id')),
    remark: str(pick(r, 'remark', 'billRemark', 'bill_remark', 'note', 'description'), '（无备注）'),
    ruleName: str(pick(r, 'ruleName', 'rule_name'), '—'),
    oldParentId,
    oldChildId,
    newParentId,
    newChildId,
    addedTagIds: addedTagIds(pick(r, 'addedTags', 'added_tags', 'addTagIds', 'add_tag_ids'), lookup),
    flagChanges: flags,
  };
}

/** 后端 /api/rules/preview 返回 { matchedCount, totalScanned, samples } */
function normalizePreview(raw: unknown, lookup?: PreviewLookup): PreviewResult {
  const rec = asRecord(raw);
  const rows = arr(pick(rec, 'samples', 'items', 'rows', 'results', 'preview')).map((x) =>
    normalizePreviewRow(x, lookup)
  );
  const hitCount = num(pick(rec, 'matchedCount', 'matched_count', 'hitCount', 'hit_count', 'matched', 'total'), rows.length);
  const totalScanned = num(pick(rec, 'totalScanned', 'total_scanned', 'scanned'), hitCount);
  return { hitCount, totalScanned, rows };
}

/** 精确对齐 ledger.mjs normalizeAutoRulePayload 接受的字段 */
function rulePayload(d: RuleDraft): Record<string, unknown> {
  const amountMin = d.amountMin.trim() === '' ? null : Number(d.amountMin);
  const amountMax = d.amountMax.trim() === '' ? null : Number(d.amountMax);
  return {
    name: d.name,
    enabled: d.enabled,
    priority: d.priority,
    match_field: d.matchField,
    pattern: d.pattern,
    is_regex: d.matchMode === 'regex',
    direction: d.direction,
    min_amount: amountMin,
    max_amount: amountMax,
    asset_id: d.assetIds[0] ?? 0,
    action_parent_category_id: d.actionParentId,
    action_child_category_id: d.actionChildId,
    action_tag_ids: d.addTagIds,
    action_not_into_total: d.notIntoTotal === 'keep' ? null : d.notIntoTotal === 'exclude' ? 1 : 0,
    action_not_into_budget: d.notIntoBudget === 'keep' ? null : d.notIntoBudget === 'exclude' ? 1 : 0,
  };
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as Record<string, unknown>;
    return str(body.error ?? body.message, fallback);
  } catch {
    return fallback;
  }
}

export const AutoRulesModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const {
    data,
    currentBookId,
    parentCategoryMap,
    childCategoryMap,
    tagMap,
    refreshAll,
    showToast,
  } = useLedger();

  const [rules, setRules] = useState<RuleDraft[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState<RuleDraft>(() => normalizeRule({}));
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState<'preview' | 'save' | 'apply' | 'applyAll' | null>(null);

  const loadRules = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/api/rules', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(await readError(res, `加载规则失败 HTTP ${res.status}`));
      const json = (await res.json()) as unknown;
      const rawList = Array.isArray(json) ? json : arr(pick(asRecord(json), 'items', 'rules', 'data'));
      const list = rawList.map(normalizeRule).sort((a, b) => b.priority - a.priority);
      setRules(list);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '规则服务不可用（离线）');
      setRules([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void loadRules();
  }, [open, loadRules]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const patchDraft = (patch: Partial<RuleDraft>) => setDraft((prev) => ({ ...prev, ...patch }));

  const catName = useCallback(
    (parentId: number, childId: number) => {
      const p = parentCategoryMap.get(parentId)?.categoryName;
      const c = childCategoryMap.get(childId)?.categoryName;
      if (p && c) return `${p} / ${c}`;
      return p || c || '未指定';
    },
    [parentCategoryMap, childCategoryMap]
  );

  const visibleParents = useMemo(
    () => data.parentCategories.filter((p) => !p.hide).sort((a, b) => b.positionWeight - a.positionWeight),
    [data.parentCategories]
  );
  const visibleChildren = useMemo(
    () => data.childCategories.filter((c) => !c.hide && c.parentCategoryId === draft.actionParentId),
    [data.childCategories, draft.actionParentId]
  );
  const visibleAssets = useMemo(() => data.assets.filter((a) => !a.hide), [data.assets]);

  const handleNew = () => {
    setDraft(normalizeRule({ priority: rules.length + 1, enabled: true }));
    setPreview(null);
    setTagPickerOpen(false);
  };

  const handleEdit = (r: RuleDraft) => {
    setDraft({ ...r });
    setPreview(null);
    setTagPickerOpen(false);
  };

  const toggleRule = async (r: RuleDraft) => {
    if (!r.id) return;
    try {
      const res = await fetch(`/api/rules/${r.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rulePayload(r), enabled: !r.enabled }),
      });
      if (!res.ok) throw new Error(await readError(res, `HTTP ${res.status}`));
      setRules((prev) => prev.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)));
      showToast(r.enabled ? `规则「${r.name}」已停用` : `规则「${r.name}」已启用`, 'success');
    } catch (e) {
      showToast(`切换启用状态失败：${e instanceof Error ? e.message : '未知错误'}`, 'error');
    }
  };

  const moveRule = async (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= rules.length) return;
    const cur = rules[index];
    const other = rules[target];
    if (!cur.id || !other.id) return;
    const next = rules.slice();
    next[index] = { ...cur, priority: other.priority };
    next[target] = { ...other, priority: cur.priority };
    next.sort((a, b) => b.priority - a.priority);
    setRules(next);
    try {
      const resList = await Promise.all([
        fetch(`/api/rules/${cur.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rulePayload(next.find((x) => x.id === cur.id)!)),
        }),
        fetch(`/api/rules/${other.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rulePayload(next.find((x) => x.id === other.id)!)),
        }),
      ]);
      if (resList.some((r) => !r.ok)) throw new Error('HTTP 错误');
      showToast('优先级已更新', 'success');
    } catch {
      showToast('优先级更新失败，已回滚', 'error');
      await loadRules();
    }
  };

  const deleteRule = async (r: RuleDraft) => {
    if (!r.id) return;
    if (!window.confirm(`确认删除规则「${r.name}」？此操作不可恢复。`)) return;
    try {
      const res = await fetch(`/api/rules/${r.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(await readError(res, `HTTP ${res.status}`));
      await loadRules();
      if (draft.id === r.id) handleNew();
      showToast('规则已删除', 'success');
    } catch (e) {
      showToast(`删除失败：${e instanceof Error ? e.message : '未知错误'}`, 'error');
    }
  };

  const handlePreview = async () => {
    setBusy('preview');
    try {
      const res = await fetch('/api/rules/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rule: rulePayload(draft), bookId: currentBookId }),
      });
      if (!res.ok) throw new Error(await readError(res, `HTTP ${res.status}`));
      const result = normalizePreview(await res.json(), { parentCategoryMap, childCategoryMap, tagMap });
      setPreview(result);
      showToast(`试跑完成：扫描 ${result.totalScanned} 笔，命中 ${result.hitCount} 笔`, 'info');
    } catch (e) {
      setPreview(null);
      showToast(`试跑失败：${e instanceof Error ? e.message : '未知错误'}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async () => {
    if (!draft.pattern.trim()) {
      showToast('请填写匹配内容', 'error');
      return;
    }
    setBusy('save');
    try {
      const isEdit = draft.id !== undefined;
      const res = await fetch(isEdit ? `/api/rules/${draft.id}` : '/api/rules', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rulePayload(draft)),
      });
      if (!res.ok) throw new Error(await readError(res, `HTTP ${res.status}`));
      let savedId = draft.id;
      try {
        const saved = asRecord(await res.json());
        const idVal = pick(saved, 'id', 'ruleId', 'rule_id');
        if (idVal !== undefined) savedId = num(idVal, savedId ?? 0);
      } catch {
        /* 后端可能不返回 body */
      }
      setDraft((prev) => ({ ...prev, id: savedId }));
      await loadRules();
      await refreshAll();
      showToast(isEdit ? '规则已更新' : '规则已创建', 'success');
    } catch (e) {
      showToast(`保存失败：${e instanceof Error ? e.message : '未知错误'}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const applyRules = async (ruleId?: number) => {
    setBusy(ruleId ? 'apply' : 'applyAll');
    try {
      const res = await fetch('/api/rules/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ruleId ? { ruleId } : {}),
      });
      if (!res.ok) throw new Error(await readError(res, `HTTP ${res.status}`));
      await refreshAll();
      await loadRules();
      showToast(ruleId ? '已应用该规则' : '已应用全部启用规则', 'success');
    } catch (e) {
      showToast(`应用失败：${e instanceof Error ? e.message : '未知错误'}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const tagChips = (ids: number[]) => {
    if (ids.length === 0) return <span className="text-[var(--bk-text-4)]">—</span>;
    return (
      <span className="inline-flex flex-wrap gap-1">
        {ids.map((tid) => {
          const t = tagMap.get(tid);
          if (!t) return null;
          const hex = resolveTagHex(t, tagMap);
          return (
            <span
              key={tid}
              className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium"
              style={{ backgroundColor: `${hex}1c`, color: hex }}
            >
              #{t.tagName}
            </span>
          );
        })}
      </span>
    );
  };

  const actionSummary = (r: RuleDraft) => {
    const parts: string[] = [];
    if (r.actionParentId || r.actionChildId) parts.push(`→ ${catName(r.actionParentId, r.actionChildId)}`);
    else parts.push('→ 分类不变');
    if (r.addTagIds.length) parts.push(`+${r.addTagIds.length} 标签`);
    if (r.notIntoTotal === 'exclude') parts.push('不计收支');
    if (r.notIntoBudget === 'exclude') parts.push('不计预算');
    return parts.join(' · ');
  };

  const inputCls =
    'w-full px-2.5 py-1.5 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] text-[var(--bk-text-1)] outline-none focus:border-[var(--bk-primary)]';

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/45 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl h-[84vh] bg-[var(--bk-surface)] rounded-[14px] shadow-2xl flex flex-col overflow-hidden">
        {/* 头部 */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-[var(--bk-line)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[9px] bg-[var(--bk-primary-soft)] text-[var(--bk-primary)] flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--bk-text-1)]">自动分类 / 打标规则引擎</h2>
              <p className="text-[11px] text-[var(--bk-text-3)] mt-0.5">
                按优先级匹配账单并自动归类、追加标签、调整收支与预算口径
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bk-fill-1)] text-[var(--bk-text-3)]"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 双栏工作台 */}
        <div className="flex-1 min-h-0 flex">
          {/* 左栏：规则列表 */}
          <div className="w-[40%] min-w-[320px] shrink-0 flex flex-col border-r border-[var(--bk-line)] bg-[var(--bk-bg)]">
            <div className="shrink-0 p-3 space-y-2 border-b border-[var(--bk-line-2)] bg-[var(--bk-surface)]">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleNew}
                  className="h-8 rounded-[8px] text-xs font-medium bg-[var(--bk-primary)] text-white hover:bg-[var(--bk-primary-hover)] flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> 新建规则
                </button>
                <button
                  type="button"
                  disabled={busy === 'applyAll'}
                  onClick={() => void applyRules()}
                  className="h-8 rounded-[8px] text-xs font-medium bg-[var(--bk-primary-soft)] text-[var(--bk-primary)] hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-1"
                >
                  <Play className="w-3.5 h-3.5" /> {busy === 'applyAll' ? '应用中…' : '应用全部启用规则'}
                </button>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--bk-text-3)]">
                <span>共 {rules.length} 条 · 按优先级降序</span>
                <button
                  type="button"
                  onClick={() => void loadRules()}
                  className="inline-flex items-center gap-1 hover:text-[var(--bk-primary)]"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> 重新加载
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {loading && rules.length === 0 ? (
                <div className="py-16 text-center text-xs text-[var(--bk-text-3)]">正在加载规则…</div>
              ) : loadError ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <AlertTriangle className="w-7 h-7 mx-auto text-[#E08A00]" />
                  <div className="text-xs font-medium text-[var(--bk-text-2)]">规则服务不可用</div>
                  <div className="text-[11px] text-[var(--bk-text-3)] break-all">{loadError}</div>
                  <button
                    type="button"
                    onClick={() => void loadRules()}
                    className="px-3 py-1.5 rounded-[8px] text-xs bg-[var(--bk-primary)] text-white"
                  >
                    重试
                  </button>
                </div>
              ) : rules.length === 0 ? (
                <div className="py-16 text-center text-xs text-[var(--bk-text-3)]">
                  暂无规则，点击「新建规则」开始配置
                </div>
              ) : (
                rules.map((r, idx) => (
                  <div
                    key={r.id ?? `new-${idx}`}
                    className={`rounded-[10px] border p-3 transition-colors cursor-pointer ${
                      draft.id === r.id
                        ? 'border-[var(--bk-primary)] bg-[var(--bk-primary-soft)]'
                        : 'border-[var(--bk-line)] bg-[var(--bk-surface)] hover:border-[var(--bk-primary)]/50'
                    }`}
                    onClick={() => handleEdit(r)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="text-sm font-semibold text-[var(--bk-text-1)] truncate">{r.name}</span>
                          {r.matchMode === 'regex' && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[#F4EEFF] text-[#833DFF]">
                              <Braces className="w-2.5 h-2.5" /> 正则
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[var(--bk-fill-2)] text-[var(--bk-text-3)]">
                            P{r.priority}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-[var(--bk-text-3)] truncate" title={r.pattern}>
                          {MATCH_FIELDS.find((f) => f.value === r.matchField)?.label}：
                          <span className="font-mono text-[var(--bk-text-2)]">{r.pattern || '（空）'}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-[var(--bk-text-2)] truncate">{actionSummary(r)}</div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EBF4FF] text-[#3498DB]">
                          命中 {r.hitCount}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={r.enabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleRule(r);
                          }}
                          className={`w-8 h-[18px] rounded-full p-[2px] transition-colors ${
                            r.enabled ? 'bg-[var(--bk-primary)]' : 'bg-[var(--bk-fill-2)]'
                          }`}
                          title={r.enabled ? '点击停用' : '点击启用'}
                        >
                          <span
                            className={`block w-[14px] h-[14px] rounded-full bg-white shadow-sm transition-transform ${
                              r.enabled ? 'translate-x-[14px]' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 pt-2 border-t border-[var(--bk-line-2)] flex items-center gap-1">
                      <button
                        type="button"
                        title="上移优先级"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          void moveRule(idx, -1);
                        }}
                        className="p-1 rounded hover:bg-[var(--bk-fill-2)] text-[var(--bk-text-3)] disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="下移优先级"
                        disabled={idx === rules.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          void moveRule(idx, 1);
                        }}
                        className="p-1 rounded hover:bg-[var(--bk-fill-2)] text-[var(--bk-text-3)] disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="仅应用此规则"
                        disabled={!r.id || busy === 'apply'}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (r.id) void applyRules(r.id);
                        }}
                        className="p-1 rounded hover:bg-[var(--bk-fill-2)] text-[var(--bk-primary)] disabled:opacity-30"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <span className="flex-1" />
                      <button
                        type="button"
                        title="编辑"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEdit(r);
                        }}
                        className="p-1 rounded hover:bg-[var(--bk-fill-2)] text-[var(--bk-text-3)]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="删除"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteRule(r);
                        }}
                        className="p-1 rounded hover:bg-red-50 text-[var(--color-expense)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 右栏：编辑器 & 试跑预览 */}
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* 条件区 */}
              <section className="space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bk-text-1)]">
                  <span className="w-1 h-3.5 rounded-full bg-[var(--bk-primary)]" /> 匹配条件
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">规则名称</label>
                    <input
                      className={inputCls}
                      value={draft.name}
                      onChange={(e) => patchDraft({ name: e.target.value })}
                      placeholder="例如：星巴克自动归入餐饮"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">优先级（大者优先）</label>
                    <input
                      type="number"
                      className={inputCls}
                      value={draft.priority}
                      onChange={(e) => patchDraft({ priority: num(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">收支方向</label>
                    <select
                      className={inputCls}
                      value={draft.direction}
                      onChange={(e) => patchDraft({ direction: e.target.value as Direction })}
                    >
                      {DIRECTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">匹配字段</label>
                    <select
                      className={inputCls}
                      value={draft.matchField}
                      onChange={(e) => patchDraft({ matchField: e.target.value as MatchField })}
                    >
                      {MATCH_FIELDS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">匹配方式</label>
                    <select
                      className={inputCls}
                      value={draft.matchMode}
                      onChange={(e) => patchDraft({ matchMode: e.target.value as MatchMode })}
                    >
                      <option value="contains">关键词包含</option>
                      <option value="regex">正则表达式</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">匹配内容</label>
                    <input
                      className={`${inputCls} font-mono`}
                      value={draft.pattern}
                      onChange={(e) => patchDraft({ pattern: e.target.value })}
                      placeholder={draft.matchMode === 'regex' ? '例如：^星巴克.*' : '例如：星巴克'}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">金额下限（含）</label>
                    <input
                      type="number"
                      step="0.01"
                      className={inputCls}
                      value={draft.amountMin}
                      onChange={(e) => patchDraft({ amountMin: e.target.value })}
                      placeholder="不限"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">金额上限（含）</label>
                    <input
                      type="number"
                      step="0.01"
                      className={inputCls}
                      value={draft.amountMax}
                      onChange={(e) => patchDraft({ amountMax: e.target.value })}
                      placeholder="不限"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">
                    限定账户（不选表示全部账户）
                  </label>
                  <div className="flex flex-wrap gap-1.5 max-h-[72px] overflow-y-auto p-1.5 rounded-[8px] bg-[var(--bk-fill-1)]">
                    {visibleAssets.length === 0 ? (
                      <span className="text-[11px] text-[var(--bk-text-4)]">暂无可用账户</span>
                    ) : (
                      visibleAssets.map((a) => {
                        const checked = draft.assetIds.includes(a.assetId);
                        return (
                          <button
                            key={a.assetId}
                            type="button"
                            onClick={() =>
                              patchDraft({
                                assetIds: checked
                                  ? draft.assetIds.filter((id) => id !== a.assetId)
                                  : [...draft.assetIds, a.assetId],
                              })
                            }
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] border transition-colors ${
                              checked
                                ? 'bg-[var(--bk-primary)] text-white border-[var(--bk-primary)]'
                                : 'bg-[var(--bk-surface)] text-[var(--bk-text-2)] border-[var(--bk-line)]'
                            }`}
                          >
                            {checked && <Check className="w-2.5 h-2.5" />}
                            {a.assetName}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </section>

              {/* 动作区 */}
              <section className="space-y-3 pt-3 border-t border-[var(--bk-line-2)]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bk-text-1)]">
                  <span className="w-1 h-3.5 rounded-full bg-[#833DFF]" /> 执行动作
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">归入一级分类</label>
                    <select
                      className={inputCls}
                      value={draft.actionParentId}
                      onChange={(e) =>
                        patchDraft({ actionParentId: num(e.target.value), actionChildId: 0 })
                      }
                    >
                      <option value={0}>0 = 保持不变</option>
                      {visibleParents.map((p) => (
                        <option key={p.categoryId} value={p.categoryId}>
                          {p.categoryName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">归入二级分类</label>
                    <select
                      className={inputCls}
                      value={draft.actionChildId}
                      onChange={(e) => patchDraft({ actionChildId: num(e.target.value) })}
                    >
                      <option value={0}>0 = 保持不变</option>
                      {visibleChildren.map((c) => (
                        <option key={c.categoryId} value={c.categoryId}>
                          {c.categoryName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">不计入收支</label>
                    <select
                      className={inputCls}
                      value={draft.notIntoTotal}
                      onChange={(e) => patchDraft({ notIntoTotal: e.target.value as TriState })}
                    >
                      {TRI_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">不计入预算</label>
                    <select
                      className={inputCls}
                      value={draft.notIntoBudget}
                      onChange={(e) => patchDraft({ notIntoBudget: e.target.value as TriState })}
                    >
                      {TRI_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="relative">
                  <label className="block text-[11px] text-[var(--bk-text-3)] mb-1">追加标签</label>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setTagPickerOpen((v) => !v)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setTagPickerOpen((v) => !v);
                      }
                    }}
                    className="flex items-center flex-wrap gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] cursor-pointer hover:border-[var(--bk-primary)]/50"
                  >
                    {draft.addTagIds.length === 0 ? (
                      <span className="text-[11px] text-[var(--bk-text-4)]">点击选择要追加的标签</span>
                    ) : (
                      draft.addTagIds.map((tid) => {
                        const t = tagMap.get(tid);
                        if (!t) return null;
                        const hex = resolveTagHex(t, tagMap);
                        return (
                          <span
                            key={tid}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] font-medium"
                            style={{ backgroundColor: `${hex}1c`, color: hex, border: `1px solid ${hex}44` }}
                          >
                            #{t.tagName}
                          </span>
                        );
                      })
                    )}
                  </div>
                  <TagPickerPopover
                    tags={data.tags}
                    selectedTagIds={draft.addTagIds}
                    onChange={(ids) => patchDraft({ addTagIds: ids })}
                    open={tagPickerOpen}
                    onClose={() => setTagPickerOpen(false)}
                    placement="top"
                  />
                </div>
              </section>

              {/* 试跑预览 */}
              <section className="space-y-2 pt-3 border-t border-[var(--bk-line-2)]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bk-text-1)]">
                    <span className="w-1 h-3.5 rounded-full bg-[#3498DB]" /> 试跑预览
                  </div>
                  {preview && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EBF4FF] text-[#3498DB]">
                      扫描 {preview.totalScanned} 笔 · 命中 {preview.hitCount} 笔
                    </span>
                  )}
                </div>
                {preview === null ? (
                  <div className="rounded-[8px] bg-[var(--bk-fill-1)] py-6 text-center text-[11px] text-[var(--bk-text-4)]">
                    点击「试跑预览」查看本规则将影响的账单（最多展示前 30 条）
                  </div>
                ) : preview.rows.length === 0 ? (
                  <div className="rounded-[8px] bg-[var(--bk-fill-1)] py-6 text-center text-[11px] text-[var(--bk-text-3)]">
                    没有命中任何账单，可调整匹配条件后重试
                  </div>
                ) : (
                  <div className="rounded-[9px] border border-[var(--bk-line)] overflow-hidden">
                    <table className="w-full text-[11px]">
                      <thead className="bg-[var(--bk-fill-1)] text-[var(--bk-text-3)]">
                        <tr>
                          <th className="text-left font-medium px-2 py-1.5">备注</th>
                          <th className="text-left font-medium px-2 py-1.5">原分类 → 新分类</th>
                          <th className="text-left font-medium px-2 py-1.5">追加标签</th>
                          <th className="text-left font-medium px-2 py-1.5">标记变动</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.rows.slice(0, 30).map((row, idx) => (
                          <tr key={`${row.billId}-${idx}`} className="border-t border-[var(--bk-line-2)]">
                            <td className="px-2 py-1.5 max-w-[150px] truncate" title={row.remark}>
                              <div>{row.remark}</div>
                              <div className="text-[10px] text-[var(--bk-text-4)] truncate">{row.ruleName}</div>
                            </td>
                            <td className="px-2 py-1.5">
                              <span className="text-[var(--bk-text-3)]">{catName(row.oldParentId, row.oldChildId)}</span>
                              <ArrowRight className="w-3 h-3 inline mx-1 text-[var(--bk-text-4)]" />
                              <span className="font-medium text-[var(--bk-primary)]">
                                {row.newParentId || row.newChildId
                                  ? catName(row.newParentId, row.newChildId)
                                  : '不变'}
                              </span>
                            </td>
                            <td className="px-2 py-1.5">{tagChips(row.addedTagIds)}</td>
                            <td className="px-2 py-1.5 text-[var(--bk-text-2)]">
                              {row.flagChanges.length ? row.flagChanges.join('、') : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {preview.hitCount > 30 && (
                      <div className="px-2 py-1.5 text-[10px] text-[var(--bk-text-4)] bg-[var(--bk-fill-1)]">
                        仅展示前 30 条，共命中 {preview.hitCount} 笔
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* 底部操作栏 */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-t border-[var(--bk-line)] bg-[var(--bk-surface)]">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handlePreview()}
                className="h-9 px-4 rounded-[8px] text-xs font-medium border border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)] hover:text-[var(--bk-primary)] disabled:opacity-50 flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> {busy === 'preview' ? '试跑中…' : '试跑预览'}
              </button>
              <div className="flex items-center gap-2">
                {draft.id !== undefined && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void applyRules(draft.id)}
                    className="h-9 px-3.5 rounded-[8px] text-xs font-medium bg-[#FFF3E8] text-[#E07A00] hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <Zap className="w-3.5 h-3.5" /> {busy === 'apply' ? '应用中…' : '仅应用此规则'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleSave()}
                  className="h-9 px-5 rounded-[8px] text-xs font-medium bg-[var(--bk-primary)] text-white hover:bg-[var(--bk-primary-hover)] disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> {busy === 'save' ? '保存中…' : '保存规则'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
