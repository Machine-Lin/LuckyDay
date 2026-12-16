/**
 * seed/ —— 版本化种子数据与自动化校验入口（知识库/规则库初始化，知识库设计文档 §4.7、§5.1）
 *
 * 原文来源口径（已确认）：卦辞/爻辞以《周易》公版通行本为底本，
 * 以常量形式维护于 domain/liuyao/hexagrams.ts 与 domain/knowledge/entries.ts；
 * AI 不得生成或转写原文（FR-507、FR-602）。
 *
 * 校验流程（seed/validate.ts）：条数断言、原文完整性、规则交叉校验、
 * 矛盾检测、版本一致性；校验通过后统一置 status='APPROVED'（PENDING → APPROVED）。
 *
 * 用法：npx tsx seed/index.ts（种子流水线：校验并批准）
 *      npx tsx seed/validate.ts（同上，校验报告更详细）
 */
import { seedKnowledgeLib } from "./validate";

const result = seedKnowledgeLib();
if (!result.ok) {
  console.error(`❌ 种子校验失败：${result.errors.length} 项问题`);
  result.errors.forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}
console.log(
  `✅ 种子就绪：知识库条目已通过校验并置 APPROVED（本次置 APPROVED ${result.approvedCount} 条）`
);