/**
 * lunar-javascript 类型声明（该库无官方 @types）
 * 仅声明本项目用到的 API，保证领域层确定性计算可类型检查。
 */

declare module "lunar-javascript" {
  export class Solar {
    static fromYmdHms(y: number, m: number, d: number, h: number, min: number, s: number): Solar;
    static fromYmd(y: number, m: number, d: number): Solar;
    getYear(): number;
    getMonth(): number;
    getDay(): number;
    getHour(): number;
    getMinute(): number;
    getSecond(): number;
    getWeek(): number;
    getLunar(): Lunar;
    toYmd(): string;
    toYmdHms(): string;
    next(days: number): Solar;
    subtract(solar: Solar): number;
  }

  export class Lunar {
    getSolar(): Solar;
    getEightChar(): EightChar;
    getYearInGanZhi(): string; // 年干支（春节换年）
    getYearInGanZhiExact(): string; // 年干支（立春换年）
    getYearGan(): string;
    getYearZhi(): string;
    getMonthInGanZhi(): string;
    getMonthInGanZhiExact(): string;
    getMonthGan(): string;
    getMonthZhi(): string;
    getDayInGanZhi(): string;
    getDayInGanZhiExact(): string;
    getDayInGanZhiExact2(): string; // 子正换日（sect=2）
    getDayGan(): string;
    getDayZhi(): string;
    getTimeInGanZhi(): string;
    getTimeGan(): string;
    getTimeZhi(): string;
    getMonthInChinese(): string;
    getDayInChinese(): string;
    getYearInChinese(): string;
    getYearShengXiao(): string;
    getYearShengXiaoExact(): string;
    getYearShengXiaoByLiChun(): string;
    getYearNaYin(): string;
    getMonthNaYin(): string;
    getDayNaYin(): string;
    getTimeNaYin(): string;
    getDayYi(sect?: number): string[];
    getDayJi(sect?: number): string[];
    getDayChong(): string;
    getDayChongGan(): string;
    getDayChongGanTie(): string;
    getDayChongShengXiao(): string;
    getDayChongDesc(): string;
    getDaySha(): string;
    getChong(): string;
    getSha(): string;
    getZhiXing(): string;
    getXiu(): string;
    getXiuLuck(): string;
    getXiuSong(): string;
    getZheng(): string;
    getAnimal(): string;
    getGong(): string;
    getFestivals(): string[];
    getJieQi(): string | null;
    getCurrentJieQi(): { getName(): string; getSolar(): Solar };
    getJieQiTable(): Record<string, { getSolar(): Solar; getName(): string }>;
    getPrevJieQi(wholeDay?: boolean): { getName(): string; getSolar(): Solar };
    getNextJieQi(wholeDay?: boolean): { getName(): string; getSolar(): Solar };
    getDayInChinese(): string;
    getMonthInChinese(): string;
    getXun(): string;
    getXunKong(): string;
    getYearInGanZhiExact(): string;
    getMonthInGanZhiExact(): string;
    getDayInGanZhiExact2(): string;
  }

  export class EightChar {
    static fromLunar(lunar: Lunar): EightChar;
    setSect(sect: number): void;
    getYear(): string; // 年干支组合
    getYearGan(): string;
    getYearZhi(): string;
    getYearHideGan(): string[];
    getYearWuXing(): string;
    getYearNaYin(): string;
    getYearShiShenGan(): string;
    getYearShiShenZhi(): string;
    getMonth(): string;
    getMonthGan(): string;
    getMonthZhi(): string;
    getMonthHideGan(): string[];
    getMonthWuXing(): string;
    getMonthNaYin(): string;
    getMonthShiShenGan(): string;
    getMonthShiShenZhi(): string;
    getDay(): string;
    getDayGan(): string;
    getDayZhi(): string;
    getDayHideGan(): string[];
    getDayWuXing(): string;
    getDayNaYin(): string;
    getDayShiShenGan(): string;
    getDayShiShenZhi(): string;
    getTime(): string;
    getTimeGan(): string;
    getTimeZhi(): string;
    getTimeHideGan(): string[];
    getTimeWuXing(): string;
    getTimeNaYin(): string;
    getTimeShiShenGan(): string;
    getTimeShiShenZhi(): string;
    getYun(gender: 0 | 1, sect?: number): Yun;
  }

  export class Yun {
    getStartYear(): number;
    getStartMonth(): number;
    getStartDay(): number;
    getEndYear(): number;
    getEndMonth(): number;
    getEndDay(): number;
    isForward(): boolean;
    getDaYun(n?: number): DaYun[];
    getStartSolar(): Solar;
    getEndSolar(): Solar;
  }

  export class DaYun {
    getIndex(): number;
    getStartYear(): number;
    getEndYear(): number;
    getStartAge(): number;
    getEndAge(): number;
    getGanZhi(): string;
    getXun(): string;
    getXunKong(): string;
    getLiuNian(n?: number): LiuNian[];
    getLunar(): Lunar;
  }

  export class LiuNian {
    getIndex(): number;
    getAge(): number;
    getYear(): number;
    getGanZhi(): string;
    getXun(): string;
    getXunKong(): string;
  }
}
