import dayjs from 'dayjs';
import {
  Asset,
  AssetType,
  ChildCategory,
  ParentCategory,
} from '../types/domain';
import {
  DEFAULT_EXPENSE_PARENT_CATEGORY_ID,
  INCOME_PARENT_CATEGORY_ID,
} from '../constants/categories';

export interface NlpParseResult {
  recognizeType: 'bill' | 'transfer' | 'repayment';
  isIncome: boolean;
  parentCategoryId: number;
  childCategoryId: number;
  amount: number | null;
  assetId: number | null;
  fromAssetId: number | null;
  toAssetId: number | null;
  time: number;
  remark: string;
  confidence: number;
}

/** 25 个基础账户别名族（纯本地原创词表） */
const ASSET_ALIAS_FAMILIES: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: '支付宝', aliases: ['支付宝', 'zfb', '花呗', '余额宝'] },
  { canonical: '微信', aliases: ['微信零钱', '微信支付', '微信', 'wx', '零钱'] },
  { canonical: '京东', aliases: ['京东白条', '京东支付', '京东金融', '京东', '白条'] },
  { canonical: '云闪付', aliases: ['云闪付', '银联'] },
  { canonical: '数字人民币', aliases: ['数字人民币', '数币', 'e-cny'] },
  { canonical: '美团', aliases: ['美团月付', '美团支付', '美团'] },
  { canonical: '现金', aliases: ['现金', '人民币', '钞票'] },
  { canonical: '银行卡', aliases: ['银行卡', '储蓄卡', '借记卡'] },
  { canonical: '信用卡', aliases: ['信用卡', '贷记卡'] },
  { canonical: '工商银行', aliases: ['工商银行', '工行', 'icbc'] },
  { canonical: '建设银行', aliases: ['建设银行', '建行', 'ccb'] },
  { canonical: '农业银行', aliases: ['农业银行', '农行', 'abc'] },
  { canonical: '中国银行', aliases: ['中国银行', '中行', 'boc'] },
  { canonical: '招商银行', aliases: ['招商银行', '招行', 'cmb'] },
  { canonical: '交通银行', aliases: ['交通银行', '交行', 'bocom'] },
  { canonical: '邮储银行', aliases: ['邮储银行', '邮政银行', '邮储', 'psbc'] },
  { canonical: '浦发银行', aliases: ['浦发银行', '浦发', 'spdb'] },
  { canonical: '中信银行', aliases: ['中信银行', '中信', 'citic'] },
  { canonical: '民生银行', aliases: ['民生银行', '民生', 'cmbc'] },
  { canonical: '兴业银行', aliases: ['兴业银行', '兴业', 'cib'] },
  { canonical: '光大银行', aliases: ['光大银行', '光大', 'ceb'] },
  { canonical: '平安银行', aliases: ['平安银行', '平安'] },
  { canonical: '广发银行', aliases: ['广发银行', '广发', 'cgb'] },
  { canonical: '华夏银行', aliases: ['华夏银行', '华夏'] },
  { canonical: '北京银行', aliases: ['北京银行', '京行'] },
];

const TRANSFER_VERBS = [
  '转账给', '转账到', '转账至', '转入到', '转出到', '转出至', '转出给',
  '转账', '转入', '转出', '转到', '转进', '转给', '转至', '转钱', '互转', '转',
];

const REPAYMENT_VERBS = [
  '还款给', '还款到', '还款至', '还信用卡', '还花呗', '还白条',
  '还款', '还给', '还清', '还了', '还钱', '还账', '还贷',
];

const CONSUME_PREFIXES: string[] = (() => {
  const a = ['一共', '总共', '共计', '合计', '总计', '共', ''];
  const b = ['花费了', '消费了', '支付了', '付款了', '花了', '付了', '用了'];
  const res: string[] = [];
  for (const p1 of a) {
    for (const p2 of b) {
      res.push(p1 + p2);
    }
  }
  return res.sort((x, y) => y.length - x.length);
})();

/** 原创洁净室分类关键词映射表（500+ 本地日常消费词，覆盖全部 10 大类 / 66 二级分类） */
const CATEGORY_RULES: Array<{
  parentId: number;
  childId: number;
  keywords: string[];
  isIncome?: boolean;
}> = [
  // ===== 收入 (parentId = 9) =====
  { parentId: 9, childId: 904, isIncome: true, keywords: ['工资', '发薪', '薪水', '薪资', '月薪', '底薪', '薪酬', '周薪', '日薪', '时薪', '工资到账', '发工资', '薪金', '报酬'] },
  { parentId: 9, childId: 906, isIncome: true, keywords: ['奖金', '年终奖', '绩效奖', '提成', '全勤奖', '季度奖', '年终奖金', '绩效', '分红奖', '激励奖', '优秀奖', '项目奖', '加班费'] },
  { parentId: 9, childId: 905, isIncome: true, keywords: ['兼职', '外快', '副业', '稿费', '跑腿费', '兼职收入', '接单', '私活', '代写', '摆摊', '网赚', '众包', '配音', '投稿'] },
  { parentId: 9, childId: 909, isIncome: true, keywords: ['理财收益', '分红', '利息', '基金收益', '股票盈利', '收益', '基金赎回', '理财回报', '股息', '债息', '投资回报', '盈利', '基金涨'] },
  { parentId: 9, childId: 908, isIncome: true, keywords: ['收红包', '礼金', '份子钱收入', '压岁钱', '红包收入', '收礼', '贺礼', '婚宴收礼', '寿礼收入', '礼金收入'] },
  { parentId: 9, childId: 903, isIncome: true, keywords: ['闲鱼', '二手', '转卖', '闲置卖出', '回血', '卖出闲置', '二手交易', '转手', '闲鱼卖出'] },
  { parentId: 9, childId: 902, isIncome: true, keywords: ['补贴', '津贴', '餐补', '房补', '退税', '政府补贴', '交通补贴', '通讯补贴', '高温补贴', '生育补贴', '失业补助', '补助', '公积金提取'] },
  { parentId: 9, childId: 901, isIncome: true, keywords: ['报销款', '报销到账', '差旅报销', '报销费', '费用报销', '报销回款'] },
  { parentId: 9, childId: 910, isIncome: true, keywords: ['中奖', '彩票中奖', '抽奖', '彩票', '刮刮乐', '中奖奖金', '中大奖'] },
  { parentId: 9, childId: 907, isIncome: true, keywords: ['借入', '借到钱', '借款收入', '借钱进来'] },
  { parentId: 9, childId: 911, isIncome: true, keywords: ['收入', '进账', '收款', '入账', '返现', '退款收入', '到账', '收到钱', '其他收入'] },

  // ===== 食品餐饮 (parentId = 7) =====
  { parentId: 7, childId: 708, keywords: ['早餐', '早饭', '早点', '包子', '豆浆', '油条', '煎饼', '面包', '三明治', '牛奶', '粥', '小笼包', '馒头', '花卷', '鸡蛋灌饼', '手抓饼', '饭团', '汉堡', '麦片', '早茶', '肠粉', '豆腐脑', '烧饼', '蒸饺', '馄饨'] },
  { parentId: 7, childId: 707, keywords: ['午餐', '午饭', '中饭', '工作餐', '盒饭', '快餐', '盖浇饭', '便当', '食堂', '商务餐', '团餐', '套餐', '炒饭', '炒面', '拉面', '牛肉面', '麻辣香锅', '冒菜', '黄焖鸡', '沙县', '兰州拉面', '肯德基', '麦当劳', '吉野家', '真功夫'] },
  { parentId: 7, childId: 706, keywords: ['晚餐', '晚饭', '夜宵', '烧烤', '火锅', '麻辣烫', '炒菜', '聚餐', '串串', '烤肉', '涮肉', '大排档', '小龙虾', '自助餐', '日料', '寿司', '韩餐', '西餐', '牛排', '披萨', '意面', '家常菜', '川菜', '粤菜', '夜市'] },
  { parentId: 7, childId: 705, keywords: ['奶茶', '咖啡', '瑞幸', '星巴克', '喜茶', '霸王茶姬', '蜜雪冰城', '矿泉水', '饮料', '可乐', '啤酒', '酒水', '果汁', '茶饮', '果茶', '柠檬茶', '拿铁', '美式', '卡布奇诺', '椰奶', '苏打水', '气泡水', '白酒', '红酒', '鸡尾酒'] },
  { parentId: 7, childId: 704, keywords: ['零食', '薯片', '糖果', '饼干', '坚果', '蛋糕', '甜品', '冰淇淋', '水果', '西瓜', '草莓', '葡萄', '香蕉', '橘子', '橙子', '梨', '桃', '樱桃', '芒果', '榴莲', '果冻', '巧克力', '口香糖', '辣条', '蜜饯', '果干', '糕点', '泡芙'] },
  { parentId: 7, childId: 703, keywords: ['买菜', '生鲜', '蔬菜', '猪肉', '牛肉', '鸡蛋', '海鲜', '盒马', '叮咚', '菜市场', '鱼肉', '虾', '蟹', '排骨', '鸡肉', '羊肉', '豆腐', '菌菇', '净菜', '预制菜', '美团买菜', '多多买菜', '水果店', '农贸市场'] },
  { parentId: 7, childId: 702, keywords: ['请客', '宴请', '请吃饭', '请客吃饭', '招待', '做东', '埋单', '宴客', '请朋友吃饭', '请客户吃饭'] },
  { parentId: 7, childId: 701, keywords: ['酱油', '食用油', '大米', '面粉', '调味料', '粮油', '盐', '醋', '白糖', '味精', '鸡精', '蚝油', '豆瓣酱', '花生油', '菜籽油', '橄榄油', '杂粮', '挂面', '粉丝', '干货'] },

  // ===== 出行交通 (parentId = 6) =====
  { parentId: 6, childId: 607, keywords: ['打车', '滴滴', '网约车', '出租车', '高德打车', '专车', '快车', '曹操出行', '首汽约车', 'T3出行', '哈啰打车', '拼车', '顺风车', '代驾', '打车费'] },
  { parentId: 6, childId: 606, keywords: ['地铁', '公交', '巴士', '轻轨', '共享单车', '单车', '哈啰', '青桔', '交通卡', '地铁费', '公交费', '乘车码', '有轨电车', '轮渡', '摩拜', '公共自行车', '公交卡'] },
  { parentId: 6, childId: 603, keywords: ['火车', '高铁', '动车', '12306', '车票', '火车票', '高铁票', '动车票', '城际', '硬座', '软卧', '二等座', '一等座', '铁路', '列车'] },
  { parentId: 6, childId: 602, keywords: ['飞机', '机票', '航班', '机场', '飞机票', '航空', '登机', '值机', '托运行李', '南航', '东航', '国航', '海航', '春秋航空', '头等舱', '经济舱'] },
  { parentId: 6, childId: 604, keywords: ['加油', '油费', '汽油', '柴油', '中石化', '中石油', '充电桩', '充电费', '加油站', '加油卡', '92号汽油', '95号汽油', '新能源充电', '油卡充值'] },
  { parentId: 6, childId: 605, keywords: ['停车', '停车费', '过路费', '高速费', 'etc', '车位', '停车场', '路边停车', '高速通行费', '过桥费', '停车券'] },
  { parentId: 6, childId: 601, keywords: ['修车', '保养', '洗车', '换胎', '违章', '汽车保养', '汽车维修', '轮胎', '车险', '年检', '汽车美容', '换机油', '汽车配件', '道路救援'] },

  // ===== 居家生活 (parentId = 4) =====
  { parentId: 4, childId: 403, keywords: ['房租', '租房', '房贷', '月供', '租金', '交房租', '还房贷', '按揭', '房屋贷款', '租房押金', '住房贷款'] },
  { parentId: 4, childId: 407, keywords: ['电费', '交电费', '缴电费', '电费充值', '居民电费', '阶梯电费', '电费账单', '购电'] },
  { parentId: 4, childId: 406, keywords: ['水费', '交水费', '缴水费', '水费充值', '自来水费', '居民水费', '水费账单', '购水'] },
  { parentId: 4, childId: 405, keywords: ['燃气', '煤气', '天然气', '燃气费', '煤气费', '暖气费', '天然气费', '交燃气费', '液化气', '管道燃气'] },
  { parentId: 4, childId: 404, keywords: ['物业', '物业费', '取暖费', '供暖费', '物业管理费', '交物业费', '小区物业费', '公共维修基金'] },
  { parentId: 4, childId: 408, keywords: ['话费', '充话费', '流量', '宽带', '网费', '电信', '联通', '移动', '手机话费', '话费充值', '流量包', '宽带费', '中国移动', '中国联通', '中国电信', '手机套餐', '套餐费', '流量充值'] },
  { parentId: 4, childId: 401, keywords: ['保洁', '家政', '钟点工', '维修', '洗衣', '家政保洁', '打扫卫生', '开荒保洁', '家电清洗', '空调清洗', '管道疏通', '房屋维修', '水电维修', '干洗', '保姆'] },
  { parentId: 4, childId: 402, keywords: ['车位', '车位费', '停车位', '车位租金', '车位管理费', '车库费'] },

  // ===== 购物消费 (parentId = 8) =====
  { parentId: 8, childId: 811, keywords: ['超市', '日用品', '纸巾', '洗衣液', '洗发水', '牙膏', '快递', '网购', '淘宝', '拼多多', '天猫', '苏宁', '屈臣氏', '家居', '收纳盒', '衣架', '床单', '被套', '毛巾', '牙刷', '洗手液', '沐浴露', '垃圾袋', '厨房用品'] },
  { parentId: 8, childId: 804, keywords: ['衣服', '裤子', '鞋子', '羽绒服', '外套', '球鞋', '运动服', '优衣库', '运动鞋', '连衣裙', 'T恤', '衬衫', '牛仔裤', '卫衣', '毛衣', '西装', '瑜伽服', '帽子', '袜子', '围巾', '耐克', '阿迪达斯', '李宁', '安踏'] },
  { parentId: 8, childId: 809, keywords: ['手机', '电脑', '耳机', '充电器', '键盘', '鼠标', '数码', '平板', '相机', '笔记本电脑', '显示器', '音响', '数据线', '充电宝', '手机壳', '贴膜', 'U盘', '硬盘', '显卡', '路由器', '智能手表', '无人机', '数码配件'] },
  { parentId: 8, childId: 810, keywords: ['护肤', '化妆品', '口红', '面霜', '防晒', '美妆', '理发', '剪头发', '洗面奶', '精华', '面膜', '眼霜', '粉底', '睫毛膏', '香水', '指甲油', '美甲', '染发', '烫发', '理发店', '美容院', '剃须刀', '护发素', '身体乳'] },
  { parentId: 8, childId: 808, keywords: ['会员', 'vip', '充值', '点卡', '软件', 'icloud', '百度网盘', 'steam', '游戏充值', '游戏币', '会员费', '订阅', '腾讯视频', '爱奇艺', '优酷', 'bilibili', '网易云音乐', 'QQ音乐', '微信读书', '云存储', '域名', '加速器', '会员续费'] },
  { parentId: 8, childId: 807, keywords: ['家电', '吹风机', '空调', '冰箱', '洗衣机', '电饭煲', '微波炉', '电磁炉', '电水壶', '电风扇', '吸尘器', '扫地机器人', '洗碗机', '空气净化器', '加湿器', '热水器', '油烟机', '燃气灶', '烤箱', '空气炸锅', '破壁机', '豆浆机', '投影仪'] },
  { parentId: 8, childId: 803, keywords: ['猫粮', '狗粮', '猫砂', '宠物', '绝育', '宠物用品', '宠物食品', '猫罐头', '宠物医院', '宠物玩具', '猫爬架', '狗窝', '宠物美容', '宠物疫苗', '宠物寄养', '猫砂盆'] },
  { parentId: 8, childId: 802, keywords: ['文具', '打印', '笔记本', '钢笔', '办公', '办公用品', '铅笔', '圆珠笔', '中性笔', '橡皮', '尺子', '文件夹', '便利贴', '订书机', '打印机', '墨盒', '复印纸', '白板'] },
  { parentId: 8, childId: 805, keywords: ['奶粉', '尿不湿', '玩具', '乐高', '母婴', '婴儿', '宝宝', '纸尿裤', '湿巾', '辅食', '奶瓶', '童装', '童鞋', '儿童玩具', '积木', '拼图', '毛绒玩具', '遥控车'] },
  { parentId: 8, childId: 806, keywords: ['手表', '项链', '戒指', '包包', '配饰', '手链', '耳环', '手镯', '胸针', '发饰', '腰带', '眼镜', '墨镜', '手提包', '钱包', '钥匙扣', '智能手环'] },
  { parentId: 8, childId: 801, keywords: ['装修', '建材', '瓷砖', '地板', '油漆', '墙纸', '窗帘', '灯具', '五金', '水管', '电线', '开关', '插座', '马桶', '橱柜', '衣柜', '装饰画', '绿植', '家具'] },

  // ===== 休闲娱乐 (parentId = 5) =====
  { parentId: 5, childId: 506, keywords: ['电影', '影院', 'ktv', '唱歌', '看电影', '电影票', '影城', '唱K', 'K歌', '卡拉OK', '包厢', 'KTV包厢'] },
  { parentId: 5, childId: 505, keywords: ['健身', '羽毛球', '游泳', '瑜伽', '跑步', '球馆', '健身房', '健身卡', '私教课', '游泳馆', '篮球', '足球', '网球', '乒乓球', '台球', '攀岩', '跳绳'] },
  { parentId: 5, childId: 507, keywords: ['旅游', '酒店', '民宿', '门票', '景区', '度假', '旅行', '旅游景点', '酒店住宿', '宾馆', '客栈', '跟团游', '自由行', '导游', '索道', '游乐园', '迪士尼'] },
  { parentId: 5, childId: 501, keywords: ['演唱会', '话剧', '脱口秀', 'livehouse', '音乐节', '展览', '演出', '音乐会', '戏剧', '相声', '舞台剧', '漫展', '演出票', '艺术展', '画展'] },
  { parentId: 5, childId: 504, keywords: ['按摩', '足浴', '洗浴', 'spa', '推拿', '足疗', '泡澡', '汗蒸', '桑拿', '理疗', '精油按摩', '泰式按摩'] },
  { parentId: 5, childId: 503, keywords: ['桌游', '剧本杀', '密室', '棋牌', '麻将', '网吧', '游戏厅', '电玩城', '狼人杀', '扑克', '象棋', '围棋', '抓娃娃'] },
  { parentId: 5, childId: 502, keywords: ['酒吧', '清吧', '夜店', '微醺', '酒馆', '小酒馆', 'club', '蹦迪', '鸡尾酒吧', '精酿酒吧'] },

  // ===== 健康医疗 (parentId = 1) =====
  { parentId: 1, childId: 101, keywords: ['买药', '药店', '感冒药', '布洛芬', '创可贴', '消炎药', '药品', '药房', '购药', '中药', '西药', '退烧药', '止痛药', '处方药', '咳嗽药'] },
  { parentId: 1, childId: 102, keywords: ['医院', '挂号', '看病', '体检', '牙科', '洗牙', '门诊', '住院', '诊所', '卫生院', '口腔', '就医', '检查费', '手术费', '输液', '疫苗', '体检中心'] },
  { parentId: 1, childId: 103, keywords: ['维生素', '益生菌', '保健品', '蛋白粉', '钙片', '滋补', '保健', '鱼油', '胶原蛋白', '氨糖', '叶黄素', '褪黑素', '人参', '燕窝', '阿胶', '营养品'] },

  // ===== 送礼人情 (parentId = 2) =====
  { parentId: 2, childId: 201, keywords: ['打赏', '投币', '充电', '赞赏', '赏钱', '主播打赏', '直播打赏', '小费'] },
  { parentId: 2, childId: 202, keywords: ['发红包', '随礼', '份子钱', '红包', '发礼金', '红包支出', '微信红包', '支付宝红包', '礼金支出'] },
  { parentId: 2, childId: 204, keywords: ['礼物', '送礼', '鲜花', '生日礼物', '礼品', '伴手礼', '花束', '玫瑰', '节日礼物', '礼盒'] },
  { parentId: 2, childId: 205, keywords: ['孝敬', '父母', '爸妈', '奶奶', '爷爷', '长辈', '孝顺', '给爸妈', '给父母', '老人', '外婆', '外公'] },
  { parentId: 2, childId: 203, keywords: ['借出', '借给', '借给朋友', '借钱给别人', '借款给', '借出款项', '借给同事'] },

  // ===== 文化教育 (parentId = 3) =====
  { parentId: 3, childId: 302, keywords: ['买书', '书籍', '杂志', '小说', '教材', '图书', '电子书', '纸质书', '书报', '报刊', '教辅', '词典', '漫画书', '绘本', '书店'] },
  { parentId: 3, childId: 301, keywords: ['考试', '报名费', '培训', '网课', '驾校', '补习', '培训费', '培训班', '考试费', '辅导班', '课程', '考证', '驾照', '雅思', '托福', '四六级', '考研', '职业培训', '补课', '家教'] },
  { parentId: 3, childId: 303, keywords: ['学费', '辅导班', '交学费', '缴纳学费', '学杂费', '择校费', '幼儿园学费', '大学学费', '住宿费', '教育支出'] },

  // ===== 其他 (parentId = 99) =====
  { parentId: 99, childId: 9901, keywords: ['捐款', '公益', '慈善', '水滴筹', '捐赠', '捐助', '献爱心', '救助', '扶贫', '爱心捐款'] },
  { parentId: 99, childId: 9902, keywords: ['理财支出', '投资', '基金申购', '股票买入', '购买理财', '定投', '黄金', '期货', '债券', '保险', '保险费', '证券', '开户', '投资理财', '买入基金'] },
  { parentId: 99, childId: 9903, keywords: ['罚款', '违约金', '赔偿', '赔款', '违章罚款', '交通罚款', '罚金', '罚单', '赔偿金', '滞纳金'] },
];

/** 通用大促噪声词：单独出现时降权，不作为强分类信号 */
const NOISE_WORDS = ['满减', '立减', '红包', '优惠', '拼单', '秒杀', '折扣', '凑单', '大促', '满赠'];

/** 歧义词：数码 vs 水果零食（苹果 / 小米 / 樱桃 / 橘子 等） */
const AMBIGUOUS_FRUIT_WORDS = ['苹果', '小米', '樱桃', '橘子', '橙子', '香蕉', '葡萄', '桃子', '梨', '西瓜', '草莓'];
const DIGITAL_CONTEXT_WORDS = [
  '手机', '耳机', '平板', '电脑', '手表', '充电器', '门店', 'pro', 'max', 'air',
  'iphone', 'ipad', 'macbook', '数码', '笔记本', '充电宝', '数据线',
];

/** 通用餐饮时段词与明确三餐词 */
const GENERIC_DINING_WORDS = ['吃饭', '干饭', '外卖', '餐厅', '馆子', '食堂', '就餐', '用餐'];
const EXPLICIT_MEAL_WORDS = [
  '早餐', '早饭', '早点', '午餐', '午饭', '中饭', '工作餐', '盒饭', '晚餐', '晚饭', '夜宵', '宵夜',
];

/** 正则特征提取：车牌 / 手机号 / 医院 / 学校 / 水电气缴费 */
const REGEX_FEATURES: Array<{ re: RegExp; parentId: number; childId: number; word: string }> = [
  { re: /[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼][A-Z][A-Z0-9]{5,6}/, parentId: 6, childId: 605, word: '车牌号' },
  { re: /1[3-9]\d{9}/, parentId: 4, childId: 408, word: '手机号' },
  { re: /充话费|话费充值|充流量/, parentId: 4, childId: 408, word: '充话费' },
  { re: /医院|诊所|门诊|卫生院|口腔/, parentId: 1, childId: 102, word: '医院' },
  { re: /大学|中学|小学|幼儿园|培训/, parentId: 3, childId: 301, word: '培训' },
  { re: /暖气费|燃气费|煤气费|天然气费/, parentId: 4, childId: 405, word: '燃气费' },
  { re: /水费/, parentId: 4, childId: 406, word: '水费' },
  { re: /电费/, parentId: 4, childId: 407, word: '电费' },
];

/** 1. 文本规范化 (Kb) */
export function normalizeNlpText(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    // 全角 ASCII (0xFF01..0xFF5E) 转半角，保留中文常用标点
    if (code >= 0xff01 && code <= 0xff5e) {
      const half = String.fromCharCode(code - 0xfee0);
      if ('，！？；：（）'.includes(raw[i])) {
        // 数字间全角冒号转为半角
        if (raw[i] === '：' && i > 0 && i < raw.length - 1 && /\d/.test(raw[i - 1]) && /\d/.test(raw[i + 1])) {
          out += ':';
        } else {
          out += raw[i];
        }
      } else {
        out += half;
      }
    } else if (code === 0x3000) {
      out += ' ';
    } else {
      out += raw[i];
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** 2. 日期时间提取与剥离 (Pb + zb) */
function extractDateTime(text: string): { time: number; remaining: string } {
  let rem = text;
  let d = dayjs();
  let hasExplicitHour = false;
  let targetHour = d.hour();
  let targetMinute = d.minute();

  // 相对日期词（排除误杀词如 明日方舟 / 今日头条）
  const relPatterns: Array<{ re: RegExp; offsetDays: number }> = [
    { re: /大前天/, offsetDays: -3 },
    { re: /大后天/, offsetDays: 3 },
    { re: /(?:昨天|昨日)(?!头条)/, offsetDays: -1 },
    { re: /(?:前天|前日)/, offsetDays: -2 },
    { re: /(?:今天|今日|当天)(?!头条|说法)/, offsetDays: 0 },
    { re: /(?:明天|明日)(?!方舟|之星)/, offsetDays: 1 },
    { re: /后天/, offsetDays: 2 },
  ];

  for (const p of relPatterns) {
    if (p.re.test(rem)) {
      d = d.add(p.offsetDays, 'day');
      rem = rem.replace(p.re, ' ');
      break;
    }
  }

  // N天前 / N天后
  const nDaysAgo = rem.match(/(\d+)\s*天前/);
  if (nDaysAgo) {
    d = d.subtract(Number(nDaysAgo[1]), 'day');
    rem = rem.replace(nDaysAgo[0], ' ');
  }

  // 星期表达: (上/下/这/本)(周|星期|礼拜)(一~日/1~7)
  const weekMatch = rem.match(/(上个?|下个?|这个?|本个?)?(?:周|星期|礼拜)([一二三四五六日天1-7])/);
  if (weekMatch) {
    const map: Record<string, number> = {
      一: 1, '1': 1, 二: 2, '2': 2, 三: 3, '3': 3,
      四: 4, '4': 4, 五: 5, '5': 5, 六: 6, '6': 6,
      日: 0, 天: 0, '7': 0,
    };
    const wd = map[weekMatch[2]];
    if (wd !== undefined) {
      let candidate = dayjs().day(wd);
      const prefix = weekMatch[1] || '';
      if (prefix.startsWith('上')) {
        candidate = candidate.subtract(7, 'day');
      } else if (prefix.startsWith('下')) {
        candidate = candidate.add(7, 'day');
      } else if (!prefix && candidate.isAfter(dayjs(), 'day')) {
        candidate = candidate.subtract(7, 'day');
      }
      d = candidate;
      rem = rem.replace(weekMatch[0], ' ');
    }
  }

  // 绝对日期: YYYY-MM-DD / YYYY/MM/DD / YYYY年MM月DD日 / MM月DD日
  const fullDateMatch = rem.match(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?/);
  if (fullDateMatch) {
    const parsed = dayjs(`${fullDateMatch[1]}-${fullDateMatch[2].padStart(2, '0')}-${fullDateMatch[3].padStart(2, '0')}`);
    if (parsed.isValid()) {
      d = parsed;
      rem = rem.replace(fullDateMatch[0], ' ');
    }
  } else {
    const mdMatch = rem.match(/(\d{1,2})月(\d{1,2})[日号]?/);
    if (mdMatch) {
      let parsed = dayjs(`${d.year()}-${mdMatch[1].padStart(2, '0')}-${mdMatch[2].padStart(2, '0')}`);
      if (parsed.isAfter(dayjs().add(1, 'day'), 'day')) {
        parsed = parsed.subtract(1, 'year');
      }
      if (parsed.isValid()) {
        d = parsed;
        rem = rem.replace(mdMatch[0], ' ');
      }
    }
  }

  // 时刻 HH:mm
  const hmMatch = rem.match(/\b(\d{1,2}):(\d{2})\b/);
  if (hmMatch) {
    const h = Number(hmMatch[1]);
    const m = Number(hmMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      targetHour = h;
      targetMinute = m;
      hasExplicitHour = true;
      rem = rem.replace(hmMatch[0], ' ');
    }
  }

  // 时段词 (排除"下午茶")
  const periodRules: Array<{ re: RegExp; hour: number; lateShift?: boolean }> = [
    { re: /凌晨/, hour: 3 },
    { re: /早上|早晨|早间/, hour: 7 },
    { re: /上午/, hour: 9 },
    { re: /中午/, hour: 12 },
    { re: /下午(?!茶)/, hour: 15 },
    { re: /傍晚/, hour: 18 },
    { re: /晚上|夜晚|夜间/, hour: 20, lateShift: true },
    { re: /深夜|半夜/, hour: 23, lateShift: true },
  ];
  for (const pr of periodRules) {
    if (pr.re.test(rem)) {
      if (!hasExplicitHour) {
        targetHour = pr.hour;
        targetMinute = 0;
        hasExplicitHour = true;
      } else if (pr.lateShift && targetHour >= 0 && targetHour <= 5) {
        d = d.add(1, 'day');
      } else if (pr.hour >= 15 && targetHour >= 1 && targetHour <= 11) {
        targetHour += 12;
      }
      rem = rem.replace(pr.re, ' ');
      break;
    }
  }

  const finalTime = hasExplicitHour
    ? d.hour(targetHour).minute(targetMinute).second(0).millisecond(0).valueOf()
    : d.valueOf();

  return { time: finalTime, remaining: rem.replace(/\s+/g, ' ').trim() };
}

/** 3. 金额提取与剥离 (WI) */
function extractAmount(text: string): { amount: number | null; remaining: string } {
  // 先替换掉 >= 16 位数字与 11 位手机号防干扰（避免手机号被误识别为金额）
  const masked = text
    .replace(/\d{16,}/g, (m) => '#'.repeat(m.length))
    .replace(/1[3-9]\d{9}/g, (m) => '#'.repeat(m.length));

  // 口语连读: 5块25 -> 5.25, 10元5角 -> 10.5
  const spokenYuanJiao = masked.match(/(\d+)[元块](\d{1,2})(?:角|毛)?(?![\d号日年])/);
  if (spokenYuanJiao) {
    const yuan = Number(spokenYuanJiao[1]);
    const fracStr = spokenYuanJiao[2];
    const frac = fracStr.length === 1 ? Number(fracStr) / 10 : Number(fracStr) / 100;
    const val = Math.round((yuan + frac) * 100) / 100;
    const idx = masked.indexOf(spokenYuanJiao[0]);
    const cleaned = (text.slice(0, idx) + ' ' + text.slice(idx + spokenYuanJiao[0].length)).trim();
    return { amount: val, remaining: stripConsumePrefixes(cleaned) };
  }

  // 带万单位: 1.5万 / 2万元
  const wanMatch = masked.match(/([+-]?\d+(?:,\d{3})*(?:\.\d+)?)\s*万元?/);
  if (wanMatch) {
    const val = Math.round(parseFloat(wanMatch[1].replace(/,/g, '')) * 10000 * 100) / 100;
    const idx = masked.indexOf(wanMatch[0]);
    const cleaned = (text.slice(0, idx) + ' ' + text.slice(idx + wanMatch[0].length)).trim();
    return { amount: Math.abs(val), remaining: stripConsumePrefixes(cleaned) };
  }

  // 常规数字候选打分
  const candidates: Array<{ value: number; raw: string; index: number; score: number }> = [];
  const numRe = /(?:[¥￥]\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s*[元块钱])?/g;
  let m: RegExpExecArray | null;
  while ((m = numRe.exec(masked)) !== null) {
    const numStr = (m[1] + (m[2] ? `.${m[2]}` : '')).replace(/,/g, '');
    const val = parseFloat(numStr);
    if (Number.isNaN(val) || val <= 0) continue;

    let score = 0;
    const before = masked.slice(Math.max(0, m.index - 8), m.index);
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 4);

    if (/=$/.test(before.trim())) score += 500;
    if (/[¥￥]/.test(m[0])) score += 300;
    if (/[元块钱]/.test(m[0])) score += 250;
    if (CONSUME_PREFIXES.some((p) => before.endsWith(p))) score += 200;
    if (m[2]) score += 50;
    if (/^[年月日号天]/.test(after)) score -= 1000;
    if (/尾号|卡号/.test(before)) score -= 800;
    if (/^[个只件杯份瓶盒斤克]/.test(after)) score -= 500;

    candidates.push({ value: Math.round(val * 100) / 100, raw: m[0], index: m.index, score });
  }

  if (candidates.length === 0) {
    return { amount: null, remaining: text };
  }
  candidates.sort((a, b) => b.score - a.score || b.index - a.index);
  const best = candidates[0];
  if (best.score < -200) {
    return { amount: null, remaining: text };
  }
  const cleaned = (text.slice(0, best.index) + ' ' + text.slice(best.index + best.raw.length))
    .replace(/\s+/g, ' ')
    .trim();
  return { amount: best.value, remaining: stripConsumePrefixes(cleaned) };
}

function stripConsumePrefixes(text: string): string {
  let s = text;
  for (const p of CONSUME_PREFIXES) {
    if (s.includes(p) && !/公共|中共/.test(s)) {
      s = s.replace(p, ' ');
      break;
    }
  }
  return s.replace(/\s+/g, ' ').trim();
}

/** 4/5. 账户识别（先精准匹配用户账户名，再匹配 25 族别名） */
interface AssetMatch {
  asset: Asset;
  index: number;
  length: number;
  matchedText: string;
  confidence: number;
}

function findAssetMatches(text: string, assets: Asset[]): AssetMatch[] {
  const lower = text.toLowerCase();
  const visibleAssets = assets.filter((a) => !a.hide);
  const matches: AssetMatch[] = [];

  for (const asset of visibleAssets) {
    const nameLower = asset.assetName.toLowerCase();
    const directIdx = lower.indexOf(nameLower);
    if (directIdx !== -1) {
      matches.push({
        asset,
        index: directIdx,
        length: asset.assetName.length,
        matchedText: text.slice(directIdx, directIdx + asset.assetName.length),
        confidence: 100,
      });
      continue;
    }

    for (const fam of ASSET_ALIAS_FAMILIES) {
      const assetBelongsToFamily = fam.aliases.some(
        (al) => nameLower.includes(al.toLowerCase()) || fam.canonical.toLowerCase().includes(nameLower)
      );
      if (!assetBelongsToFamily) continue;
      for (const alias of fam.aliases) {
        const idx = lower.indexOf(alias.toLowerCase());
        if (idx !== -1) {
          matches.push({
            asset,
            index: idx,
            length: alias.length,
            matchedText: text.slice(idx, idx + alias.length),
            confidence: 85,
          });
          break;
        }
      }
    }
  }

  // 按位置升序、长度降序去重重叠匹配
  matches.sort((a, b) => a.index - b.index || b.length - a.length);
  const deduped: AssetMatch[] = [];
  for (const m of matches) {
    const overlaps = deduped.some(
      (d) => (m.index >= d.index && m.index < d.index + d.length) || d.asset.assetId === m.asset.assetId
    );
    if (!overlaps) deduped.push(m);
  }
  return deduped;
}

/** 6. 分类匹配 & 备注清洗（正则特征 → 冲突消解 → 餐饮时段 → 词典 → 自定义分类 → 兜底） */
function matchCategory(
  text: string,
  hour: number,
  parentCategories: ParentCategory[],
  childCategories: ChildCategory[]
): { isIncome: boolean; parentCategoryId: number; childCategoryId: number; matchedWord: string } {
  const lower = text.toLowerCase();

  // 1) 正则特征提取（车牌/手机号/医院/学校/水电气缴费），优先级最高
  for (const f of REGEX_FEATURES) {
    if (f.re.test(lower)) {
      return {
        isIncome: false,
        parentCategoryId: f.parentId,
        childCategoryId: f.childId,
        matchedWord: f.word,
      };
    }
  }

  // 2) 歧义词冲突消解：苹果/小米/樱桃/橘子 等
  for (const fw of AMBIGUOUS_FRUIT_WORDS) {
    if (!lower.includes(fw)) continue;
    const hasDigital = DIGITAL_CONTEXT_WORDS.some((d) => lower.includes(d.toLowerCase()));
    return {
      isIncome: false,
      parentCategoryId: hasDigital ? 8 : 7,
      childCategoryId: hasDigital ? 809 : 704,
      matchedWord: fw,
    };
  }

  // 3) 餐饮时段细分：命中通用餐饮词且未出现明确三餐词
  const diningWord = GENERIC_DINING_WORDS.find((w) => lower.includes(w));
  if (diningWord && !EXPLICIT_MEAL_WORDS.some((w) => lower.includes(w))) {
    const childId = hour >= 3 && hour <= 9 ? 708 : hour >= 10 && hour <= 14 ? 707 : 706;
    return {
      isIncome: false,
      parentCategoryId: 7,
      childCategoryId: childId,
      matchedWord: diningWord,
    };
  }

  // 4) 内置词典：先匹配非噪声词，噪声词降权到第二轮
  const matchRules = (skipNoise: boolean) => {
    for (const rule of CATEGORY_RULES) {
      for (const kw of rule.keywords) {
        if (skipNoise && NOISE_WORDS.includes(kw)) continue;
        if (lower.includes(kw.toLowerCase())) {
          return {
            isIncome: Boolean(rule.isIncome),
            parentCategoryId: rule.parentId,
            childCategoryId: rule.childId,
            matchedWord: kw,
          };
        }
      }
    }
    return null;
  };
  const strongMatch = matchRules(true);
  if (strongMatch) return strongMatch;
  const weakMatch = matchRules(false);
  if (weakMatch) return weakMatch;

  // 5) 用户自定义分类名
  for (const child of childCategories) {
    if (!child.hide && lower.includes(child.categoryName.toLowerCase())) {
      return {
        isIncome: child.parentCategoryId === INCOME_PARENT_CATEGORY_ID,
        parentCategoryId: child.parentCategoryId,
        childCategoryId: child.categoryId,
        matchedWord: child.categoryName,
      };
    }
  }
  for (const parent of parentCategories) {
    if (!parent.hide && lower.includes(parent.categoryName.toLowerCase())) {
      const firstChild = childCategories.find((c) => c.parentCategoryId === parent.categoryId && !c.hide);
      return {
        isIncome: parent.categoryId === INCOME_PARENT_CATEGORY_ID,
        parentCategoryId: parent.categoryId,
        childCategoryId: firstChild?.categoryId ?? 0,
        matchedWord: parent.categoryName,
      };
    }
  }

  // 6) 兜底：食品餐饮按时段分早/午/晚
  let fallbackChild = 706;
  if (hour >= 3 && hour <= 9) fallbackChild = 708;
  else if (hour >= 10 && hour <= 14) fallbackChild = 707;
  return {
    isIncome: false,
    parentCategoryId: DEFAULT_EXPENSE_PARENT_CATEGORY_ID,
    childCategoryId: fallbackChild,
    matchedWord: '',
  };
}

function cleanRemark(text: string, matchedCategoryName: string): string {
  const cleaned = text
    .replace(/[，。！？；：、,.!?;:()（）""''"']/g, ' ')
    .replace(/^[了的把将给在到从向和跟啊吧呢哦嗯呀地得着过\s]+/, '')
    .replace(/[了的把将给在到从向和跟啊吧呢哦嗯呀地得着过\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned === matchedCategoryName) return '';
  return cleaned;
}

/** 总控 6 步纯本地 NLP 解析流水线 */
export function parseNaturalBillInput(
  rawInput: string,
  assets: Asset[],
  parentCategories: ParentCategory[],
  childCategories: ChildCategory[]
): NlpParseResult {
  // Step 1: 规范化
  const normalized = normalizeNlpText(rawInput);

  // Step 2: 日期时间提取
  const dt = extractDateTime(normalized);

  // Step 3: 金额提取
  const amt = extractAmount(dt.remaining);

  // Step 4: 双账户转账/还款检测
  const assetMatches = findAssetMatches(amt.remaining, assets);
  const hasTransferVerb = TRANSFER_VERBS.some((v) => amt.remaining.includes(v));
  const hasRepayVerb = REPAYMENT_VERBS.some((v) => amt.remaining.includes(v));

  if (assetMatches.length >= 2 && (hasTransferVerb || hasRepayVerb)) {
    const fromMatch = assetMatches[0];
    const toMatch = assetMatches[1];
    const isRepay = hasRepayVerb || toMatch.asset.assetType === AssetType.CREDIT_CARD;
    let rem = amt.remaining;
    rem = rem.replace(fromMatch.matchedText, ' ').replace(toMatch.matchedText, ' ');
    for (const v of [...REPAYMENT_VERBS, ...TRANSFER_VERBS]) {
      rem = rem.replace(v, ' ');
    }
    return {
      recognizeType: isRepay ? 'repayment' : 'transfer',
      isIncome: false,
      parentCategoryId: DEFAULT_EXPENSE_PARENT_CATEGORY_ID,
      childCategoryId: 707,
      amount: amt.amount,
      assetId: fromMatch.asset.assetId,
      fromAssetId: fromMatch.asset.assetId,
      toAssetId: toMatch.asset.assetId,
      time: dt.time,
      remark: cleanRemark(rem, ''),
      confidence: isRepay ? 90 : 95,
    };
  }

  // Step 5: 单账户识别与剥离
  let singleAssetId: number | null = null;
  let afterAsset = amt.remaining;
  if (assetMatches.length >= 1) {
    singleAssetId = assetMatches[0].asset.assetId;
    afterAsset = (
      amt.remaining.slice(0, assetMatches[0].index) +
      ' ' +
      amt.remaining.slice(assetMatches[0].index + assetMatches[0].length)
    )
      .replace(/\s+/g, ' ')
      .trim();
  }

  // 若单账户文本中有明确“还信用卡/还花呗”且命中信用卡账户，也可转还款
  if (hasRepayVerb && assetMatches.length === 1 && assetMatches[0].asset.assetType === AssetType.CREDIT_CARD) {
    return {
      recognizeType: 'repayment',
      isIncome: false,
      parentCategoryId: DEFAULT_EXPENSE_PARENT_CATEGORY_ID,
      childCategoryId: 707,
      amount: amt.amount,
      assetId: null,
      fromAssetId: null,
      toAssetId: assetMatches[0].asset.assetId,
      time: dt.time,
      remark: cleanRemark(afterAsset, ''),
      confidence: 80,
    };
  }

  // Step 6: 分类匹配与备注清洗（剥离账户后若为空，回退到剥离前）
  const hour = dayjs(dt.time).hour();
  let cat = matchCategory(afterAsset || amt.remaining, hour, parentCategories, childCategories);
  if (!cat.matchedWord && afterAsset !== amt.remaining) {
    cat = matchCategory(amt.remaining, hour, parentCategories, childCategories);
  }
  const childObj = childCategories.find((c) => c.categoryId === cat.childCategoryId);
  const remark = cleanRemark(afterAsset, childObj?.categoryName || cat.matchedWord);

  return {
    recognizeType: 'bill',
    isIncome: cat.isIncome,
    parentCategoryId: cat.parentCategoryId,
    childCategoryId: cat.childCategoryId,
    amount: amt.amount,
    assetId: singleAssetId,
    fromAssetId: null,
    toAssetId: null,
    time: dt.time,
    remark,
    confidence: amt.amount ? 85 : 60,
  };
}
