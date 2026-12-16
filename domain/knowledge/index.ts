/**
 * 典籍知识库查询入口（领域层，L15）
 * queryEvidence / queryByChapter（知识库设计文档 §7.1）
 * 确定性、本地、可追溯：规则命中（rule_id）驱动，非语义相似度（§6.1）。
 * 实现方式：常量 + 内存（已确认），无数据库、无网络，同步纯函数。
 */

import type { EvidenceItem, KnowledgeEntry } from "../types";
import { KNOWLEDGE_ENTRIES } from "./entries";

// re-export 领域共享类型（供 services 使用）
export type { EvidenceItem, KnowledgeEntry } from "../types";

/**
 * 知识库依据查询（L15，FR-504/FR-505/FR-507）
 * 按规则 ID 查询已审核典籍依据（仅 APPROVED）；未命中返回空，展示层标注「暂无足够依据」。
 * @param ruleIds 规则 ID 列表；不传则返回全部 APPROVED
 */
export function queryEvidence(ruleIds?: string[]): EvidenceItem[] {
  const approved = KNOWLEDGE_ENTRIES.filter((e) => e.status === "APPROVED");
  if (!ruleIds || ruleIds.length === 0) {
    return approved.map(toEvidenceItem);
  }
  const ruleSet = new Set(ruleIds);
  return approved
    .filter((e) => e.ruleId && ruleSet.has(e.ruleId))
    .map(toEvidenceItem);
}

/**
 * 按典籍+篇章定位卦辞/爻辞/注释（L15，FR-503）
 * @param sourceBook 典籍名称（如「周易」）
 * @param chapter 篇章（按空格分词后精确匹配，避免「第1卦」误命中「第10卦」等子串歧义，可省略）
 */
export function queryByChapter(
  sourceBook: string,
  chapter?: string
): KnowledgeEntry[] {
  const approved = KNOWLEDGE_ENTRIES.filter(
    (e) => e.status === "APPROVED" && e.sourceBook === sourceBook
  );
  if (!chapter) {
    return approved;
  }
  return approved.filter((e) => e.chapter.split(/\s+/).includes(chapter));
}

/** 按卦名查询本卦/变卦相关条目（六爻依据展示用） */
export function queryByHexagram(hexagramName: string): KnowledgeEntry[] {
  return KNOWLEDGE_ENTRIES.filter(
    (e) =>
      e.status === "APPROVED" &&
      e.ruleId &&
      (e.ruleId === `HEX_${hexagramName}` ||
        e.ruleId.startsWith(`HEX_${hexagramName}_YAO`))
  );
}

/** 将知识条目转为依据展示条目（对齐 EvidenceItem 字段映射） */
function toEvidenceItem(e: KnowledgeEntry): EvidenceItem {
  return {
    source: e.sourceBook,
    passageId: e.knowledgeId,
    text: e.originalText,
    ruleId: e.ruleId ?? "",
    plainExplanation: e.plainExplanation,
    chapter: e.chapter,
    edition: e.edition,
    sourceDesc: e.sourceDesc,
    conclusionRef: e.conclusionRef,
  };
}