/**
 * 八字引擎（领域层，L12）
 * calcBazi：八字排盘（FR-502）—— 四柱/十神/五行/藏干/冲合刑害/大运流年
 * 出生信息不完整时标注无法计算项，不补造缺失信息（FR-104、FR-506）。
 *
 * 实现基于 lunar-javascript 的 EightChar（本地确定性，无网络）。
 * 口径：
 * - 出生时间使用「真太阳时」：由出生地经度 + 时区中央经线 + 均时差校正（用户最新口径）
 * - 出生时间支持两种输入：精确时分（PRECISE，真太阳时校正）、模糊时辰区间（FUZZY，时柱由五鼠遁推算）
 * - 换日口径：北京时间 Asia/Shanghai，子正（00:00）换日（数据库设计文档 §1.6）
 * - 性别必填；缺失时不计算顺逆大运（FR-103）
 * - 缺少出生时辰时不补造时柱；缺少出生日期时不进行八字计算（FR-104）
 */

import { Solar } from "lunar-javascript";
import { VERSIONS, VERSION_TYPE } from "@/lib/version";
import type { BirthProfile, BaziResult, Pillar } from "./types";

// re-export 类型（供规则引擎等使用，如 `import type { BaziResult } from "../bazi"`）
export type { BirthProfile, BaziResult, Pillar } from "./types";
import {
  HIDDEN_STEMS,
  getTenGod,
  getHourStem,
  BRANCH_CHONG,
  BRANCH_HE,
  BRANCH_XING,
  STEM_ELEMENT,
  BRANCH_ELEMENT,
  type Stem,
  type Branch,
} from "../calendar/ganzhi";
import { computeSolarTime, getTimezoneMeridian } from "./solar-time";

/** 八字算法版本（对齐 system_versions BAZI_ALGO） */
export const BAZI_ALGO_VERSION = VERSIONS[VERSION_TYPE.BAZI_ALGO];

/**
 * 八字排盘（L12）
 * @param profile 出生档案
 * @returns 八字结果；出生信息不完整时 missingItems 标注无法计算项
 */
export function calcBazi(profile: BirthProfile): BaziResult {
  const missingItems: string[] = [];

  // 缺少出生日期时不进行个人八字计算（FR-104）
  if (!profile.birthDate) {
    missingItems.push("出生日期缺失，无法排盘");
    return {
      pillars: {},
      dayMaster: "",
      missingItems,
    };
  }

  const mode = profile.birthTimeMode ?? "PRECISE";

  // 确定排盘使用的有效日期/时间（真太阳时校正），并标记是否有精确时辰
  let effectiveDate = profile.birthDate;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let hasPreciseTime = false;

  if (mode === "FUZZY" && profile.birthHourBranch) {
    // 模糊时辰：仅确定时柱地支，不补造精确分钟；排盘用出生日期（默认子时 0 点）
    hour = 0;
    minute = 0;
    second = 0;
  } else if (profile.birthTime) {
    hasPreciseTime = true;
    let clockDate = profile.birthDate;
    let clockTime = profile.birthTime;
    // 有出生地经度时，将当地钟表时间校正为真太阳时（用户最新口径）
    if (typeof profile.birthLongitude === "number") {
      const solarRes = computeSolarTime({
        birthDate: profile.birthDate,
        birthTime: profile.birthTime,
        longitude: profile.birthLongitude,
        timezoneMeridian: getTimezoneMeridian(profile.timezone),
      });
      clockDate = solarRes.solarDate;
      clockTime = `${solarRes.solarTime}:00`;
    }
    const timeParts = clockTime.split(":").map(Number);
    effectiveDate = clockDate;
    hour = timeParts[0] ?? 0;
    minute = timeParts[1] ?? 0;
    second = timeParts[2] ?? 0;
  }

  const [y, m, d] = effectiveDate.split("-").map(Number);

  // 非法日期/时间防护：lunar-javascript 会抛错，捕获后标注无法排盘（FR-506）
  let solar: Solar;
  try {
    solar = Solar.fromYmdHms(y, m, d, hour, minute, second);
  } catch {
    missingItems.push("出生日期/时间无效，无法排盘");
    return {
      pillars: {},
      dayMaster: "",
      missingItems,
    };
  }
  const lunar = solar.getLunar();
  const eightChar = lunar.getEightChar();
  // 八字排盘 sect=2（晚子时日柱算明天，符合子正换日口径）
  eightChar.setSect(2);

  // 四柱（EightChar 提供 getYear/getMonth/getDay/getTime 为干支组合，
  // 取单字需用 getXxxGan / getXxxZhi）
  const yearPillar = {
    stem: eightChar.getYearGan(),
    branch: eightChar.getYearZhi(),
    hiddenStems: eightChar.getYearHideGan(),
  };
  const monthPillar = {
    stem: eightChar.getMonthGan(),
    branch: eightChar.getMonthZhi(),
    hiddenStems: eightChar.getMonthHideGan(),
  };
  const dayPillar = {
    stem: eightChar.getDayGan(),
    branch: eightChar.getDayZhi(),
    hiddenStems: eightChar.getDayHideGan(),
  };

  // 时柱：模糊时辰由五鼠遁推算时干；精确时辰取排盘时柱；缺失时不补造（FR-104）
  let hourPillar: Pillar | undefined;
  if (mode === "FUZZY" && profile.birthHourBranch) {
    const hourBranch = profile.birthHourBranch as Branch;
    hourPillar = {
      stem: getHourStem(dayPillar.stem as Stem, hourBranch),
      branch: hourBranch,
      hiddenStems: HIDDEN_STEMS[hourBranch],
    };
  } else if (hasPreciseTime) {
    hourPillar = {
      stem: eightChar.getTimeGan(),
      branch: eightChar.getTimeZhi(),
      hiddenStems: eightChar.getTimeHideGan(),
    };
  } else {
    missingItems.push("出生时辰缺失，时柱不排（不补造）");
  }

  const dayMaster = dayPillar.stem;

  // 十神：以日干为基准（年/月/时干 + 四支藏干）
  const tenGods: string[] = [];
  const stems = [yearPillar.stem, monthPillar.stem, dayMaster];
  if (hourPillar) stems.push(hourPillar.stem);
  for (const s of stems) {
    tenGods.push(getTenGod(dayMaster as Stem, s as Stem));
  }
  // 地支藏干十神
  const hiddenTenGods: string[] = [];
  const allBranches = [yearPillar.branch, monthPillar.branch, dayPillar.branch];
  if (hourPillar) allBranches.push(hourPillar.branch);
  for (const b of allBranches) {
    for (const hs of HIDDEN_STEMS[b as Branch] ?? []) {
      hiddenTenGods.push(getTenGod(dayMaster as Stem, hs));
    }
  }

  // 五行分布（统计天干+地支本气）
  const fiveElements: Record<string, number> = {};
  const countElement = (el: string) => {
    fiveElements[el] = (fiveElements[el] ?? 0) + 1;
  };
  for (const s of stems) countElement(STEM_ELEMENT[s as Stem]);
  for (const b of allBranches) countElement(BRANCH_ELEMENT[b as Branch]);

  // 冲合刑害（地支间关系）
  const relations: string[] = [];
  const branchList = allBranches as Branch[];
  for (let i = 0; i < branchList.length; i++) {
    for (let j = i + 1; j < branchList.length; j++) {
      const bi = branchList[i];
      const bj = branchList[j];
      if (BRANCH_CHONG[bi] === bj) relations.push(`${bi}${bj}相冲`);
      if (BRANCH_HE[bi] === bj) relations.push(`${bi}${bj}六合`);
      if (BRANCH_XING[bi] === bj) relations.push(`${bi}${bj}相刑`);
    }
  }

  // 大运流年：性别缺失时不计算顺逆（FR-103）；出生时辰缺失/模糊区间无法精确起运
  let fortuneCycle: string | undefined;
  if (!profile.gender || profile.gender === "UNKNOWN") {
    missingItems.push("性别缺失，不计算大运顺逆");
  } else if (!hasPreciseTime) {
    missingItems.push(
      mode === "FUZZY" ? "时辰区间缺少精确分钟，无法计算起运与大运" : "出生时辰缺失，无法计算起运与大运",
    );
  } else {
    try {
      // gender: 1=男 0=女；sect=2（子正口径）
      const yun = eightChar.getYun(profile.gender === "MALE" ? 1 : 0, 2);
      const daYunCount = yun.getDaYun().length;
      fortuneCycle =
        yun.getStartYear() + "年起运（" + (yun.isForward() ? "顺行" : "逆行") + "），共" + daYunCount + "步大运，每步十年";
    } catch {
      missingItems.push("大运计算失败（输入不完整）");
    }
  }

  return {
    pillars: {
      year: yearPillar,
      month: monthPillar,
      day: dayPillar,
      hour: hourPillar,
    },
    tenGods,
    hiddenTenGods,
    fiveElements,
    relations,
    dayMaster,
    missingItems,
    fortuneCycle,
  };
}