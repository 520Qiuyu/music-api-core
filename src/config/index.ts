import { homedir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import dotenv from 'dotenv';
dotenv.config();

/** 环境配置 */
export interface Config {
  port: number;
  provider: string;
  apiKeys: string[];
  cache: { ttl: number; max: number };
  rateLimit: { ip: number; key: number };
  proxy?: string;
  logLevel: string;
  /** 全局 Store 的持久化文件（兼容原有 SESSION_FILE 配置名） */
  sessionFile: string;
  /** 全局 Store 定时写回间隔（毫秒） */
  storeFlushIntervalMs: number;
  /** API 路由前缀 */
  apiPrefix: string;
}

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  PROVIDER: z.string().default('netease'),
  API_KEYS: z.string().default(''),
  CACHE_TTL: z.coerce.number().int().nonnegative().default(300),
  CACHE_MAX: z.coerce.number().int().positive().default(1000),
  RATE_LIMIT_IP: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_KEY: z.coerce.number().int().positive().default(600),
  PROXY: z.string().optional(),
  LOG_LEVEL: z.string().default('info'),
  SESSION_FILE: z.string().optional(),
  STORE_FLUSH_INTERVAL_MS: z.coerce.number().int().min(1000).default(30000),
  API_PREFIX: z.string().default('/api/v1'),
});

/** 从环境变量解析配置 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  console.log(parsed);
  const config = {
    port: parsed.PORT,
    provider: parsed.PROVIDER,
    apiKeys: parsed.API_KEYS.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    cache: { ttl: parsed.CACHE_TTL, max: parsed.CACHE_MAX },
    rateLimit: { ip: parsed.RATE_LIMIT_IP, key: parsed.RATE_LIMIT_KEY },
    proxy: parsed.PROXY || undefined,
    logLevel: parsed.LOG_LEVEL,
    sessionFile: resolveStoreFile(parsed.SESSION_FILE),
    storeFlushIntervalMs: parsed.STORE_FLUSH_INTERVAL_MS,
    apiPrefix: normalizePrefix(parsed.API_PREFIX),
  };
  return config;
}

/** 展开 ~ 并解析为绝对路径；省略 SESSION_FILE 时写入用户目录。 */
function resolveStoreFile(raw?: string): string {
  const value = raw?.trim();
  if (!value) return path.join(homedir(), 'data', 'session.json');
  if (value === '~') return homedir();
  if (value.startsWith('~/') || value.startsWith('~\\')) return path.resolve(homedir(), value.slice(2));
  return path.resolve(process.cwd(), value);
}

/** 归一化路由前缀：确保以 / 开头、无结尾 /（根路径 '/' 除外） */
function normalizePrefix(prefix: string): string {
  let p = prefix.trim();
  if (!p.startsWith('/')) p = '/' + p;
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p;
}
