import dayjs from 'dayjs';
import {
  AccountBook,
  Asset,
  AssetType,
  Bill,
  BillRecordType,
  BootstrapData,
  Lend,
  LendType,
  Tag,
  Transfer,
} from '../types/domain';
import { BUILTIN_CHILD_CATEGORIES, BUILTIN_PARENT_CATEGORIES } from '../constants/categories';
import { hexToColorInt } from '../constants/palettes';

/** 100% 虚构测试演示种子数据（仅当后端服务尚未启动时用于本地预览） */
export function createFictionalDemoData(): BootstrapData {
  const now = dayjs();
  const ts = (daysAgo: number, hour: number, min = 0) =>
    now.subtract(daysAgo, 'day').hour(hour).minute(min).second(0).millisecond(0).valueOf();

  const accountBooks: AccountBook[] = [
    { accountBookId: 1, bookName: '日常账本', type: 1, notShowTransfer: false, notShowStock: false, positionWeight: 100 },
    { accountBookId: 2, bookName: '旅行专项', type: 2, notShowTransfer: false, notShowStock: true, positionWeight: 90 },
  ];

  const assets: Asset[] = [
    { assetId: 1, assetName: '微信零钱', assetType: AssetType.CAPITAL, assetNum: 3420.5, showBook: [], positionWeight: 100 },
    { assetId: 2, assetName: '支付宝', assetType: AssetType.CAPITAL, assetNum: 8650.0, showBook: [], positionWeight: 95 },
    { assetId: 3, assetName: '招商银行储蓄卡', assetType: AssetType.CAPITAL, assetNum: 42800.0, showBook: [], positionWeight: 90 },
    { assetId: 4, assetName: '招行信用卡', assetType: AssetType.CREDIT_CARD, assetNum: -2180.0, creditLimit: 30000, billingDay: 5, repaymentDay: 23, showBook: [], positionWeight: 85 },
    { assetId: 5, assetName: '公司报销账户', assetType: AssetType.REIMBURSEMENT, assetNum: 0, showBook: [], positionWeight: 80 },
    { assetId: 6, assetName: '同事小王借出', assetType: AssetType.LEND, assetNum: 500, showBook: [], positionWeight: 70 },
  ];

  const tags: Tag[] = [
    { tagId: 1, tagName: '工作日', parentTagId: 0, color: hexToColorInt('#48ab93'), positionWeight: 100 },
    { tagId: 2, tagName: '周末消费', parentTagId: 0, color: hexToColorInt('#e67e22'), positionWeight: 90 },
    { tagId: 3, tagName: '差旅', parentTagId: 0, color: hexToColorInt('#3498db'), positionWeight: 80 },
    { tagId: 4, tagName: '刚需', parentTagId: 0, color: hexToColorInt('#9b59b6'), positionWeight: 70 },
  ];

  const bills: Bill[] = [
    {
      billId: 1001,
      accountBookId: 1,
      assetId: 1,
      parentCategoryId: 7,
      childCategoryId: 708,
      billType: BillRecordType.QUICK,
      cost: -12.5,
      grossAmount: 12.5,
      time: ts(0, 8, 25),
      billRemark: '楼下豆浆油条',
      tags: [1, 4],
    },
    {
      billId: 1002,
      accountBookId: 1,
      assetId: 2,
      parentCategoryId: 7,
      childCategoryId: 707,
      billType: BillRecordType.QUICK,
      cost: -36.0,
      grossAmount: 38.0,
      discountNumber: 2.0,
      time: ts(0, 12, 15),
      billRemark: '轻食鸡胸肉沙拉',
      tags: [1],
    },
    {
      billId: 1003,
      accountBookId: 1,
      assetId: 1,
      parentCategoryId: 6,
      childCategoryId: 606,
      billType: BillRecordType.MANUAL,
      cost: -4.0,
      grossAmount: 4.0,
      time: ts(0, 9, 5),
      billRemark: '早高峰地铁',
      tags: [1, 4],
    },
    {
      billId: 1004,
      accountBookId: 1,
      assetId: 4,
      parentCategoryId: 6,
      childCategoryId: 607,
      billType: BillRecordType.MANUAL,
      cost: -85.0,
      grossAmount: 85.0,
      time: ts(1, 20, 40),
      billRemark: '加班打车回家',
      tags: [1, 3],
      reimbursement: true,
      reimbursementEnd: false,
    },
    {
      billId: 1005,
      accountBookId: 1,
      assetId: 2,
      parentCategoryId: 8,
      childCategoryId: 809,
      billType: BillRecordType.MANUAL,
      cost: -199.0,
      grossAmount: 249.0,
      isRefund: 1,
      time: ts(2, 15, 10),
      billRemark: '无线鼠标与垫',
      tags: [4],
    },
    {
      billId: 1006,
      accountBookId: 1,
      assetId: 3,
      parentCategoryId: 9,
      childCategoryId: 904,
      billType: BillRecordType.MANUAL,
      cost: 12500.0,
      grossAmount: 12500.0,
      time: ts(3, 10, 0),
      billRemark: '本月薪资发放',
      tags: [],
    },
    {
      billId: 1007,
      accountBookId: 1,
      assetId: 1,
      parentCategoryId: 7,
      childCategoryId: 705,
      billType: BillRecordType.QUICK,
      cost: -18.0,
      grossAmount: 18.0,
      time: ts(3, 14, 30),
      billRemark: '生椰拿铁',
      tags: [1],
      notIntoTotal: true,
      notIntoBudget: true,
    },
    {
      billId: 1008,
      accountBookId: 1,
      assetId: 4,
      parentCategoryId: 4,
      childCategoryId: 403,
      billType: BillRecordType.MANUAL,
      cost: -2800.0,
      grossAmount: 2800.0,
      time: ts(5, 9, 30),
      billRemark: '本月公寓房租',
      tags: [4],
    },
    {
      billId: 1009,
      accountBookId: 1,
      assetId: 2,
      parentCategoryId: 5,
      childCategoryId: 506,
      billType: BillRecordType.MANUAL,
      cost: -96.0,
      grossAmount: 96.0,
      time: ts(6, 19, 45),
      billRemark: '周末双人电影票',
      tags: [2],
    },
    {
      billId: 1010,
      accountBookId: 2,
      assetId: 2,
      parentCategoryId: 5,
      childCategoryId: 507,
      billType: BillRecordType.MANUAL,
      cost: -640.0,
      grossAmount: 640.0,
      time: ts(8, 11, 20),
      billRemark: '城际高铁与民宿订金',
      tags: [2, 3],
    },
  ];

  const transfers: Transfer[] = [
    {
      transferId: 2001,
      accountBookId: 1,
      fromAssetId: 3,
      toAssetId: 4,
      amount: 1500.0,
      serviceCharge: 0,
      time: ts(4, 16, 0),
      remark: '归还招行信用卡上期账单',
      isRepayment: true,
    },
  ];

  const lends: Lend[] = [
    {
      lendId: 3001,
      accountBookId: 1,
      type: LendType.LEND,
      assetId: 6,
      repaymentAssetId: 1,
      amount: 500.0,
      time: ts(7, 13, 0),
      remark: '代垫团建餐费',
    },
  ];

  return {
    accountBooks,
    assets,
    assetHistories: [],
    parentCategories: BUILTIN_PARENT_CATEGORIES.map((p) => ({ ...p, hide: false, hideBooks: [] })),
    childCategories: BUILTIN_CHILD_CATEGORIES.map((c) => ({ ...c, hide: false, hideBooks: [] })),
    tags,
    bills,
    transfers,
    lends,
    reimbursements: [],
    refunds: [
      {
        refundId: 4001,
        billId: 1005,
        refundNum: 50.0,
        refundInfos: [
          {
            refundItemId: 1,
            assetId: 2,
            number: 50.0,
            time: ts(1, 11, 0),
            remark: '店铺满减退差价',
          },
        ],
      },
    ],
    stockAssets: [
      { stockAssetId: 5001, name: '稳健货币基金', code: 'DEMO-001', amount: 15000.0, profit: 320.5, positionWeight: 100 },
    ],
    stockInfos: [],
    importBatches: [],
  };
}
