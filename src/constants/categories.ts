export interface BuiltinParentCategory {
  categoryId: number;
  categoryName: string;
  iconUrl: string;
  positionWeight: number;
}

export interface BuiltinChildCategory {
  categoryId: number;
  parentCategoryId: number;
  categoryName: string;
  iconUrl: string;
  positionWeight: number;
}

/** 硬编码特殊分类常量 */
export const INCOME_PARENT_CATEGORY_ID = 9;
export const OTHER_EXPENSE_PARENT_CATEGORY_ID = 99;
export const INCOME_OTHER_CHILD_CATEGORY_ID = 911;
export const DEFAULT_EXPENSE_PARENT_CATEGORY_ID = 7; // 食品餐饮

/** 10 个内置一级大类 */
export const BUILTIN_PARENT_CATEGORIES: BuiltinParentCategory[] = [
  { categoryId: 7, categoryName: '食品餐饮', iconUrl: 'ic_parent_restaurant', positionWeight: 100 },
  { categoryId: 8, categoryName: '购物消费', iconUrl: 'ic_parent_shopping', positionWeight: 90 },
  { categoryId: 6, categoryName: '出行交通', iconUrl: 'ic_parent_traffic', positionWeight: 80 },
  { categoryId: 4, categoryName: '居家生活', iconUrl: 'ic_parent_home', positionWeight: 70 },
  { categoryId: 5, categoryName: '休闲娱乐', iconUrl: 'ic_parent_game', positionWeight: 60 },
  { categoryId: 1, categoryName: '健康医疗', iconUrl: 'ic_parent_medical', positionWeight: 50 },
  { categoryId: 2, categoryName: '送礼人情', iconUrl: 'ic_parent_gift', positionWeight: 40 },
  { categoryId: 3, categoryName: '文化教育', iconUrl: 'ic_parent_education', positionWeight: 30 },
  { categoryId: 99, categoryName: '其他', iconUrl: 'ic_parent_other', positionWeight: 20 },
  { categoryId: 9, categoryName: '收入', iconUrl: 'ic_parent_income', positionWeight: 10 },
];

/** 66 个内置二级分类（支出 52 + 收入 11 + 其他 3） */
export const BUILTIN_CHILD_CATEGORIES: BuiltinChildCategory[] = [
  // 1 健康医疗
  { categoryId: 101, parentCategoryId: 1, categoryName: '买药', iconUrl: 'ic_child_101', positionWeight: 103 },
  { categoryId: 102, parentCategoryId: 1, categoryName: '医院', iconUrl: 'ic_child_102', positionWeight: 102 },
  { categoryId: 103, parentCategoryId: 1, categoryName: '滋补保健', iconUrl: 'ic_child_103', positionWeight: 101 },
  // 2 送礼人情
  { categoryId: 201, parentCategoryId: 2, categoryName: '打赏', iconUrl: 'ic_child_201', positionWeight: 205 },
  { categoryId: 202, parentCategoryId: 2, categoryName: '红包', iconUrl: 'ic_child_202', positionWeight: 204 },
  { categoryId: 203, parentCategoryId: 2, categoryName: '借出', iconUrl: 'ic_child_203', positionWeight: 203 },
  { categoryId: 204, parentCategoryId: 2, categoryName: '礼物', iconUrl: 'ic_child_204', positionWeight: 202 },
  { categoryId: 205, parentCategoryId: 2, categoryName: '孝敬长辈', iconUrl: 'ic_child_205', positionWeight: 201 },
  // 3 文化教育
  { categoryId: 301, parentCategoryId: 3, categoryName: '培训考试', iconUrl: 'ic_child_301', positionWeight: 303 },
  { categoryId: 302, parentCategoryId: 3, categoryName: '书报杂志', iconUrl: 'ic_child_302', positionWeight: 302 },
  { categoryId: 303, parentCategoryId: 3, categoryName: '学费', iconUrl: 'ic_child_303', positionWeight: 301 },
  // 4 居家生活
  { categoryId: 401, parentCategoryId: 4, categoryName: '家政清洁', iconUrl: 'ic_child_401', positionWeight: 408 },
  { categoryId: 402, parentCategoryId: 4, categoryName: '车位费', iconUrl: 'ic_child_402', positionWeight: 407 },
  { categoryId: 403, parentCategoryId: 4, categoryName: '房租还贷', iconUrl: 'ic_child_403', positionWeight: 406 },
  { categoryId: 404, parentCategoryId: 4, categoryName: '物业费', iconUrl: 'ic_child_404', positionWeight: 405 },
  { categoryId: 405, parentCategoryId: 4, categoryName: '燃气费', iconUrl: 'ic_child_405', positionWeight: 404 },
  { categoryId: 406, parentCategoryId: 4, categoryName: '水费', iconUrl: 'ic_child_406', positionWeight: 403 },
  { categoryId: 407, parentCategoryId: 4, categoryName: '电费', iconUrl: 'ic_child_407', positionWeight: 402 },
  { categoryId: 408, parentCategoryId: 4, categoryName: '话费宽带', iconUrl: 'ic_child_408', positionWeight: 401 },
  // 5 休闲娱乐
  { categoryId: 501, parentCategoryId: 5, categoryName: '演出', iconUrl: 'ic_child_501', positionWeight: 507 },
  { categoryId: 502, parentCategoryId: 5, categoryName: '酒吧', iconUrl: 'ic_child_502', positionWeight: 506 },
  { categoryId: 503, parentCategoryId: 5, categoryName: '棋牌桌游', iconUrl: 'ic_child_503', positionWeight: 505 },
  { categoryId: 504, parentCategoryId: 5, categoryName: '足浴按摩', iconUrl: 'ic_child_504', positionWeight: 504 },
  { categoryId: 505, parentCategoryId: 5, categoryName: '运动健身', iconUrl: 'ic_child_505', positionWeight: 503 },
  { categoryId: 506, parentCategoryId: 5, categoryName: '电影唱歌', iconUrl: 'ic_child_506', positionWeight: 502 },
  { categoryId: 507, parentCategoryId: 5, categoryName: '旅游度假', iconUrl: 'ic_child_507', positionWeight: 501 },
  // 6 出行交通
  { categoryId: 601, parentCategoryId: 6, categoryName: '保养修车', iconUrl: 'ic_child_601', positionWeight: 607 },
  { categoryId: 602, parentCategoryId: 6, categoryName: '飞机', iconUrl: 'ic_child_602', positionWeight: 606 },
  { categoryId: 603, parentCategoryId: 6, categoryName: '火车', iconUrl: 'ic_child_603', positionWeight: 605 },
  { categoryId: 604, parentCategoryId: 6, categoryName: '加油', iconUrl: 'ic_child_604', positionWeight: 604 },
  { categoryId: 605, parentCategoryId: 6, categoryName: '停车费', iconUrl: 'ic_child_605', positionWeight: 603 },
  { categoryId: 606, parentCategoryId: 6, categoryName: '公共交通', iconUrl: 'ic_child_606', positionWeight: 602 },
  { categoryId: 607, parentCategoryId: 6, categoryName: '打车', iconUrl: 'ic_child_607', positionWeight: 601 },
  // 7 食品餐饮
  { categoryId: 708, parentCategoryId: 7, categoryName: '早餐', iconUrl: 'ic_child_708', positionWeight: 708 },
  { categoryId: 707, parentCategoryId: 7, categoryName: '午餐', iconUrl: 'ic_child_707', positionWeight: 707 },
  { categoryId: 706, parentCategoryId: 7, categoryName: '晚餐', iconUrl: 'ic_child_706', positionWeight: 706 },
  { categoryId: 705, parentCategoryId: 7, categoryName: '饮料酒水', iconUrl: 'ic_child_705', positionWeight: 705 },
  { categoryId: 704, parentCategoryId: 7, categoryName: '休闲零食', iconUrl: 'ic_child_704', positionWeight: 704 },
  { categoryId: 703, parentCategoryId: 7, categoryName: '生鲜食品', iconUrl: 'ic_child_703', positionWeight: 703 },
  { categoryId: 702, parentCategoryId: 7, categoryName: '请客吃饭', iconUrl: 'ic_child_702', positionWeight: 702 },
  { categoryId: 701, parentCategoryId: 7, categoryName: '粮油调味', iconUrl: 'ic_child_701', positionWeight: 701 },
  // 8 购物消费
  { categoryId: 811, parentCategoryId: 8, categoryName: '日常家居', iconUrl: 'ic_child_811', positionWeight: 811 },
  { categoryId: 810, parentCategoryId: 8, categoryName: '个护美妆', iconUrl: 'ic_child_810', positionWeight: 810 },
  { categoryId: 809, parentCategoryId: 8, categoryName: '手机数码', iconUrl: 'ic_child_809', positionWeight: 809 },
  { categoryId: 808, parentCategoryId: 8, categoryName: '虚拟充值', iconUrl: 'ic_child_808', positionWeight: 808 },
  { categoryId: 807, parentCategoryId: 8, categoryName: '生活电器', iconUrl: 'ic_child_807', positionWeight: 807 },
  { categoryId: 806, parentCategoryId: 8, categoryName: '配饰腕表', iconUrl: 'ic_child_806', positionWeight: 806 },
  { categoryId: 805, parentCategoryId: 8, categoryName: '母婴玩具', iconUrl: 'ic_child_805', positionWeight: 805 },
  { categoryId: 804, parentCategoryId: 8, categoryName: '服饰运动', iconUrl: 'ic_child_804', positionWeight: 804 },
  { categoryId: 803, parentCategoryId: 8, categoryName: '宠物用品', iconUrl: 'ic_child_803', positionWeight: 803 },
  { categoryId: 802, parentCategoryId: 8, categoryName: '办公用品', iconUrl: 'ic_child_802', positionWeight: 802 },
  { categoryId: 801, parentCategoryId: 8, categoryName: '装修装饰', iconUrl: 'ic_child_801', positionWeight: 801 },
  // 9 收入
  { categoryId: 904, parentCategoryId: 9, categoryName: '工资', iconUrl: 'ic_child_904', positionWeight: 911 },
  { categoryId: 906, parentCategoryId: 9, categoryName: '奖金', iconUrl: 'ic_child_906', positionWeight: 910 },
  { categoryId: 905, parentCategoryId: 9, categoryName: '兼职外快', iconUrl: 'ic_child_905', positionWeight: 909 },
  { categoryId: 909, parentCategoryId: 9, categoryName: '理财盈利', iconUrl: 'ic_child_909', positionWeight: 908 },
  { categoryId: 908, parentCategoryId: 9, categoryName: '礼金人情', iconUrl: 'ic_child_908', positionWeight: 907 },
  { categoryId: 903, parentCategoryId: 9, categoryName: '二手闲置', iconUrl: 'ic_child_903', positionWeight: 906 },
  { categoryId: 902, parentCategoryId: 9, categoryName: '补贴', iconUrl: 'ic_child_902', positionWeight: 905 },
  { categoryId: 901, parentCategoryId: 9, categoryName: '报销', iconUrl: 'ic_child_901', positionWeight: 904 },
  { categoryId: 907, parentCategoryId: 9, categoryName: '借入', iconUrl: 'ic_child_907', positionWeight: 903 },
  { categoryId: 910, parentCategoryId: 9, categoryName: '中奖', iconUrl: 'ic_child_910', positionWeight: 902 },
  { categoryId: 911, parentCategoryId: 9, categoryName: '其他', iconUrl: 'ic_child_911', positionWeight: 901 },
  // 99 其他
  { categoryId: 9901, parentCategoryId: 99, categoryName: '慈善捐助', iconUrl: 'ic_child_9901', positionWeight: 9903 },
  { categoryId: 9902, parentCategoryId: 99, categoryName: '理财支出', iconUrl: 'ic_child_9902', positionWeight: 9902 },
  { categoryId: 9903, parentCategoryId: 99, categoryName: '罚款赔偿', iconUrl: 'ic_child_9903', positionWeight: 9901 },
];
