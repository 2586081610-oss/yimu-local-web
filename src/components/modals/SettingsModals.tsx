import React from 'react';
import dayjs from 'dayjs';
import { RotateCcw, Sliders, X } from 'lucide-react';
import { useLedger } from '../../store/LedgerContext';

export const PreferencesModal: React.FC = () => {
  const { prefsModalOpen, setPrefsModalOpen, preferences, updatePreferences } = useLedger();

  if (!prefsModalOpen) return null;

  const items: Array<{
    key: keyof typeof preferences;
    title: string;
    desc: string;
  }> = [
    {
      key: 'amountColorSwapped',
      title: '金额颜色红绿互换',
      desc: '默认红支绿收；开启后切换为绿支红收',
    },
    {
      key: 'categorySimplified',
      title: '分类精简显示',
      desc: '存在二级分类且名称不为「其他」时，仅显示二级分类名',
    },
    {
      key: 'showBillTime',
      title: '显示账单时间',
      desc: '在流水列表副标题最前显示 HH:mm 时间',
    },
    {
      key: 'remarkFirst',
      title: '备注优先显示',
      desc: '有备注时主标题优先显示备注，副标题显示分类',
    },
  ];

  return (
    <div className="fixed inset-0 bg-black/35 flex items-center justify-center z-50">
      <div className="bg-[var(--bk-surface)] rounded-[12px] w-[420px] p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--bk-line-2)]">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[var(--bk-primary)]" />
            <h3 className="text-base font-semibold text-[var(--bk-text-1)]">偏好设置</h3>
          </div>
          <button onClick={() => setPrefsModalOpen(false)}>
            <X className="w-4 h-4 text-[var(--bk-text-3)]" />
          </button>
        </div>

        <div className="space-y-3">
          {items.map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between gap-4 p-3 rounded-[10px] bg-[var(--bk-fill-1)] cursor-pointer"
            >
              <div>
                <div className="text-sm font-medium text-[var(--bk-text-1)]">{item.title}</div>
                <div className="text-xs text-[var(--bk-text-3)] mt-0.5">{item.desc}</div>
              </div>
              <input
                type="checkbox"
                checked={preferences[item.key]}
                onChange={(e) => updatePreferences({ [item.key]: e.target.checked })}
                className="accent-[var(--bk-primary)] w-4 h-4 shrink-0"
              />
            </label>
          ))}
        </div>

        <div className="flex justify-end pt-1">
          <button
            onClick={() => setPrefsModalOpen(false)}
            className="px-5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};

export const ImportBatchesModal: React.FC = () => {
  const { batchesModalOpen, setBatchesModalOpen, data, undoImportBatch } = useLedger();

  if (!batchesModalOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/35 flex items-center justify-center z-50">
      <div className="bg-[var(--bk-surface)] rounded-[12px] w-[520px] max-h-[75vh] flex flex-col p-5 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--bk-line-2)]">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-[#e67e22]" />
            <h3 className="text-base font-semibold text-[var(--bk-text-1)]">导入批次记录与一键撤销</h3>
          </div>
          <button onClick={() => setBatchesModalOpen(false)}>
            <X className="w-4 h-4 text-[var(--bk-text-3)]" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-3 space-y-2">
          {data.importBatches.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--bk-text-3)]">暂无历史导入批次</div>
          ) : (
            data.importBatches.map((bt) => (
              <div
                key={bt.importBatchId}
                className="p-3 rounded-[10px] bg-[var(--bk-fill-1)] flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-medium text-[var(--bk-text-1)]">
                    {bt.fileName || `批次 #${bt.importBatchId}`}
                  </div>
                  <div className="text-xs text-[var(--bk-text-3)] mt-0.5">
                    来源: {bt.source} · 导入 {bt.count} 条 · {dayjs(bt.createdAt).format('YYYY-MM-DD HH:mm:ss')}
                  </div>
                </div>
                <button
                  onClick={() => undoImportBatch(bt.importBatchId)}
                  className="px-3 py-1.5 rounded-[8px] text-xs font-medium bg-red-50 text-[var(--color-expense)] hover:bg-red-100 shrink-0"
                >
                  撤销该批次
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
