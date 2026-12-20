# UI_REDESIGN_GUIDE（给前端 UI 美化 Agent 的交接说明）

## 目标

在不破坏任何业务功能与数据契约的前提下，对 **yimu-local-web**（个人复式记账桌面端 Web 应用）的视觉风格、信息层级、排版留白、图表配色与交互细节进行全面美化升级，使改完的 `src/` 目录能直接回迁到主工程的 `apps/yimu-local/web/`。

## 技术栈

- React 18 + TypeScript 5 + Vite 6 + Tailwind CSS 3
- 图标：`lucide-react`
- 图表：`recharts`
- 日期：`dayjs`

## 页面与核心组件结构

### 左侧全局导航
- `src/components/LeftNavRail.tsx`：主导航（首页 / 统计 / 搜索 / 生态）、刷新数据、设置弹出菜单（偏好、导入、分类管理、自动规则、预算管理、周期模板、导出）。

### 四大主视图
1. **首页 `src/views/HomeView.tsx`**：
   - `src/components/home/SidebarPanel.tsx`：账本列表（含隐藏/恢复）、资产总览与「本月预算」紧凑卡片、账户/理财/借贷/报销 Tab（支持 3 组折叠与隐藏 0 元开关）。
   - `src/components/home/BillListPanel.tsx`：时间窗口切换（按月/近30天/近半年/全部）、月度汇总、视口虚拟化流水列表、多选批量模式（挂载 `BatchBillActionBar.tsx`）。
   - `src/components/home/BillDetailPanel.tsx`：账单/转账/借贷详情编辑、单行标签选择浮层（`TagPickerPopover.tsx`）、融合 SKU 明细卡、退款/报销、本地小票附件。
   - `src/components/home/QuickInputPanel.tsx`：快捷记账面板（支出/收入/转账/借贷 + 计算器 + 周期模板快捷按钮）。
2. **统计 `src/views/StatsView.tsx`**：
   - 月/年/自定义模式汇总卡片、本月预算执行进度卡片（支持点击分类下钻）、收支趋势图、分类环形图、标签统计、右侧日/月报表、下钻明细抽屉。
3. **搜索 `src/views/SearchView.tsx`**：
   - 关键词 + 快捷筛选（含转账/借贷/退款/待报销/带附件等）、渐进分批渲染、多选批量管理条。
4. **生态 `src/views/ConservationView.tsx`**：
   - 三系统资金守恒对账看板 + 账单×足迹×屏幕时间联合时间轴（顶部含「同步足迹地址」按钮）。

### 主要弹窗
- `src/components/modals/BudgetModal.tsx`（月总预算 + 分类预算）
- `src/components/modals/CycleTemplatesModal.tsx`（周期记账模板双栏工作台）
- `src/components/modals/AutoRulesModal.tsx`（自动分类打标规则引擎）
- `src/components/modals/CategoryManagementModal.tsx`（一/二级分类管理）
- `src/components/modals/BatchReimburseModal.tsx`（批量报销结算）
- `src/components/modals/ImportWorkbenchModal.tsx`（Excel/CSV 导入工作台）
- `src/components/modals/SettingsModals.tsx`（偏好设置 / 导入批次）

### 主题变量
定义在 `src/index.css`（支持 `html.color-swapped` 红涨绿跌/红支绿收切换）：
- `--bk-bg` / `--bk-surface` / `--bk-fill-1` / `--bk-fill-2`
- `--bk-line` / `--bk-line-2`
- `--bk-primary` / `--bk-primary-hover` / `--bk-primary-soft` / `--bk-primary-soft-2`
- `--bk-text-1` ~ `--bk-text-4`
- `--color-expense` / `--color-income`

## 不可突破的硬约束（方便回迁主仓）

1. **保持 100% 离线纯净**：严禁引入任何外部 `http(s)://` CDN、Google Fonts、远程图标、统计脚本或外链图片；仅使用系统字体与本地依赖包。
2. **保持 API 与 Context 契约不变**：不要改动 `src/api/client.ts` 与 `src/store/LedgerContext.tsx` 导出的字段名/方法签名，也不要修改 `src/mock/` 目录下的接口路径或删除 `installStandaloneMockApi()`（主仓回迁时会忽略 `src/mock/`）。
3. **保持虚拟滚动行高一致**：美化 `BillListPanel.tsx` 时，请维持 `ENTRY_ROW_HEIGHT = 56`（或同步调整高度常量与真实行高严格一致），以免滚动错位或留白。
4. **保持多选批量模式与弹窗可用**：请勿移除复选框、`TagPickerPopover`、`yimu:open-budget` / `yimu:open-cycles` / `yimu:budget-changed` 自定义事件。
5. **保持 TypeScript 零错误**：交付前运行 `npm run build`（`tsc -b && vite build`）确保 0 报错。

## 建议的视觉升级方向

- 提升卡片层次与留白呼吸感（柔和阴影、细边框、统一圆角层级与数字 `tabular-nums` 对齐）
- 增强主侧栏与三栏首页的视觉重心：金额字号层级、预算进度条视觉质感、空状态插画/微动效
- 升级统计页图表配色与工具提示（Tooltip）、月/日报表对齐与可扫描性
- 优化弹窗的标题区、分组卡片、按钮层级与暗色遮罩过渡动画
