"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getDbClient } from "@/lib/db";
import type { BirthTimeMode, Gender } from "@/lib/db";
import { LOCAL_USER_ID, getBeijingToday } from "@/lib/client";
import { resetDailyFortune } from "@/services/fortune-service";
import { SHICHEN_RANGES } from "@/domain/calendar/ganzhi";
import {
  REGIONS,
  findRegion,
  findCity,
  findDistrict,
  findRegionDistrict,
  isDirectRegion,
  districtPath,
  locateByPath,
  normalizeToDistrict,
} from "@/domain/bazi/districts";
import { computeSolarTime, getTimezoneMeridian } from "@/domain/bazi/solar-time";

const DEFAULT_TIMEZONE = "Asia/Shanghai";
const YEAR_START = 1900;

/** 拆分出生日期 YYYY-MM-DD，便于年/月/日独立选择 */
function parseDateParts(value: string) {
  if (!value) return { year: "", month: "", day: "" };
  const [year, month, day] = value.split("-");
  return { year: year ?? "", month: month ?? "", day: day ?? "" };
}

/** 由年/月/日合并为 YYYY-MM-DD，任一项缺失返回空串 */
function composeDate(year: string, month: string, day: string): string {
  if (!year || !month || !day) return "";
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** 某年某月的天数（自动处理闰年） */
function daysInMonthOf(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * 个人档案页（《需求规格说明书》§2.4.1）
 * 出生信息表单、档案版本（FR-101~FR-105）。
 * 必填项：出生日期 + 出生时间 + 性别 + 出生地（用户最新口径）。
 * - 出生日期按年/月/日独立下拉选择；
 * - 出生时间支持两种输入：精确时分（默认）/ 模糊时辰区间（隐藏式，点击「不清楚」展开）；
 * - 出生地采用「省 → 市 → 区县」三级联动，按所选区县经纬度 + 时区中央经线 + 均时差生成真太阳时（用户最新口径）；
 * - 性别必填，缺失不计算顺逆大运（FR-103）；
 * - 缺时辰不补造时柱、缺日期不进行八字计算（FR-104）。
 */
export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [birthYear, setBirthYear] = useState("");
  const [birthMonth, setBirthMonth] = useState("");
  const [birthDay, setBirthDay] = useState("");
  const [birthTime, setBirthTime] = useState(""); // 精确模式：HH:mm:ss
  const [birthTimeMode, setBirthTimeMode] = useState<BirthTimeMode>("PRECISE");
  const [birthHourBranch, setBirthHourBranch] = useState(""); // 模糊模式：时辰地支
  const [birthRegion, setBirthRegion] = useState(""); // 省级
  const [birthCity, setBirthCity] = useState(""); // 市级
  const [birthDistrict, setBirthDistrict] = useState(""); // 区县级
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [gender, setGender] = useState<Gender | "">("");
  const [years, setYears] = useState<number[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const client = await getDbClient();
        const row = await client.repositories.user.getProfile(LOCAL_USER_ID);
        if (active && row) {
          const { year, month, day } = parseDateParts(row.birth_date ?? "");
          setBirthYear(year);
          setBirthMonth(month);
          setBirthDay(day);
          setBirthTime(row.birth_time ?? "");
          setBirthTimeMode(row.birth_time_mode ?? "PRECISE");
          setBirthHourBranch(row.birth_hour_branch ?? "");
          setTimezone(row.timezone ?? DEFAULT_TIMEZONE);
          setGender(row.gender ?? "");
          // 兼容旧版档案：将省级/城市/区县名统一归一为「省/市/区县」路径后回填三级联动
          const birthLoc = locateByPath(normalizeToDistrict(row.birth_place ?? ""));
          if (birthLoc) {
            setBirthRegion(birthLoc.region.name);
            setBirthCity(birthLoc.city?.name ?? "");
            setBirthDistrict(birthLoc.district.name);
          }
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "读取档案失败");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // 年份下拉仅在客户端挂载后计算（当前北京年份起，倒序至 1900），
  // 避免服务端渲染与客户端水合时因时间差异导致选项不一致。
  useEffect(() => {
    const currentYear = Number(getBeijingToday().slice(0, 4));
    setYears(
      Array.from(
        { length: currentYear - YEAR_START + 1 },
        (_, i) => currentYear - i,
      ),
    );
  }, []);

  // 出生日期由年/月/日三部分合并而来（任一项未选则为空串）
  const birthDate = composeDate(birthYear, birthMonth, birthDay);
  const selectedRegion = findRegion(birthRegion);
  const selectedCity = findCity(selectedRegion, birthCity);
  const selectedDistrict = isDirectRegion(selectedRegion)
    ? findRegionDistrict(selectedRegion, birthDistrict)
    : findDistrict(selectedCity, birthDistrict);
  // 省 + 区县齐全时生成完整路径（港澳无市段），作为档案 birth_place 存储值
  const birthPlace =
    selectedRegion && selectedDistrict
      ? districtPath(selectedRegion, isDirectRegion(selectedRegion) ? undefined : selectedCity, selectedDistrict)
      : "";

  // 日期下拉选项数（按已选年/月动态计算，自动处理闰年）
  const dayOptions = birthMonth
    ? daysInMonthOf(Number(birthYear) || YEAR_START, Number(birthMonth))
    : 31;

  // 精确模式 + 已选区县 + 日期/时间齐全时，实时预览真太阳时
  const previewSolarTime =
    birthTimeMode === "PRECISE" && birthDate && birthTime && selectedDistrict
      ? computeSolarTime({
          birthDate,
          birthTime,
          longitude: selectedDistrict.longitude,
          timezoneMeridian: getTimezoneMeridian(timezone),
        })
      : null;

  const handleYearChange = (value: string) => {
    setBirthYear(value);
    // 年份变更可能影响 2 月天数，若已选日期超出当月天数则收敛到月末
    const monthNum = Number(birthMonth);
    if (!monthNum) return;
    const days = daysInMonthOf(Number(value) || YEAR_START, monthNum);
    if (birthDay && Number(birthDay) > days) setBirthDay(String(days).padStart(2, "0"));
  };

  const handleMonthChange = (value: string) => {
    setBirthMonth(value);
    if (!value) return;
    const yearNum = Number(birthYear) || YEAR_START;
    const days = daysInMonthOf(yearNum, Number(value));
    if (birthDay && Number(birthDay) > days) setBirthDay(String(days).padStart(2, "0"));
  };

  const handleDayChange = (value: string) => {
    setBirthDay(value);
  };

  const handleTimeChange = (value: string) => {
    if (!value) {
      setBirthTime("");
      return;
    }
    // 统一存为 HH:mm:ss
    setBirthTime(value.length === 5 ? `${value}:00` : value);
  };

  const save = async () => {
    setMessage(null);
    setError(null);

    const isFuzzy = birthTimeMode === "FUZZY";

    // 必填项校验：出生日期 + 出生地 + 性别（用户最新口径）；出生时间在下方单独校验
    if (!birthDate || !birthPlace || gender === "") {
      setError("请填写出生日期、出生地与性别（必填项）后再保存");
      return;
    }
    if (isFuzzy) {
      if (!birthHourBranch) {
        setError("请选择出生时辰区间");
        return;
      }
    } else if (!birthTime) {
      setError("请填写出生时间，或点击「不清楚出生时间」选择时辰区间");
      return;
    }

    const solarTime =
      !isFuzzy && birthTime && selectedDistrict
        ? computeSolarTime({
            birthDate,
            birthTime,
            longitude: selectedDistrict.longitude,
            timezoneMeridian: getTimezoneMeridian(timezone),
          }).solarTime
        : null;

    setSaving(true);
    try {
      const client = await getDbClient();
      const existing = await client.repositories.user.getProfile(LOCAL_USER_ID);
      const profile = {
        birth_date: birthDate || null,
        birth_time: isFuzzy ? null : birthTime || null,
        birth_time_mode: birthTimeMode,
        birth_hour_branch: isFuzzy ? birthHourBranch || null : null,
        birth_place: birthPlace || null,
        birth_longitude: selectedDistrict ? selectedDistrict.longitude : null,
        birth_latitude: selectedDistrict ? selectedDistrict.latitude : null,
        solar_time: solarTime,
        timezone: timezone || null,
        gender,
      };
      // 实际发生字段变更才视为「档案修改」，避免无改动保存误重置当天报告
      const changed =
        !existing ||
        existing.birth_date !== profile.birth_date ||
        existing.birth_time !== profile.birth_time ||
        existing.birth_time_mode !== profile.birth_time_mode ||
        existing.birth_hour_branch !== profile.birth_hour_branch ||
        existing.birth_place !== profile.birth_place ||
        existing.birth_longitude !== profile.birth_longitude ||
        existing.birth_latitude !== profile.birth_latitude ||
        existing.solar_time !== profile.solar_time ||
        existing.timezone !== profile.timezone ||
        existing.gender !== profile.gender;

      await client.transaction(async () => {
        const id = await client.repositories.user.upsertProfile(
          profile,
          existing ? existing.id : undefined,
        );
        if (existing) {
          await client.repositories.user.addProfileVersion(id, {
            ...profile,
            change_reason: "用户更新出生信息",
          });
        }
      });

      // 档案修改后重置当天已生成的每日运势报告，允许以新档案重新起卦
      let resetMsg = "";
      if (changed && existing) {
        const reset = await resetDailyFortune(LOCAL_USER_ID, getBeijingToday());
        resetMsg = reset ? "；已重置今日运势报告，可重新起卦" : "";
      }
      setMessage(`已保存${resetMsg}`);
      // 保存成功后自动跳转至今日运势首页（档案不完整时首页会再引导回档案页）
      router.push("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  // 三级联动：上级变更时清空下级已选项，避免残留无效组合
  const handleRegionChange = (value: string) => {
    setBirthRegion(value);
    setBirthCity("");
    setBirthDistrict("");
  };

  const handleCityChange = (value: string) => {
    setBirthCity(value);
    setBirthDistrict("");
  };

  const handleDistrictChange = (value: string) => {
    setBirthDistrict(value);
  };

  const reset = () => {
    setBirthYear("");
    setBirthMonth("");
    setBirthDay("");
    setBirthTime("");
    setBirthTimeMode("PRECISE");
    setBirthHourBranch("");
    setBirthRegion("");
    setBirthCity("");
    setBirthDistrict("");
    setTimezone(DEFAULT_TIMEZONE);
    setGender("");
    setMessage(null);
    setError(null);
  };

  const missingRequired = !birthDate || !birthPlace || gender === "";

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
      <header className="border-b border-rule pb-12 text-center">
        <p className="text-left text-xs font-bold uppercase tracking-[0.25em] text-ink-muted">
          Profile · 个人档案
        </p>
        <h1 className="mt-4 font-display text-4xl font-black leading-[0.95] tracking-tight text-ink sm:text-[65px]">
          个人档案
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-ink-muted">
          出生信息修改后记录出生档案版本，历史报告不受影响
        </p>
      </header>

      {loading ? (
        <p className="mt-12 text-sm text-ink-muted">正在读取档案…</p>
      ) : (
        <section className="mt-12">
          <div className="space-y-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">
                出生日期 <span className="text-accent">*</span>
              </span>
              <div className="mt-2 grid grid-cols-3 gap-3">
                <select
                  aria-label="出生年份"
                  value={birthYear}
                  onChange={(e) => handleYearChange(e.target.value)}
                  className="field"
                >
                  <option value="">年份</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}年
                    </option>
                  ))}
                </select>
                <select
                  aria-label="出生月份"
                  value={birthMonth}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="field"
                >
                  <option value="">月份</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={String(m).padStart(2, "0")}>
                      {m}月
                    </option>
                  ))}
                </select>
                <select
                  aria-label="出生日期"
                  value={birthDay}
                  onChange={(e) => handleDayChange(e.target.value)}
                  className="field"
                >
                  <option value="">日期</option>
                  {Array.from({ length: dayOptions }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={String(d).padStart(2, "0")}>
                      {d}日
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">
                出生地（省 / 市 / 区县） <span className="text-accent">*</span>
              </span>
              <div className={`mt-2 grid gap-3 ${isDirectRegion(selectedRegion) ? "grid-cols-2" : "grid-cols-3"}`}>
                <select
                  aria-label="出生省份"
                  value={birthRegion}
                  onChange={(e) => handleRegionChange(e.target.value)}
                  className="field"
                >
                  <option value="">省份</option>
                  {REGIONS.map((r) => (
                    <option key={r.name} value={r.name}>
                      {r.name}
                    </option>
                  ))}
                </select>
                {!isDirectRegion(selectedRegion) && (
                  <select
                    aria-label="出生城市"
                    value={birthCity}
                    onChange={(e) => handleCityChange(e.target.value)}
                    disabled={!selectedRegion}
                    className="field"
                  >
                    <option value="">城市</option>
                    {selectedRegion?.cities.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  aria-label="出生区县"
                  value={birthDistrict}
                  onChange={(e) => handleDistrictChange(e.target.value)}
                  disabled={!selectedRegion}
                  className="field"
                >
                  <option value="">区县</option>
                  {isDirectRegion(selectedRegion)
                    ? selectedRegion?.districts?.map((d) => (
                        <option key={d.name} value={d.name}>
                          {d.name}
                        </option>
                      ))
                    : selectedCity?.districts.map((d) => (
                        <option key={d.name} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                </select>
              </div>
              {selectedDistrict && previewSolarTime && (
                <span className="mt-2 block text-xs text-ink-muted">
                  出生地经度 {selectedDistrict.longitude}°，真太阳时 {previewSolarTime.solarTime}
                  （校正 {previewSolarTime.offsetMinutes} 分钟）
                </span>
              )}
            </label>

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">
                性别 <span className="text-accent">*</span>
              </span>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender | "")}
                className="field mt-2"
              >
                <option value="">请选择性别</option>
                <option value="MALE">男</option>
                <option value="FEMALE">女</option>
                <option value="UNKNOWN">其他</option>
              </select>
              <span className="mt-2 block text-xs text-ink-muted">用于计算大运顺逆</span>
            </label>

            <div>
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">
                出生时间 <span className="text-accent">*</span>
              </span>

              {birthTimeMode === "PRECISE" ? (
                <div className="mt-2 space-y-3">
                  <input
                    type="time"
                    value={birthTime.length > 5 ? birthTime.slice(0, 5) : birthTime}
                    onChange={(e) => handleTimeChange(e.target.value)}
                    className="field"
                  />
                  <button
                    type="button"
                    onClick={() => setBirthTimeMode("FUZZY")}
                    className="text-xs text-ink underline underline-offset-2 transition-opacity hover:opacity-70"
                  >
                    不清楚出生时间？点击选择时辰区间
                  </button>
                </div>
              ) : (
                <div className="mt-2 space-y-3">
                  <select
                    value={birthHourBranch}
                    onChange={(e) => setBirthHourBranch(e.target.value)}
                    className="field"
                  >
                    <option value="">请选择出生时辰区间</option>
                    {SHICHEN_RANGES.map((s) => (
                      <option key={s.branch} value={s.branch}>
                        {s.label}（{s.range}）
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setBirthTimeMode("PRECISE")}
                    className="text-xs text-ink underline underline-offset-2 transition-opacity hover:opacity-70"
                  >
                    我知道精确时间，返回填写
                  </button>
                </div>
              )}
              <span className="mt-2 block text-xs text-ink-muted">
                {birthTimeMode === "PRECISE"
                  ? "填写出生地后自动按真太阳时排盘"
                  : "按所选时辰区间排时柱，不补造精确分钟"}
              </span>
            </div>

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">时区（默认北京）</span>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="field mt-2"
              >
                <option value="Asia/Shanghai">北京（Asia/Shanghai）</option>
                <option value="Asia/Hong_Kong">香港（Asia/Hong_Kong）</option>
                <option value="Asia/Taipei">台北（Asia/Taipei）</option>
                <option value="Asia/Tokyo">东京（Asia/Tokyo）</option>
                <option value="">其他</option>
              </select>
            </label>

            {missingRequired && (
              <p className="border border-rule bg-canvas-soft px-3 py-2.5 text-xs leading-relaxed text-ink">
                必填项：出生日期、出生地、性别、出生时间（精确时分或时辰区间）。
                填写完整并保存后，方可生成运势报告。
              </p>
            )}

            {message && <p className="text-sm text-ink">{message}</p>}
            {error && <p className="text-sm text-accent">{error}</p>}

            <div className="flex flex-wrap gap-3 border-t border-rule pt-8">
              <button type="button" onClick={save} disabled={saving} className="btn btn-primary">
                {saving ? "保存中…" : "保存档案"}
              </button>
              <button type="button" onClick={reset} disabled={saving} className="btn btn-outline">
                重新填写
              </button>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}