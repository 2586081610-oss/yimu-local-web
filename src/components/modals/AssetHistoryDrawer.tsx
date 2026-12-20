import React, { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { Asset, AssetHistory } from '../../types/domain';
import { formatMoney, round2 } from '../../utils/format';
import { useLedger } from '../../store/LedgerContext';

export const AssetHistoryDrawer: React.FC<{ asset: Asset | null; onClose: () => void }> = ({
  asset,
  onClose,
}) => {
  const { fetchAssetHistory, calibrateAsset } = useLedger();
  const [history, setHistory] = useState<AssetHistory[]>([]);
  const [loading, setLoading] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [entered, setEntered] = useState(false);
  const [targetBalance, setTargetBalance] = useState<string>('');
  const [intoTotal, setIntoTotal] = useState<boolean>(true);
  const [note, setNote] = useState<string>('期初水位校准');

  const assetId = asset?.assetId ?? null;

  useEffect(() => {
    if (!asset) {
      setEntered(false);
      return;
    }
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, [asset]);

  useEffect(() => {
    if (assetId === null) return;
    let cancelled = false;
    setHistory([]);
    setLoading(true);
    setTargetBalance(String(asset?.assetNum ?? 0));
    setIntoTotal(asset?.intoTotalAsset ?? true);
    setNote('期初水位校准');
    fetchAssetHistory(assetId)
      .then((list) => {
        if (!cancelled) setHistory(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId]);

  useEffect(() => {
    if (!asset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [asset, onClose]);

  if (!asset) return null;

  const submitCalibrate = async () => {
    const target = Number(targetBalance);
    if (!Number.isFinite(target)) return;
    setCalibrating(true);
    try {
      await calibrateAsset(asset.assetId, {
        targetBalance: round2(target),
        intoTotalAsset: intoTotal,
        note: note.trim() || '期初水位校准',
      });
      setHistory(await fetchAssetHistory(asset.assetId));
    } finally {
      setCalibrating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50">
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/35 transition-opacity duration-200 ${entered ? 'opacity-100' : 'opacity-0'}`}
      />
      <div
        className={`absolute right-0 top-0 bottom-0 w-[420px] max-w-[92vw] bg-[var(--bk-surface)] shadow-2xl flex flex-col transition-transform duration-200 ${
          entered ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* 顶部账户概览 */}
        <div className="p-5 border-b border-[var(--bk-line-2)]">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-base font-semibold text-[var(--bk-text-1)]">{asset.assetName}</h3>
            </div>
            <button onClick={onClose}>
              <X className="w-4 h-4 text-[var(--bk-text-3)]" />
            </button>
          </div>
          <div className="mt-4 flex items-end justify-between">
            <div>
              <div className="text-[11px] text-[var(--bk-text-3)]">当前余额</div>
              <div
                className={`text-2xl font-semibold mt-0.5 ${
                  asset.assetNum < 0 ? 'text-[var(--color-expense)]' : 'text-[var(--bk-text-1)]'
                }`}
              >
                ¥{formatMoney(asset.assetNum)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-[var(--bk-text-3)]">期初水位</div>
              <div className="text-sm text-[var(--bk-text-2)] mt-1">¥{formatMoney(asset.openingBalance ?? 0)}</div>
            </div>
          </div>
          <div className="mt-3">
            <span
              className={`inline-block px-2 py-0.5 rounded-full text-[11px] ${
                asset.intoTotalAsset !== false
                  ? 'bg-[var(--bk-primary-soft)] text-[var(--bk-primary)]'
                  : 'bg-[var(--bk-fill-2)] text-[var(--bk-text-3)]'
              }`}
            >
              {asset.intoTotalAsset !== false ? '计入总资产' : '不计入总资产'}
            </span>
          </div>
        </div>

        {/* 期初水位校准（可折叠） */}
        <div className="mx-4 mt-4 rounded-[10px] border border-[var(--bk-line-2)] overflow-hidden">
          <button
            onClick={() => setExpanded((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2.5 bg-[var(--bk-fill-1)] text-sm font-medium text-[var(--bk-text-1)]"
          >
            <span>期初水位校准</span>
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {expanded && (
            <div className="p-3 space-y-3">
              <label className="flex flex-col gap-1 text-xs text-[var(--bk-text-2)]">
                目标真实余额
                <input
                  type="number"
                  step="0.01"
                  value={targetBalance}
                  onChange={(e) => setTargetBalance(e.target.value)}
                  className="px-2 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-bg)] text-sm text-[var(--bk-text-1)]"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--bk-text-2)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={intoTotal}
                  onChange={(e) => setIntoTotal(e.target.checked)}
                  className="accent-[var(--bk-primary)] w-3.5 h-3.5"
                />
                计入总资产
              </label>
              <label className="flex flex-col gap-1 text-xs text-[var(--bk-text-2)]">
                备注
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="px-2 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-bg)] text-sm text-[var(--bk-text-1)]"
                />
              </label>
              <div className="flex justify-end">
                <button
                  onClick={() => void submitCalibrate()}
                  disabled={calibrating || targetBalance === ''}
                  className="px-4 py-1.5 text-xs rounded-[8px] bg-[var(--bk-primary)] text-white font-medium disabled:opacity-40"
                >
                  {calibrating ? '校准中…' : '提交校准'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 变动时间轴 */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          <div className="text-xs font-semibold text-[var(--bk-text-1)] mb-3">账户变动历史</div>
          {loading ? (
            <div className="py-10 text-center text-xs text-[var(--bk-text-3)]">加载中…</div>
          ) : history.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--bk-text-3)]">暂无变动记录</div>
          ) : (
            history.map((h) => {
              const change = h.changeNum ?? 0;
              const current = h.currentNum ?? h.historyNum;
              return (
                <div key={h.assetHistoryId} className="relative pl-6 pb-4 ml-2 border-l border-[var(--bk-line-2)] last:border-l-transparent">
                  <span className="absolute -left-[5px] top-1 w-2.5 h-2.5 rounded-full bg-[var(--bk-primary)]" />
                  <div className="text-[11px] text-[var(--bk-text-3)]">{dayjs(h.time).format('YYYY-MM-DD HH:mm')}</div>
                  <div className="text-sm text-[var(--bk-text-1)] mt-0.5">
                    {h.changeContent || h.remark || '账户变动'}
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <span
                      className={`text-sm font-medium ${
                        change > 0
                          ? 'text-[var(--color-income)]'
                          : change < 0
                          ? 'text-[var(--color-expense)]'
                          : 'text-[var(--bk-text-3)]'
                      }`}
                    >
                      {formatMoney(change, true)}
                    </span>
                    <span className="text-xs text-[var(--bk-text-2)]">余额 ¥{formatMoney(current)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
