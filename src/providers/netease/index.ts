import type {
  AuthMethodDetail,
  Platform,
  PlatformCapabilities,
} from '../../types/index.js';
import { BaseProvider } from '../base-provider.js';
import type { ProviderDeps } from '../base.js';

/**
 * 网易云音乐 Provider 骨架。
 * 鉴权方式：二维码登录、Cookie 注入。
 * TODO: 实现阶段填充 api.ts（weapi/eapi 加密）+ mapper.ts。
 */
export class NeteaseProvider extends BaseProvider {
  readonly name = 'netease';
  readonly platform: Platform = 'netease';

  constructor(deps: ProviderDeps) {
    super(deps);
  }

  capabilities(): PlatformCapabilities {
    return {
      name: this.name,
      platform: this.platform,
      displayName: '网易云音乐',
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
      { method: 'qrcode', supported: true, note: '网易云 App/微信扫码登录' },
      { method: 'cookie', supported: true, note: '注入 MUSIC_U 等 Cookie' },
    ];
  }
}
