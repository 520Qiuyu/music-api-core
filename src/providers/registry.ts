import type { ProviderDeps, IProvider } from './base.js';
import type { Platform } from '../types/index.js';
import { QQProvider } from './qq/index.js';
import { QishuiProvider } from './qishui/index.js';
import { KugouProvider } from './kugou/index.js';
import { NeteaseProvider } from './netease/index.js';

export * from './base.js';
export { BaseProvider } from './base-provider.js';

export type { Platform } from '../types/index.js';

/** 平台注册表 */
const REGISTRY: Record<Platform, (deps: ProviderDeps) => IProvider> = {
  qq: (deps) => new QQProvider(deps),
  qishui: (deps) => new QishuiProvider(deps),
  kugou: (deps) => new KugouProvider(deps),
  netease: (deps) => new NeteaseProvider(deps),
};

/** 支持的平台列表 */
export const PLATFORMS: Platform[] = ['qq', 'qishui', 'kugou', 'netease'];

/** 创建指定平台的 provider 实例 */
export function createProvider(platform: Platform | string, deps: ProviderDeps): IProvider {
  const factory = REGISTRY[platform as Platform];
  if (!factory) {
    throw new Error(`Unknown platform: ${platform}. Available: ${PLATFORMS.join(', ')}`);
  }
  return factory(deps);
}

/** 列出可用平台 */
export function listPlatforms(): Platform[] {
  return [...PLATFORMS];
}

/** 兼容旧调用：列出可用 provider 名称 */
export function listProviders(): string[] {
  return [...PLATFORMS];
}
