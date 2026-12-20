import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Download,
  Edit3,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { useLedger } from '../../store/LedgerContext';
import {
  downloadBillTemplateXlsx,
  downloadTransferTemplateXlsx,
  parseImportFileContent,
  ParsedTransferRow,
} from '../../utils/importParsers';
import { ParsedImportRow } from '../../types/domain';
import { apiClient } from '../../api/client';
import { INCOME_PARENT_CATEGORY_ID } from '../../constants/categories';
import { formatMoney } from '../../utils/format';

export const ImportWorkbenchModal: React.FC = () => {
  const {
    importModalOpen,
    setImportModalOpen,
    data,
    currentBookId,
    backendOnline,
    commitImportRows,
    refreshAll,
    saveTransfer,
    showToast,
  } = useLedger();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [sourceType, setSourceType] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [importKind, setImportKind] = useState<'bill' | 'transfer'>('bill');
  const [rows, setRows] = useState<ParsedImportRow[]>([]);
  const [transferRows, setTransferRows] = useState<ParsedTransferRow[]>([]);
  const [missingBooks, setMissingBooks] = useState<string[]>([]);
  const [bookResolutions, setBookResolutions] = useState<
    Record<string, { action: 'create' | 'map' | 'skip'; targetBookId?: number }>
  >({});
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);

  // 批量编辑弹窗
  const [batchEditOpen, setBatchEditOpen] = useState(false);
  const [batchField, setBatchField] = useState<'category' | 'asset' | 'book' | 'tags' | 'location' | 'remark'>('category');
  const [batchParentCatId, setBatchParentCatId] = useState(7);
  const [batchChildCatId, setBatchChildCatId] = useState(707);
  const [batchAssetId, setBatchAssetId] = useState<number>(data.assets[0]?.assetId ?? -1);
  const [batchBookId, setBatchBookId] = useState<number>(currentBookId);
  const [batchTagsAppend, setBatchTagsAppend] = useState('');
  const [batchLocation, setBatchLocation] = useState('');
  const [batchRemark, setBatchRemark] = useState('');

  const selectedRows = useMemo(() => rows.filter((r) => r.selected), [rows]);
  const duplicateCount = useMemo(() => rows.filter((r) => r.isDuplicate).length, [rows]);
  const selectedTransferRows = useMemo(() => transferRows.filter((r) => r.selected), [transferRows]);
  const transferDuplicateCount = useMemo(
    () => transferRows.filter((r) => r.isDuplicate).length,
    [transferRows]
  );
  const activeCount = importKind === 'bill' ? rows.length : transferRows.length;
  const activeSelectedCount = importKind === 'bill' ? selectedRows.length : selectedTransferRows.length;
  const activeDuplicateCount = importKind === 'bill' ? duplicateCount : transferDuplicateCount;

  if (!importModalOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseImportFileContent(file.name, buf, {
        books: data.accountBooks,
        assets: data.assets,
        parentCategories: data.parentCategories,
        childCategories: data.childCategories,
        existingBills: data.bills,
        existingTransfers: data.transfers,
        currentBookId,
      });

      // 每次解析先清空上一次的两种模式结果
      setRows([]);
      setTransferRows([]);
      setFileName(file.name);
      setSourceType(parsed.source);
      setHeaders(parsed.headers);

      // 转账模式：后端在线预览去重，左右分屏展示
      if (parsed.importKind === 'transfer') {
        let finalTransfers = parsed.transferRows.slice(0, 1000);
        if (parsed.transferRows.length > 1000) {
          showToast('单次导入超过 1000 条上限，已截取前 1000 条，请分批导入', 'info');
        }
        if (backendOnline) {
          try {
            const previewRes = await fetch('/api/import/preview', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                importKind: 'transfer',
                defaultBookId: currentBookId,
                rows: finalTransfers.map((r, idx) => ({
                  index: idx,
                  time: r.time,
                  from_asset_name: r.fromAssetName,
                  to_asset_name: r.toAssetName,
                  amount: r.amount,
                  service_charge: r.serviceCharge,
                })),
              }),
            });
            if (previewRes.ok) {
              const body = await previewRes.json();
              if (Array.isArray(body?.rows)) {
                const dupIndexSet = new Set<number>(
                  body.rows
                    .filter((r: { isDuplicate?: boolean }) => r.isDuplicate)
                    .map((r: { index: number }) => r.index)
                );
                finalTransfers = finalTransfers.map((row, idx) => ({
                  ...row,
                  isDuplicate: row.isDuplicate || dupIndexSet.has(idx),
                }));
              }
            }
          } catch {
            // 保持前端本地解析预览结果
          }
        }
        setImportKind('transfer');
        setTransferRows(finalTransfers);
        setMissingBooks([]);
        setBookResolutions({});
        showToast(`已解析 ${finalTransfers.length} 条转账记录（识别格式：${parsed.source}）`, 'success');
        return;
      }

      // 普通账单模式（保持原有逻辑向后兼容）
      if (parsed.rows.length > 1000) {
        showToast('单次导入超过 1000 条上限，已截取前 1000 条，请分批导入', 'info');
      }

      let finalRows = parsed.rows.slice(0, 1000);
      let finalMissing = parsed.missingBookNames;

      if (backendOnline) {
        try {
          const previewRes = await apiClient.previewImport({
            defaultBookId: currentBookId,
            rows: finalRows,
          });
          if (Array.isArray(previewRes.rows)) {
            const dupIndexSet = new Set(
              previewRes.rows.filter((r) => r.isDuplicate).map((r) => r.index)
            );
            finalRows = finalRows.map((row, idx) => ({
              ...row,
              isDuplicate: row.isDuplicate || dupIndexSet.has(idx),
            }));
          }
          if (Array.isArray(previewRes.missing?.books)) {
            finalMissing = Array.from(new Set([...finalMissing, ...previewRes.missing.books]));
          }
        } catch {
          // 保持前端本地解析预览结果
        }
      }

      const initRes: typeof bookResolutions = {};
      for (const mb of finalMissing) {
        initRes[mb] = { action: 'create', targetBookId: currentBookId };
      }

      setImportKind('bill');
      setRows(finalRows);
      setMissingBooks(finalMissing);
      setBookResolutions(initRes);
      showToast(`已解析 ${finalRows.length} 条记录（识别格式：${parsed.source}）`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '文件解析失败', 'error');
    } finally {
      setParsing(false);
      e.target.value = '';
    }
  };

  const selectAll = () => {
    if (importKind === 'transfer') {
      setTransferRows((prev) => prev.map((r) => ({ ...r, selected: true })));
    } else {
      setRows((prev) => prev.map((r) => ({ ...r, selected: true })));
    }
  };
  const deselectAll = () => {
    if (importKind === 'transfer') {
      setTransferRows((prev) => prev.map((r) => ({ ...r, selected: false })));
    } else {
      setRows((prev) => prev.map((r) => ({ ...r, selected: false })));
    }
  };
  const batchSelectNonDuplicates = () => {
    if (importKind === 'transfer') {
      setTransferRows((prev) => prev.map((r) => ({ ...r, selected: !r.isDuplicate })));
    } else {
      setRows((prev) => prev.map((r) => ({ ...r, selected: !r.isDuplicate })));
    }
  };

  /** 批量编辑（修复原版缺陷：切换收支分类时同步翻转 isIncome 与金额正负语义） */
  const applyBatchEdit = (e: React.FormEvent) => {
    e.preventDefault();
    setRows((prev) =>
      prev.map((r) => {
        if (!r.selected) return r;
        switch (batchField) {
          case 'category': {
            const nextIncome = batchParentCatId === INCOME_PARENT_CATEGORY_ID;
            const pName = data.parentCategories.find((p) => p.categoryId === batchParentCatId)?.categoryName || '';
            const cName = data.childCategories.find((c) => c.categoryId === batchChildCatId)?.categoryName || '';
            return {
              ...r,
              isIncome: nextIncome,
              parentCategoryId: batchParentCatId,
              childCategoryId: batchChildCatId,
              parentCategoryName: pName,
              childCategoryName: cName,
            };
          }
          case 'asset': {
            const aName = data.assets.find((a) => a.assetId === batchAssetId)?.assetName || '无账户';
            return { ...r, assetId: batchAssetId, assetName: aName };
          }
          case 'book': {
            const bName = data.accountBooks.find((b) => b.accountBookId === batchBookId)?.bookName || '';
            return { ...r, accountBookId: batchBookId, bookName: bName };
          }
          case 'tags': {
            // 追加不覆盖
            const extra = batchTagsAppend
              .split(/[\s,，]+/)
              .map((s) => s.trim())
              .filter(Boolean);
            const merged = Array.from(new Set([...r.tagNames, ...extra]));
            return { ...r, tagNames: merged };
          }
          case 'location':
            return { ...r, location: batchLocation };
          case 'remark':
            return { ...r, remark: batchRemark };
        }
      })
    );
    setBatchEditOpen(false);
    showToast(`已批量更新 ${selectedRows.length} 条记录`, 'success');
  };

  const handleCommit = async () => {
    // 转账模式：在线走 /api/import/commit，离线逐条 saveTransfer
    if (importKind === 'transfer') {
      if (selectedTransferRows.length === 0) {
        showToast('请至少勾选 1 条待导入转账', 'error');
        return;
      }
      if (selectedTransferRows.length > 1000) {
        showToast('单次导入不能超过 1000 条', 'error');
        return;
      }
      setCommitting(true);
      try {
        if (backendOnline) {
          const commitRes = await fetch('/api/import/commit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              importKind: 'transfer',
              source_type: sourceType || 'yimu_transfer',
              file_name: fileName,
              defaultBookId: currentBookId,
              rows: selectedTransferRows.map((r) => ({
                time: r.time,
                from_asset_name: r.fromAssetName,
                to_asset_name: r.toAssetName,
                from_asset_id: r.fromAssetId ?? undefined,
                to_asset_id: r.toAssetId ?? undefined,
                amount: r.amount,
                service_charge: r.serviceCharge,
                book_name: r.bookName,
                account_book_id: r.accountBookId ?? undefined,
                tags: r.tagNames,
                remark: r.remark,
              })),
            }),
          });
          if (!commitRes.ok) {
            let msg = `HTTP ${commitRes.status}`;
            try {
              const errBody = await commitRes.json();
              msg = errBody.error || errBody.message || msg;
            } catch {
              // ignore
            }
            throw new Error(msg);
          }
        } else {
          for (const r of selectedTransferRows) {
            await saveTransfer({
              accountBookId: r.accountBookId ?? currentBookId,
              fromAssetId: r.fromAssetId ?? -1,
              toAssetId: r.toAssetId ?? -1,
              amount: r.amount,
              serviceCharge: r.serviceCharge,
              time: r.time,
              remark: r.remark,
            });
          }
        }
        await refreshAll();
        showToast(`成功导入 ${selectedTransferRows.length} 条转账`, 'success');
        setTransferRows([]);
        setFileName('');
        setImportModalOpen(false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '转账导入失败', 'error');
      } finally {
        setCommitting(false);
      }
      return;
    }

    if (selectedRows.length === 0) {
      showToast('请至少勾选 1 条待导入账单', 'error');
      return;
    }
    if (selectedRows.length > 1000) {
      showToast('单次导入不能超过 1000 条', 'error');
      return;
    }
    setCommitting(true);
    try {
      await commitImportRows({
        source: sourceType || 'csv',
        fileName: fileName || 'import.csv',
        bookResolutions,
        rows: selectedRows,
      });
      setRows([]);
      setFileName('');
      setImportModalOpen(false);
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-6">
      <div className="bg-[var(--bk-surface)] rounded-[12px] w-full max-w-6xl h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        {/* 顶部栏 */}
        <div className="px-5 py-3.5 border-b border-[var(--bk-line)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[var(--bk-primary)]" />
            <div>
              <h2 className="text-base font-semibold text-[var(--bk-text-1)]">账单 / 转账导入工作台（纯本地离线解析）</h2>
              <p className="text-xs text-[var(--bk-text-3)]">
                支持 .xlsx / .xls / .csv / .tsv / .json，内置微信、支付宝、一木、钱迹、鲨鱼、口袋、熊猫及通用表头识别，支持转账表导入
              </p>
            </div>
          </div>
          <button
            onClick={() => setImportModalOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[var(--bk-fill-1)] text-[var(--bk-text-3)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 工具条 */}
        <div className="px-5 py-3 bg-[var(--bk-fill-1)] border-b border-[var(--bk-line)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={parsing}
              className="px-3.5 py-1.5 rounded-[8px] bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)] text-white text-xs font-medium flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              {fileName ? `重新选择 (${fileName})` : '选择本地账单文件 (.xlsx / .xls / .csv / .tsv / .json)'}
            </button>
            <button
              onClick={downloadBillTemplateXlsx}
              className="px-2.5 py-1.5 rounded-[8px] bg-[var(--bk-surface)] border border-[var(--bk-line)] hover:border-[var(--bk-primary)] text-xs font-medium text-[var(--bk-text-2)] flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              下载账单模板
            </button>
            <button
              onClick={downloadTransferTemplateXlsx}
              className="px-2.5 py-1.5 rounded-[8px] bg-[var(--bk-surface)] border border-[var(--bk-line)] hover:border-[var(--bk-primary)] text-xs font-medium text-[var(--bk-text-2)] flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              下载转账模板
            </button>
            {activeCount > 0 && (
              <span className="text-xs text-[var(--bk-text-2)]">
                共 {activeCount} 条 · 已选 <strong>{activeSelectedCount}</strong> 条 · 疑似重复{' '}
                <strong className="text-[#F3852F]">{activeDuplicateCount}</strong> 条
              </span>
            )}
          </div>

          {activeCount > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <button
                onClick={selectAll}
                className="px-2.5 py-1.5 rounded-[6px] bg-[var(--bk-surface)] border border-[var(--bk-line)] hover:border-[var(--bk-primary)]"
              >
                全选
              </button>
              <button
                onClick={deselectAll}
                className="px-2.5 py-1.5 rounded-[6px] bg-[var(--bk-surface)] border border-[var(--bk-line)] hover:border-[var(--bk-primary)]"
              >
                取消全选
              </button>
              <button
                onClick={batchSelectNonDuplicates}
                className="px-2.5 py-1.5 rounded-[6px] bg-[var(--bk-primary-soft)] text-[var(--bk-primary)] font-medium flex items-center gap-1"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                批量选择 (排除重复)
              </button>
              {importKind === 'bill' && (
                <button
                  onClick={() => setBatchEditOpen(true)}
                  disabled={selectedRows.length === 0}
                  className="px-2.5 py-1.5 rounded-[6px] bg-[var(--bk-surface)] border border-[var(--bk-line)] hover:border-[var(--bk-primary)] disabled:opacity-50 flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  批量编辑
                </button>
              )}
            </div>
          )}
        </div>

        {/* 显式处理缺失账本区 */}
        {missingBooks.length > 0 && (
          <div className="px-5 py-3 bg-[#FFF7E8] border-b border-[#F0A020]/30 space-y-2 shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#7A5200]">
              <AlertTriangle className="w-4 h-4 text-[#F0A020]" />
              <span>检测到导入文件中包含本地不存在的账本，请显式选择处理方式：</span>
            </div>
            <div className="flex flex-wrap gap-3">
              {missingBooks.map((mb) => {
                const res = bookResolutions[mb] || { action: 'create', targetBookId: currentBookId };
                return (
                  <div
                    key={mb}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-[var(--bk-surface)] border border-[#F0A020]/40 text-xs"
                  >
                    <span className="font-semibold text-[var(--bk-text-1)]">「{mb}」</span>
                    <select
                      value={res.action}
                      onChange={(e) =>
                        setBookResolutions((prev) => ({
                          ...prev,
                          [mb]: {
                            action: e.target.value as 'create' | 'map' | 'skip',
                            targetBookId: currentBookId,
                          },
                        }))
                      }
                      className="px-2 py-1 rounded border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                    >
                      <option value="create">自动新建账本</option>
                      <option value="map">映射到已有账本</option>
                      <option value="skip">跳过该账本条目</option>
                    </select>
                    {res.action === 'map' && (
                      <select
                        value={res.targetBookId ?? currentBookId}
                        onChange={(e) =>
                          setBookResolutions((prev) => ({
                            ...prev,
                            [mb]: { ...prev[mb], targetBookId: Number(e.target.value) },
                          }))
                        }
                        className="px-2 py-1 rounded border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                      >
                        {data.accountBooks.map((b) => (
                          <option key={b.accountBookId} value={b.accountBookId}>
                            {b.bookName}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 左右分屏预览区 */}
        {activeCount === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-10">
            <FileSpreadsheet className="w-14 h-14 text-[var(--bk-text-4)] mb-3" />
            <div className="text-sm font-medium text-[var(--bk-text-2)]">尚未加载文件</div>
            <div className="text-xs text-[var(--bk-text-3)] mt-1">
              点击上方按钮选择本地 XLSX / XLS / CSV / TSV / JSON 账单或转账文件，全程离线解析，不上传任何云端服务器
            </div>
          </div>
        ) : importKind === 'transfer' ? (
          <div className="flex-1 grid grid-cols-12 overflow-hidden divide-x divide-[var(--bk-line)]">
            {/* 左栏：原始转账列 */}
            <div className="col-span-5 flex flex-col overflow-hidden">
              <div className="px-4 py-2 bg-[var(--bk-fill-1)] border-b border-[var(--bk-line)] text-xs font-semibold text-[var(--bk-text-2)]">
                📄 原始数据列预览
              </div>
              <div className="flex-1 overflow-auto divide-y divide-[var(--bk-line-2)] text-xs">
                {transferRows.map((r) => (
                  <div
                    key={r.rowIndex}
                    className={`px-3 py-2 flex items-center gap-2 ${r.isDuplicate ? 'bg-[#FFF7E8]' : ''}`}
                  >
                    <span className="text-[var(--bk-text-3)] w-8 shrink-0">#{r.rowIndex + 1}</span>
                    <div className="truncate text-[var(--bk-text-2)]" title={r.rawRow.join(' | ')}>
                      {r.rawRow
                        .map((c, idx) => (headers[idx] ? `${headers[idx]}:${c}` : c))
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {/* 右栏：识别后转账数据（可勾选） */}
            <div className="col-span-7 flex flex-col overflow-hidden">
              <div className="px-4 py-2 bg-[var(--bk-fill-1)] border-b border-[var(--bk-line)] text-xs font-semibold text-[var(--bk-text-2)]">
                ✅ 识别后转账数据（勾选后导入，高亮为疑似重复项）
              </div>
              <div className="flex-1 overflow-auto divide-y divide-[var(--bk-line-2)] text-xs">
                {transferRows.map((r) => (
                  <label
                    key={r.rowIndex}
                    className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                      r.isDuplicate ? 'bg-[#FFF7E8]' : 'hover:bg-[var(--bk-fill-1)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={r.selected}
                        onChange={() =>
                          setTransferRows((prev) =>
                            prev.map((item) =>
                              item.rowIndex === r.rowIndex ? { ...item, selected: !item.selected } : item
                            )
                          )
                        }
                        className="accent-[var(--bk-primary)] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-[var(--bk-text-1)]">
                            {r.fromAssetName || '未知账户'} → {r.toAssetName || '未知账户'}
                          </span>
                          <span className="text-[11px] text-[var(--bk-text-3)]">{r.dateStr}</span>
                          {r.isDuplicate && (
                            <span className="px-1.5 py-0.5 rounded bg-[#F0A020]/20 text-[#7A5200] text-[10px] font-semibold">
                              疑似重复
                            </span>
                          )}
                          {r.fromAssetId === null && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 text-[10px]">
                              新账户
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--bk-text-3)] truncate">
                          手续费: ¥{formatMoney(r.serviceCharge)}
                          {r.bookName ? ` · 账本: ${r.bookName}` : ''}
                          {r.remark ? ` · 备注: ${r.remark}` : ''}
                          {r.tagNames.length ? ` · 标签: ${r.tagNames.join(',')}` : ''}
                        </div>
                      </div>
                    </div>
                    <span className="font-semibold tabular-nums shrink-0 text-[var(--bk-text-1)]">
                      ¥{formatMoney(r.amount)}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-12 overflow-hidden divide-x divide-[var(--bk-line)]">
            {/* 左栏：原始数据 */}
            <div className="col-span-5 flex flex-col overflow-hidden">
              <div className="px-4 py-2 bg-[var(--bk-fill-1)] border-b border-[var(--bk-line)] text-xs font-semibold text-[var(--bk-text-2)]">
                📄 原始数据列预览
              </div>
              <div className="flex-1 overflow-auto divide-y divide-[var(--bk-line-2)] text-xs">
                {rows.map((r) => (
                  <div
                    key={r.rowIndex}
                    className={`px-3 py-2 flex items-center gap-2 ${
                      r.isDuplicate ? 'bg-[#FFF7E8]' : ''
                    }`}
                  >
                    <span className="text-[var(--bk-text-3)] w-8 shrink-0">#{r.rowIndex + 1}</span>
                    <div className="truncate text-[var(--bk-text-2)]" title={r.rawRow.join(' | ')}>
                      {r.rawRow
                        .map((c, idx) => (headers[idx] ? `${headers[idx]}:${c}` : c))
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 右栏：识别后账单数据 */}
            <div className="col-span-7 flex flex-col overflow-hidden">
              <div className="px-4 py-2 bg-[var(--bk-fill-1)] border-b border-[var(--bk-line)] text-xs font-semibold text-[var(--bk-text-2)]">
                ✅ 识别后账单数据（高亮为毫秒级去重疑似重复项）
              </div>
              <div className="flex-1 overflow-auto divide-y divide-[var(--bk-line-2)] text-xs">
                {rows.map((r) => (
                  <label
                    key={r.rowIndex}
                    className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                      r.isDuplicate ? 'bg-[#FFF7E8]' : 'hover:bg-[var(--bk-fill-1)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={r.selected}
                        onChange={() =>
                          setRows((prev) =>
                            prev.map((item) =>
                              item.rowIndex === r.rowIndex ? { ...item, selected: !item.selected } : item
                            )
                          )
                        }
                        className="accent-[var(--bk-primary)] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-[var(--bk-text-1)]">
                            {r.parentCategoryName}-{r.childCategoryName}
                          </span>
                          <span className="text-[11px] text-[var(--bk-text-3)]">{r.dateStr}</span>
                          {r.isDuplicate && (
                            <span className="px-1.5 py-0.5 rounded bg-[#F0A020]/20 text-[#7A5200] text-[10px] font-semibold">
                              疑似重复
                            </span>
                          )}
                          {r.accountBookId === null && r.bookName && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 text-[10px]">
                              新账本: {r.bookName}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--bk-text-3)] truncate">
                          账户: {r.assetName} {r.remark ? `· 备注: ${r.remark}` : ''}{' '}
                          {r.tagNames.length ? `· 标签: ${r.tagNames.join(',')}` : ''}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`font-semibold tabular-nums shrink-0 ${
                        r.isIncome ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'
                      }`}
                    >
                      {r.isIncome ? '+' : '-'}¥{formatMoney(r.amount)}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 底部操作栏 */}
        <div className="px-5 py-3.5 border-t border-[var(--bk-line)] flex items-center justify-between shrink-0">
          <div className="text-xs text-[var(--bk-text-3)]">
            去重公式：
            <code className="bg-[var(--bk-fill-2)] px-1.5 py-0.5 rounded">
              {importKind === 'transfer'
                ? 'time|转出账户|转入账户|amount.toFixed(2)'
                : 'time|abs(cost).toFixed(2)'}
            </code>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setImportModalOpen(false)}
              className="px-4 py-2 rounded-[8px] text-sm bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
            >
              取消
            </button>
            <button
              onClick={handleCommit}
              disabled={committing || activeSelectedCount === 0}
              className="px-5 py-2 rounded-[8px] text-sm font-semibold bg-[var(--bk-primary)] hover:bg-[var(--bk-primary-hover)] text-white disabled:opacity-50"
            >
              {committing ? '导入中...' : `确认导入 (${activeSelectedCount} 条)`}
            </button>
          </div>
        </div>
      </div>

      {/* 批量编辑弹窗 */}
      {batchEditOpen && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-[60]">
          <form
            onSubmit={applyBatchEdit}
            className="bg-[var(--bk-surface)] rounded-[12px] w-96 p-5 shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">批量编辑 ({selectedRows.length} 条)</h3>
              <button type="button" onClick={() => setBatchEditOpen(false)}>
                <X className="w-4 h-4 text-[var(--bk-text-3)]" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-[var(--bk-text-2)] mb-1">修改字段</label>
              <select
                value={batchField}
                onChange={(e) => setBatchField(e.target.value as typeof batchField)}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              >
                <option value="category">分类（切换收支自动同步正负方向）</option>
                <option value="asset">账户</option>
                <option value="book">账本</option>
                <option value="tags">标签（追加不覆盖）</option>
                <option value="location">地点</option>
                <option value="remark">备注</option>
              </select>
            </div>

            {batchField === 'category' && (
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={batchParentCatId}
                  onChange={(e) => {
                    const pid = Number(e.target.value);
                    setBatchParentCatId(pid);
                    const fc = data.childCategories.find((c) => c.parentCategoryId === pid);
                    setBatchChildCatId(fc?.categoryId ?? 0);
                  }}
                  className="px-2.5 py-2 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                >
                  {data.parentCategories.map((p) => (
                    <option key={p.categoryId} value={p.categoryId}>
                      {p.categoryName}
                    </option>
                  ))}
                </select>
                <select
                  value={batchChildCatId}
                  onChange={(e) => setBatchChildCatId(Number(e.target.value))}
                  className="px-2.5 py-2 text-xs rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
                >
                  {data.childCategories
                    .filter((c) => c.parentCategoryId === batchParentCatId)
                    .map((c) => (
                      <option key={c.categoryId} value={c.categoryId}>
                        {c.categoryName}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {batchField === 'asset' && (
              <select
                value={batchAssetId}
                onChange={(e) => setBatchAssetId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              >
                <option value={-1}>无账户</option>
                {data.assets.map((a) => (
                  <option key={a.assetId} value={a.assetId}>
                    {a.assetName}
                  </option>
                ))}
              </select>
            )}

            {batchField === 'book' && (
              <select
                value={batchBookId}
                onChange={(e) => setBatchBookId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              >
                {data.accountBooks.map((b) => (
                  <option key={b.accountBookId} value={b.accountBookId}>
                    {b.bookName}
                  </option>
                ))}
              </select>
            )}

            {batchField === 'tags' && (
              <input
                value={batchTagsAppend}
                onChange={(e) => setBatchTagsAppend(e.target.value)}
                placeholder="输入待追加标签（空格或逗号分隔）"
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            )}

            {batchField === 'location' && (
              <input
                value={batchLocation}
                onChange={(e) => setBatchLocation(e.target.value)}
                placeholder="统一设置地点"
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            )}

            {batchField === 'remark' && (
              <input
                value={batchRemark}
                onChange={(e) => setBatchRemark(e.target.value)}
                placeholder="统一设置备注"
                className="w-full px-3 py-2 text-sm rounded-[8px] border border-[var(--bk-line)] bg-[var(--bk-fill-1)]"
              />
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBatchEditOpen(false)}
                className="px-3.5 py-1.5 text-sm rounded-[8px] bg-[var(--bk-fill-2)] text-[var(--bk-text-2)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-sm rounded-[8px] bg-[var(--bk-primary)] text-white font-medium"
              >
                应用批量修改
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
