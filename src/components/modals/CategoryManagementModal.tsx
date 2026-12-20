import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  AccountBook,
  ChildCategory,
  ParentCategory,
} from '../../types/domain';
import {
  INCOME_PARENT_CATEGORY_ID,
  OTHER_EXPENSE_PARENT_CATEGORY_ID,
} from '../../constants/categories';
import { useLedger } from '../../store/LedgerContext';

/** 系统一级分类：收入 / 其他，禁止删除 */
const SYSTEM_PARENT_IDS = new Set([INCOME_PARENT_CATEGORY_ID, OTHER_EXPENSE_PARENT_CATEGORY_ID]);

function isIncomeParent(c: ParentCategory): boolean {
  return c.isIncome === true || c.categoryId === INCOME_PARENT_CATEGORY_ID;
}

function isIncomeChild(c: ChildCategory, parent?: ParentCategory | null): boolean {
  return (
    c.isIncome === true ||
    c.parentCategoryId === INCOME_PARENT_CATEGORY_ID ||
    (parent ? isIncomeParent(parent) : false)
  );
}

function iconText(icon: string): string {
  if (icon.startsWith('font:')) return icon.slice(5) || '·';
  return icon || '·';
}

interface FormValue {
  name: string;
  icon: string;
  hide: boolean;
  hideBooks: number[];
}

interface FormState {
  mode: 'create' | 'edit';
  id?: number;
  value: FormValue;
}

const CategoryFormFields: React.FC<{
  value: FormValue;
  books: AccountBook[];
  onChange: (v: FormValue) => void;
}> = ({ value, books, onChange }) => (
  <div className="space-y-2">
    <div className="flex gap-2">
      <input
        value={value.name}
        onChange={(e) => onChange({ ...value, name: e.target.value })}
        placeholder="分类名称"
        className="flex-1 min-w-0 px-2 py-1.5 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-bg)] text-[var(--bk-text-1)] outline-none focus:border-[var(--bk-primary)]"
      />
      <input
        value={value.icon}
        onChange={(e) => onChange({ ...value, icon: e.target.value })}
        placeholder="font:字 / emoji"
        className="w-32 px-2 py-1.5 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-bg)] text-[var(--bk-text-1)] outline-none focus:border-[var(--bk-primary)]"
      />
    </div>
    <label className="flex items-center gap-2 text-xs text-[var(--bk-text-2)] cursor-pointer">
      <input
        type="checkbox"
        checked={value.hide}
        onChange={(e) => onChange({ ...value, hide: e.target.checked })}
        className="accent-[var(--bk-primary)] w-3.5 h-3.5"
      />
      隐藏分类
    </label>
    <div>
      <div className="text-[11px] text-[var(--bk-text-3)] mb-1">按账本隐藏</div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {books.map((b) => (
          <label key={b.accountBookId} className="flex items-center gap-1 text-[11px] text-[var(--bk-text-2)] cursor-pointer">
            <input
              type="checkbox"
              checked={value.hideBooks.includes(b.accountBookId)}
              onChange={(e) =>
                onChange({
                  ...value,
                  hideBooks: e.target.checked
                    ? [...value.hideBooks, b.accountBookId]
                    : value.hideBooks.filter((id) => id !== b.accountBookId),
                })
              }
              className="accent-[var(--bk-primary)] w-3 h-3"
            />
            {b.bookName}
          </label>
        ))}
      </div>
    </div>
  </div>
);

export const CategoryManagementModal: React.FC = () => {
  const {
    categoryModalOpen,
    setCategoryModalOpen,
    data,
    createParentCategory,
    updateParentCategory,
    deleteParentCategory,
    createChildCategory,
    updateChildCategory,
    deleteChildCategory,
  } = useLedger();

  const [tab, setTab] = useState<'expense' | 'income'>('expense');
  const [selectedParentId, setSelectedParentId] = useState<number | null>(null);
  const [parentForm, setParentForm] = useState<FormState | null>(null);
  const [childForm, setChildForm] = useState<FormState | null>(null);

  const books = data.accountBooks;

  const parents = useMemo(
    () =>
      data.parentCategories
        .filter((c) => (tab === 'income') === isIncomeParent(c))
        .slice()
        .sort((a, b) => b.positionWeight - a.positionWeight),
    [data.parentCategories, tab]
  );

  useEffect(() => {
    if (!categoryModalOpen) return;
    if (parents.length === 0) {
      setSelectedParentId(null);
      return;
    }
    if (selectedParentId === null || !parents.some((p) => p.categoryId === selectedParentId)) {
      setSelectedParentId(parents[0].categoryId);
    }
  }, [categoryModalOpen, parents, selectedParentId]);

  const selectedParent = parents.find((p) => p.categoryId === selectedParentId) ?? null;
  const children = useMemo(
    () =>
      data.childCategories
        .filter((c) => c.parentCategoryId === selectedParentId)
        .filter((c) => (tab === 'income') === isIncomeChild(c, selectedParent))
        .slice()
        .sort((a, b) => b.positionWeight - a.positionWeight),
    [data.childCategories, selectedParentId, selectedParent, tab]
  );

  if (!categoryModalOpen) return null;

  const openParentCreate = () =>
    setParentForm({ mode: 'create', value: { name: '', icon: '', hide: false, hideBooks: [] } });

  const openParentEdit = (p: ParentCategory) =>
    setParentForm({
      mode: 'edit',
      id: p.categoryId,
      value: {
        name: p.categoryName,
        icon: p.iconUrl,
        hide: Boolean(p.hide),
        hideBooks: p.hideBooks ?? [],
      },
    });

  const submitParent = async () => {
    if (!parentForm) return;
    const v = parentForm.value;
    const name = v.name.trim();
    if (!name) return;
    const icon = v.icon.trim() || `font:${name[0]}`;
    if (parentForm.mode === 'create') {
      await createParentCategory({
        name,
        icon,
        isIncome: tab === 'income',
        hide: v.hide,
        hideBooks: v.hideBooks,
      });
    } else if (parentForm.id) {
      await updateParentCategory(parentForm.id, {
        categoryName: name,
        iconUrl: icon,
        hide: v.hide,
        hideBooks: v.hideBooks,
        isIncome: tab === 'income',
      });
    }
    setParentForm(null);
  };

  const openChildCreate = () =>
    setChildForm({ mode: 'create', value: { name: '', icon: '', hide: false, hideBooks: [] } });

  const openChildEdit = (c: ChildCategory) =>
    setChildForm({
      mode: 'edit',
      id: c.categoryId,
      value: {
        name: c.categoryName,
        icon: c.iconUrl,
        hide: Boolean(c.hide),
        hideBooks: c.hideBooks ?? [],
      },
    });

  const submitChild = async () => {
    if (!childForm || selectedParentId === null) return;
    const v = childForm.value;
    const name = v.name.trim();
    if (!name) return;
    const icon = v.icon.trim() || `font:${name[0]}`;
    if (childForm.mode === 'create') {
      await createChildCategory({
        parentId: selectedParentId,
        name,
        icon,
        isIncome: tab === 'income',
        hide: v.hide,
        hideBooks: v.hideBooks,
      });
    } else if (childForm.id) {
      await updateChildCategory(childForm.id, {
        categoryName: name,
        iconUrl: icon,
        hide: v.hide,
        hideBooks: v.hideBooks,
      });
    }
    setChildForm(null);
  };

  const moveParent = async (index: number, dir: -1 | 1) => {
    const current = parents[index];
    const neighbor = parents[index + dir];
    if (!current || !neighbor) return;
    const currentWeight = current.positionWeight;
    await updateParentCategory(current.categoryId, { positionWeight: neighbor.positionWeight });
    await updateParentCategory(neighbor.categoryId, { positionWeight: currentWeight });
  };

  const moveChild = async (index: number, dir: -1 | 1) => {
    const current = children[index];
    const neighbor = children[index + dir];
    if (!current || !neighbor) return;
    const currentWeight = current.positionWeight;
    await updateChildCategory(current.categoryId, { positionWeight: neighbor.positionWeight });
    await updateChildCategory(neighbor.categoryId, { positionWeight: currentWeight });
  };

  const removeParent = async (p: ParentCategory) => {
    if (SYSTEM_PARENT_IDS.has(p.categoryId)) return;
    if (!window.confirm(`确定删除一级分类「${p.categoryName}」及其下所有二级分类？`)) return;
    await deleteParentCategory(p.categoryId);
  };

  const removeChild = async (c: ChildCategory) => {
    if (!window.confirm(`确定删除二级分类「${c.categoryName}」？`)) return;
    await deleteChildCategory(c.categoryId);
  };

  return (
    <div className="fixed inset-0 bg-black/35 flex items-center justify-center z-50">
      <div className="bg-[var(--bk-surface)] rounded-[12px] w-[900px] max-w-[95vw] h-[80vh] flex flex-col p-5 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--bk-line-2)]">
          <h3 className="text-base font-semibold text-[var(--bk-text-1)]">分类管理</h3>
          <button onClick={() => setCategoryModalOpen(false)}>
            <X className="w-4 h-4 text-[var(--bk-text-3)]" />
          </button>
        </div>

        <div className="flex gap-2 py-3">
          {(
            [
              ['expense', '支出分类'],
              ['income', '收入分类'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                setTab(key);
                setParentForm(null);
                setChildForm(null);
              }}
              className={`px-4 py-1.5 text-sm rounded-[8px] font-medium ${
                tab === key
                  ? 'bg-[var(--bk-primary)] text-white'
                  : 'bg-[var(--bk-fill-1)] text-[var(--bk-text-2)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-2 gap-4">
          {/* 左栏：一级分类 */}
          <div className="flex flex-col min-h-0 rounded-[10px] border border-[var(--bk-line-2)]">
            <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--bk-line-2)]">
              <span className="text-sm font-semibold text-[var(--bk-text-1)]">一级分类</span>
              <button
                onClick={openParentCreate}
                className="flex items-center gap-1 px-2 py-1 rounded-[8px] text-xs bg-[var(--bk-primary-soft)] text-[var(--bk-primary)] font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> 新建
              </button>
            </div>
            {parentForm && parentForm.mode === 'create' && (
              <div className="p-3 border-b border-[var(--bk-line-2)] bg-[var(--bk-fill-1)] space-y-2">
                <CategoryFormFields value={parentForm.value} books={books} onChange={(v) => setParentForm({ ...parentForm, value: v })} />
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setParentForm(null)}
                    className="px-3 py-1 text-xs rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
                  >
                    取消
                  </button>
                  <button
                    onClick={submitParent}
                    className="flex items-center gap-1 px-3 py-1 text-xs rounded-[8px] bg-[var(--bk-primary)] text-white"
                  >
                    <Check className="w-3.5 h-3.5" /> 创建
                  </button>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {parents.length === 0 && (
                <div className="py-10 text-center text-xs text-[var(--bk-text-3)]">暂无分类，点击新建</div>
              )}
              {parents.map((p, index) => (
                <div key={p.categoryId}>
                  {parentForm?.mode === 'edit' && parentForm.id === p.categoryId ? (
                    <div className="p-2 rounded-[8px] bg-[var(--bk-fill-1)] space-y-2">
                      <CategoryFormFields value={parentForm.value} books={books} onChange={(v) => setParentForm({ ...parentForm, value: v })} />
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setParentForm(null)}
                          className="px-3 py-1 text-xs rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
                        >
                          取消
                        </button>
                        <button
                          onClick={submitParent}
                          className="flex items-center gap-1 px-3 py-1 text-xs rounded-[8px] bg-[var(--bk-primary)] text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> 保存
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => setSelectedParentId(p.categoryId)}
                      className={`flex items-center gap-2 px-2 py-2 rounded-[8px] cursor-pointer text-sm ${
                        selectedParentId === p.categoryId
                          ? 'bg-[var(--bk-primary-soft)] text-[var(--bk-primary)]'
                          : 'hover:bg-[var(--bk-fill-1)] text-[var(--bk-text-1)]'
                      }`}
                    >
                      <span className="w-6 text-center shrink-0">{iconText(p.iconUrl)}</span>
                      <span className="flex-1 truncate">
                        {p.categoryName}
                        {p.hide && <span className="ml-1 text-[10px] text-[var(--bk-text-3)]">（已隐藏）</span>}
                      </span>
                      <button onClick={(e) => { e.stopPropagation(); moveParent(index, -1); }} disabled={index === 0} className="disabled:opacity-30">
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); moveParent(index, 1); }} disabled={index === parents.length - 1} className="disabled:opacity-30">
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); openParentEdit(p); }}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <span
                        title={
                          SYSTEM_PARENT_IDS.has(p.categoryId)
                            ? '系统分类（收入 / 其他）不可删除'
                            : `删除一级分类「${p.categoryName}」`
                        }
                      >
                        <button
                          onClick={(e) => { e.stopPropagation(); void removeParent(p); }}
                          disabled={SYSTEM_PARENT_IDS.has(p.categoryId)}
                          className="disabled:opacity-30 text-[var(--color-expense)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* 右栏：二级分类 */}
          <div className="flex flex-col min-h-0 rounded-[10px] border border-[var(--bk-line-2)]">
            <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--bk-line-2)]">
              <span className="text-sm font-semibold text-[var(--bk-text-1)] truncate">
                二级分类{selectedParent ? ` · ${selectedParent.categoryName}` : ''}
              </span>
              <button
                onClick={openChildCreate}
                disabled={selectedParentId === null}
                className="flex items-center gap-1 px-2 py-1 rounded-[8px] text-xs bg-[var(--bk-primary-soft)] text-[var(--bk-primary)] font-medium disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" /> 新建
              </button>
            </div>
            {childForm && childForm.mode === 'create' && (
              <div className="p-3 border-b border-[var(--bk-line-2)] bg-[var(--bk-fill-1)] space-y-2">
                <CategoryFormFields value={childForm.value} books={books} onChange={(v) => setChildForm({ ...childForm, value: v })} />
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setChildForm(null)}
                    className="px-3 py-1 text-xs rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
                  >
                    取消
                  </button>
                  <button
                    onClick={submitChild}
                    className="flex items-center gap-1 px-3 py-1 text-xs rounded-[8px] bg-[var(--bk-primary)] text-white"
                  >
                    <Check className="w-3.5 h-3.5" /> 创建
                  </button>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {selectedParentId === null && (
                <div className="py-10 text-center text-xs text-[var(--bk-text-3)]">请先选择左侧一级分类</div>
              )}
              {selectedParentId !== null && children.length === 0 && (
                <div className="py-10 text-center text-xs text-[var(--bk-text-3)]">暂无二级分类，点击新建</div>
              )}
              {children.map((c, index) => (
                <div key={c.categoryId}>
                  {childForm?.mode === 'edit' && childForm.id === c.categoryId ? (
                    <div className="p-2 rounded-[8px] bg-[var(--bk-fill-1)] space-y-2">
                      <CategoryFormFields value={childForm.value} books={books} onChange={(v) => setChildForm({ ...childForm, value: v })} />
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setChildForm(null)}
                          className="px-3 py-1 text-xs rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
                        >
                          取消
                        </button>
                        <button
                          onClick={submitChild}
                          className="flex items-center gap-1 px-3 py-1 text-xs rounded-[8px] bg-[var(--bk-primary)] text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> 保存
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 px-2 py-2 rounded-[8px] hover:bg-[var(--bk-fill-1)] text-sm text-[var(--bk-text-1)]">
                      <span className="w-6 text-center shrink-0">{iconText(c.iconUrl)}</span>
                      <span className="flex-1 truncate">
                        {c.categoryName}
                        {c.hide && <span className="ml-1 text-[10px] text-[var(--bk-text-3)]">（已隐藏）</span>}
                      </span>
                      <button onClick={() => moveChild(index, -1)} disabled={index === 0} className="disabled:opacity-30">
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => moveChild(index, 1)} disabled={index === children.length - 1} className="disabled:opacity-30">
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => openChildEdit(c)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => void removeChild(c)}
                        title={`删除二级分类「${c.categoryName}」`}
                        className="text-[var(--color-expense)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-3">
          <button
            onClick={() => setCategoryModalOpen(false)}
            className="px-5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
