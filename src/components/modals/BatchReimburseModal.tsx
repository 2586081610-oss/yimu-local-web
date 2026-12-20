import React, { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Check, X } from 'lucide-react';
import { AssetType } from '../../types/domain';
import { INCOME_PARENT_CATEGORY_ID } from '../../constants/categories';
import {
  formatMoney,
  getBillReimbursedAmount,
  getCategoryDisplayName,
  round2,
} from '../../utils/format';
import { useLedger } from '../../store/LedgerContext';

export const BatchReimburseModal: React.FC = () => {
  const {
    batchReimburseModalOpen,
    setBatchReimburseModalOpen,
    data,
    currentBookId,
    reimbursementMap,
    parentCategoryMap,
    childCategoryMap,
    preferences,
    batchReimburseBills,
  } = useLedger();

  const [showAllBooks, setShowAllBooks] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [targetAssetId, setTargetAssetId] = useState<number>(0);
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [timeLocal, setTimeLocal] = useState<string>(() => dayjs().format('YYYY-MM-DDTHH:mm'));
  const [remark, setRemark] = useState<string>('');
  const [end, setEnd] = useState<boolean>(true);

  const pendingBills = useMemo(
    () =>
      data.bills
        .filter(
          (b) => b.reimbursement && !b.reimbursementEnd && b.parentCategoryId !== INCOME_PARENT_CATEGORY_ID
        )
        .filter((b) => showAllBooks || b.accountBookId === currentBookId)
        .slice()
        .sort((a, b) => b.time - a.time),
    [data.bills, showAllBooks, currentBookId]
  );

  const accounts = useMemo(
    () =>
      data.assets
        .filter(
          (a) =>
            !a.hide &&
            (a.assetType === AssetType.CAPITAL ||
              a.assetType === AssetType.CREDIT_CARD ||
              a.assetType === AssetType.REIMBURSEMENT)
        )
        .slice()
        .sort((a, b) => b.positionWeight - a.positionWeight),
    [data.assets]
  );

  const unpaidOf = (billId: number, cost: number): number => {
    const reimbursed = reimbursementMap.get(billId)?.reimbursementNum ?? 0;
    return round2(Math.max(0, Math.abs(cost) - reimbursed));
  };

  const selectedBills = useMemo(
    () => pendingBills.filter((b) => selectedIds.has(b.billId)),
    [pendingBills, selectedIds]
  );

  const selectedUnpaidSum = useMemo(
    () => round2(selectedBills.reduce((s, b) => s + unpaidOf(b.billId, b.cost), 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedBills, data.bills, reimbursementMap]
  );

  const selectedKey = selectedBills.map((b) => b.billId).sort((a, b) => a - b).join(',');

  // 打开弹窗时重置表单；勾选变化时自动同步实发总额为选中待报销之和
  useEffect(() => {
    if (batchReimburseModalOpen) {
      setSelectedIds(new Set());
      setShowAllBooks(false);
      setTotalAmount(0);
      setRemark('');
      setEnd(true);
      setTimeLocal(dayjs().format('YYYY-MM-DDTHH:mm'));
      const first = data.assets
        .filter(
          (a) =>
            !a.hide &&
            (a.assetType === AssetType.CAPITAL ||
              a.assetType === AssetType.CREDIT_CARD ||
              a.assetType === AssetType.REIMBURSEMENT)
        )
        .sort((a, b) => b.positionWeight - a.positionWeight)[0];
      setTargetAssetId(first?.assetId ?? 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchReimburseModalOpen]);

  useEffect(() => {
    if (!batchReimburseModalOpen) return;
    setTotalAmount(round2(selectedUnpaidSum));
  }, [batchReimburseModalOpen, selectedKey, selectedUnpaidSum]);

  // 实时按比例分摊预览：前 n-1 笔按比例，最后一笔吸收舍入尾差，逐分之和 === 实发总额
  const allocations = useMemo(() => {
    const unpaids = selectedBills.map((b) => unpaidOf(b.billId, b.cost));
    const sum = round2(unpaids.reduce((s, v) => s + v, 0));
    const total = round2(totalAmount);
    let allocated = 0;
    return unpaids.map((unpaid, i) => {
      if (i === unpaids.length - 1) return round2(total - allocated);
      const part = round2(sum > 0 ? (total * unpaid) / sum : total / unpaids.length);
      allocated = round2(allocated + part);
      return part;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBills, totalAmount, data.bills, reimbursementMap]);

  if (!batchReimburseModalOpen) return null;

  const allSelected = pendingBills.length > 0 && pendingBills.every((b) => selectedIds.has(b.billId));

  const toggleOne = (billId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(billId)) next.delete(billId);
      else next.add(billId);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(pendingBills.map((b) => b.billId)));
  };

  const submit = async () => {
    if (selectedBills.length === 0 || !targetAssetId || totalAmount <= 0) return;
    await batchReimburseBills({
      billIds: selectedBills.map((b) => b.billId),
      targetAssetId,
      totalAmount: round2(totalAmount),
      time: dayjs(timeLocal).valueOf(),
      remark: remark.trim(),
      end,
    });
    setBatchReimburseModalOpen(false);
  };

  return (
    <div className="fixed inset-0 bg-black/35 flex items-center justify-center z-50">
      <div className="bg-[var(--bk-surface)] rounded-[12px] w-[760px] max-w-[95vw] max-h-[88vh] flex flex-col p-5 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--bk-line-2)]">
          <h3 className="text-base font-semibold text-[var(--bk-text-1)]">批量报销结算</h3>
          <button onClick={() => setBatchReimburseModalOpen(false)}>
            <X className="w-4 h-4 text-[var(--bk-text-3)]" />
          </button>
        </div>

        <div className="flex items-center justify-between py-3">
          <label className="flex items-center gap-2 text-xs text-[var(--bk-text-2)] cursor-pointer">
            <input
              type="checkbox"
              checked={showAllBooks}
              onChange={(e) => {
                setShowAllBooks(e.target.checked);
                setSelectedIds(new Set());
              }}
              className="accent-[var(--bk-primary)] w-3.5 h-3.5"
            />
            显示全部账本待报销
          </label>
          <div className="flex gap-3 text-xs">
            <button onClick={toggleAll} className="text-[var(--bk-primary)] font-medium">
              {allSelected ? '清空选择' : '全选'}
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="text-[var(--bk-text-3)]"
            >
              清空
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto rounded-[10px] border border-[var(--bk-line-2)]">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-[var(--bk-fill-1)] text-[var(--bk-text-3)]">
              <tr>
                <th className="w-9 px-2 py-2"></th>
                <th className="px-2 py-2 text-left">日期 / 分类备注</th>
                <th className="px-2 py-2 text-right">原金额</th>
                <th className="px-2 py-2 text-right">已报销</th>
                <th className="px-2 py-2 text-right">待报销</th>
                <th className="px-2 py-2 text-right">本次分摊</th>
              </tr>
            </thead>
            <tbody>
              {pendingBills.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[var(--bk-text-3)]">
                    当前范围暂无待报销支出账单
                  </td>
                </tr>
              )}
              {pendingBills.map((b) => {
                const reimbursed = getBillReimbursedAmount(b, reimbursementMap);
                const unpaid = unpaidOf(b.billId, b.cost);
                const idx = selectedBills.findIndex((s) => s.billId === b.billId);
                const cat = getCategoryDisplayName(
                  b.parentCategoryId,
                  b.childCategoryId,
                  parentCategoryMap,
                  childCategoryMap,
                  preferences.categorySimplified
                );
                return (
                  <tr
                    key={b.billId}
                    onClick={() => toggleOne(b.billId)}
                    className={`cursor-pointer border-t border-[var(--bk-line-2)] ${
                      selectedIds.has(b.billId) ? 'bg-[var(--bk-primary-soft)]' : ''
                    }`}
                  >
                    <td className="px-2 py-2 text-center">
                      <span
                        className={`inline-flex items-center justify-center w-4 h-4 rounded-[4px] border ${
                          selectedIds.has(b.billId)
                            ? 'bg-[var(--bk-primary)] border-[var(--bk-primary)] text-white'
                            : 'border-[var(--bk-line)]'
                        }`}
                      >
                        {selectedIds.has(b.billId) && <Check className="w-3 h-3" />}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-left text-[var(--bk-text-1)]">
                      <div>{dayjs(b.time).format('YYYY-MM-DD HH:mm')}</div>
                      <div className="text-[11px] text-[var(--bk-text-3)]">
                        {cat}
                        {b.billRemark ? ` · ${b.billRemark}` : ''}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right text-[var(--bk-text-2)]">{formatMoney(Math.abs(b.cost))}</td>
                    <td className="px-2 py-2 text-right text-[var(--bk-text-3)]">{formatMoney(reimbursed)}</td>
                    <td className="px-2 py-2 text-right text-[var(--color-expense)] font-medium">{formatMoney(unpaid)}</td>
                    <td className="px-2 py-2 text-right font-medium">
                      {selectedIds.has(b.billId) && idx >= 0 ? (
                        <span className="text-[var(--bk-primary)]">¥{formatMoney(allocations[idx] ?? 0)}</span>
                      ) : (
                        <span className="text-[var(--bk-text-4)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-3 p-3 rounded-[10px] bg-[var(--bk-fill-1)] space-y-3">
          <div className="text-xs font-semibold text-[var(--bk-text-1)]">结算表单</div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs text-[var(--bk-text-2)]">
              到账账户
              <select
                value={targetAssetId}
                onChange={(e) => setTargetAssetId(Number(e.target.value))}
                className="px-2 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-bg)] text-sm text-[var(--bk-text-1)]"
              >
                <option value={0}>请选择账户</option>
                {accounts.map((a) => (
                  <option key={a.assetId} value={a.assetId}>
                    {a.assetName}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--bk-text-2)]">
              实发报销总额
              <input
                type="number"
                step="0.01"
                value={totalAmount}
                onChange={(e) => setTotalAmount(Number(e.target.value))}
                className="px-2 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-bg)] text-sm text-[var(--bk-text-1)]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--bk-text-2)]">
              时间
              <input
                type="datetime-local"
                value={timeLocal}
                onChange={(e) => setTimeLocal(e.target.value)}
                className="px-2 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-bg)] text-sm text-[var(--bk-text-1)]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--bk-text-2)]">
              备注
              <input
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="报销结算"
                className="px-2 py-1.5 rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-bg)] text-sm text-[var(--bk-text-1)]"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--bk-text-2)] cursor-pointer">
            <input
              type="checkbox"
              checked={end}
              onChange={(e) => setEnd(e.target.checked)}
              className="accent-[var(--bk-primary)] w-3.5 h-3.5"
            />
            标记全部已结清 (end)
          </label>
        </div>

        <div className="flex items-center justify-between pt-3">
          <div className="text-xs text-[var(--bk-text-2)]">
            已选 <span className="font-semibold text-[var(--bk-primary)]">{selectedBills.length}</span> 笔 ·
            分摊合计 <span className="font-semibold text-[var(--bk-text-1)]">¥{formatMoney(round2(allocations.reduce((s, v) => s + v, 0)))}</span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setBatchReimburseModalOpen(false)}
              className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
            >
              取消
            </button>
            <button
              onClick={() => void submit()}
              disabled={selectedBills.length === 0 || !targetAssetId || totalAmount <= 0}
              className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium disabled:opacity-40"
            >
              确认结算
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
