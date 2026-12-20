import React, { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { ArrowRight, CalendarClock, Delete, Sparkles, Tag as TagIcon } from 'lucide-react';
import { useLedger } from '../../store/LedgerContext';
import { AssetType, BillRecordType, LendType } from '../../types/domain';
import {
  DEFAULT_EXPENSE_PARENT_CATEGORY_ID,
  INCOME_PARENT_CATEGORY_ID,
} from '../../constants/categories';
import { parseNaturalBillInput } from '../../utils/nlpParser';
import {
  calcBackspace,
  calcEvaluate,
  calcInputDigit,
  calcInputOperator,
  CalcOperator,
  CalcState,
  INITIAL_CALC_STATE,
} from '../../utils/calculator';
import { CategoryBadge } from '../CategoryBadge';
import { TagPickerPopover } from '../TagPickerPopover';
import { formatMoney, round2 } from '../../utils/format';

type QuickTab = 'expense' | 'income' | 'transfer' | 'lend';

export const QuickInputPanel: React.FC = () => {
  const { data, currentBookId, saveBill, saveTransfer, saveLend, saveAsset, showToast } = useLedger();

  const [tab, setTab] = useState<QuickTab>('expense');
  const [nlpText, setNlpText] = useState('');
  const [nlpHint, setNlpHint] = useState<string | null>(null);

  const [selectedParentId, setSelectedParentId] = useState<number>(DEFAULT_EXPENSE_PARENT_CATEGORY_ID);
  const [selectedChildId, setSelectedChildId] = useState<number>(707);

  const [assetId, setAssetId] = useState<number>(() => {
    const first = data.assets.find((a) => !a.hide && a.assetType === AssetType.CAPITAL);
    return first?.assetId ?? -1;
  });
  const [timeStr, setTimeStr] = useState(() => dayjs().format('YYYY-MM-DDTHH:mm'));
  const [remark, setRemark] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [notIntoTotal, setNotIntoTotal] = useState(false);
  const [notIntoBudget, setNotIntoBudget] = useState(false);
  const [isReimburse, setIsReimburse] = useState(false);
  const [discountInput, setDiscountInput] = useState('');

  // 转账 Tab 状态
  const [fromAssetId, setFromAssetId] = useState<number>(() => data.assets[0]?.assetId ?? 1);
  const [toAssetId, setToAssetId] = useState<number>(() => data.assets[1]?.assetId ?? 2);
  const [transferAmount, setTransferAmount] = useState('');
  const [serviceCharge, setServiceCharge] = useState('0');

  // 借贷 Tab 状态
  const [lendType, setLendType] = useState<LendType>(LendType.LEND);
  const [selectedDebtAssetId, setSelectedDebtAssetId] = useState<number>(() => {
    const first = data.assets.find((a) => !a.hide && a.assetType === AssetType.LEND);
    return first?.assetId ?? -1;
  });
  const [newDebtAssetName, setNewDebtAssetName] = useState('');
  const [lendRepayAssetId, setLendRepayAssetId] = useState<number>(0);
  const [lendAmount, setLendAmount] = useState('');
  const [lendInterest, setLendInterest] = useState('0');

  // 计算器状态
  const [calc, setCalc] = useState<CalcState>(INITIAL_CALC_STATE);

  const visibleParents = useMemo(() => {
    return data.parentCategories
      .filter((p) => {
        if (p.hide) return false;
        return tab === 'income' ? p.categoryId === INCOME_PARENT_CATEGORY_ID : p.categoryId !== INCOME_PARENT_CATEGORY_ID;
      })
      .sort((a, b) => b.positionWeight - a.positionWeight);
  }, [data.parentCategories, tab]);

  const visibleChildren = useMemo(() => {
    return data.childCategories
      .filter((c) => !c.hide && c.parentCategoryId === selectedParentId)
      .sort((a, b) => b.positionWeight - a.positionWeight);
  }, [data.childCategories, selectedParentId]);

  const activeAssets = useMemo(
    () =>
      data.assets.filter(
        (a) =>
          !a.hide &&
          [AssetType.CAPITAL, AssetType.CREDIT_CARD, AssetType.RECHARGE].includes(a.assetType)
      ),
    [data.assets]
  );

  // 债务账户按借贷子类型筛选：借出/收款对应 LEND，借入/还款对应 BORROW
  const isLendSide = lendType === LendType.LEND || lendType === LendType.LEND_COLLECTION;
  const lendSideAssets = useMemo(() => {
    const targetType = isLendSide ? AssetType.LEND : AssetType.BORROW;
    return data.assets.filter((a) => !a.hide && a.assetType === targetType);
  }, [data.assets, isLendSide]);

  const handleTabSwitch = (next: QuickTab) => {
    setTab(next);
    if (next === 'income') {
      setSelectedParentId(INCOME_PARENT_CATEGORY_ID);
      const firstInc = data.childCategories.find((c) => c.parentCategoryId === INCOME_PARENT_CATEGORY_ID && !c.hide);
      setSelectedChildId(firstInc?.categoryId ?? 904);
    } else if (next === 'expense') {
      setSelectedParentId(DEFAULT_EXPENSE_PARENT_CATEGORY_ID);
      setSelectedChildId(707);
    } else if (next === 'lend') {
      setSelectedDebtAssetId(lendSideAssets[0]?.assetId ?? -1);
      setLendRepayAssetId(activeAssets[0]?.assetId ?? 0);
    }
  };

  const handleLendTypeChange = (next: LendType) => {
    setLendType(next);
    const nextIsLendSide = next === LendType.LEND || next === LendType.LEND_COLLECTION;
    const targetType = nextIsLendSide ? AssetType.LEND : AssetType.BORROW;
    const first = data.assets.find((a) => !a.hide && a.assetType === targetType);
    setSelectedDebtAssetId(first?.assetId ?? -1);
  };

  const handleCreateDebtAsset = async () => {
    const name = newDebtAssetName.trim();
    if (!name) {
      showToast('请输入债务账户名称', 'error');
      return;
    }
    const assetType = isLendSide ? AssetType.LEND : AssetType.BORROW;
    const nextId = Math.max(0, ...data.assets.map((a) => a.assetId)) + 1;
    await saveAsset({ assetName: name, assetType, assetNum: 0, showBook: [] });
    setSelectedDebtAssetId(nextId);
    setNewDebtAssetName('');
  };

  /** 执行纯本地 6 步规则 NLP 识别 */
  const handleRunNlp = () => {
    if (!nlpText.trim()) return;
    const res = parseNaturalBillInput(nlpText, data.assets, data.parentCategories, data.childCategories);

    setTimeStr(dayjs(res.time).format('YYYY-MM-DDTHH:mm'));
    setRemark(res.remark);

    if (res.recognizeType === 'transfer' || res.recognizeType === 'repayment') {
      setTab('transfer');
      if (res.fromAssetId) setFromAssetId(res.fromAssetId);
      if (res.toAssetId) setToAssetId(res.toAssetId);
      if (res.amount !== null) setTransferAmount(String(res.amount));
      setNlpHint(res.recognizeType === 'repayment' ? '已识别为信用卡/账户还款' : '已识别为账户转账');
      return;
    }

    setTab(res.isIncome ? 'income' : 'expense');
    setSelectedParentId(res.parentCategoryId);
    setSelectedChildId(res.childCategoryId);
    if (res.assetId !== null) setAssetId(res.assetId);
    if (res.amount !== null) {
      setCalc({
        display: String(res.amount),
        accumulator: null,
        pendingOp: null,
        waitingNextOperand: false,
      });
    }
    setNlpHint(`本地规则识别 · 置信度 ${res.confidence}%`);
  };

  const handleCommitBill = async (keepGoing: boolean) => {
    const evaluated = calcEvaluate(calc);
    setCalc(evaluated);
    const num = round2(parseFloat(evaluated.display) || 0);
    if (num <= 0) {
      showToast('请输入有效金额', 'error');
      return;
    }
    const ts = dayjs(timeStr).isValid() ? dayjs(timeStr).valueOf() : Date.now();
    await saveBill({
      accountBookId: currentBookId,
      assetId,
      parentCategoryId: selectedParentId,
      childCategoryId: selectedChildId,
      billType: nlpHint ? BillRecordType.QUICK : BillRecordType.MANUAL,
      cost: tab === 'income' ? num : -num,
      time: ts,
      billRemark: remark.trim(),
      tags: selectedTagIds,
      notIntoTotal,
      notIntoBudget,
      reimbursement: isReimburse,
      discountNumber: parseFloat(discountInput) || 0,
    });

    // 重置金额与备注；若「再记」则保留日期与账户上下文
    setCalc(INITIAL_CALC_STATE);
    setRemark('');
    setNlpText('');
    setNlpHint(null);
    setDiscountInput('');
    if (!keepGoing) {
      setSelectedTagIds([]);
      setNotIntoTotal(false);
      setNotIntoBudget(false);
      setIsReimburse(false);
    }
  };

  const handleCommitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = round2(parseFloat(transferAmount) || 0);
    if (amt <= 0) {
      showToast('转账金额必须大于 0', 'error');
      return;
    }
    if (fromAssetId === toAssetId) {
      showToast('转出账户与转入账户不能相同', 'error');
      return;
    }
    await saveTransfer({
      accountBookId: currentBookId,
      fromAssetId,
      toAssetId,
      amount: amt,
      serviceCharge: round2(parseFloat(serviceCharge) || 0),
      time: dayjs(timeStr).isValid() ? dayjs(timeStr).valueOf() : Date.now(),
      remark: remark.trim(),
    });
    setTransferAmount('');
    setServiceCharge('0');
    setRemark('');
    setNlpText('');
    setNlpHint(null);
  };

  const handleCommitLend = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = round2(parseFloat(lendAmount) || 0);
    if (amount <= 0) {
      showToast('借贷金额必须大于 0', 'error');
      return;
    }
    const interest = round2(parseFloat(lendInterest) || 0);
    if (interest < 0) {
      showToast('利息/手续费不能为负', 'error');
      return;
    }
    if (selectedDebtAssetId < 0) {
      showToast('请选择债务账户', 'error');
      return;
    }
    const ts = dayjs(timeStr).isValid() ? dayjs(timeStr).valueOf() : Date.now();
    await saveLend({
      accountBookId: currentBookId,
      type: lendType,
      assetId: selectedDebtAssetId,
      repaymentAssetId: lendRepayAssetId,
      amount,
      interest,
      time: ts,
      inTime:
        lendType === LendType.LEND_COLLECTION || lendType === LendType.BORROW_REPAYMENT ? ts : 0,
      remark: remark.trim(),
    });
    setLendAmount('');
    setLendInterest('0');
    setRemark('');
  };

  // 双向余额变动提示：fund 为资金账户变动，debt 为债务账户变动
  const lendHint = (() => {
    const x = round2(parseFloat(lendAmount) || 0);
    switch (lendType) {
      case LendType.LEND:
        return { fund: -x, debt: x, debtName: '借出账户' };
      case LendType.LEND_COLLECTION:
        return { fund: x, debt: -x, debtName: '借出账户' };
      case LendType.BORROW:
        return { fund: x, debt: -x, debtName: '借入账户' };
      case LendType.BORROW_REPAYMENT:
        return { fund: -x, debt: x, debtName: '借入账户' };
      default:
        return { fund: 0, debt: 0, debtName: '债务账户' };
    }
  })();
  const fundName =
    lendRepayAssetId > 0
      ? data.assets.find((a) => a.assetId === lendRepayAssetId)?.assetName || '资金账户'
      : '资金账户';

  const toAssetObj = data.assets.find((a) => a.assetId === toAssetId);
  const isRepaymentMode = toAssetObj?.assetType === AssetType.CREDIT_CARD;

  return (
    <section className="h-full bg-[var(--bk-surface)] flex flex-col overflow-hidden select-none">
      {/* 1. 纯本地自然语言输入框 */}
      <div className="p-3 border-b border-[var(--bk-line)] space-y-2 shrink-0">
        <div className="relative flex items-center gap-1.5">
          <div className="relative flex-1">
            <Sparkles className="w-3.5 h-3.5 text-[var(--bk-primary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={nlpText}
              onChange={(e) => setNlpText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleRunNlp();
                }
              }}
              placeholder="输入账单，如：午餐30、微信买菜25.5"
              className="w-full pl-8 pr-2.5 py-2 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
            />
          </div>
          <button
            type="button"
            onClick={handleRunNlp}
            className="px-2.5 py-2 rounded-[8px] text-xs font-medium bg-[var(--bk-primary-soft-2)] text-[var(--bk-primary)] hover:bg-[var(--bk-primary)] hover:text-white transition-colors shrink-0"
          >
            识别
          </button>
        </div>
        {nlpHint && (
          <div className="text-[11px] text-[var(--bk-primary)] px-1 flex items-center justify-between">
            <span>✓ {nlpHint}</span>
            <button onClick={() => setNlpHint(null)} className="text-[var(--bk-text-3)] hover:underline">
              清除
            </button>
          </div>
        )}

        {/* 支出 / 收入 / 转账 / 借贷 Tab + 周期模板入口 */}
        <div className="flex items-center gap-1.5">
          <div className="flex-1 grid grid-cols-4 bg-[var(--bk-fill-2)] p-1 rounded-[8px] text-xs font-medium">
            {(
              [
                { id: 'expense', label: '支出' },
                { id: 'income', label: '收入' },
                { id: 'transfer', label: '转账' },
                { id: 'lend', label: '借贷' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleTabSwitch(t.id)}
                className={`py-1.5 rounded-[6px] transition-colors whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-[var(--bk-surface)] text-[var(--bk-primary)] shadow-sm font-semibold'
                    : 'text-[var(--bk-text-2)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('yimu:open-cycles'))}
            title="管理周期记账模板"
            className="px-2 py-2 rounded-[8px] text-[11px] font-medium bg-[var(--bk-fill-2)] text-[var(--bk-text-2)] hover:bg-[var(--bk-primary-soft-2)] hover:text-[var(--bk-primary)] transition-colors flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            周期
          </button>
        </div>
      </div>

      {/* 2. 主体区 */}
      {tab === 'transfer' ? (
        <form onSubmit={handleCommitTransfer} className="flex-1 overflow-y-auto p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--bk-text-2)]">资金流转方向</span>
            {isRepaymentMode && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-[#FFF3E8] text-[#F3852F] font-medium">
                信用卡还款
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <select
              value={fromAssetId}
              onChange={(e) => setFromAssetId(Number(e.target.value))}
              className="flex-1 px-2.5 py-2 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            >
              {activeAssets.map((a) => (
                <option key={a.assetId} value={a.assetId}>
                  出: {a.assetName}
                </option>
              ))}
            </select>
            <ArrowRight className="w-4 h-4 text-[var(--bk-text-3)] shrink-0" />
            <select
              value={toAssetId}
              onChange={(e) => setToAssetId(Number(e.target.value))}
              className="flex-1 px-2.5 py-2 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            >
              {activeAssets.map((a) => (
                <option key={a.assetId} value={a.assetId}>
                  入: {a.assetName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">转账金额</label>
            <input
              type="number"
              step="0.01"
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 text-base font-bold tabular-nums rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">手续费（负数表示优惠）</label>
            <input
              type="number"
              step="0.01"
              value={serviceCharge}
              onChange={(e) => setServiceCharge(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">时间</label>
            <input
              type="datetime-local"
              value={timeStr}
              onChange={(e) => setTimeStr(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">备注</label>
            <input
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="转账说明..."
              className="w-full px-3 py-1.5 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-[8px] bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)] text-white text-sm font-semibold"
          >
            确认{isRepaymentMode ? '还款' : '转账'}
          </button>
        </form>
      ) : tab === 'lend' ? (
        <form onSubmit={handleCommitLend} className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* 借贷子类型 */}
          <div className="grid grid-cols-4 gap-1 bg-[var(--bk-fill-2)] p-1 rounded-[8px] text-xs font-medium">
            {(
              [
                { id: LendType.LEND, label: '借出' },
                { id: LendType.LEND_COLLECTION, label: '收款' },
                { id: LendType.BORROW, label: '借入' },
                { id: LendType.BORROW_REPAYMENT, label: '还款' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleLendTypeChange(s.id)}
                className={`py-1.5 rounded-[6px] transition-colors ${
                  lendType === s.id
                    ? 'bg-[var(--bk-surface)] text-[var(--bk-primary)] shadow-sm font-semibold'
                    : 'text-[var(--bk-text-2)]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* 债务账户 + 内联新建 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">债务账户</label>
            <select
              value={selectedDebtAssetId}
              onChange={(e) => setSelectedDebtAssetId(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            >
              {lendSideAssets.map((a) => (
                <option key={a.assetId} value={a.assetId}>
                  {a.assetName}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5 mt-1.5">
              <input
                value={newDebtAssetName}
                onChange={(e) => setNewDebtAssetName(e.target.value)}
                placeholder="新建债务账户名称"
                className="flex-1 px-2.5 py-1.5 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
              <button
                type="button"
                onClick={handleCreateDebtAsset}
                className="px-2.5 py-1.5 rounded-[8px] text-xs font-medium bg-[var(--bk-primary-soft-2)] text-[var(--bk-primary)] hover:bg-[var(--bk-primary-soft)] shrink-0"
              >
                + 新建债务账户
              </button>
            </div>
          </div>

          {/* 资金账户 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">资金账户</label>
            <select
              value={lendRepayAssetId}
              onChange={(e) => setLendRepayAssetId(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            >
              <option value={0}>不关联资金账户</option>
              {activeAssets.map((a) => (
                <option key={a.assetId} value={a.assetId}>
                  {a.assetName}
                </option>
              ))}
            </select>
          </div>

          {/* 金额 / 利息 */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-[var(--bk-text-3)] mb-1">金额</label>
              <input
                type="number"
                step="0.01"
                value={lendAmount}
                onChange={(e) => setLendAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-base font-bold tabular-nums rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-3)] mb-1">利息/手续费（选填）</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={lendInterest}
                onChange={(e) => setLendInterest(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
          </div>

          {/* 双向余额变动提示卡 */}
          <div className="rounded-[8px] bg-[var(--bk-fill-1)] border border-[var(--bk-line)] p-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--bk-text-3)]">{fundName}</span>
              <span
                className={`font-semibold tabular-nums ${
                  lendHint.fund < 0 ? 'text-[var(--color-expense)]' : 'text-[var(--color-income)]'
                }`}
              >
                {lendHint.fund < 0 ? '-' : '+'}¥{formatMoney(Math.abs(lendHint.fund))}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--bk-text-3)]">{lendHint.debtName}</span>
              <span
                className={`font-semibold tabular-nums ${
                  lendHint.debt < 0 ? 'text-[var(--color-expense)]' : 'text-[var(--color-income)]'
                }`}
              >
                {lendHint.debt < 0 ? '-' : '+'}¥{formatMoney(Math.abs(lendHint.debt))}
              </span>
            </div>
          </div>

          {/* 发生时间 / 备注 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">发生时间</label>
            <input
              type="datetime-local"
              value={timeStr}
              onChange={(e) => setTimeStr(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">备注</label>
            <input
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="借贷说明..."
              className="w-full px-3 py-1.5 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-[8px] bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)] text-white text-sm font-semibold"
          >
            确认借贷
          </button>
        </form>
      ) : (
        <>
          {/* 分类网格区 */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {tab === 'expense' && (
              <div className="flex flex-wrap gap-1">
                {visibleParents.map((p) => {
                  const active = p.categoryId === selectedParentId;
                  return (
                    <button
                      key={p.categoryId}
                      type="button"
                      onClick={() => {
                        setSelectedParentId(p.categoryId);
                        const firstChild = data.childCategories.find(
                          (c) => c.parentCategoryId === p.categoryId && !c.hide
                        );
                        setSelectedChildId(firstChild?.categoryId ?? 0);
                      }}
                      className={`px-2 py-1 rounded-[6px] text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[var(--bk-primary)] text-white'
                          : 'bg-[var(--bk-fill-2)] text-[var(--bk-text-2)] hover:text-[var(--bk-text-1)]'
                      }`}
                    >
                      {p.categoryName}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-4 gap-1.5">
              {visibleChildren.map((c) => {
                const active = c.categoryId === selectedChildId;
                return (
                  <button
                    key={c.categoryId}
                    type="button"
                    onClick={() => setSelectedChildId(c.categoryId)}
                    className={`flex flex-col items-center justify-center py-2 px-1 rounded-[8px] border transition-all ${
                      active
                        ? 'border-[var(--bk-primary)] bg-[var(--bk-primary-soft)]'
                        : 'border-transparent hover:bg-[var(--bk-fill-1)]'
                    }`}
                  >
                    <CategoryBadge
                      parentCategoryId={c.parentCategoryId}
                      label={c.categoryName}
                      size="sm"
                      active={active}
                    />
                    <span
                      className={`text-[11px] mt-1 truncate max-w-full ${
                        active ? 'text-[var(--bk-primary)] font-semibold' : 'text-[var(--bk-text-2)]'
                      }`}
                    >
                      {c.categoryName}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 属性胶囊与备注 */}
            <div className="space-y-2 pt-2 border-t border-[var(--bk-line-2)]">
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={assetId}
                  onChange={(e) => setAssetId(Number(e.target.value))}
                  className="px-2 py-1.5 text-xs rounded-[6px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                >
                  <option value={-1}>无账户</option>
                  {activeAssets.map((a) => (
                    <option key={a.assetId} value={a.assetId}>
                      {a.assetName}
                    </option>
                  ))}
                </select>
                <input
                  type="datetime-local"
                  value={timeStr}
                  onChange={(e) => setTimeStr(e.target.value)}
                  className="px-2 py-1.5 text-[11px] rounded-[6px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                />
              </div>

              <input
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="输入备注..."
                className="w-full px-2.5 py-1.5 text-xs rounded-[6px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />

              <div className="flex flex-wrap gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setIsReimburse((v) => !v)}
                  className={`px-2 py-1 rounded-[6px] border ${
                    isReimburse
                      ? 'bg-[#FFF3E8] border-[#F3852F] text-[#F3852F]'
                      : 'bg-[var(--bk-fill-1)] border-transparent text-[var(--bk-text-2)]'
                  }`}
                >
                  报销
                </button>
                <button
                  type="button"
                  onClick={() => setNotIntoTotal((v) => !v)}
                  className={`px-2 py-1 rounded-[6px] border ${
                    notIntoTotal
                      ? 'bg-[var(--bk-primary-soft-2)] border-[var(--bk-primary)] text-[var(--bk-primary)]'
                      : 'bg-[var(--bk-fill-1)] border-transparent text-[var(--bk-text-2)]'
                  }`}
                >
                  不计入收支
                </button>
                <button
                  type="button"
                  onClick={() => setNotIntoBudget((v) => !v)}
                  className={`px-2 py-1 rounded-[6px] border ${
                    notIntoBudget
                      ? 'bg-[var(--bk-primary-soft-2)] border-[var(--bk-primary)] text-[var(--bk-primary)]'
                      : 'bg-[var(--bk-fill-1)] border-transparent text-[var(--bk-text-2)]'
                  }`}
                >
                  不计入预算
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowTagPicker((v) => !v)}
                    className={`px-2 py-1 rounded-[6px] border flex items-center gap-0.5 ${
                      selectedTagIds.length > 0
                        ? 'bg-[var(--bk-primary-soft-2)] border-[var(--bk-primary)] text-[var(--bk-primary)]'
                        : 'bg-[var(--bk-fill-1)] border-transparent text-[var(--bk-text-2)]'
                    }`}
                  >
                    <TagIcon className="w-3 h-3" />
                    标签{selectedTagIds.length > 0 ? `(${selectedTagIds.length})` : ''}
                  </button>
                  <TagPickerPopover
                    tags={data.tags}
                    selectedTagIds={selectedTagIds}
                    onChange={setSelectedTagIds}
                    open={showTagPicker}
                    onClose={() => setShowTagPicker(false)}
                    placement="top"
                    className="left-auto right-0"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 3. 内嵌金额显示 + 计算器键盘 */}
          <div className="border-t border-[var(--bk-line)] bg-[var(--bk-fill-1)] p-2.5 shrink-0 space-y-2">
            <div className="flex items-center justify-between px-2 py-1.5 rounded-[8px] bg-[var(--bk-surface)] border border-[var(--bk-line)]">
              <span className="text-xs text-[var(--bk-text-3)]">
                {calc.accumulator !== null && calc.pendingOp ? `${calc.accumulator} ${calc.pendingOp}` : '金额'}
              </span>
              <span
                className={`text-xl font-bold tabular-nums ${
                  tab === 'income' ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'
                }`}
              >
                ¥{calc.display}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 text-sm font-medium">
              {(['7', '8', '9'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setCalc((s) => calcInputDigit(s, d))}
                  className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-1)] shadow-sm"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCalc((s) => calcBackspace(s))}
                className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-2)] flex items-center justify-center shadow-sm"
                title="退格"
              >
                <Delete className="w-4 h-4" />
              </button>

              {(['4', '5', '6'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setCalc((s) => calcInputDigit(s, d))}
                  className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-1)] shadow-sm"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCalc((s) => calcInputOperator(s, '+' as CalcOperator))}
                className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-2)] shadow-sm"
              >
                +
              </button>

              {(['1', '2', '3'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setCalc((s) => calcInputDigit(s, d))}
                  className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-1)] shadow-sm"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCalc((s) => calcInputOperator(s, '-' as CalcOperator))}
                className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-2)] shadow-sm"
              >
                -
              </button>

              <button
                type="button"
                onClick={() => setCalc((s) => calcInputDigit(s, '.'))}
                className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-1)] shadow-sm"
              >
                .
              </button>
              <button
                type="button"
                onClick={() => setCalc((s) => calcInputDigit(s, '0'))}
                className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-1)] shadow-sm"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => setCalc((s) => calcInputOperator(s, '×' as CalcOperator))}
                className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-2)] shadow-sm"
              >
                ×
              </button>
              <button
                type="button"
                onClick={() => setCalc((s) => calcInputOperator(s, '÷' as CalcOperator))}
                className="py-2 rounded-[6px] bg-[var(--bk-surface)] hover:bg-black/5 text-[var(--bk-text-2)] shadow-sm"
              >
                ÷
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleCommitBill(true)}
                className="py-2 rounded-[8px] text-xs font-semibold bg-[var(--bk-surface)] border border-[var(--bk-primary)] text-[var(--bk-primary)] hover:bg-[var(--bk-primary-soft)]"
              >
                再记
              </button>
              <button
                type="button"
                onClick={() => handleCommitBill(false)}
                className="py-2 rounded-[8px] text-xs font-semibold bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)] text-white"
              >
                完成
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
