import React, { useEffect, useRef, useState } from 'react';
import { SidebarPanel } from '../components/home/SidebarPanel';
import { BillListPanel } from '../components/home/BillListPanel';
import { BillDetailPanel } from '../components/home/BillDetailPanel';
import { QuickInputPanel } from '../components/home/QuickInputPanel';

const NAV_WIDTH = 80;
const MIN_PANEL_WIDTH = 80;
const MIN_DETAIL_WIDTH = 280;
const HANDLE_TOTAL = 18; // 3 x 6px drag handles

function computeInitialWidths() {
  const avail = Math.max(800, window.innerWidth - NAV_WIDTH);
  const cachedVer = localStorage.getItem('panelCacheVersion');
  const cachedScreen = Number(localStorage.getItem('panelScreenWidth')) || 0;
  const cachedList = Number(localStorage.getItem('listPanelWidth')) || 0;
  const cachedBill = Number(localStorage.getItem('billPanelWidth')) || 0;
  const cachedInput = Number(localStorage.getItem('inputPanelWidth')) || 0;

  if (cachedVer === '2' && cachedScreen > 0 && cachedList > 0 && cachedBill > 0 && cachedInput > 0) {
    const ratioDiff = Math.abs(window.innerWidth - cachedScreen) / cachedScreen;
    const scale = ratioDiff > 0.05 ? window.innerWidth / cachedScreen : 1;
    return {
      list: Math.max(MIN_PANEL_WIDTH, Math.round(cachedList * scale)),
      bill: Math.max(MIN_PANEL_WIDTH, Math.round(cachedBill * scale)),
      input: Math.max(MIN_PANEL_WIDTH, Math.round(cachedInput * scale)),
    };
  }

  return {
    list: Math.round(avail * 0.207),
    bill: Math.round(avail * 0.245),
    input: Math.round(avail * 0.196),
  };
}

export const HomeView: React.FC = () => {
  const [widths, setWidths] = useState(computeInitialWidths);
  const draggingRef = useRef<{
    target: 'list' | 'bill' | 'input';
    startX: number;
    startWidths: typeof widths;
  } | null>(null);

  useEffect(() => {
    localStorage.setItem('panelCacheVersion', '2');
    localStorage.setItem('panelScreenWidth', String(window.innerWidth));
    localStorage.setItem('listPanelWidth', String(widths.list));
    localStorage.setItem('billPanelWidth', String(widths.bill));
    localStorage.setItem('inputPanelWidth', String(widths.input));
  }, [widths]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const drag = draggingRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const avail = window.innerWidth - NAV_WIDTH - HANDLE_TOTAL;

      if (drag.target === 'list') {
        const maxList = avail - drag.startWidths.bill - drag.startWidths.input - MIN_DETAIL_WIDTH;
        const nextList = Math.max(MIN_PANEL_WIDTH, Math.min(maxList, drag.startWidths.list + dx));
        setWidths({ ...drag.startWidths, list: nextList });
      } else if (drag.target === 'bill') {
        const maxBill = avail - drag.startWidths.list - drag.startWidths.input - MIN_DETAIL_WIDTH;
        const nextBill = Math.max(MIN_PANEL_WIDTH, Math.min(maxBill, drag.startWidths.bill + dx));
        setWidths({ ...drag.startWidths, bill: nextBill });
      } else if (drag.target === 'input') {
        const maxInput = avail - drag.startWidths.list - drag.startWidths.bill - MIN_DETAIL_WIDTH;
        const nextInput = Math.max(MIN_PANEL_WIDTH, Math.min(maxInput, drag.startWidths.input - dx));
        setWidths({ ...drag.startWidths, input: nextInput });
      }
    };

    const onMouseUp = () => {
      if (draggingRef.current) {
        draggingRef.current = null;
        document.body.style.cursor = '';
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const startDrag = (target: 'list' | 'bill' | 'input', e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = { target, startX: e.clientX, startWidths: widths };
    document.body.style.cursor = 'col-resize';
  };

  return (
    <div className="flex-1 h-full flex overflow-hidden">
      {/* 第 2 栏：账本/资产/标签 */}
      <div style={{ width: widths.list }} className="shrink-0 h-full overflow-hidden">
        <SidebarPanel />
      </div>

      {/* 拖拽条 6px */}
      <div
        onMouseDown={(e) => startDrag('list', e)}
        className="w-[6px] shrink-0 h-full cursor-col-resize bg-[var(--bk-bg)] hover:bg-[var(--bk-primary-soft-2)] transition-colors"
        title="拖拽调整栏宽"
      />

      {/* 第 3 栏：按日分组流水 */}
      <div style={{ width: widths.bill }} className="shrink-0 h-full overflow-hidden">
        <BillListPanel />
      </div>

      {/* 拖拽条 6px */}
      <div
        onMouseDown={(e) => startDrag('bill', e)}
        className="w-[6px] shrink-0 h-full cursor-col-resize bg-[var(--bk-bg)] hover:bg-[var(--bk-primary-soft-2)] transition-colors"
        title="拖拽调整栏宽"
      />

      {/* 第 4 栏：账单详情主区 */}
      <div className="flex-1 min-w-[280px] h-full overflow-hidden">
        <BillDetailPanel />
      </div>

      {/* 拖拽条 6px */}
      <div
        onMouseDown={(e) => startDrag('input', e)}
        className="w-[6px] shrink-0 h-full cursor-col-resize bg-[var(--bk-bg)] hover:bg-[var(--bk-primary-soft-2)] transition-colors"
        title="拖拽调整栏宽"
      />

      {/* 第 5 栏：快捷记账面板 */}
      <div style={{ width: widths.input }} className="shrink-0 h-full overflow-hidden">
        <QuickInputPanel />
      </div>
    </div>
  );
};
