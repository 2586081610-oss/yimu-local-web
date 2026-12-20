import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Search, Tag as TagIcon, X } from 'lucide-react';
import { Tag } from '../types/domain';
import { colorIntToHex, getColorLuminance } from '../constants/palettes';

interface TagPickerPopoverProps {
  tags: Tag[];
  selectedTagIds: number[];
  onChange: (nextIds: number[]) => void;
  open: boolean;
  onClose: () => void;
  placement?: 'bottom' | 'top';
  className?: string;
}

interface TagGroup {
  parent: Tag;
  children: Tag[];
}

export function resolveTagHex(tag: Tag, tagMap: Map<number, Tag>): string {
  const raw =
    tag.color === -1 && tag.parentTagId
      ? tagMap.get(tag.parentTagId)?.color ?? 0
      : tag.color;
  return colorIntToHex(raw, '#48ab93');
}

export const TagPickerPopover: React.FC<TagPickerPopoverProps> = ({
  tags,
  selectedTagIds,
  onChange,
  open,
  onClose,
  placement = 'bottom',
  className = '',
}) => {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);

  const visibleTags = useMemo(() => tags.filter((t) => !t.hide), [tags]);
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.tagId, t])), [tags]);

  const groups = useMemo<TagGroup[]>(() => {
    const visibleIds = new Set(visibleTags.map((t) => t.tagId));
    const sorted = [...visibleTags].sort((a, b) => b.positionWeight - a.positionWeight || a.tagId - b.tagId);
    const parents: Tag[] = [];
    const childMap = new Map<number, Tag[]>();

    for (const t of sorted) {
      if (!t.parentTagId || !visibleIds.has(t.parentTagId)) {
        parents.push(t);
      } else {
        const list = childMap.get(t.parentTagId) || [];
        list.push(t);
        childMap.set(t.parentTagId, list);
      }
    }

    const q = query.trim().toLowerCase();
    const out: TagGroup[] = [];
    for (const p of parents) {
      const children = childMap.get(p.tagId) || [];
      if (!q) {
        out.push({ parent: p, children });
      } else {
        const pHit = p.tagName.toLowerCase().includes(q);
        const matchedChildren = children.filter((c) => c.tagName.toLowerCase().includes(q));
        if (pHit) {
          out.push({ parent: p, children });
        } else if (matchedChildren.length > 0) {
          out.push({ parent: p, children: matchedChildren });
        }
      }
    }
    return out;
  }, [visibleTags, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const parentIdsWithChildren = groups.filter((g) => g.children.length > 0).map((g) => g.parent.tagId);
    if (parentIdsWithChildren.length <= 4) {
      setExpanded(new Set(parentIdsWithChildren));
    } else {
      setExpanded(new Set());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const timer = window.setTimeout(() => {
      document.addEventListener('mousedown', onMouseDown);
      document.addEventListener('keydown', onKeyDown);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const toggleTag = (tagId: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const next = selectedTagIds.includes(tagId)
      ? selectedTagIds.filter((id) => id !== tagId)
      : [...selectedTagIds, tagId];
    onChange(next);
  };

  const toggleExpand = (parentId: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

  const searching = query.trim().length > 0;
  const posClass = placement === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5';

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      className={`absolute left-0 z-50 w-[300px] rounded-[12px] bg-[var(--bk-surface)] border border-[var(--bk-line)] shadow-xl overflow-hidden ${posClass} ${className}`}
    >
      {/* Header matching original Yimu vo popover */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--bk-line-2)]">
        <div className="flex items-center gap-1.5">
          <TagIcon className="w-3.5 h-3.5 text-[var(--bk-primary)]" />
          <span className="text-[13px] font-semibold text-[var(--bk-text-1)] tracking-wide">选择标签</span>
        </div>
        <div className="flex items-center gap-2">
          {selectedTagIds.length > 0 && (
            <>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-[6px] bg-[var(--bk-primary-soft)] text-[var(--bk-primary)]">
                已选 {selectedTagIds.length}
              </span>
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-[11px] text-[var(--bk-text-3)] hover:text-[var(--color-expense)] transition-colors"
              >
                清空
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--bk-text-3)] hover:text-[var(--bk-text-1)]"
            aria-label="关闭标签选择"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Compact search */}
      <div className="px-3 pt-2.5 pb-1">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--bk-text-4)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索标签..."
            className="w-full h-8 pl-8 pr-2.5 text-xs rounded-[8px] bg-[var(--bk-fill-1)] border border-transparent focus:border-[var(--bk-primary)] focus:bg-[var(--bk-surface)] outline-none text-[var(--bk-text-1)]"
          />
        </div>
      </div>

      {/* Scrollable tree body */}
      <div className="px-3 pb-3 pt-1.5 max-h-[320px] overflow-y-auto space-y-0.5">
        {groups.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center gap-1.5 text-[var(--bk-text-4)]">
            <TagIcon className="w-6 h-6 opacity-40" />
            <span className="text-xs">{searching ? '无匹配标签' : '暂无标签'}</span>
          </div>
        ) : (
          groups.map(({ parent, children }) => {
            const hasChildren = children.length > 0;
            const isOpen = searching || expanded.has(parent.tagId);
            const pSelected = selectedTagIds.includes(parent.tagId);
            const pHex = resolveTagHex(parent, tagMap);
            const pLum = getColorLuminance(pHex);
            return (
              <div key={parent.tagId}>
                <div
                  onClick={() => (hasChildren ? toggleExpand(parent.tagId) : toggleTag(parent.tagId))}
                  className="flex items-center gap-1.5 px-1.5 py-1.5 rounded-[8px] cursor-pointer hover:bg-[var(--bk-fill-1)] transition-colors"
                >
                  <span className="w-4 h-4 flex items-center justify-center text-[var(--bk-text-4)] shrink-0">
                    {hasChildren ? (
                      isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />
                    ) : null}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => toggleTag(parent.tagId, e)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all"
                    style={{
                      backgroundColor: pSelected ? pHex : `${pHex}18`,
                      color: pSelected ? (pLum > 0.6 ? '#1f2329' : '#ffffff') : pHex,
                      boxShadow: pSelected ? `0 2px 6px ${pHex}55` : 'none',
                    }}
                  >
                    {pSelected && <Check className="w-3 h-3" />}
                    {parent.tagName}
                  </button>
                  {hasChildren && !isOpen && (
                    <span className="text-[11px] text-[var(--bk-text-4)] ml-0.5">{children.length}</span>
                  )}
                </div>

                {hasChildren && isOpen && (
                  <div className="ml-5 pl-2.5 py-1 border-l border-[var(--bk-line-2)] flex flex-wrap gap-1.5">
                    {children.map((child) => {
                      const cSelected = selectedTagIds.includes(child.tagId);
                      const cHex = resolveTagHex(child, tagMap);
                      const cLum = getColorLuminance(cHex);
                      return (
                        <button
                          key={child.tagId}
                          type="button"
                          onClick={(e) => toggleTag(child.tagId, e)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all"
                          style={{
                            backgroundColor: cSelected ? cHex : `${cHex}16`,
                            color: cSelected ? (cLum > 0.6 ? '#1f2329' : '#ffffff') : cHex,
                            boxShadow: cSelected ? `0 2px 6px ${cHex}45` : 'none',
                          }}
                        >
                          {cSelected && <Check className="w-3 h-3" />}
                          {child.tagName}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
