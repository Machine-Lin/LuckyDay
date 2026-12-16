/**
 * 数据层：SQLite WASM（sql.js）封装（lib/db）
 * 对齐《接口设计文档》§4.4 数据层接口（L16）与《数据库设计文档》§4/§5。
 *
 * - DbClient.init()：加载 sql.js WASM → 建 9 表 DDL + 索引 + 约束 + 外键 → 写入 system_versions 种子。
 * - DbClient.transaction()：事务包装，满足「起卦确认 → 报告生成 → AI 记录同一事务」（§5.5-4）。
 * - repositories：8 个仓储（user/session/fortune/divination/ai/knowledge/rule/version）。
 */

import initSqlJs from "sql.js";
import type { BindParams, Database } from "sql.js";

import { SCHEMA_SQL, applySchemaMigrations, buildSystemVersionSeed } from "./schema";
import {
  AiRepositoryImpl,
  DivinationRepositoryImpl,
  FortuneRepositoryImpl,
  KnowledgeRepositoryImpl,
  RuleRepositoryImpl,
  SessionRepositoryImpl,
  UserRepositoryImpl,
  VersionRepositoryImpl,
  defaultClock,
  type AiRepository,
  type Clock,
  type DivinationRepository,
  type FortuneRepository,
  type KnowledgeRepository,
  type RuleRepository,
  type SessionRepository,
  type UserRepository,
  type VersionRepository,
} from "./repositories";

export type {
  AiGenerationRecordInput,
  AiGenerationRecordRow,
  AiStatusPatch,
  ApprovalStatus,
  BirthTimeMode,
  CoinMode,
  DailyFortuneInput,
  DailyFortuneRow,
  DailySessionInput,
  DailySessionPatch,
  DailySessionRow,
  DivinationReportInput,
  DivinationReportRow,
  Flag,
  Gender,
  KnowledgeDomain,
  KnowledgeEntryInput,
  KnowledgeEntryRow,
  ProfileVersionInput,
  ProfileVersionRow,
  ReportStatus,
  ReportType,
  RequestStatus,
  RuleDefinitionInput,
  RuleDefinitionRow,
  SessionStatus,
  SessionType,
  SystemVersionInput,
  SystemVersionRow,
  UserProfileInput,
  UserProfileRow,
  VersionType,
} from "./types";
export type {
  AiRepository,
  Clock,
  DivinationRepository,
  FortuneRepository,
  KnowledgeRepository,
  RuleRepository,
  SessionRepository,
  UserRepository,
  VersionRepository,
} from "./repositories";
export { isProfileComplete } from "./repositories";

/**
 * 本地持久化键（单用户本地体系，sql.js 内存库 → IndexedDB 二进制快照，FR-706/NFR-10）。
 * 该键同时作为 IndexedDB 对象仓库的 key 与旧版 localStorage 快照的迁移键。
 */
const PERSIST_KEY = "luckyday.db.v1";

/** IndexedDB 数据库名与对象仓库名（承载 SQLite 数据库文件，对齐《数据库设计文档》§1） */
const IDB_NAME = "luckyday";
const IDB_STORE = "sqlite";

/** Uint8Array → Base64（分块避免调用栈溢出） */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Base64 → Uint8Array */
function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** 打开 IndexedDB（首次自动建库建仓），返回连接 */
function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

/** 读取快照（无则返回 null） */
async function idbGet(key: string): Promise<Uint8Array | null> {
  const db = await openIdb();
  return new Promise<Uint8Array | null>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result instanceof Uint8Array ? req.result : null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

/** 写入快照（Uint8Array 以结构化克隆原样存储，避免 Base64 膨胀） */
async function idbPut(key: string, value: Uint8Array): Promise<void> {
  const db = await openIdb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}

/** 数据层客户端（L16） */
export interface DbClient {
  /** 初始化数据库：建表、索引、约束、外键、system_versions 种子（FR-701） */
  init(): Promise<void>;
  /** 事务包装（数据库设计文档 §5.5：起卦确认→报告生成→AI 记录同一事务） */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  /** 8 个仓储实例 */
  readonly repositories: Repositories;
}

/** 数据层仓储集合（对齐《接口设计文档》§4.4 表格） */
export interface Repositories {
  user: UserRepository;
  session: SessionRepository;
  fortune: FortuneRepository;
  divination: DivinationRepository;
  ai: AiRepository;
  knowledge: KnowledgeRepository;
  rule: RuleRepository;
  version: VersionRepository;
}

export interface DbClientOptions {
  /** sql.js wasm 定位（浏览器环境必填，Node 环境可省略） */
  locateFile?: (file: string) => string;
  /** 时间时钟注入（测试用，默认 ISO 8601 UTC） */
  clock?: Clock;
}

/** sql.js 实现的 DbClient（默认导出） */
export class SqlJsDbClient implements DbClient {
  private db: Database | null = null;
  private repos: Repositories | null = null;
  private txDepth = 0;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly clock: Clock;
  private readonly locateFile?: (file: string) => string;

  constructor(options: DbClientOptions = {}) {
    this.clock = options.clock ?? defaultClock;
    this.locateFile = options.locateFile;
  }

  async init(): Promise<void> {
    if (this.db) return;

    const SQL = this.locateFile
      ? await initSqlJs({ locateFile: this.locateFile })
      : await initSqlJs();

    // 单用户本地体系：优先从 IndexedDB 恢复历史快照（FR-706/NFR-10）
    const persisted = await this.loadPersisted();
    const db = persisted ? new SQL.Database(persisted) : new SQL.Database();

    // 外键约束默认关闭，须显式开启（§5.3；连接级设置，每次初始化均需开启）
    db.run("PRAGMA foreign_keys = ON");

    // 仅全新库执行建表与种子；恢复的库已含 schema + 种子
    if (!persisted) {
      db.exec(SCHEMA_SQL);
      this.seedSystemVersions(db);
    }

    // 结构迁移（幂等）：旧库补齐档案表新增列、同步算法版本种子（真太阳时/模糊时辰口径）
    applySchemaMigrations(db);

    this.wrapRunForPersistence(db);
    this.bindAutoFlush();

    this.db = db;
    this.repos = {
      user: new UserRepositoryImpl(db, this.clock),
      session: new SessionRepositoryImpl(db, this.clock),
      fortune: new FortuneRepositoryImpl(db, this.clock),
      divination: new DivinationRepositoryImpl(db, this.clock),
      ai: new AiRepositoryImpl(db, this.clock),
      knowledge: new KnowledgeRepositoryImpl(db, this.clock),
      rule: new RuleRepositoryImpl(db, this.clock),
      version: new VersionRepositoryImpl(db, this.clock),
    };
  }

  get repositories(): Repositories {
    const db = this.requireDb();
    if (!this.repos) this.repos = this.buildRepositories(db);
    return this.repos;
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const db = this.requireDb();

    // 嵌套事务：已处于外层事务中，直接执行（sql.js 同步执行，无跨 await 交错写）
    if (this.txDepth > 0) {
      this.txDepth += 1;
      try {
        return await fn();
      } finally {
        this.txDepth -= 1;
      }
    }

    this.txDepth = 1;
    db.run("BEGIN");
    try {
      const result = await fn();
      db.run("COMMIT");
      return result;
    } catch (err) {
      db.run("ROLLBACK");
      throw err;
    } finally {
      this.txDepth = 0;
    }
  }

  private seedSystemVersions(db: Database): void {
    for (const version of buildSystemVersionSeed()) {
      db.run(
        `INSERT INTO system_versions (version_type, version_no, description, effective_at, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [
          version.version_type,
          version.version_no,
          version.description ?? null,
          version.effective_at ?? null,
          this.clock(),
        ],
      );
    }
  }

  private buildRepositories(db: Database): Repositories {
    return {
      user: new UserRepositoryImpl(db, this.clock),
      session: new SessionRepositoryImpl(db, this.clock),
      fortune: new FortuneRepositoryImpl(db, this.clock),
      divination: new DivinationRepositoryImpl(db, this.clock),
      ai: new AiRepositoryImpl(db, this.clock),
      knowledge: new KnowledgeRepositoryImpl(db, this.clock),
      rule: new RuleRepositoryImpl(db, this.clock),
      version: new VersionRepositoryImpl(db, this.clock),
    };
  }

  private requireDb(): Database {
    if (!this.db) throw new Error("DbClient.init() must be called before use");
    return this.db;
  }

  /** 包装 db.run：任何写语句后安排一次防抖持久化（内存库 → IndexedDB 快照） */
  private wrapRunForPersistence(db: Database): void {
    const original = db.run.bind(db);
    db.run = (sql: string, params?: BindParams): Database => {
      const result = original(sql, params);
      this.schedulePersist();
      return result;
    };
  }

  /** 防抖持久化：批量写（如六次投币）合并为一次快照写入 */
  private schedulePersist(): void {
    if (typeof window === "undefined") return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.persist();
    }, 100);
  }

  /** 导出整库并写入 IndexedDB（不可用时降级 localStorage：应用仍可运行，仅不跨会话） */
  private async persist(): Promise<void> {
    if (typeof window === "undefined" || !this.db) return;
    const bytes = this.db.export(); // 同步快照，避免异步写入期间内存库继续变化
    try {
      await idbPut(PERSIST_KEY, bytes);
    } catch {
      // IndexedDB 不可用（隐私模式等）：降级 localStorage
      try {
        window.localStorage.setItem(PERSIST_KEY, bytesToBase64(bytes));
      } catch {
        // 隐私模式/配额超限：忽略
      }
    }
  }

  /** 读取上次持久化快照（IndexedDB 优先，旧版 localStorage 快照自动迁移；无则返回 null） */
  private async loadPersisted(): Promise<Uint8Array | null> {
    if (typeof window === "undefined") return null;
    try {
      const fromIdb = await idbGet(PERSIST_KEY);
      if (fromIdb) return fromIdb;

      // 迁移：旧版 localStorage 快照 → IndexedDB（一次性）
      const legacy = window.localStorage.getItem(PERSIST_KEY);
      if (legacy) {
        const bytes = base64ToBytes(legacy);
        try {
          await idbPut(PERSIST_KEY, bytes);
          window.localStorage.removeItem(PERSIST_KEY);
        } catch {
          // IndexedDB 写入失败：保留 localStorage 兜底，本次仍返回旧快照
          return bytes;
        }
        return bytes;
      }
      return null;
    } catch {
      // IndexedDB 不可用（隐私模式等）：回退 localStorage 读取
      try {
        const raw = window.localStorage.getItem(PERSIST_KEY);
        return raw ? base64ToBytes(raw) : null;
      } catch {
        return null;
      }
    }
  }

  /** 页面隐藏/卸载前刷盘，避免防抖窗口内丢数据 */
  private bindAutoFlush(): void {
    if (typeof window === "undefined") return;
    const flush = (): void => {
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
        this.persistTimer = null;
      }
      void this.persist();
    };
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  }
}

/** 默认数据层客户端构造 */
export function createDbClient(options?: DbClientOptions): DbClient {
  return new SqlJsDbClient(options);
}

/** 应用级默认客户端单例（服务层统一入口；首次调用时初始化） */
let defaultClientPromise: Promise<DbClient> | null = null;

export async function getDbClient(): Promise<DbClient> {
  if (!defaultClientPromise) {
    defaultClientPromise = (async () => {
      // 浏览器端：WASM 文件需从 public 静态资源加载；Node（路由/测试）走默认 fs 读取
      const isBrowser = typeof window !== "undefined";
      const client = createDbClient(
        isBrowser ? { locateFile: () => "/sql-wasm-browser.wasm" } : {},
      );
      await client.init();
      return client;
    })();
  }
  return defaultClientPromise;
}

/** 测试专用：注入已初始化的 DbClient */
export function setDbClientForTest(client: DbClient): void {
  defaultClientPromise = Promise.resolve(client);
}

/** 测试专用：重置单例，便于隔离用例 */
export function resetDbClientForTest(): void {
  defaultClientPromise = null;
}