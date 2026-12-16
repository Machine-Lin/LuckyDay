/**
 * seed/validate.ts — 知识库自动化校验与批准脚本（知识库设计文档 §4.7、§5.1）
 *
 * 校验范围（知识库设计文档 §3.4）：
 * 1. 条数断言：卦辞 64 + 爻辞 384 + 用九/用六 2（合计 386）规模符合预期
 * 2. 原文完整性：原文非空、含关键字（卦名/爻位）匹配
 * 3. 规则交叉校验：规则 ID 与知识条目 ruleId 双向引用一致
 * 4. 矛盾检测：同一规则 ID 对应条目结论不冲突
 * 5. 版本一致性：规则库与知识库版本一致
 * 6. 批准流转：校验通过后统一置 status='APPROVED'，再校验被引用条目必须 APPROVED（FR-507）
 *
 * 校验通过 → 置 APPROVED 并打印报告；未通过 → 以非零码退出（阻断后续引用）。
 * 用法：npx tsx seed/validate.ts（或 npx tsx seed/index.ts）
 */

import { KNOWLEDGE_ENTRIES } from "../domain/knowledge/entries";
import { HEXAGRAMS } from "../domain/liuyao/hexagrams";
import { BOOK_CATALOG } from "../domain/knowledge/catalog";
import { RULE_LIB_VERSION, RULE_META } from "../domain/rules";
import { KNOWLEDGE_LIB_VERSION } from "../domain/knowledge/version";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

let failed = 0;
const errors: string[] = [];

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    failed++;
    errors.push(msg);
  }
}

/** 校验 1：条数断言 */
function checkCounts(): void {
  // 64 卦卦辞（以卦名精确匹配，避免把六爻规则 HEX_001~HEX_005 误计为卦辞）
  const tuanRuleIds = new Set(HEXAGRAMS.map((h) => `HEX_${h.name}`));
  const tuanCount = KNOWLEDGE_ENTRIES.filter(
    (e) => e.ruleId && tuanRuleIds.has(e.ruleId)
  ).length;
  assert(tuanCount === 64, `卦辞条目数应为 64，实际 ${tuanCount}`);

  // 爻辞：64 卦 × 6 爻 = 384 条（原文已补全）
  const yaoCount = KNOWLEDGE_ENTRIES.filter(
    (e) => e.ruleId && e.ruleId.includes("_YAO")
  ).length;
  assert(yaoCount === 64 * 6, `爻辞条目数应为 384（64 卦 × 6 爻），实际 ${yaoCount}`);

  // 用九/用六：仅乾、坤二卦
  const yongCount = KNOWLEDGE_ENTRIES.filter(
    (e) => e.ruleId && e.ruleId.includes("_YONG")
  ).length;
  assert(yongCount === 2, `用九/用六条目数应为 2（仅乾、坤），实际 ${yongCount}`);

  // 爻辞 + 用九/用六 = 386（64 × 6 + 2）
  assert(
    yaoCount + yongCount === 386,
    `爻辞 + 用九/用六条目数应为 386，实际 ${yaoCount + yongCount}`
  );

  // 九本典籍登记
  assert(BOOK_CATALOG.length === 9, `典籍目录应为 9 本，实际 ${BOOK_CATALOG.length}`);
}

/** 校验 2：原文完整性 */
function checkOriginalText(): void {
  for (const e of KNOWLEDGE_ENTRIES) {
    assert(e.originalText.trim().length > 0, `${e.knowledgeId} 原文为空`);
    assert(e.plainExplanation.trim().length > 0, `${e.knowledgeId} 白话解释为空`);
    assert(e.chapter.trim().length > 0, `${e.knowledgeId} 篇章为空`);
  }
  // 卦辞必须含卦名
  for (const h of HEXAGRAMS) {
    const tuanEntry = KNOWLEDGE_ENTRIES.find(
      (e) => e.ruleId === `HEX_${h.name}` && !e.ruleId.includes("_YAO")
    );
    assert(!!tuanEntry, `卦辞条目缺失：HEX_${h.name}`);
    if (tuanEntry) {
      assert(
        tuanEntry.originalText.includes(h.name),
        `${tuanEntry.knowledgeId} 卦辞未含卦名「${h.name}」`
      );
    }
  }
}

/** 校验 3：规则交叉校验（规则库 ruleId ↔ 知识条目 ruleId 双向引用） */
function checkRuleCrossRef(): void {
  // 方向一：规则库 → 知识条目（每条规则 ruleId 须在知识条目中存在对应条目，FR-504 依据可追溯；
  // APPROVED 状态由 seedKnowledgeLib 的 approveEntries + checkStatus 统一保证，故此处不校验 status）
  for (const r of RULE_META) {
    const hasEvidence = KNOWLEDGE_ENTRIES.some(
      (e) =>
        e.ruleId === r.ruleId &&
        e.domain === r.domain &&
        e.sourceBook === r.sourceBook
    );
    assert(
      hasEvidence,
      `规则 ${r.ruleId}（${r.sourceBook}）缺少精确 ruleId 对应的知识库依据`
    );
  }

  // 方向二：知识条目 → 规则库/卦表（ruleId 格式合法，且与卦名/爻位/用九用六一致）
  for (const e of KNOWLEDGE_ENTRIES) {
    if (e.ruleId) {
      assert(
        e.ruleId.startsWith("HEX_") ||
          e.ruleId.startsWith("HUANGLI_") ||
          e.ruleId.startsWith("BAZI_"),
        `${e.knowledgeId} 规则 ID 格式非法：${e.ruleId}`
      );
    }
  }
  // 每个卦的爻辞 ruleId 必须与卦名匹配
  for (const h of HEXAGRAMS) {
    for (let i = 1; i <= 6; i++) {
      const yao = h.yao[i - 1];
      if (!yao) continue;
      const entry = KNOWLEDGE_ENTRIES.find(
        (e) => e.ruleId === `HEX_${h.name}_YAO${i}`
      );
      assert(!!entry, `爻辞条目缺失：HEX_${h.name}_YAO${i}`);
      if (entry) {
        assert(
          entry.originalText === yao,
          `HEX_${h.name}_YAO${i} 爻辞与卦表不一致`
        );
      }
    }
    // 用九/用六（仅乾、坤）：条目存在且原文与卦表一致
    if (h.yong) {
      const entry = KNOWLEDGE_ENTRIES.find(
        (e) => e.ruleId === `HEX_${h.name}_YONG`
      );
      assert(!!entry, `用九/用六条目缺失：HEX_${h.name}_YONG`);
      if (entry) {
        assert(
          entry.originalText === h.yong,
          `HEX_${h.name}_YONG 原文与卦表不一致`
        );
      }
    }
  }
}

/** 校验 4：矛盾检测（同一规则 ID 结论方向一致） */
function checkContradiction(): void {
  const byRule = new Map<string, string[]>();
  for (const e of KNOWLEDGE_ENTRIES) {
    if (!e.ruleId) continue;
    const arr = byRule.get(e.ruleId) ?? [];
    arr.push(e.plainExplanation);
    byRule.set(e.ruleId, arr);
  }
  // 方向词（正/负）
  const POSITIVE = ["宜", "成", "顺", "吉", "利", "生"];
  const NEGATIVE = ["忌", "散", "阻", "凶", "克", "破"];

  // 单条目方向判定：正词数 > 负词数 → 偏正；负词数 > 正词数 → 偏负；否则中性。
  // 单条目的宜忌并列、条件式表述（如「六冲→散；六合→成」「宜开创，忌动土」）不判矛盾。
  const directionOf = (text: string): "positive" | "negative" | "neutral" => {
    let pos = 0;
    let neg = 0;
    for (const p of POSITIVE) if (text.includes(p)) pos++;
    for (const n of NEGATIVE) if (text.includes(n)) neg++;
    if (pos > neg) return "positive";
    if (neg > pos) return "negative";
    return "neutral";
  };

  // 仅对同一 ruleId 下多条目之间的整体方向冲突报警
  for (const [ruleId, texts] of byRule) {
    if (texts.length <= 1) continue;
    const directions = texts.map(directionOf);
    const hasPos = directions.includes("positive");
    const hasNeg = directions.includes("negative");
    assert(
      !(hasPos && hasNeg),
      `规则 ${ruleId} 多条目之间结论方向冲突，疑似矛盾`
    );
  }
}

/** 校验 5：状态校验（被引用条目必须 APPROVED） */
function checkStatus(): void {
  for (const e of KNOWLEDGE_ENTRIES) {
    assert(e.status === "APPROVED", `${e.knowledgeId} 状态未置 APPROVED（不可被引用）`);
    assert(e.version === KNOWLEDGE_LIB_VERSION, `${e.knowledgeId} 版本与知识库版本不一致`);
  }
}

/** 校验 6：版本一致性 */
function checkVersions(): void {
  assert(RULE_LIB_VERSION === KNOWLEDGE_LIB_VERSION, "规则库版本与知识库版本应一致（v1.0）");
}

/** 校验通过后统一置 APPROVED（知识库设计文档 §4.7：PENDING → APPROVED） */
function approveEntries(): number {
  let approved = 0;
  for (const e of KNOWLEDGE_ENTRIES) {
    if (e.status !== "APPROVED") {
      e.status = "APPROVED";
      approved++;
    }
  }
  return approved;
}

/** 种子流水线：校验 → 置 APPROVED（供 seed/index.ts 与 CLI 复用） */
export function seedKnowledgeLib(): {
  ok: boolean;
  errors: string[];
  approvedCount: number;
} {
  failed = 0;
  errors.length = 0;
  checkCounts();
  checkOriginalText();
  checkRuleCrossRef();
  checkContradiction();
  checkVersions();

  // 校验通过后才置 APPROVED（PENDING → APPROVED 状态流转）
  let approvedCount = 0;
  if (failed === 0) {
    approvedCount = approveEntries();
    checkStatus(); // 批准后的最终状态门（FR-507）
  }

  return { ok: failed === 0, errors: [...errors], approvedCount };
}

function main(): void {
  console.log("知识库自动化校验开始……");
  const result = seedKnowledgeLib();
  if (!result.ok) {
    console.error(`❌ 校验失败：${result.errors.length} 项问题`);
    result.errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }
  console.log(
    `✅ 知识库校验通过：${KNOWLEDGE_ENTRIES.length} 条条目（${BOOK_CATALOG.length} 本典籍），全部 APPROVED，版本 ${KNOWLEDGE_LIB_VERSION}（本次置 APPROVED ${result.approvedCount} 条）`
  );
}

// 直接执行（npx tsx seed/validate.ts）时运行；被 seed/index.ts 导入时不自动执行
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}