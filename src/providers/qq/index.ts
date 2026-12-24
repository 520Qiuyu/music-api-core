import type {
  AuthMethodDetail,
  Platform,
  PlatformCapabilities,
} from '../../types/index.js';
import { BaseProvider } from '../base-provider.js';
import type { ProviderDeps } from '../base.js';

/**
 * QQ 音乐 Provider 骨架。
 * 鉴权方式：二维码登录（QQ 扫码）、Cookie 注入。
 * TODO: 实现阶段填充 api.ts（请求构造）+ mapper.ts（原始 JSON → 统一类型）。
 */
export class QQProvider extends BaseProvider {
  readonly name = 'qq';
  readonly platform: Platform = 'qq';

  constructor(deps: ProviderDeps) {
    super(deps);
  }

  capabilities(): PlatformCapabilities {
    return {
      name: this.name,
      platform: this.platform,
      displayName: 'QQ音乐',
      features: {
        loginByPhone: false,
        loginByCookie: true,
        search: true,
        songUrl: true,
        lyric: true,
        playlist: true,
        artist: true,
        album: true,
        qualities: true,
      },
      qualityLevels: ['low', 'standard', 'high', 'lossless', 'hires', 'dolby', 'master'],
      authMethods: this.authMethods(),
    };
  }

  authMethods(): AuthMethodDetail[] {
    return [
      { method: 'qrcode', supported: true, note: 'QQ 扫码登录' },
      { method: 'cookie', supported: true, note: '注入 QQ 音乐 Cookie（含 uin/qkey 等）' },
    ];
  }

  // 其余方法继承 BaseProvider 的 Not implemented 骨架，实现阶段覆盖。
}
