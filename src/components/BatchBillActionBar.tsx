import React, { useState } from 'react';
import { AlertTriangle, Check, Folder, SlidersHorizontal, Tag as TagIcon, Trash2, Wallet, X } from 'lucide-react';
import { useLedger } from '../store/LedgerContext';
import { TagPickerPopover } from './TagPickerPopover';

/* ------------------------------------------------------------------ *
 * 可复用批量操作条：父组件控制挂载时机，本组件只负责操作浮层与后端调用。
 * ------------------------------------------------------------------ */

export interface BatchBillActionBarProps {
  selectedIds: number[];
  totalSelectableCount: number;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onExitBatchMode: () => void;
}

type Panel = 'category' | 'tags' | 'flags' | 'account' | 'delete' | null;

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
}

const inputCls =
  'h-8 w-full px-2.5 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] outline-none focus:border-[var(--bk-primary)]';

const ToolButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
}> = ({ icon, label, onClick, active, danger, disabled }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`h-8 px-2.5 rounded-[8px] text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-40 ${
      danger
        ? 'bg-red-50 text-[var(--color-expense)] hover:bg-red-100'
        : active
        ? 'bg-[var(--bk-primary-soft)] text-[var(--bk-primary)]'
        : 'text-[var(--bk-text-2)] hover:bg-[var(--bk-fill-1)] hover:text-[var(--bk-primary)]'
    }`}
  >
    {icon}
    {label}
  </button>
);

export const BatchBillActionBar: React.FC<BatchBillActionBarProps> = ({
  selectedIds,
  totalSelectableCount,
  onSelectAll,
  onClearSelection,
  onExitBatchMode,
}) => {
  const { data, refreshAll, showToast } = useLedger();

  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);

  // 分类面板
  const [parentId, setParentId] = useState('');
  const [childId, setChildId] = useState('');

  // 标签面板
  const [tagMode, setTagMode] = useState<'add' | 'remove'>('add');
  const [tagIds, setTagIds] = useState<number[]>([]);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);

  // 收支/预算标记面板：keep 表示不修改
  const [notIntoTotal, setNotIntoTotal] = useState<'keep' | 'true' | 'false'>('keep');
  const [notIntoBudget, setNotIntoBudget] = useState<'keep' | 'true' | 'false'>('keep');

  // 账本/账户面板：0 表示不修改
  const [bookId, setBookId] = useState(0);
  const [assetId, setAssetId] = useState(0);

  const count = selectedIds.length;
  const hasSelection = count > 0;

  const expenseParents = data.parentCategories
    .filter((p) => !p.hide)
    .slice()
    .sort((a, b) => b.positionWeight - a.positionWeight);
  const childrenOf = (pid: number) =>
    data.childCategories
      .filter((c) => c.parentCategoryId === pid && !c.hide)
      .slice()
      .sort((a, b) => b.positionWeight - a.positionWeight);

  const togglePanel = (next: Exclude<Panel, null>) => {
    setTagPickerOpen(false);
    setPanel((prev) => (prev === next ? null : next));
  };

  const finish = async (message: string) => {
    await refreshAll();
    onClearSelection();
    setPanel(null);
    setTagPickerOpen(false);
    showToast(message, 'success');
  };

  const batchUpdate = async (patch: Record<string, unknown>) => {
    if (!hasSelection || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/bills/batch-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ billIds: selectedIds, ...patch }),
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const err = await res.json();
          msg = String(err?.error ?? err?.message ?? msg);
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const json = asRecord(await res.json());
      const skipped = num(json?.skipped ?? json?.skippedCount ?? json?.lockedCount ?? json?.directionLocked);
      const total = count;
      const message =
        skipped > 0
          ? `已更新 ${total - skipped} 笔，${skipped} 笔因方向锁定被跳过`
          : `已批量更新 ${total} 笔账单`;
      await finish(message);
    } catch (e) {
      showToast(`批量更新失败：${e instanceof Error ? e.message : '未知错误'}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const batchDelete = async () => {
    if (!hasSelection || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/bills/batch-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ billIds: selectedIds }),
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const err = await res.json();
          msg = String(err?.error ?? err?.message ?? msg);
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      await finish(`已删除 ${count} 笔账单，账户余额已回滚并级联清理关联记录`);
    } catch (e) {
      showToast(`批量删除失败：${e instanceof Error ? e.message : '未知错误'}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitCategory = () => {
    const pid = Number(parentId);
    if (!Number.isFinite(pid) || pid <= 0) {
      showToast('请选择一级分类', 'error');
      return;
    }
    void batchUpdate({ parentCategoryId: pid, childCategoryId: Number(childId) || 0 });
  };

  const submitTags = () => {
    if (tagIds.length === 0) {
      showToast('请先选择标签', 'error');
      return;
    }
    void batchUpdate({
      tagIds,
      mode: tagMode,
      ...(tagMode === 'add' ? { addTagIds: tagIds } : { removeTagIds: tagIds }),
    });
  };

  const submitFlags = () => {
    const patch: Record<string, unknown> = {};
    if (notIntoTotal !== 'keep') patch.notIntoTotal = notIntoTotal === 'true';
    if (notIntoBudget !== 'keep') patch.notIntoBudget = notIntoBudget === 'true';
    if (Object.keys(patch).length === 0) {
      showToast('请至少选择一项标记', 'error');
      return;
    }
    void batchUpdate(patch);
  };

  const submitAccount = () => {
    const patch: Record<string, unknown> = {};
    if (bookId > 0) patch.bookId = bookId;
    if (assetId > 0) patch.assetId = assetId;
    if (Object.keys(patch).length === 0) {
      showToast('请选择账本或账户', 'error');
      return;
    }
    void batchUpdate(patch);
  };

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40">
      {/* 操作浮层 */}
      {panel && (
        <div className="absolute bottom-full right-0 mb-2 w-[340px] rounded-[12px] border border-[var(--bk-line)] bg-[var(--bk-surface)] shadow-2xl">
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--bk-line-2)]">
            <span className="text-xs font-semibold text-[var(--bk-text-1)]">
              {panel === 'category' && '批量改分类'}
              {panel === 'tags' && '批量打标签'}
              {panel === 'flags' && '收支 / 预算标记'}
              {panel === 'account' && '批量改账本 / 账户'}
              {panel === 'delete' && '批量删除确认'}
            </span>
            <button
              type="button"
              onClick={() => {
                setPanel(null);
                setTagPickerOpen(false);
              }}
              className="text-[var(--bk-text-3)] hover:text-[var(--bk-text-1)]"
              aria-label="关闭操作面板"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-3.5 space-y-2.5">
            {panel === 'category' && (
              <>
                <label className="block">
                  <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">一级分类</span>
                  <select
                    value={parentId}
                    onChange={(e) => {
                      setParentId(e.target.value);
                      setChildId('');
                    }}
                    className={inputCls}
                  >
                    <option value="">请选择</option>
                    {expenseParents.map((p) => (
                      <option key={p.categoryId} value={p.categoryId}>
                        {p.categoryName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">二级分类（可选）</span>
                  <select
                    value={childId}
                    onChange={(e) => setChildId(e.target.value)}
                    className={inputCls}
                    disabled={!parentId}
                  >
                    <option value="">不修改</option>
                    {childrenOf(Number(parentId)).map((c) => (
                      <option key={c.categoryId} value={c.categoryId}>
                        {c.categoryName}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitCategory}
                  className="h-8 w-full rounded-[8px] text-xs font-medium bg-[var(--bk-primary)] text-white hover:opacity-90 disabled:opacity-50"
                >
                  应用到 {count} 笔
                </button>
              </>
            )}

            {panel === 'tags' && (
              <>
                <div className="flex gap-1.5">
                  {(['add', 'remove'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTagMode(m)}
                      className={`flex-1 h-7 rounded-[7px] text-[11px] font-medium border ${
                        tagMode === m
                          ? 'border-[var(--bk-primary)] bg-[var(--bk-primary-soft)] text-[var(--bk-primary)]'
                          : 'border-[var(--bk-line)] text-[var(--bk-text-3)]'
                      }`}
                    >
                      {m === 'add' ? '追加标签' : '移除标签'}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setTagPickerOpen((v) => !v)}
                    className="h-8 w-full px-2.5 rounded-[8px] text-xs border border-[var(--bk-line)] bg-[var(--bk-surface)] text-[var(--bk-text-1)] flex items-center gap-1.5 hover:border-[var(--bk-primary)]"
                  >
                    <TagIcon className="w-3.5 h-3.5 text-[var(--bk-primary)]" />
                    {tagIds.length ? `已选 ${tagIds.length} 个标签` : '选择标签'}
                  </button>
                  <TagPickerPopover
                    tags={data.tags}
                    selectedTagIds={tagIds}
                    onChange={setTagIds}
                    open={tagPickerOpen}
                    onClose={() => setTagPickerOpen(false)}
                    placement="top"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitTags}
                  className="h-8 w-full rounded-[8px] text-xs font-medium bg-[var(--bk-primary)] text-white hover:opacity-90 disabled:opacity-50"
                >
                  {tagMode === 'add' ? '追加' : '移除'}到 {count} 笔
                </button>
              </>
            )}

            {panel === 'flags' && (
              <>
                <label className="block">
                  <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">不计入收支</span>
                  <select
                    value={notIntoTotal}
                    onChange={(e) => setNotIntoTotal(e.target.value as 'keep' | 'true' | 'false')}
                    className={inputCls}
                  >
                    <option value="keep">不修改</option>
                    <option value="true">设为「不计入」</option>
                    <option value="false">设为「计入」</option>
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">不计入预算</span>
                  <select
                    value={notIntoBudget}
                    onChange={(e) => setNotIntoBudget(e.target.value as 'keep' | 'true' | 'false')}
                    className={inputCls}
                  >
                    <option value="keep">不修改</option>
                    <option value="true">设为「不计入」</option>
                    <option value="false">设为「计入」</option>
                  </select>
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitFlags}
                  className="h-8 w-full rounded-[8px] text-xs font-medium bg-[var(--bk-primary)] text-white hover:opacity-90 disabled:opacity-50"
                >
                  应用到 {count} 笔
                </button>
              </>
            )}

            {panel === 'account' && (
              <>
                <label className="block">
                  <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">账本</span>
                  <select
                    value={bookId}
                    onChange={(e) => setBookId(Number(e.target.value))}
                    className={inputCls}
                  >
                    <option value={0}>不修改</option>
                    {data.accountBooks
                      .filter((b) => !b.hide)
                      .map((b) => (
                        <option key={b.accountBookId} value={b.accountBookId}>
                          {b.bookName}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[11px] text-[var(--bk-text-3)] mb-1">账户</span>
                  <select
                    value={assetId}
                    onChange={(e) => setAssetId(Number(e.target.value))}
                    className={inputCls}
                  >
                    <option value={0}>不修改</option>
                    {data.assets
                      .filter((a) => !a.hide)
                      .map((a) => (
                        <option key={a.assetId} value={a.assetId}>
                          {a.assetName}
                        </option>
                      ))}
                  </select>
                </label>
                <p className="text-[11px] text-[var(--bk-text-4)]">
                  仅修改归属；跨账本/账户的方向锁定账单可能被后端跳过并提示。
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitAccount}
                  className="h-8 w-full rounded-[8px] text-xs font-medium bg-[var(--bk-primary)] text-white hover:opacity-90 disabled:opacity-50"
                >
                  应用到 {count} 笔
                </button>
              </>
            )}

            {panel === 'delete' && (
              <>
                <div className="flex items-start gap-2 rounded-[8px] bg-red-50 px-3 py-2.5 text-[11px] text-[var(--color-expense)]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    即将删除选中的 <b>{count}</b> 笔账单。后端将回滚对应账户余额，并级联清理退款、报销、借贷、转账及导入批次等关联记录。此操作不可撤销。
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPanel(null)}
                    className="h-8 flex-1 rounded-[8px] text-xs border border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void batchDelete()}
                    className="h-8 flex-1 rounded-[8px] text-xs font-medium bg-[var(--color-expense)] text-white hover:opacity-90 disabled:opacity-50"
                  >
                    确认删除 {count} 笔
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 吸附操作条 */}
      <div className="flex items-center gap-0.5 rounded-[12px] border border-[var(--bk-line)] bg-[var(--bk-surface)] px-2 py-1.5 shadow-2xl">
        <span className="px-2 text-[11px] font-semibold tabular-nums text-[var(--bk-primary)] whitespace-nowrap">
          已选 {count} / {totalSelectableCount} 笔
        </span>
        <span className="mx-1 h-5 w-px bg-[var(--bk-line-2)]" />
        <ToolButton icon={<Check className="w-3.5 h-3.5" />} label="全选" onClick={onSelectAll} disabled={count >= totalSelectableCount} />
        <ToolButton icon={<X className="w-3.5 h-3.5" />} label="清空" onClick={onClearSelection} disabled={!hasSelection} />

        <span className="mx-1 h-5 w-px bg-[var(--bk-line-2)]" />
        <ToolButton icon={<Folder className="w-3.5 h-3.5" />} label="改分类" onClick={() => togglePanel('category')} active={panel === 'category'} disabled={!hasSelection} />
        <ToolButton icon={<TagIcon className="w-3.5 h-3.5" />} label="打标签" onClick={() => togglePanel('tags')} active={panel === 'tags'} disabled={!hasSelection} />
        <ToolButton icon={<SlidersHorizontal className="w-3.5 h-3.5" />} label="收支/预算标记" onClick={() => togglePanel('flags')} active={panel === 'flags'} disabled={!hasSelection} />
        <ToolButton icon={<Wallet className="w-3.5 h-3.5" />} label="改账本/账户" onClick={() => togglePanel('account')} active={panel === 'account'} disabled={!hasSelection} />
        <ToolButton icon={<Trash2 className="w-3.5 h-3.5" />} label="批量删除" onClick={() => togglePanel('delete')} active={panel === 'delete'} danger disabled={!hasSelection} />

        <span className="mx-1 h-5 w-px bg-[var(--bk-line-2)]" />
        <ToolButton icon={<X className="w-3.5 h-3.5" />} label="退出批量" onClick={onExitBatchMode} />
      </div>
    </div>
  );
};
