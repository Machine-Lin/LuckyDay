/**
 * 知识库版本常量（知识库设计文档 §3.3）
 * 对齐 lib/version.ts 中 system_versions 的 KNOWLEDGE_LIB 版本。
 */
import { VERSIONS, VERSION_TYPE } from "@/lib/version";

/** 知识库整体版本 */
export const KNOWLEDGE_LIB_VERSION = VERSIONS[VERSION_TYPE.KNOWLEDGE_LIB];
