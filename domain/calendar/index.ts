/**
 * 历法/黄历引擎（领域层，L11）
 * calcHuangLi：黄历计算（FR-501）—— 公历/农历/干支/节气/值神/建除十二神/宜忌/冲煞
 * 纯函数化、版本化、可复现，无网络依赖（FR-604）。
 *
 * 实现基于 lunar-javascript（本地确定性历法库，无网络）。
 * 换日口径：北京时间 Asia/Shanghai，子正（00:00）换日（数据库设计文档 §1.6）。
 * 出生时间口径：输入当地法定（钟表）时间，按真太阳时校正（FR-102）。
 */

import { Solar } from "lunar-javascript";
import { VERSIONS, VERSION_TYPE } from "@/lib/version";

/** 黄历计算结果（对齐《需求规格说明书》FR-501 依据展示字段） */
export interface HuangLiResult {
  solarDate: string; // 公历日期 YYYY-MM-DD
  lunarDate: string; // 农历日期
  ganzhi: {
    year: string; // 年干支
    month: string; // 月干支
    day: string; // 日干支
  };
  solarTerms?: string; // 节气（当天为节气时）
  zhiShen?: string; // 值神
  jianChu?: string; // 建除十二神
  yi: string[]; // 宜
  ji: string[]; // 忌
  chongSha?: string; // 冲煞
  ruleSource?: string; // 规则来源（如《钦定协纪辨方书》）
}

/** 黄历引擎算法版本（对齐 system_versions CALENDAR_ALGO） */
export const HUANGLI_ALGO_VERSION = VERSIONS[VERSION_TYPE.CALENDAR_ALGO];

/**
 * 建除十二神（按农历日支在月支中的顺位确定，见《钦定协纪辨方书》）
 * 月支起建：寅月从寅起建，卯月从卯起建……建、除、满、平、定、执、破、危、成、收、开、闭。
 */
const JIANCHU_ORDER = ["建", "除", "满", "平", "定", "执", "破", "危", "成", "收", "开", "闭"] as const;

/**
 * 黄历计算（L11）
 * @param date 公历日期 YYYY-MM-DD
 * @param versions 历法算法版本（用于快照与追溯）
 */
export function calcHuangLi(
  date: string,
  versions: string
): HuangLiResult {
  // 版本参数仅用于追溯与快照（FR-706），计算本身不依赖版本
  void versions;

  // 非法日期防护：lunar-javascript 会抛错，捕获后抛出领域层友好错误
  let solar: Solar;
  try {
    solar = Solar.fromYmdHms(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)),
      Number(date.slice(8, 10)),
      0,
      0,
      0
    );
  } catch {
    throw new Error(`calcHuangLi: 无效的公历日期 ${date}`);
  }
  const lunar = solar.getLunar();

  // 农历日期：闰月处理（getMonthInChinese 会带「闰」字）
  const lunarDate =
    lunar.getMonthInChinese() + "月" + lunar.getDayInChinese() + "日";

  // 干支：年/月/日
  // 口径：黄历年干支以农历正月初一为界（getYearInGanZhi，春节换年）；
  // 月干支以节气为界（getMonthInGanZhiExact）；日干支采用 sect=2（晚子时日柱算明天，符合子正换日）。
  const ganzhi = {
    year: lunar.getYearInGanZhi(),
    month: lunar.getMonthInGanZhiExact(),
    day: lunar.getDayInGanZhiExact2(),
  };

  // 节气：当天为节气时返回节气名
  const currentJieQi = lunar.getCurrentJieQi();
  const solarTerms =
    currentJieQi && currentJieQi.getSolar() && currentJieQi.getSolar().toYmd() === date
      ? currentJieQi.getName()
      : undefined;

  // 值神（黄道黑道十二神）
  const zhiShen = lunar.getZhiXing() || undefined;

  // 建除十二神：按日支相对月支顺位
  const monthBranch = lunar.getMonthZhi();
  const dayBranch = lunar.getDayZhi();
  const branches = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
  const monthIdx = branches.indexOf(monthBranch);
  const dayIdx = branches.indexOf(dayBranch);
  // 月支起建：当月月支对应「建」，从该位置开始循环
  const jianChu = JIANCHU_ORDER[((dayIdx - monthIdx) % 12 + 12) % 12];

  // 宜忌（依《钦定协纪辨方书》规则，lunar-javascript 提供）
  const yi = lunar.getDayYi(2);
  const ji = lunar.getDayJi(2);

  // 冲煞：冲（地支六冲）+ 煞方
  const chong = lunar.getDayChongDesc();
  const sha = lunar.getDaySha();
  const chongSha = chong ? `${chong} 煞${sha}` : undefined;

  return {
    solarDate: date,
    lunarDate,
    ganzhi,
    solarTerms,
    zhiShen,
    jianChu,
    yi,
    ji,
    chongSha,
    ruleSource: "钦定协纪辨方书",
  };
}