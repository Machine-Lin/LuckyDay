/**
 * 知识库查询层单元测试（domain/knowledge）
 * 覆盖：queryEvidence（规则驱动）、queryByChapter、queryByHexagram、APPROVED 过滤。
 */
import { describe, it, expect } from "vitest";
import { queryEvidence, queryByChapter, queryByHexagram } from "./index";
import { KNOWLEDGE_ENTRIES } from "./entries";

describe("知识库查询", () => {
  it("queryEvidence：按规则 ID 查询", () => {
    const ev = queryEvidence(["HEX_乾"]);
    expect(ev.length).toBe(1);
    expect(ev[0].passageId).toBe("ZHOUYI_001");
    expect(ev[0].source).toBe("周易");
    expect(ev[0].text).toContain("乾");
  });

  it("queryEvidence：爻辞规则查询", () => {
    const ev = queryEvidence(["HEX_乾_YAO1"]);
    expect(ev.length).toBe(1);
    expect(ev[0].passageId).toBe("ZHOUYI_001_YAO1");
  });

  it("queryEvidence：未命中规则 → 空数组（展示层显示「暂无足够依据」）", () => {
    const ev = queryEvidence(["HEX_不存在的卦"]);
    expect(ev.length).toBe(0);
  });

  it("queryEvidence：不传规则 → 返回全部 APPROVED", () => {
    const ev = queryEvidence();
    expect(ev.length).toBe(KNOWLEDGE_ENTRIES.filter((e) => e.status === "APPROVED").length);
  });

  it("queryByChapter：按典籍查询", () => {
    const entries = queryByChapter("周易");
    expect(entries.length).toBeGreaterThan(64); // 卦辞+爻辞
  });

  it("queryByChapter：按典籍+篇章过滤", () => {
    const entries = queryByChapter("周易", "第1卦");
    expect(entries.length).toBe(8); // 乾卦：1 卦辞 + 6 爻辞 + 1 用九
  });

  it("queryByHexagram：按卦名查询", () => {
    const entries = queryByHexagram("乾");
    expect(entries.length).toBe(7); // 1 卦辞 + 6 爻辞
  });

  it("乾、坤二卦含用九/用六（六爻全动爻辞）", () => {
    const qianYong = queryEvidence(["HEX_乾_YONG"]);
    expect(qianYong.length).toBe(1);
    expect(qianYong[0].text).toBe("见群龙无首，吉。");

    const kunYong = queryEvidence(["HEX_坤_YONG"]);
    expect(kunYong.length).toBe(1);
    expect(kunYong[0].text).toBe("利永贞。");
  });

  it("所有条目 status 均为 APPROVED（FR-507）", () => {
    for (const e of KNOWLEDGE_ENTRIES) {
      expect(e.status).toBe("APPROVED");
      expect(e.version).toBeTruthy();
    }
  });

  it("条目 ID 全局唯一", () => {
    const ids = KNOWLEDGE_ENTRIES.map((e) => e.knowledgeId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});