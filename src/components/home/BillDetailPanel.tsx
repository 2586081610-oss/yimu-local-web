import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FileText,
  ImagePlus,
  MapPin,
  Package,
  Paperclip,
  ReceiptText,
  RotateCcw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useLedger } from '../../store/LedgerContext';
import { INCOME_PARENT_CATEGORY_ID } from '../../constants/categories';
import { formatMoney, parseReimbursementEntries, round2 } from '../../utils/format';
import { CategoryBadge } from '../CategoryBadge';
import { TagPickerPopover, resolveTagHex } from '../TagPickerPopover';
import { AssetType, BillAttachment, LendType, OrderItem } from '../../types/domain';
import { getColorLuminance } from '../../constants/palettes';

export const BillDetailPanel: React.FC<{ overrideItem?: { kind: 'bill' | 'transfer' | 'lend'; id: number } | null }> = ({
  overrideItem,
}) => {
  const {
    data,
    selectedItem: globalSelected,
    setSelectedItem,
    parentCategoryMap,
    assetMap,
    refundMap,
    reimbursementMap,
    saveBill,
    deleteBill,
    addRefund,
    deleteRefundItem,
    addReimbursement,
    deleteReimbursementEntry,
    saveTransfer,
    deleteTransfer,
    saveLend,
    deleteLend,
    uploadBillAttachment,
    deleteBillAttachment,
    saveBillOrderItems,
    backendOnline,
    showToast,
  } = useLedger();

  const targetItem = overrideItem !== undefined ? overrideItem : globalSelected;

  const bill = useMemo(
    () => (targetItem?.kind === 'bill' ? data.bills.find((b) => b.billId === targetItem.id) || null : null),
    [targetItem, data.bills]
  );
  const transfer = useMemo(
    () => (targetItem?.kind === 'transfer' ? data.transfers.find((t) => t.transferId === targetItem.id) || null : null),
    [targetItem, data.transfers]
  );
  const lend = useMemo(
    () => (targetItem?.kind === 'lend' ? data.lends.find((l) => l.lendId === targetItem.id) || null : null),
    [targetItem, data.lends]
  );

  // 融合商品 SKU 明细：安全解析，非法 JSON 直接忽略
  const skuDetail = useMemo(() => {
    if (!bill?.skuDetailJson) return null;
    try {
      const parsed = JSON.parse(bill.skuDetailJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // 非合法 JSON，忽略
    }
    return null;
  }, [bill]);

  // 多 SKU 子商品编辑态（任意账单均可进入）
  const [skuEditOpen, setSkuEditOpen] = useState(false);
  const [draftItems, setDraftItems] = useState<OrderItem[]>([]);

  // 编辑表单本地态
  const [isIncome, setIsIncome] = useState(false);
  const [parentCatId, setParentCatId] = useState(7);
  const [childCatId, setChildCatId] = useState(706);
  const [amountStr, setAmountStr] = useState('');
  const [dateTimeStr, setDateTimeStr] = useState('');
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const tagMap = useMemo(() => new Map(data.tags.map((t) => [t.tagId, t])), [data.tags]);
  const [assetId, setAssetId] = useState(-1);
  const [bookId, setBookId] = useState(1);
  const [remark, setRemark] = useState('');
  const [location, setLocation] = useState('');
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [notIntoTotal, setNotIntoTotal] = useState(false);
  const [notIntoBudget, setNotIntoBudget] = useState(false);
  const [reimbursement, setReimbursement] = useState(false);
  const [discountStr, setDiscountStr] = useState('0');

  // 弹窗状态
  const [refundOpen, setRefundOpen] = useState(false);
  const [rfAssetId, setRfAssetId] = useState<number>(1);
  const [rfAmount, setRfAmount] = useState('');
  const [rfRemark, setRfRemark] = useState('');
  const [rfTimeStr, setRfTimeStr] = useState('');

  const [reimbOpen, setReimbOpen] = useState(false);
  const [rbAssetId, setRbAssetId] = useState<number>(1);
  const [rbAmount, setRbAmount] = useState('');
  const [rbRemark, setRbRemark] = useState('');
  const [rbEnd, setRbEnd] = useState(true);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // 转账详情编辑态
  const [trFromAssetId, setTrFromAssetId] = useState<number>(1);
  const [trToAssetId, setTrToAssetId] = useState<number>(2);
  const [trAmountStr, setTrAmountStr] = useState('');
  const [trServiceChargeStr, setTrServiceChargeStr] = useState('0');
  const [trTimeStr, setTrTimeStr] = useState('');
  const [trRemark, setTrRemark] = useState('');
  const [trTags, setTrTags] = useState<number[]>([]);
  const [trTagPickerOpen, setTrTagPickerOpen] = useState(false);

  // 借贷详情编辑态
  const [ldType, setLdType] = useState<LendType>(LendType.LEND);
  const [ldAssetId, setLdAssetId] = useState<number>(-1);
  const [ldRepayAssetId, setLdRepayAssetId] = useState<number>(0);
  const [ldAmountStr, setLdAmountStr] = useState('');
  const [ldInterestStr, setLdInterestStr] = useState('0');
  const [ldOutTimeStr, setLdOutTimeStr] = useState('');
  const [ldInTimeStr, setLdInTimeStr] = useState('');
  const [ldRemark, setLdRemark] = useState('');

  // 本地附件编辑态
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [lightboxAtt, setLightboxAtt] = useState<BillAttachment | null>(null);
  const attInputRef = useRef<HTMLInputElement>(null);

  const capitalAssets = useMemo(
    () => data.assets.filter((a) => !a.hide && [AssetType.CAPITAL, AssetType.CREDIT_CARD, AssetType.RECHARGE].includes(a.assetType)),
    [data.assets]
  );

  useEffect(() => {
    if (bill) {
      setIsIncome(bill.parentCategoryId === INCOME_PARENT_CATEGORY_ID);
      setParentCatId(bill.parentCategoryId);
      setChildCatId(bill.childCategoryId);
      setAmountStr(Math.abs(bill.cost).toFixed(2));
      setDateTimeStr(dayjs(bill.time).format('YYYY-MM-DDTHH:mm'));
      setAssetId(bill.assetId);
      setBookId(bill.accountBookId);
      setRemark(bill.billRemark || '');
      setLocation(bill.totalAddress || bill.poiAddress || '');
      setSelectedTags(bill.tags || []);
      setNotIntoTotal(Boolean(bill.notIntoTotal));
      setNotIntoBudget(Boolean(bill.notIntoBudget));
      setReimbursement(Boolean(bill.reimbursement));
      setDiscountStr(String(bill.discountNumber || 0));
      setSkuEditOpen(false);
      const legacyItem = skuDetail
        ? [
            {
              platform: '',
              orderSn: String(skuDetail.orderSn ?? skuDetail.order_sn ?? bill.matchedOrderId ?? ''),
              channelTxNo: bill.channelTxNo || undefined,
              shopName: String(skuDetail.shop ?? skuDetail.shopName ?? skuDetail['店铺'] ?? ''),
              goodsName: String(skuDetail.goods ?? skuDetail.goodsName ?? skuDetail['商品'] ?? ''),
              skuSpec: String(skuDetail.spec ?? skuDetail.skuSpec ?? skuDetail['规格'] ?? ''),
              quantity: Number(skuDetail.qty ?? skuDetail.quantity ?? 1) || 1,
              unitPrice: Number(skuDetail.origPrice ?? skuDetail.unitPrice ?? 0) || 0,
              paidAmount: Number(skuDetail.paidAmount ?? 0) || 0,
              discountAmount: Number(skuDetail.discount ?? skuDetail.discountAmount ?? 0) || 0,
              promoDetail: String(skuDetail.promoDetail ?? ''),
            } as OrderItem,
          ]
        : [];
      const sourceItems = bill.orderItems?.length ? bill.orderItems : legacyItem;
      setDraftItems(sourceItems.map((it) => ({ ...it })));
    } else if (transfer) {
      setTrFromAssetId(transfer.fromAssetId);
      setTrToAssetId(transfer.toAssetId);
      setTrAmountStr(Math.abs(transfer.amount).toFixed(2));
      setTrServiceChargeStr(String(transfer.serviceCharge || 0));
      setTrTimeStr(dayjs(transfer.time).format('YYYY-MM-DDTHH:mm'));
      setTrRemark(transfer.remark || '');
      setTrTags(transfer.tags || []);
      setTrTagPickerOpen(false);
    } else if (lend) {
      setLdType(lend.type);
      setLdAssetId(lend.assetId);
      setLdRepayAssetId(lend.repaymentAssetId ?? 0);
      setLdAmountStr(Math.abs(lend.amount).toFixed(2));
      setLdInterestStr(String(lend.interest || 0));
      setLdOutTimeStr(dayjs(lend.time).format('YYYY-MM-DDTHH:mm'));
      setLdInTimeStr(lend.inTime ? dayjs(lend.inTime).format('YYYY-MM-DDTHH:mm') : '');
      setLdRemark(lend.remark || '');
    }
  }, [bill, transfer, lend, skuDetail]);

  const billRefund = bill ? refundMap.get(bill.billId) : undefined;
  const billReimb = bill ? reimbursementMap.get(bill.billId) : undefined;
  const hasLockedDirection = Boolean(billRefund && billRefund.refundNum > 0) || Boolean(billReimb && billReimb.reimbursementNum > 0);

  const visibleParents = useMemo(() => {
    return data.parentCategories
      .filter((p) => !p.hide && (isIncome ? p.categoryId === INCOME_PARENT_CATEGORY_ID : p.categoryId !== INCOME_PARENT_CATEGORY_ID))
      .sort((a, b) => b.positionWeight - a.positionWeight);
  }, [data.parentCategories, isIncome]);

  const visibleChildren = useMemo(() => {
    return data.childCategories
      .filter((c) => !c.hide && c.parentCategoryId === parentCatId)
      .sort((a, b) => b.positionWeight - a.positionWeight);
  }, [data.childCategories, parentCatId]);

  const handleDirectionSwitch = (nextIncome: boolean) => {
    if (hasLockedDirection) {
      showToast('该账单存在退款或报销记录，禁止在收入与支出间互切分类', 'error');
      return;
    }
    setIsIncome(nextIncome);
    if (nextIncome) {
      setParentCatId(INCOME_PARENT_CATEGORY_ID);
      const firstInc = data.childCategories.find((c) => c.parentCategoryId === INCOME_PARENT_CATEGORY_ID);
      setChildCatId(firstInc?.categoryId ?? 911);
    } else {
      setParentCatId(7);
      setChildCatId(706);
    }
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bill) return;
    const val = round2(Math.abs(parseFloat(amountStr) || 0));
    if (val <= 0 && !billRefund) {
      showToast('请输入大于 0 的金额', 'error');
      return;
    }
    const ts = dayjs(dateTimeStr).isValid() ? dayjs(dateTimeStr).valueOf() : bill.time;
    await saveBill({
      billId: bill.billId,
      accountBookId: bookId,
      assetId,
      parentCategoryId: parentCatId,
      childCategoryId: childCatId,
      cost: isIncome ? val : -val,
      time: ts,
      billRemark: remark,
      poiAddress: location,
      totalAddress: location,
      tags: selectedTags,
      notIntoTotal,
      notIntoBudget,
      reimbursement,
      discountNumber: parseFloat(discountStr) || 0,
    });
  };

  const handleSaveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transfer) return;
    const amount = round2(Math.abs(parseFloat(trAmountStr) || 0));
    if (amount <= 0) {
      showToast('转账金额必须大于 0', 'error');
      return;
    }
    if (trFromAssetId === trToAssetId) {
      showToast('转出账户与转入账户不能相同', 'error');
      return;
    }
    const time = dayjs(trTimeStr).isValid() ? dayjs(trTimeStr).valueOf() : transfer.time;
    await saveTransfer({
      transferId: transfer.transferId,
      accountBookId: transfer.accountBookId,
      fromAssetId: trFromAssetId,
      toAssetId: trToAssetId,
      amount,
      serviceCharge: round2(parseFloat(trServiceChargeStr) || 0),
      time,
      remark: trRemark,
      tags: trTags,
    });
  };

  const handleSaveLend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lend) return;
    const amount = round2(Math.abs(parseFloat(ldAmountStr) || 0));
    if (amount <= 0) {
      showToast('借贷金额必须大于 0', 'error');
      return;
    }
    const outTs = dayjs(ldOutTimeStr).isValid() ? dayjs(ldOutTimeStr).valueOf() : lend.time;
    const inTs =
      ldInTimeStr && dayjs(ldInTimeStr).isValid() ? dayjs(ldInTimeStr).valueOf() : 0;
    await saveLend({
      lendId: lend.lendId,
      accountBookId: lend.accountBookId,
      type: ldType,
      assetId: ldAssetId,
      repaymentAssetId: ldRepayAssetId,
      amount,
      interest: round2(parseFloat(ldInterestStr) || 0),
      time: outTs,
      inTime: inTs,
      remark: ldRemark,
    });
  };

  const handleAttachmentSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!bill) return;
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAtt(true);
    try {
      await uploadBillAttachment(bill.billId, file);
    } finally {
      setUploadingAtt(false);
      if (attInputRef.current) attInputRef.current.value = '';
    }
  };

  const handleDeleteAttachment = async (att: BillAttachment) => {
    if (!bill) return;
    await deleteBillAttachment(bill.billId, att.id);
    if (lightboxAtt?.id === att.id) setLightboxAtt(null);
  };

  // 灯箱预览时支持 Esc 关闭
  useEffect(() => {
    if (!lightboxAtt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxAtt(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxAtt]);

  const openRefundModal = () => {
    if (!bill) return;
    const defaultAsset = bill.assetId > 0 ? bill.assetId : capitalAssets[0]?.assetId ?? 1;
    setRfAssetId(defaultAsset);
    setRfAmount(Math.abs(bill.cost).toFixed(2));
    setRfRemark('');
    setRfTimeStr(dayjs().format('YYYY-MM-DDTHH:mm'));
    setRefundOpen(true);
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bill) return;
    const num = round2(parseFloat(rfAmount) || 0);
    if (num <= 0) {
      showToast('退款金额必须大于 0', 'error');
      return;
    }
    await addRefund(bill.billId, {
      assetId: rfAssetId,
      amount: num,
      time: dayjs(rfTimeStr).isValid() ? dayjs(rfTimeStr).valueOf() : Date.now(),
      remark: rfRemark,
    });
    setRefundOpen(false);
  };

  const openReimburseModal = () => {
    if (!bill) return;
    const settled = billReimb?.reimbursementNum ?? 0;
    const remain = Math.max(0, round2(Math.abs(bill.cost) - settled));
    setRbAssetId(capitalAssets[0]?.assetId ?? 1);
    setRbAmount(remain.toFixed(2));
    setRbRemark('');
    setRbEnd(true);
    setReimbOpen(true);
  };

  const handleReimbSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bill) return;
    const num = round2(parseFloat(rbAmount) || 0);
    if (num <= 0) {
      showToast('报销金额必须大于 0', 'error');
      return;
    }
    await addReimbursement(bill.billId, {
      targetAssetId: rbAssetId,
      amount: num,
      time: Date.now(),
      remark: rbRemark,
      end: rbEnd,
    });
    setReimbOpen(false);
  };

  // 空状态
  if (!bill && !transfer && !lend) {
    return (
      <section className="h-full bg-[var(--bk-bg)] flex flex-col items-center justify-center p-8 text-center select-none">
        <div className="w-16 h-16 rounded-2xl bg-[var(--bk-surface)] border border-[var(--bk-line)] flex items-center justify-center text-[var(--bk-text-3)] mb-3 shadow-sm">
          <ReceiptText className="w-8 h-8" />
        </div>
        <div className="text-sm font-medium text-[var(--bk-text-2)]">未选中流水条目</div>
        <div className="text-xs text-[var(--bk-text-3)] mt-1">
          请在左侧点击任意账单、转账或借贷记录查看并编辑详情
        </div>
      </section>
    );
  }

  // 转账详情面板
  if (transfer) {
    const fromName = assetMap.get(transfer.fromAssetId)?.assetName || '未知账户';
    const toName = assetMap.get(transfer.toAssetId)?.assetName || '未知账户';
    // 下拉选项覆盖所有可用资金/信用/充值账户，并强制保留当前转出/转入账户
    const trAssetOptions = [...capitalAssets];
    for (const id of [transfer.fromAssetId, transfer.toAssetId]) {
      if (!trAssetOptions.some((a) => a.assetId === id)) {
        const a = assetMap.get(id) || data.assets.find((x) => x.assetId === id);
        if (a) trAssetOptions.push(a);
      }
    }
    const isRepaymentMode = assetMap.get(trToAssetId)?.assetType === AssetType.CREDIT_CARD;
    return (
      <section className="h-full bg-[var(--bk-surface)] border-r border-[var(--bk-line)] flex flex-col overflow-y-auto p-5">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--bk-line-2)]">
          <div>
            <span className="text-xs px-2 py-0.5 rounded bg-[#EBF4FF] text-[#3498DB] font-medium">
              {isRepaymentMode ? '信用卡还款' : '账户转账'}
            </span>
            <h2 className="text-lg font-bold text-[var(--bk-text-1)] mt-1.5">
              {assetMap.get(trFromAssetId)?.assetName || fromName} → {assetMap.get(trToAssetId)?.assetName || toName}
            </h2>
          </div>
          <div className="text-xl font-bold tabular-nums text-[var(--bk-text-1)]">
            ¥{formatMoney(transfer.amount)}
          </div>
        </div>

        <form onSubmit={handleSaveTransfer} className="space-y-4 py-5 flex-1">
          {/* 转出 / 转入账户 */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-[var(--bk-text-3)] mb-1">转出账户</label>
              <select
                value={trFromAssetId}
                onChange={(e) => setTrFromAssetId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              >
                {trAssetOptions.map((a) => (
                  <option key={a.assetId} value={a.assetId}>
                    {a.assetName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-3)] mb-1">转入账户</label>
              <select
                value={trToAssetId}
                onChange={(e) => setTrToAssetId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              >
                {trAssetOptions.map((a) => (
                  <option key={a.assetId} value={a.assetId}>
                    {a.assetName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 金额 / 手续费 */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-[var(--bk-text-3)] mb-1">转账金额</label>
              <input
                type="number"
                step="0.01"
                value={trAmountStr}
                onChange={(e) => setTrAmountStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-semibold tabular-nums rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-3)] mb-1">手续费（负数表示优惠）</label>
              <input
                type="number"
                step="0.01"
                value={trServiceChargeStr}
                onChange={(e) => setTrServiceChargeStr(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
          </div>

          {/* 转账时间 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">转账时间</label>
            <input
              type="datetime-local"
              value={trTimeStr}
              onChange={(e) => setTrTimeStr(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>

          {/* 备注 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">备注</label>
            <input
              value={trRemark}
              onChange={(e) => setTrRemark(e.target.value)}
              placeholder="输入转账说明"
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>

          {/* 标签单行弹窗，与账单详情保持一致 */}
          <div className="relative">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setTrTagPickerOpen((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setTrTagPickerOpen((v) => !v);
                }
              }}
              className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-[8px] bg-[var(--bk-surface)] border border-[var(--bk-line)] hover:border-[var(--bk-primary)]/50 cursor-pointer transition-colors"
            >
              <span className="text-xs text-[var(--bk-text-3)] shrink-0">标签</span>
              <div className="flex-1 flex items-center flex-wrap gap-1.5 min-h-[24px]">
                {trTags.length === 0 ? (
                  <span className="text-xs text-[var(--bk-text-4)]">添加标签</span>
                ) : (
                  trTags.map((tid) => {
                    const tag = tagMap.get(tid);
                    if (!tag) return null;
                    const hex = resolveTagHex(tag, tagMap);
                    const lum = getColorLuminance(hex);
                    return (
                      <span
                        key={tid}
                        className="inline-flex items-center gap-1 h-[24px] px-2 rounded-[6px] text-xs font-medium"
                        style={{
                          backgroundColor: `${hex}18`,
                          color: lum > 0.72 ? '#1f2329' : hex,
                          border: `1px solid ${hex}44`,
                        }}
                      >
                        #{tag.tagName}
                      </span>
                    );
                  })
                )}
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--bk-text-4)] shrink-0" />
            </div>
            <TagPickerPopover
              tags={data.tags}
              selectedTagIds={trTags}
              onChange={setTrTags}
              open={trTagPickerOpen}
              onClose={() => setTrTagPickerOpen(false)}
              placement="top"
            />
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-[var(--bk-line-2)]">
            <button
              type="button"
              onClick={() => deleteTransfer(transfer.transferId)}
              className="px-3.5 py-2 rounded-[8px] text-sm text-[var(--color-expense)] hover:bg-red-50 flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              删除并回滚余额
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-[8px] text-sm font-medium bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)] text-white"
            >
              保存修改
            </button>
          </div>
        </form>
      </section>
    );
  }

  // 借贷详情面板
  if (lend) {
    const isLendSide = ldType === LendType.LEND || ldType === LendType.LEND_COLLECTION;
    const ldDebtOptions = data.assets.filter(
      (a) => !a.hide && a.assetType === (isLendSide ? AssetType.LEND : AssetType.BORROW)
    );
    if (!ldDebtOptions.some((a) => a.assetId === lend.assetId)) {
      const current = assetMap.get(lend.assetId) || data.assets.find((x) => x.assetId === lend.assetId);
      if (current) ldDebtOptions.push(current);
    }
    const showInTime =
      ldType === LendType.LEND_COLLECTION || ldType === LendType.BORROW_REPAYMENT || Boolean(lend.inTime);
    return (
      <section className="h-full bg-[var(--bk-surface)] border-r border-[var(--bk-line)] flex flex-col overflow-y-auto p-5">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--bk-line-2)]">
          <div>
            <span className="text-xs px-2 py-0.5 rounded bg-[#FFF7E8] text-[#e67e22] font-medium">借贷流水</span>
            <h2 className="text-lg font-bold text-[var(--bk-text-1)] mt-1.5">
              {assetMap.get(lend.assetId)?.assetName || '借贷账户'}
            </h2>
          </div>
          <div className="text-xl font-bold tabular-nums text-[var(--bk-text-1)]">
            ¥{formatMoney(lend.amount)}
          </div>
        </div>

        <form onSubmit={handleSaveLend} className="space-y-4 py-5 flex-1">
          {/* 借贷类型 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">借贷类型</label>
            <select
              value={ldType}
              onChange={(e) => setLdType(Number(e.target.value) as LendType)}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            >
              <option value={LendType.LEND}>借出</option>
              <option value={LendType.LEND_COLLECTION}>收款</option>
              <option value={LendType.BORROW}>借入</option>
              <option value={LendType.BORROW_REPAYMENT}>还款</option>
            </select>
          </div>

          {/* 债务账户 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">债务账户</label>
            <select
              value={ldAssetId}
              onChange={(e) => setLdAssetId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            >
              {ldDebtOptions.map((a) => (
                <option key={a.assetId} value={a.assetId}>
                  {a.assetName}
                </option>
              ))}
            </select>
          </div>

          {/* 资金账户 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">资金账户</label>
            <select
              value={ldRepayAssetId}
              onChange={(e) => setLdRepayAssetId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            >
              <option value={0}>无资金账户</option>
              {capitalAssets.map((a) => (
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
                value={ldAmountStr}
                onChange={(e) => setLdAmountStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-semibold tabular-nums rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-3)] mb-1">利息/手续费</label>
              <input
                type="number"
                step="0.01"
                value={ldInterestStr}
                onChange={(e) => setLdInterestStr(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
          </div>

          {/* 借出/发生时间 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">借出/发生时间</label>
            <input
              type="datetime-local"
              value={ldOutTimeStr}
              onChange={(e) => setLdOutTimeStr(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>

          {/* 收款/还款时间 */}
          {showInTime && (
            <div>
              <label className="block text-xs text-[var(--bk-text-3)] mb-1">收款/还款时间</label>
              <input
                type="datetime-local"
                value={ldInTimeStr}
                onChange={(e) => setLdInTimeStr(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
          )}

          {/* 备注 */}
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">备注</label>
            <input
              value={ldRemark}
              onChange={(e) => setLdRemark(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
            />
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-[var(--bk-line-2)]">
            <button
              type="button"
              onClick={() => deleteLend(lend.lendId)}
              className="px-3.5 py-2 rounded-[8px] text-sm text-[var(--color-expense)] hover:bg-red-50 flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              删除记录
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-[8px] text-sm font-medium bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)] text-white"
            >
              保存修改
            </button>
          </div>
        </form>
      </section>
    );
  }

  if (!bill) return null;

  // 从 skuDetailJson 中取字段，兼容多种英文/中文键名
  const skuField = (...keys: string[]): string => {
    if (!skuDetail) return '';
    for (const k of keys) {
      const v = skuDetail[k];
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v);
    }
    return '';
  };
  const skuShop = skuField('shop', '店铺', 'storeName');
  const skuGoods = skuField('goods', 'goodsName', '商品', 'title', 'itemName');
  const skuSpec = skuField('spec', '规格', 'skuSpec', 'sku');
  const skuQty = skuField('qty', 'quantity', '数量', 'num');
  const skuOrigPrice = skuField('origPrice', 'originalPrice', '原价', 'price');
  const skuDiscount = skuField('discount', '优惠', 'discountAmount');
  const skuPromoDetail = skuField('promoDetail', '优惠明细', 'promotionDetail', 'promo');
  const skuOrderSn = skuField('orderSn', 'order_sn', '订单号') || bill.matchedOrderId || '';
  const fusionHint = [bill.extSource, skuDetail?.extSource, skuDetail?.source, skuDetail?.channel]
    .map((v) => String(v ?? '').toLowerCase())
    .join(' ');
  const skuSourceBadge = /支付宝|alipay|融合/.test(fusionHint) ? '支付宝 × 拼多多融合' : '拼多多订单';
  const skuRow = (label: string, value: string, wide = false) =>
    value ? (
      <div key={label} className={`flex justify-between gap-3 ${wide ? 'col-span-2' : ''}`}>
        <span className="text-[var(--bk-text-3)] shrink-0">{label}</span>
        <span className="text-[var(--bk-text-1)] font-medium text-right truncate">{value}</span>
      </div>
    ) : null;

  const blankOrderItem = (): OrderItem => ({
    platform: '',
    orderSn: bill.matchedOrderId || '',
    channelTxNo: bill.channelTxNo || undefined,
    shopName: '',
    goodsName: '',
    skuSpec: '',
    quantity: 1,
    unitPrice: 0,
    paidAmount: 0,
    discountAmount: 0,
    promoDetail: '',
    itemStatus: '',
  });
  const patchDraftItem = (index: number, patch: Partial<OrderItem>) =>
    setDraftItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  const startSkuEdit = (addBlank = false) => {
    if (addBlank) setDraftItems((prev) => [...prev, blankOrderItem()]);
    setSkuEditOpen(true);
  };
  const handleSkuSave = async () => {
    await saveBillOrderItems(
      bill.billId,
      draftItems.map((it) => ({
        ...it,
        quantity: Number(it.quantity) || 1,
        unitPrice: Number(it.unitPrice) || 0,
        paidAmount: Number(it.paidAmount) || 0,
        discountAmount: Number(it.discountAmount) || 0,
      }))
    );
    setSkuEditOpen(false);
  };

  const reimbEntries = billReimb
    ? billReimb.entries || parseReimbursementEntries(billReimb.reimbursementNumbers)
    : [];

  // 实时超额退款预览计算
  const rfNumeric = round2(parseFloat(rfAmount) || 0);
  const currentBillAbs = Math.abs(bill.cost);
  const isExcessRefund = rfNumeric > currentBillAbs;
  const excessAmount = isExcessRefund ? round2(rfNumeric - currentBillAbs) : 0;

  return (
    <section className="h-full bg-[var(--bk-surface)] border-r border-[var(--bk-line)] flex flex-col overflow-hidden">
      {/* 头部 */}
      <div className="px-5 py-3.5 border-b border-[var(--bk-line)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <CategoryBadge parentCategoryId={parentCatId} size="lg" />
          <div>
            <div className="text-sm font-semibold text-[var(--bk-text-1)]">账单详情</div>
            <div className="text-xs text-[var(--bk-text-3)]">
              #{bill.billId} · {dayjs(bill.time).format('YYYY-MM-DD HH:mm')}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openRefundModal}
            className="px-2.5 py-1.5 rounded-[8px] text-xs font-medium bg-[#E6F7F2] text-[#48AB93] hover:opacity-90 flex items-center gap-1"
          >
            <Undo2 className="w-3.5 h-3.5" />
            退款
          </button>
          <button
            type="button"
            onClick={openReimburseModal}
            className="px-2.5 py-1.5 rounded-[8px] text-xs font-medium bg-[#FFF3E8] text-[#F3852F] hover:opacity-90 flex items-center gap-1"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            报销结算
          </button>
          <button
            type="button"
            onClick={() => setSelectedItem(null)}
            className="p-1.5 rounded-lg hover:bg-[var(--bk-fill-1)] text-[var(--bk-text-3)]"
            title="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 表单正文 */}
      <form onSubmit={handleSaveBill} className="flex-1 overflow-y-auto p-5 space-y-4">
        {/* 收支切换 & 金额 */}
        <div className="grid grid-cols-12 gap-3 items-end">
          <div className="col-span-5">
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">收支类型</label>
            <div className="grid grid-cols-2 bg-[var(--bk-fill-2)] p-1 rounded-[8px] text-xs font-medium">
              <button
                type="button"
                onClick={() => handleDirectionSwitch(false)}
                className={`py-1.5 rounded-[6px] transition-colors ${
                  !isIncome
                    ? 'bg-[var(--bk-surface)] text-[var(--color-expense)] shadow-sm'
                    : 'text-[var(--bk-text-2)]'
                }`}
              >
                支出
              </button>
              <button
                type="button"
                onClick={() => handleDirectionSwitch(true)}
                className={`py-1.5 rounded-[6px] transition-colors ${
                  isIncome
                    ? 'bg-[var(--bk-surface)] text-[var(--color-income)] shadow-sm'
                    : 'text-[var(--bk-text-2)]'
                }`}
              >
                收入
              </button>
            </div>
          </div>

          <div className="col-span-7">
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">净金额 (CNY)</label>
            <input
              type="number"
              step="0.01"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className={`w-full px-3 py-1.5 text-lg font-bold tabular-nums rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)] ${
                isIncome ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'
              }`}
            />
          </div>
        </div>

        {/* 分类选择 */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">一级分类</label>
            <select
              value={parentCatId}
              onChange={(e) => {
                const pid = Number(e.target.value);
                setParentCatId(pid);
                const firstChild = data.childCategories.find((c) => c.parentCategoryId === pid && !c.hide);
                setChildCatId(firstChild?.categoryId ?? 0);
              }}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
            >
              {visibleParents.map((p) => (
                <option key={p.categoryId} value={p.categoryId}>
                  {p.categoryName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">二级分类</label>
            <select
              value={childCatId}
              onChange={(e) => setChildCatId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
            >
              <option value={0}>无二级分类</option>
              {visibleChildren.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.categoryName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 日期 / 账户 / 账本 */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1 flex items-center gap-1">
              <Calendar className="w-3 h-3" /> 日期时间
            </label>
            <input
              type="datetime-local"
              value={dateTimeStr}
              onChange={(e) => setDateTimeStr(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">账户</label>
            <select
              value={assetId}
              onChange={(e) => setAssetId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
            >
              <option value={-1}>无账户</option>
              {data.assets
                .filter((a) => !a.hide)
                .map((a) => (
                  <option key={a.assetId} value={a.assetId}>
                    {a.assetName}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">所属账本</label>
            <select
              value={bookId}
              onChange={(e) => setBookId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
            >
              {data.accountBooks
                .filter((b) => !b.hide)
                .map((b) => (
                  <option key={b.accountBookId} value={b.accountBookId}>
                    {b.bookName}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--bk-text-3)] mb-1">优惠金额</label>
            <input
              type="number"
              step="0.01"
              value={discountStr}
              onChange={(e) => setDiscountStr(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
            />
          </div>
        </div>

        {/* 备注与地点 */}
        <div>
          <label className="block text-xs text-[var(--bk-text-3)] mb-1">备注</label>
          <input
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            placeholder="添加备注..."
            className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--bk-text-3)] mb-1 flex items-center gap-1">
            <MapPin className="w-3 h-3" /> 地点
          </label>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="可选地点信息"
            className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] focus:outline-none focus:border-[var(--bk-primary)]"
          />
        </div>

        {/* 多 SKU 子商品明细：优先结构化 order_items，旧数据降级展示 skuDetailJson */}
        <div className="rounded-[10px] border border-[var(--bk-primary)]/30 bg-[var(--bk-primary-soft)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bk-primary)]">
              <Package className="w-3.5 h-3.5" />
              子商品 SKU 明细
              {(bill.orderItems?.length ?? 0) > 0 && (
                <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] bg-[var(--bk-primary)] text-white">
                  {bill.orderItems!.length} 件
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {!skuEditOpen && (bill.orderItems?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => startSkuEdit(false)}
                  className="px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[var(--bk-surface)] text-[var(--bk-primary)] hover:bg-[var(--bk-primary-soft-2)]"
                >
                  编辑 SKU
                </button>
              )}
              <button
                type="button"
                onClick={() => startSkuEdit(true)}
                className="px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[var(--bk-primary)] text-white hover:bg-[var(--bk-primary-hover)]"
              >
                + 添加子商品
              </button>
            </div>
          </div>

          {bill.channelTxNo && (
            <div className="text-[11px] text-[var(--bk-text-3)]">渠道交易号：{bill.channelTxNo}</div>
          )}

          {skuEditOpen ? (
            <div className="space-y-2">
              {draftItems.length === 0 && (
                <div className="py-3 text-center text-[11px] text-[var(--bk-text-4)]">
                  暂无子商品，点击「+ 添加子商品」新增一行
                </div>
              )}
              {draftItems.map((it, idx) => (
                <div key={idx} className="rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-surface)] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--bk-text-2)]">子商品 #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 rounded text-[var(--color-expense)] hover:bg-red-50"
                      title="删除该子商品"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['goodsName', '商品名称'],
                        ['skuSpec', '规格'],
                        ['shopName', '店铺'],
                        ['orderSn', '订单号'],
                        ['platform', '平台'],
                        ['channelTxNo', '渠道流水号'],
                        ['promoDetail', '优惠明细'],
                        ['itemStatus', '状态'],
                      ] as Array<[keyof OrderItem, string]>
                    ).map(([key, label]) => (
                      <input
                        key={key}
                        value={String(it[key] ?? '')}
                        onChange={(e) => patchDraftItem(idx, { [key]: e.target.value } as Partial<OrderItem>)}
                        placeholder={label}
                        title={label}
                        className="w-full px-2 py-1 text-[11px] rounded-[6px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                      />
                    ))}
                    {(
                      [
                        ['quantity', '数量'],
                        ['unitPrice', '单价'],
                        ['paidAmount', '实付'],
                        ['discountAmount', '优惠'],
                      ] as Array<[keyof OrderItem, string]>
                    ).map(([key, label]) => (
                      <input
                        key={key}
                        type="number"
                        step="0.01"
                        value={Number(it[key] ?? 0)}
                        onChange={(e) => patchDraftItem(idx, { [key]: Number(e.target.value) } as Partial<OrderItem>)}
                        placeholder={label}
                        title={label}
                        className="w-full px-2 py-1 text-[11px] rounded-[6px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                      />
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDraftItems((prev) => [...prev, blankOrderItem()])}
                  className="px-2 py-1 rounded-[6px] text-[11px] border border-[var(--bk-line)] text-[var(--bk-text-2)] hover:border-[var(--bk-primary)]"
                >
                  + 添加一行
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSkuEditOpen(false);
                      setDraftItems((bill.orderItems ?? []).map((it) => ({ ...it })));
                    }}
                    className="px-2.5 py-1 rounded-[6px] text-[11px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSkuSave()}
                    className="px-3 py-1 rounded-[6px] text-[11px] font-medium bg-[var(--bk-primary)] text-white"
                  >
                    保存 SKU
                  </button>
                </div>
              </div>
            </div>
          ) : (bill.orderItems?.length ?? 0) > 0 ? (
            <div className="space-y-1.5">
              {bill.orderItems!.map((it, idx) => (
                <div key={it.id ?? idx} className="rounded-[8px] bg-[var(--bk-surface)] border border-[var(--bk-line)] p-2.5 space-y-1">
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium bg-[#EBF4FF] text-[#3498DB]">
                      {it.platform || '平台'}
                    </span>
                    <span className="text-xs font-medium text-[var(--bk-text-1)] truncate">{it.goodsName || '未命名商品'}</span>
                    {it.skuSpec && (
                      <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] bg-[var(--bk-fill-2)] text-[var(--bk-text-3)]">
                        {it.skuSpec}
                      </span>
                    )}
                    <span className="ml-auto text-xs font-semibold tabular-nums text-[var(--bk-text-1)]">
                      ¥{formatMoney(it.paidAmount)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-[var(--bk-text-3)]">
                    <span className="truncate">店铺 {it.shopName || '—'}</span>
                    <span className="truncate">订单号 {it.orderSn || '—'}</span>
                    <span>数量 ×{it.quantity}</span>
                    <span>单价 ¥{formatMoney(it.unitPrice)}</span>
                    <span>优惠 -¥{formatMoney(it.discountAmount)}</span>
                    {it.itemStatus && <span>状态 {it.itemStatus}</span>}
                    {it.promoDetail && <span className="col-span-2">优惠明细 {it.promoDetail}</span>}
                    {it.channelTxNo && <span className="col-span-2">渠道流水号 {it.channelTxNo}</span>}
                  </div>
                </div>
              ))}
            </div>
          ) : skuDetail ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              {skuRow('店铺', skuShop, true)}
              {skuRow('商品', skuGoods, true)}
              {skuRow('规格', skuSpec)}
              {skuRow('数量', skuQty)}
              {skuRow('原价', skuOrigPrice)}
              {skuRow('优惠', skuDiscount)}
              {skuRow('优惠明细', skuPromoDetail, true)}
              {skuRow('拼多多订单号', skuOrderSn, true)}
              <div className="col-span-2 text-[10px] text-[var(--bk-text-3)]">{skuSourceBadge}</div>
            </div>
          ) : (
            <div className="py-2 text-center text-[11px] text-[var(--bk-text-4)]">暂无子商品明细，可点击「+ 添加子商品」录入</div>
          )}
        </div>

        {/* 标签单行属性栏（点击弹出原版风格「选择标签」浮层） */}
        <div className="relative">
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
            className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-[8px] bg-[var(--bk-surface)] border border-[var(--bk-line)] hover:border-[var(--bk-primary)]/50 cursor-pointer transition-colors"
          >
            <span className="text-xs text-[var(--bk-text-3)] shrink-0">标签</span>
            <div className="flex-1 flex items-center flex-wrap gap-1.5 min-h-[24px]">
              {selectedTags.length === 0 ? (
                <span className="text-xs text-[var(--bk-text-4)]">添加标签</span>
              ) : (
                selectedTags.map((tid) => {
                  const tag = tagMap.get(tid);
                  if (!tag) return null;
                  const hex = resolveTagHex(tag, tagMap);
                  const lum = getColorLuminance(hex);
                  return (
                    <span
                      key={tid}
                      className="inline-flex items-center gap-1 h-[24px] px-2 rounded-[6px] text-xs font-medium"
                      style={{
                        backgroundColor: `${hex}18`,
                        color: lum > 0.72 ? '#1f2329' : hex,
                        border: `1px solid ${hex}44`,
                      }}
                    >
                      #{tag.tagName}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedTags((prev) => prev.filter((id) => id !== tid));
                        }}
                        className="opacity-70 hover:opacity-100"
                        aria-label={`移除标签 ${tag.tagName}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })
              )}
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--bk-text-4)] shrink-0" />
          </div>

          <TagPickerPopover
            tags={data.tags}
            selectedTagIds={selectedTags}
            onChange={setSelectedTags}
            open={tagPickerOpen}
            onClose={() => setTagPickerOpen(false)}
            placement="top"
          />
        </div>

        {/* 标记开关 */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <label className="flex items-center gap-2 px-3 py-2 rounded-[8px] bg-[var(--bk-fill-1)] text-xs text-[var(--bk-text-1)] cursor-pointer">
            <input
              type="checkbox"
              checked={notIntoTotal}
              onChange={(e) => setNotIntoTotal(e.target.checked)}
              className="accent-[var(--bk-primary)]"
            />
            <span>不计入收支</span>
          </label>
          <label className="flex items-center gap-2 px-3 py-2 rounded-[8px] bg-[var(--bk-fill-1)] text-xs text-[var(--bk-text-1)] cursor-pointer">
            <input
              type="checkbox"
              checked={notIntoBudget}
              onChange={(e) => setNotIntoBudget(e.target.checked)}
              className="accent-[var(--bk-primary)]"
            />
            <span>不计入预算</span>
          </label>
          <label className="flex items-center gap-2 px-3 py-2 rounded-[8px] bg-[var(--bk-fill-1)] text-xs text-[var(--bk-text-1)] cursor-pointer">
            <input
              type="checkbox"
              checked={reimbursement}
              onChange={(e) => setReimbursement(e.target.checked)}
              className="accent-[var(--bk-primary)]"
            />
            <span>待报销账单</span>
          </label>
        </div>

        {/* 本地小票 / 截图附件区 */}
        <div className="rounded-[10px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bk-text-1)]">
              <Paperclip className="w-3.5 h-3.5 text-[var(--bk-primary)]" />
              本地小票附件 ({(bill.attachments || []).length}/5)
            </div>
            <button
              type="button"
              disabled={!backendOnline || uploadingAtt || (bill.attachments || []).length >= 5}
              title={!backendOnline ? '仅连接本地 SQLite 服务时支持上传附件' : undefined}
              onClick={() => attInputRef.current?.click()}
              className="px-2.5 py-1 rounded-[6px] text-xs font-medium bg-[var(--bk-primary-soft-2)] text-[var(--bk-primary)] hover:bg-[var(--bk-primary-soft)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 shrink-0"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              {uploadingAtt ? '上传中…' : '+ 上传小票/截图'}
            </button>
            <input
              ref={attInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
              onChange={handleAttachmentSelected}
              className="hidden"
            />
          </div>
          {(bill.attachments || []).length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {(bill.attachments || []).map((att) =>
                att.mimeType.startsWith('image/') ? (
                  <div key={att.id} className="relative group">
                    <button
                      type="button"
                      onClick={() => setLightboxAtt(att)}
                      className="w-16 h-16 rounded-[8px] overflow-hidden border border-[var(--bk-line)] hover:border-[var(--bk-primary)]"
                      title={att.fileName}
                    >
                      <img src={att.url} alt={att.fileName} className="w-full h-full object-cover" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAttachment(att)}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[var(--color-expense)] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      title="删除附件"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div
                    key={att.id}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-[8px] bg-[var(--bk-surface)] border border-[var(--bk-line)] max-w-full"
                  >
                    <FileText className="w-4 h-4 text-[var(--bk-text-3)] shrink-0" />
                    <span className="text-xs text-[var(--bk-text-1)] truncate max-w-[120px]" title={att.fileName}>
                      {att.fileName}
                    </span>
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--bk-primary)] hover:underline shrink-0"
                      title="本地新标签打开"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteAttachment(att)}
                      className="text-[var(--color-expense)] hover:underline shrink-0"
                      title="删除附件"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              )}
            </div>
          ) : (
            <div className="text-[11px] text-[var(--bk-text-4)]">暂无附件，可上传小票或截图（最多 5 个）</div>
          )}
        </div>

        {/* 退款明细记录区 */}
        {billRefund && billRefund.refundInfos.length > 0 && (
          <div className="rounded-[10px] border border-[#48AB93]/30 bg-[#E6F7F2]/50 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#48AB93]">
              <span>退款记录（累计退回 ¥{formatMoney(billRefund.refundNum)}）</span>
            </div>
            {billRefund.refundInfos.map((rf, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between text-xs bg-[var(--bk-surface)] px-2.5 py-1.5 rounded-[6px]"
              >
                <div>
                  <span className="font-medium text-[var(--bk-text-1)]">
                    退回至 {assetMap.get(rf.assetId)?.assetName || '账户'} · ¥{formatMoney(rf.number)}
                  </span>
                  <div className="text-[11px] text-[var(--bk-text-3)]">
                    {dayjs(rf.time).format('YYYY-MM-DD HH:mm')} {rf.remark ? `· ${rf.remark}` : ''}
                    {rf.relatedBillId ? ' · 含超额差额账单' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteRefundItem(bill.billId, idx, rf.refundItemId ?? billRefund.refundId)}
                  className="text-[var(--color-expense)] hover:underline flex items-center gap-0.5"
                >
                  <RotateCcw className="w-3 h-3" />
                  撤销
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 报销结算记录区 */}
        {reimbEntries.length > 0 && (
          <div className="rounded-[10px] border border-[#F3852F]/30 bg-[#FFF7E8]/60 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#F3852F]">
              <span>
                报销入账记录（已报销 ¥{formatMoney(billReimb?.reimbursementNum ?? 0)} ·{' '}
                {bill.reimbursementEnd ? '已结清' : '未结清'}）
              </span>
            </div>
            {reimbEntries.map((ent, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between text-xs bg-[var(--bk-surface)] px-2.5 py-1.5 rounded-[6px]"
              >
                <div>
                  <span className="font-medium text-[var(--bk-text-1)]">
                    入账 {assetMap.get(ent.assetId)?.assetName || '账户'} · ¥{formatMoney(ent.amount)}
                  </span>
                  <div className="text-[11px] text-[var(--bk-text-3)]">
                    {dayjs(ent.time).format('YYYY-MM-DD HH:mm')} {ent.remark ? `· ${ent.remark}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteReimbursementEntry(bill.billId, idx, true)}
                  className="text-[var(--color-expense)] hover:underline flex items-center gap-0.5"
                >
                  <RotateCcw className="w-3 h-3" />
                  撤销
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 底部操作按钮 */}
        <div className="flex items-center justify-between pt-3 border-t border-[var(--bk-line-2)]">
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="px-3.5 py-2 rounded-[8px] text-sm text-[var(--color-expense)] hover:bg-red-50 flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            删除账单
          </button>
          <button
            type="submit"
            className="px-6 py-2 rounded-[8px] text-sm font-medium bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)] text-white shadow-sm"
          >
            保存修改
          </button>
        </div>
      </form>

      {/* 附件图片全屏灯箱预览 */}
      {lightboxAtt && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-6"
          onClick={() => setLightboxAtt(null)}
        >
          <div className="max-w-full max-h-full flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightboxAtt.url}
              alt={lightboxAtt.fileName}
              className="max-w-full max-h-[75vh] object-contain rounded-[8px]"
            />
            <div className="flex items-center gap-3 text-xs text-white">
              <span className="font-medium truncate max-w-[50vw]">{lightboxAtt.fileName}</span>
              <span className="tabular-nums">{(lightboxAtt.fileSize / 1024).toFixed(1)} KB</span>
              <button
                type="button"
                onClick={() => handleDeleteAttachment(lightboxAtt)}
                className="px-2.5 py-1 rounded-[6px] bg-[var(--color-expense)] text-white flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                删除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 退款弹窗 */}
      {refundOpen && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <form
            onSubmit={handleRefundSubmit}
            className="bg-[var(--bk-surface)] rounded-[12px] w-96 p-5 shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">账单退款</h3>
              <button type="button" onClick={() => setRefundOpen(false)}>
                <X className="w-4 h-4 text-[var(--bk-text-3)]" />
              </button>
            </div>
            <div className="text-xs text-[var(--bk-text-3)]">
              当前账单金额：¥{formatMoney(currentBillAbs)}（{parentCategoryMap.get(bill.parentCategoryId)?.categoryName}）
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">退回账户</label>
              <select
                value={rfAssetId}
                onChange={(e) => setRfAssetId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              >
                {capitalAssets.map((a) => (
                  <option key={a.assetId} value={a.assetId}>
                    {a.assetName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">退款金额</label>
              <input
                type="number"
                step="0.01"
                value={rfAmount}
                onChange={(e) => setRfAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                autoFocus
              />
            </div>

            {isExcessRefund && (
              <div className="rounded-[8px] bg-[#FFF7E8] border border-[#F0A020]/40 p-2.5 text-xs text-[#7A5200] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#F0A020] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">超额退款提示</div>
                  <div>
                    退款超出原账单金额 <strong>¥{formatMoney(excessAmount)}</strong>。提交后原账单将归零，并自动生成 1 笔反向差额账单。
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">退款时间</label>
              <input
                type="datetime-local"
                value={rfTimeStr}
                onChange={(e) => setRfTimeStr(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">退款备注</label>
              <input
                value={rfRemark}
                onChange={(e) => setRfRemark(e.target.value)}
                placeholder="例如：商家退差价"
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRefundOpen(false)}
                className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium"
              >
                确认退款
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 报销结算弹窗 */}
      {reimbOpen && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <form
            onSubmit={handleReimbSubmit}
            className="bg-[var(--bk-surface)] rounded-[12px] w-96 p-5 shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">报销结算</h3>
              <button type="button" onClick={() => setReimbOpen(false)}>
                <X className="w-4 h-4 text-[var(--bk-text-3)]" />
              </button>
            </div>
            <div className="text-xs text-[var(--bk-text-3)]">
              账单总额：¥{formatMoney(currentBillAbs)} · 已报销：¥
              {formatMoney(billReimb?.reimbursementNum ?? 0)}
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">报销入账账户</label>
              <select
                value={rbAssetId}
                onChange={(e) => setRbAssetId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              >
                {capitalAssets.map((a) => (
                  <option key={a.assetId} value={a.assetId}>
                    {a.assetName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">本次报销金额</label>
              <input
                type="number"
                step="0.01"
                value={rbAmount}
                onChange={(e) => setRbAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">报销说明</label>
              <input
                value={rbRemark}
                onChange={(e) => setRbRemark(e.target.value)}
                placeholder="例如：12月差旅报销到账"
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--bk-text-1)] cursor-pointer">
              <input
                type="checkbox"
                checked={rbEnd}
                onChange={(e) => setRbEnd(e.target.checked)}
                className="accent-[var(--bk-primary)]"
              />
              <span>完成报销（标记为已结清）</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReimbOpen(false)}
                className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium"
              >
                确认入账
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 删除确认弹窗 */}
      {confirmDeleteOpen && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-[var(--bk-surface)] rounded-[12px] w-80 p-5 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-[var(--bk-text-1)]">确认删除账单？</h3>
            <p className="text-xs text-[var(--bk-text-2)] leading-relaxed">
              删除后将同步回滚对应账户余额，并级联清理该账单关联的退款记录、差额账单与报销入账记录，此操作不可恢复。
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmDeleteOpen(false);
                  await deleteBill(bill.billId);
                }}
                className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--color-expense)] text-white font-medium"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
