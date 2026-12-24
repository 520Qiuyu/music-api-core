import type {
  AuthMethodDetail,
  Platform,
  PlatformCapabilities,
} from '../../types/index.js';
import { BaseProvider } from '../base-provider.js';
import type { ProviderDeps } from '../base.js';

/**
 * 酷狗音乐 Provider 骨架。
 * 鉴权方式：二维码登录（酷狗 App 扫码）、Cookie 注入。
 * TODO: 实现阶段填充 api.ts + mapper.ts。
 */
export class KugouProvider extends BaseProvider {
  readonly name = 'kugou';
  readonly platform: Platform = 'kugou';

  constructor(deps: ProviderDeps) {
    super(deps);
  }

  capabilities(): PlatformCapabilities {
    return {
      name: this.name,
      platform: this.platform,
      displayName: '酷狗音乐',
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
      qualityLevels: ['low', 'standard', 'high', 'lossless', 'hires'],
      authMethods: this.authMethods(),
    };
  }

  authMethods(): AuthMethodDetail[] {
    return [
      { method: 'qrcode', supported: true, note: '酷狗 App 扫码登录' },
      { method: 'cookie', supported: true, note: '注入酷狗 Cookie（含 token/kgmid 等）' },
    ];
  }
}
