/**
 * seed/generate-districts.ts — 全量区县级行政区划数据生成脚本
 *
 * 数据源（均来自公开权威数据，本地离线生成，无运行时网络依赖）：
 *  1. ok_data_level3.csv（国家统计局行政区划代码，省-市-区县三级名称与层级关系）
 *     - 字段：id,pid,deep,name,pinyin_prefix,pinyin,ext_id,ext_name
 *  2. ok_geo.csv（高德地图 GCJ-02 坐标系，各区县中心点经纬度）
 *     - 字段：id,pid,deep,name,ext_path,geo,polygon；geo 为「lng lat」格式
 *
 * 生成规则：
 *  - 省 name 取短名（如「北京」「河北」「内蒙古」），市/区县 name 取 ext_name 全称（如「石家庄市」「正定县」）；
 *  - 直辖市（北京/上海/天津/重庆）合并为单一「XX市」，其下挂载全部区县；
 *  - 港澳（香港/澳门）无地级市，区县直接挂载于省级（香港 18 区 / 澳门 7 堂区 + 路氹城，数据源未含，脚本内置）；
 *  - 台湾保留数据源的三级结构（区县坐标为数据源 EMPTY，回退至省级中心点）；
 *  - 跳过「国外」（id=91）；
 *  - 坐标 EMPTY 时按「区县 → 市 → 省 → 0」链式回退。
 *
 * 用法：npx tsx seed/generate-districts.ts
 * 环境变量：DISTRICTS_DIV_CSV / DISTRICTS_GEO_CSV 可覆盖数据源路径。
 */

import { readFileSync, writeFileSync, createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";

const DIV_CSV =
  process.env.DISTRICTS_DIV_CSV ??
  join(tmpdir(), "areacity", "src", "采集到的数据", "ok_data_level3.csv");
const GEO_CSV = process.env.DISTRICTS_GEO_CSV ?? join(tmpdir(), "ok_geo.csv");
const OUT_FILE = resolve(process.cwd(), "domain", "bazi", "districts.ts");

const BEGIN_MARKER = "// ---- REGIONS BEGIN（由 seed/generate-districts.ts 生成，勿手改） ----";
const END_MARKER = "// ---- REGIONS END ----";

interface DivNode {
  id: number;
  pid: number;
  deep: number;
  name: string; // 短名（省）/ 市短名（如「石家庄」）
  extName: string; // 全称（如「北京市」「石家庄市」「正定县」）
}

interface Geo {
  lng: number;
  lat: number;
}

/** 解析单行 CSV（兼容引号包裹字段、内嵌逗号、转义双引号） */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** 读取 ok_data_level3.csv → Map<id, DivNode> */
function readDiv(path: string): Map<number, DivNode> {
  const text = readFileSync(path, "utf-8");
  const lines = text.split(/\r?\n/);
  const map = new Map<number, DivNode>();
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const f = parseCsvLine(line);
    if (f.length < 8) continue;
    const id = Number.parseInt(f[0], 10);
    const pid = Number.parseInt(f[1], 10);
    const deep = Number.parseInt(f[2], 10);
    map.set(id, { id, pid, deep, name: f[3], extName: f[7] });
  }
  return map;
}

/** 流式读取 ok_geo.csv（约 160MB）→ Map<id, Geo>（仅 deep 0/1/2） */
async function readGeo(path: string): Promise<Map<number, Geo>> {
  const map = new Map<number, Geo>();
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  let first = true;
  for await (const line of rl) {
    if (first) {
      first = false;
      continue;
    }
    const f = parseCsvLine(line);
    if (f.length < 6) continue;
    const deep = Number.parseInt(f[2], 10);
    if (deep > 2) continue;
    const geo = f[5];
    if (!geo || geo === "EMPTY") continue;
    const parts = geo.split(/\s+/);
    if (parts.length < 2) continue;
    const lng = Number.parseFloat(parts[0]);
    const lat = Number.parseFloat(parts[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    map.set(Number.parseInt(f[0], 10), { lng, lat });
  }
  return map;
}

const MUNICIPALITIES = new Set<number>([11, 12, 31, 50]); // 北京/天津/上海/重庆
const SAR = new Set<number>([81, 82]); // 香港/澳门
const EXCLUDE = new Set<number>([91]); // 国外

/**
 * 港澳特别行政区区县（数据源 ok_data_level3.csv 仅含单一节点，此处补充公开权威区划）。
 * - 香港：18 区（香港特别行政区辖下区议会分区）；
 * - 澳门：7 堂区 + 路氹城（共 8 个分区）。
 * 坐标为各区/堂区中心点近似值（WGS-84）；港澳地域狭小，真太阳时校正误差远低于 4 分钟要求。
 */
const SAR_DISTRICTS: Record<number, { name: string; lng: number; lat: number }[]> = {
  81: [
    { name: "中西区", lng: 114.145, lat: 22.282 },
    { name: "湾仔区", lng: 114.183, lat: 22.276 },
    { name: "东区", lng: 114.225, lat: 22.277 },
    { name: "南区", lng: 114.158, lat: 22.247 },
    { name: "油尖旺区", lng: 114.171, lat: 22.308 },
    { name: "深水埗区", lng: 114.162, lat: 22.329 },
    { name: "九龙城区", lng: 114.191, lat: 22.328 },
    { name: "黄大仙区", lng: 114.199, lat: 22.340 },
    { name: "观塘区", lng: 114.226, lat: 22.313 },
    { name: "荃湾区", lng: 114.114, lat: 22.371 },
    { name: "屯门区", lng: 113.972, lat: 22.391 },
    { name: "元朗区", lng: 114.022, lat: 22.443 },
    { name: "北区", lng: 114.138, lat: 22.495 },
    { name: "大埔区", lng: 114.169, lat: 22.448 },
    { name: "西贡区", lng: 114.270, lat: 22.381 },
    { name: "沙田区", lng: 114.188, lat: 22.377 },
    { name: "葵青区", lng: 114.123, lat: 22.363 },
    { name: "离岛区", lng: 113.945, lat: 22.264 },
  ],
  82: [
    { name: "花地玛堂区", lng: 113.552, lat: 22.210 },
    { name: "花王堂区", lng: 113.539, lat: 22.199 },
    { name: "望德堂区", lng: 113.549, lat: 22.196 },
    { name: "大堂区", lng: 113.548, lat: 22.188 },
    { name: "风顺堂区", lng: 113.532, lat: 22.184 },
    { name: "嘉模堂区", lng: 113.558, lat: 22.154 },
    { name: "圣方济各堂区", lng: 113.556, lat: 22.124 },
    { name: "路氹城", lng: 113.558, lat: 22.139 },
  ],
};

function buildRegions(
  divById: Map<number, DivNode>,
  geoById: Map<number, Geo>,
): { regions: string; stats: { provinces: number; cities: number; districts: number; emptyCoords: number } } {
  const stats = { provinces: 0, cities: 0, districts: 0, emptyCoords: 0 };
  const children = (pid: number, deep: number): DivNode[] => {
    const arr: DivNode[] = [];
    for (const n of divById.values()) if (n.pid === pid && n.deep === deep) arr.push(n);
    arr.sort((a, b) => a.id - b.id);
    return arr;
  };

  const geoOf = (id: number | undefined): Geo | undefined =>
    id === undefined ? undefined : geoById.get(id);

  const coord = (id: number | undefined, fallback: Geo | undefined): string => {
    const g = geoOf(id) ?? fallback;
    if (!g) {
      stats.emptyCoords++;
      return "0.000000";
    }
    return g.lng.toFixed(6);
  };
  const latOf = (id: number | undefined, fallback: Geo | undefined): string => {
    const g = geoOf(id) ?? fallback;
    if (!g) return "0.000000";
    return g.lat.toFixed(6);
  };

  const regionBlocks: string[] = [];
  const provinces = children(0, 0).filter((p) => !EXCLUDE.has(p.id));

  for (const p of provinces) {
    const pGeo = geoOf(p.id);
    const cityNodes = children(p.id, 1);
    stats.provinces++;

    let cityBlocks: string[];
    let directDistrictLines: string[] | null = null; // 港澳：区县直接挂载于省级（无地级市）

    if (MUNICIPALITIES.has(p.id)) {
      // 直辖市：合并为单一「XX市」
      const cityName = `${p.name}市`;
      const districtLines: string[] = [];
      for (const c of cityNodes) {
        const cGeo = geoOf(c.id) ?? pGeo;
        for (const d of children(c.id, 2)) {
          districtLines.push(
            `          { name: ${JSON.stringify(d.extName)}, longitude: ${coord(d.id, cGeo)}, latitude: ${latOf(d.id, cGeo)} },`,
          );
          stats.districts++;
        }
      }
      const cityGeo = pGeo ?? geoOf(cityNodes[0]?.id);
      cityBlocks = [
        [
          `      {`,
          `        name: ${JSON.stringify(cityName)},`,
          `        longitude: ${cityGeo ? cityGeo.lng.toFixed(6) : "0.000000"},`,
          `        latitude: ${cityGeo ? cityGeo.lat.toFixed(6) : "0.000000"},`,
          `        districts: [`,
          ...districtLines,
          `        ],`,
          `      },`,
        ].join("\n"),
      ];
      stats.cities++;
    } else if (SAR.has(p.id)) {
      // 特别行政区（港澳）：无地级市，区县直接挂载于省级（香港 18 区 / 澳门 7 堂区 + 路氹城）
      directDistrictLines = (SAR_DISTRICTS[p.id] ?? []).map((d) => {
        stats.districts++;
        return `        { name: ${JSON.stringify(d.name)}, longitude: ${d.lng.toFixed(6)}, latitude: ${d.lat.toFixed(6)} },`;
      });
      cityBlocks = [];
    } else {
      // 常规省份：按数据源结构生成市与区县
      cityBlocks = cityNodes.map((c) => {
        const cGeo = geoOf(c.id) ?? pGeo;
        const districtLines = children(c.id, 2).map((d) => {
          stats.districts++;
          return `          { name: ${JSON.stringify(d.extName)}, longitude: ${coord(d.id, cGeo)}, latitude: ${latOf(d.id, cGeo)} },`;
        });
        stats.cities++;
        return [
          `      {`,
          `        name: ${JSON.stringify(c.extName)},`,
          `        longitude: ${cGeo ? cGeo.lng.toFixed(6) : "0.000000"},`,
          `        latitude: ${cGeo ? cGeo.lat.toFixed(6) : "0.000000"},`,
          `        districts: [`,
          ...districtLines,
          `        ],`,
          `      },`,
        ].join("\n");
      });
    }

    if (directDistrictLines) {
      regionBlocks.push(
        [
          `  {`,
          `    name: ${JSON.stringify(p.name)},`,
          `    cities: [],`,
          `    districts: [`,
          ...directDistrictLines,
          `    ],`,
          `  },`,
        ].join("\n"),
      );
    } else {
      regionBlocks.push(
        [
          `  {`,
          `    name: ${JSON.stringify(p.name)},`,
          `    cities: [`,
          ...cityBlocks,
          `    ],`,
          `  },`,
        ].join("\n"),
      );
    }
  }

  return {
    regions: `export const REGIONS: Region[] = [\n${regionBlocks.join("\n")}\n];`,
    stats,
  };
}

async function main(): Promise<void> {
  console.log(`读取行政区划：${DIV_CSV}`);
  const divById = readDiv(DIV_CSV);
  console.log(`读取经纬度：${GEO_CSV}`);
  const geoById = await readGeo(GEO_CSV);
  console.log(`行政区划 ${divById.size} 条，经纬度 ${geoById.size} 条`);

  const { regions, stats } = buildRegions(divById, geoById);

  const current = readFileSync(OUT_FILE, "utf-8");
  const start = current.indexOf(BEGIN_MARKER);
  const end = current.indexOf(END_MARKER);
  if (start < 0 || end < 0 || end <= start) {
    throw new Error(`districts.ts 未找到 REGIONS 标记（BEGIN/END）`);
  }
  const next =
    current.slice(0, start) +
    BEGIN_MARKER +
    "\n" +
    regions +
    "\n" +
    current.slice(end);

  writeFileSync(OUT_FILE, next, "utf-8");
  console.log(
    `✅ 已写入 ${OUT_FILE}：省级 ${stats.provinces}、市级 ${stats.cities}、区县 ${stats.districts}` +
      (stats.emptyCoords ? `（坐标缺失回退 ${stats.emptyCoords} 处）` : ""),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});