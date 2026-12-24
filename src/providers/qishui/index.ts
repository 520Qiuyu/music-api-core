import type {
  AuthMethodDetail,
  Platform,
  PlatformCapabilities,
} from '../../types/index.js';
import { BaseProvider } from '../base-provider.js';
import type { ProviderDeps } from '../base.js';

/**
 * 汽水音乐 Provider 骨架。
 * 鉴权方式：二维码登录、Cookie 注入。
 * TODO: 实现阶段填充 api.ts + mapper.ts。
 */
export class QishuiProvider extends BaseProvider {
  readonly name = 'qishui';
  readonly platform: Platform = 'qishui';

  constructor(deps: ProviderDeps) {
    super(deps);
  }

  capabilities(): PlatformCapabilities {
    return {
      name: this.name,
      platform: this.platform,
      displayName: '汽水音乐',
      features: {
        loginByPhone: true,
        loginByCookie: true,
        search: true,
        songUrl: true,
        lyric: true,
        playlist: true,
        artist: true,
        album: true,
        qualities: true,
      },
      qualityLevels: ['low', 'standard', 'high', 'lossless'],
      authMethods: this.authMethods(),
    };
  }

  authMethods(): AuthMethodDetail[] {
    return [
      { method: 'qrcode', supported: true, note: '汽水音乐 App/抖音扫码登录' },
      { method: 'cookie', supported: true, note: '注入汽水音乐 Cookie' },
    ];
  }
}
