/**
 * 版本常量单元测试（lib/version，FR-706/NFR-13/FR-707）
 * 覆盖：version_type 枚举完整性、VERSIONS 与枚举一一对应、版本快照字段完整。
 */
import { describe, it, expect } from "vitest";
import { VERSION_TYPE, VERSIONS, getCurrentVersions } from "./version";

describe("VERSION_TYPE 枚举（对齐数据库 §6.5）", () => {
  it("包含 6 类版本：算法/规则/知识库/Prompt", () => {
    expect(Object.keys(VERSION_TYPE).sort()).toEqual(
      ["BAZI_ALGO", "CALENDAR_ALGO", "KNOWLEDGE_LIB", "LIUYAO_ALGO", "PROMPT", "RULE_LIB"].sort(),
    );
  });
});

describe("VERSIONS 版本表", () => {
  it("与 VERSION_TYPE 一一对应，且均为非空版本号", () => {
    expect(Object.keys(VERSIONS).sort()).toEqual(Object.keys(VERSION_TYPE).sort());
    for (const v of Object.values(VERSIONS)) {
      expect(typeof v).toBe("string");
      expect(v.length).toBeGreaterThan(0);
    }
  });
});

describe("getCurrentVersions 版本快照（FR-706）", () => {
  it("profileVersion=1 且各算法/规则/知识库/Prompt 版本对齐 VERSIONS", () => {
    const s = getCurrentVersions();
    expect(s.profileVersion).toBe(1);
    expect(s.calendarAlgo).toBe(VERSIONS.CALENDAR_ALGO);
    expect(s.baziAlgo).toBe(VERSIONS.BAZI_ALGO);
    expect(s.liuyaoAlgo).toBe(VERSIONS.LIUYAO_ALGO);
    expect(s.ruleLib).toBe(VERSIONS.RULE_LIB);
    expect(s.knowledgeLib).toBe(VERSIONS.KNOWLEDGE_LIB);
    expect(s.prompt).toBe(VERSIONS.PROMPT);
  });
});