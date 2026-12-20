import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Compass,
  Download,
  FileSpreadsheet,
  FolderTree,
  Home,
  RefreshCw,
  Repeat,
  RotateCcw,
  Search,
  Settings,
  Sliders,
  Target,
  Zap,
} from 'lucide-react';
import { useLedger } from '../store/LedgerContext';
import { exportBillsToCsv, exportBillsToXlsx } from '../utils/importParsers';
import { NavTab } from '../types/domain';

export const LeftNavRail: React.FC = () => {
  const {
    activeNav,
    setActiveNav,
    refreshAll,
    loading,
    backendOnline,
    setPrefsModalOpen,
    setImportModalOpen,
    setBatchesModalOpen,
    setCategoryModalOpen,
    setRulesModalOpen,
    setBudgetModalOpen,
    setCycleModalOpen,
    data,
    showToast,
  } = useLedger();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const topItems: Array<{ id: NavTab; label: string; Icon: React.FC<{ className?: string }> }> = [
    { id: 'home', label: '首页', Icon: Home },
    { id: 'stats', label: '统计', Icon: BarChart3 },
    { id: 'search', label: '搜索', Icon: Search },
    { id: 'ecosystem', label: '生态', Icon: Compass },
  ];

  const handleExportCsv = () => {
    setMenuOpen(false);
    exportBillsToCsv(
      data.bills,
      data.accountBooks,
      data.assets,
      data.parentCategories,
      data.childCategories,
      data.tags,
      data.refunds,
      data.reimbursements
    );
    showToast(`已导出 ${data.bills.length} 条账单为 CSV`, 'success');
  };

  const handleExportXlsx = () => {
    setMenuOpen(false);
    exportBillsToXlsx(
      data.bills,
      data.accountBooks,
      data.assets,
      data.parentCategories,
      data.childCategories,
      data.tags,
      data.refunds,
      data.reimbursements
    );
    showToast(`已导出 ${data.bills.length} 条账单为 Excel (.xlsx)`, 'success');
  };

  return (
    <aside className="w-[80px] shrink-0 h-full bg-[var(--bk-surface)] border-r border-[var(--bk-line)] flex flex-col items-center justify-between py-4 select-none z-20">
      {/* Top: Brand + Primary Nav */}
      <div className="flex flex-col items-center gap-5 w-full">
        <div className="flex flex-col items-center gap-1">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-base shadow-sm"
            style={{ backgroundColor: 'var(--bk-primary)' }}
            title="一木记账 · 本地离线版"
          >
            木
          </div>
          <span
            className="text-[10px] font-medium px-1.5 py-0.5 rounded-full"
            style={{
              backgroundColor: backendOnline ? 'var(--bk-primary-soft)' : '#FFF7E8',
              color: backendOnline ? 'var(--bk-primary)' : '#7A5200',
            }}
            title={backendOnline ? '已连接本地 SQLite 服务 (127.0.0.1:20020)' : '本地演示内存模式（后端未连接）'}
          >
            {backendOnline ? '本地库' : '演示'}
          </span>
        </div>

        <nav className="flex flex-col items-center gap-2 w-full px-2">
          {topItems.map(({ id, label, Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                onClick={() => setActiveNav(id)}
                className={`w-full py-2.5 rounded-[10px] flex flex-col items-center justify-center gap-1 transition-colors text-xs font-medium ${
                  active
                    ? 'text-[var(--bk-primary)] bg-[var(--bk-primary-soft-2)]'
                    : 'text-[var(--bk-text-2)] hover:bg-[var(--bk-fill-1)]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom: Refresh & Settings */}
      <div className="flex flex-col items-center gap-2 w-full px-2 relative" ref={menuRef}>
        <button
          onClick={() => {
            refreshAll().then(() => showToast('数据已刷新', 'info'));
          }}
          className="w-full py-2.5 rounded-[10px] flex flex-col items-center justify-center gap-1 text-xs font-medium text-[var(--bk-text-2)] hover:bg-[var(--bk-fill-1)] transition-colors"
          title="从本地数据库刷新数据"
        >
          <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin text-[var(--bk-primary)]' : ''}`} />
          <span>刷新数据</span>
        </button>

        <button
          onClick={() => setMenuOpen((o) => !o)}
          className={`w-full py-2.5 rounded-[10px] flex flex-col items-center justify-center gap-1 text-xs font-medium transition-colors ${
            menuOpen
              ? 'text-[var(--bk-primary)] bg-[var(--bk-primary-soft)]'
              : 'text-[var(--bk-text-2)] hover:bg-[var(--bk-fill-1)]'
          }`}
        >
          <Settings className="w-5 h-5" />
          <span>设置</span>
        </button>

        {menuOpen && (
          <div className="absolute left-[76px] bottom-2 w-44 bg-[var(--bk-surface)] border border-[var(--bk-line)] rounded-xl shadow-lg py-1.5 z-50">
            <button
              onClick={() => {
                setMenuOpen(false);
                setPrefsModalOpen(true);
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)] flex items-center gap-2.5"
            >
              <Sliders className="w-4 h-4 text-[var(--bk-primary)]" />
              <span>偏好设置</span>
            </button>
            <button
              onClick={() => {
                setMenuOpen(false);
                setImportModalOpen(true);
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)] flex items-center gap-2.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-[var(--bk-primary)]" />
              <span>账单导入</span>
            </button>
            <button
              onClick={() => {
                setMenuOpen(false);
                setCategoryModalOpen(true);
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)] flex items-center gap-2.5"
            >
              <FolderTree className="w-4 h-4 text-[var(--bk-primary)]" />
              <span>分类管理</span>
            </button>
            <button
              onClick={() => {
                setMenuOpen(false);
                setRulesModalOpen(true);
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)] flex items-center gap-2.5"
            >
              <Zap className="w-4 h-4 text-[#833DFF]" />
              <span>自动规则引擎</span>
            </button>
            <button
              onClick={() => {
                setMenuOpen(false);
                setBudgetModalOpen(true);
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)] flex items-center gap-2.5"
            >
              <Target className="w-4 h-4 text-[#2E7D63]" />
              <span>预算管理</span>
            </button>
            <button
              onClick={() => {
                setMenuOpen(false);
                setCycleModalOpen(true);
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)] flex items-center gap-2.5"
            >
              <Repeat className="w-4 h-4 text-[#2F6BFF]" />
              <span>周期记账模板</span>
            </button>
            <button
              onClick={handleExportCsv}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)] flex items-center gap-2.5"
            >
              <Download className="w-4 h-4 text-[var(--bk-primary)]" />
              <span>导出 CSV</span>
            </button>
            <button
              onClick={handleExportXlsx}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)] flex items-center gap-2.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-[var(--bk-primary)]" />
              <span>导出 Excel (.xlsx)</span>
            </button>
            <div className="my-1 border-t border-[var(--bk-line-2)]" />
            <button
              onClick={() => {
                setMenuOpen(false);
                setBatchesModalOpen(true);
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[var(--bk-text-1)] hover:bg-[var(--bk-fill-1)] flex items-center gap-2.5"
            >
              <RotateCcw className="w-4 h-4 text-[#e67e22]" />
              <span>批次撤销 ({data.importBatches.length})</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
