/**
 * 典籍目录常量（知识库设计文档 §3.2）
 * 九本典籍登记，以代码常量表达，不单独建表。
 */

export type KnowledgeDomain = "LIUYAO" | "HUANGLI" | "BAZI";

/** 典籍元信息 */
export interface BookMeta {
  id: string; // 典籍 ID
  name: string; // 典籍名称
  domain: KnowledgeDomain; // 知识域
  position: string; // 典籍定位
  output: string; // 知识库产出
}

/** 九本典籍（知识库设计文档 §1.2） */
export const BOOK_CATALOG: BookMeta[] = [
  {
    id: "ZHOUYI",
    name: "周易",
    domain: "LIUYAO",
    position: "六爻与易经体系的根本典籍，卦象、卦辞、爻辞的原始出处",
    output: "卦辞爻辞基础库",
  },
  {
    id: "ZHOUYI_ZHENGYI",
    name: "周易正义",
    domain: "LIUYAO",
    position: "对卦辞、爻辞的权威注疏（王弼、韩康伯注，孔颖达疏）",
    output: "卦爻辞注释库",
  },
  {
    id: "ZENGSHAN_BUYI",
    name: "增删卜易",
    domain: "LIUYAO",
    position: "六爻占断的实用经典，断卦规则的主要来源",
    output: "六爻判断规则库",
  },
  {
    id: "BUSHI_ZHENGZONG",
    name: "卜筮正宗",
    domain: "LIUYAO",
    position: "与《增删卜易》互补的六爻经典，用于补充与对照",
    output: "六爻规则补充对照库",
  },
  {
    id: "QIEDING_XIEJI",
    name: "钦定协纪辨方书",
    domain: "HUANGLI",
    position: "清代官修择日典籍，黄历择日规则的主要来源",
    output: "择日黄历规则库",
  },
  {
    id: "YUANHAI_ZIPING",
    name: "渊海子平",
    domain: "BAZI",
    position: "子平八字奠基之作，四柱、十神、五行的基础来源",
    output: "四柱十神五行基础库",
  },
  {
    id: "SANMING_TONGHUI",
    name: "三命通会",
    domain: "BAZI",
    position: "八字命理集大成之作，用于补充八字相关资料",
    output: "八字资料补充库",
  },
  {
    id: "DITIANSUI",
    name: "滴天髓",
    domain: "BAZI",
    position: "八字理论升华之作，聚焦旺衰、气势、调候",
    output: "旺衰气势调候规则库",
  },
  {
    id: "ZIPING_ZHENQUAN",
    name: "子平真诠",
    domain: "BAZI",
    position: "格局、用神理论的系统梳理之作",
    output: "格局用神规则库",
  },
];

/** 按典籍 ID 查找 */
export function getBookById(id: string): BookMeta | undefined {
  return BOOK_CATALOG.find((b) => b.id === id);
}
