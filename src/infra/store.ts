import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Logger } from './logger.js';

const STORE_VERSION = 1;

/** 全局 Store 接口：值为可 JSON 序列化的数据。 */
export interface DataStore {
  get<T = unknown>(key: string): T | undefined;
  has(key: string): boolean;
  /** 读取数组集合；键不存在或不是数组时返回空数组 */
  getList<T = unknown>(key: string): T[];
  /** 写入数组集合（浅拷贝后保存） */
  setList<T = unknown>(key: string, items: T[]): void;
  set<T = unknown>(key: string, value: T): void;
  delete(key: string): boolean;
  clear(): void;
  /** 将当前内存快照原子写回磁盘；没有变更时为空操作。 */
  flush(): Promise<void>;
  /** 停止定时器并写回最后一批变更。 */
  close(): Promise<void>;
}

export interface GlobalStoreOptions {
  /** 持久化文件；省略时作为纯内存 Store 使用。 */
  file?: string;
  /** 定时写回间隔，默认 30 秒。 */
  flushIntervalMs?: number;
  /** set/delete 后的短延迟写回，默认 100 毫秒。 */
  debounceMs?: number;
  logger?: Pick<Logger, 'warn'>;
}

interface PersistedEnvelope {
  version: number;
  updatedAt: number;
  data: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function loadFromDisk(file: string): Record<string, unknown> {
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (error) {
    if (isRecord(error) && error.code === 'ENOENT') return {};
    throw new Error(`读取全局 Store 失败：${file}`, { cause: error });
  }
  if (!raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`全局 Store 文件不是合法 JSON：${file}`, { cause: error });
  }
  if (!isRecord(parsed) || parsed.version !== STORE_VERSION || !isRecord(parsed.data)) {
    throw new Error(`全局 Store 文件格式不受支持：${file}`);
  }
  return parsed.data;
}

function errorSummary(error: unknown): { name: string; message: string } {
  if (error instanceof Error) return { name: error.name, message: error.message };
  return { name: 'Error', message: String(error) };
}

/**
 * 全局数据 Store。
 *
 * - 启动时同步读取一次 JSON 快照，让 Provider 可以在构造阶段恢复会话。
 * - set/delete 标脏后在短延迟、定时器或 close() 时原子写回（临时文件 + rename）。
 * - 定时器全部 unref，不阻止脚本退出。
 */
export class GlobalStore implements DataStore {
  readonly file?: string;
  private readonly flushIntervalMs: number;
  private readonly debounceMs: number;
  private readonly logger?: Pick<Logger, 'warn'>;
  private readonly data = new Map<string, unknown>();
  private dirty = false;
  private closed = false;
  private debounceTimer: NodeJS.Timeout | null = null;
  private intervalTimer: NodeJS.Timeout | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(options: GlobalStoreOptions = {}) {
    this.file = options.file ? path.resolve(options.file) : undefined;
    this.flushIntervalMs = options.flushIntervalMs ?? 30_000;
    this.debounceMs = options.debounceMs ?? 100;
    this.logger = options.logger;
    if (!this.file) return;

    const loaded = loadFromDisk(this.file);
    for (const [key, value] of Object.entries(loaded)) this.data.set(key, value);
    if (this.flushIntervalMs > 0) {
      this.intervalTimer = setInterval(() => {
        if (!this.dirty) return;
        void this.flush().catch((error: unknown) => this.report(error));
      }, this.flushIntervalMs);
      this.intervalTimer.unref?.();
    }
  }

  get<T = unknown>(key: string): T | undefined {
    return this.data.get(key) as T | undefined;
  }

  has(key: string): boolean {
    return this.data.has(key);
  }

  getList<T = unknown>(key: string): T[] {
    const value = this.data.get(key);
    return Array.isArray(value) ? value.slice() as T[] : [];
  }

  setList<T = unknown>(key: string, items: T[]): void {
    this.set(key, items.slice());
  }

  set<T = unknown>(key: string, value: T): void {
    this.assertOpen();
    if (value === undefined) {
      this.delete(key);
      return;
    }
    this.data.set(key, value);
    this.markDirty();
  }

  delete(key: string): boolean {
    this.assertOpen();
    const removed = this.data.delete(key);
    if (removed) this.markDirty();
    return removed;
  }

  clear(): void {
    this.assertOpen();
    if (this.data.size === 0) return;
    this.data.clear();
    this.markDirty();
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('全局 Store 已关闭');
  }

  private markDirty(): void {
    if (!this.file) return;
    this.dirty = true;
    if (this.closed || this.debounceTimer) return;
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.flush().catch((error: unknown) => this.report(error));
    }, this.debounceMs);
    this.debounceTimer.unref?.();
  }

  private report(error: unknown): void {
    const info = errorSummary(error);
    this.logger?.warn({ ...info, file: this.file }, '全局 Store 写盘失败，内存数据已保留并等待重试');
  }

  flush(): Promise<void> {
    if (!this.file) return this.writeChain;
    const task = this.writeChain.then(async () => {
      if (!this.dirty) return;
      this.dirty = false;
      const envelope: PersistedEnvelope = {
        version: STORE_VERSION,
        updatedAt: Date.now(),
        data: Object.fromEntries(this.data),
      };
      const dir = path.dirname(this.file!);
      const tmp = `${this.file}.${process.pid}.${randomBytes(5).toString('hex')}.tmp`;
      try {
        await mkdir(dir, { recursive: true, mode: 0o700 });
        await writeFile(tmp, JSON.stringify(envelope), { encoding: 'utf8', mode: 0o600 });
        await rename(tmp, this.file!);
      } catch (error) {
        this.dirty = true;
        await rm(tmp, { force: true }).catch(() => undefined);
        throw error;
      }
    });
    this.writeChain = task.catch(() => undefined);
    return task;
  }

  async close(): Promise<void> {
    if (this.closed) {
      await this.writeChain;
      return;
    }
    this.closed = true;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.intervalTimer) clearInterval(this.intervalTimer);
    this.debounceTimer = null;
    this.intervalTimer = null;
    await this.flush();
    await this.writeChain;
  }
}
