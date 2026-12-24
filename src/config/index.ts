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
  sessionFile?: string;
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
  API_PREFIX: z.string().default('/api/v1'),
});

/** 从环境变量解析配置 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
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
    sessionFile: parsed.SESSION_FILE || undefined,
    apiPrefix: normalizePrefix(parsed.API_PREFIX),
  };
  return config;
}

/** 归一化路由前缀：确保以 / 开头、无结尾 /（根路径 '/' 除外） */
function normalizePrefix(prefix: string): string {
  let p = prefix.trim();
  if (!p.startsWith('/')) p = '/' + p;
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p;
}
