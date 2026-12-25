import type { ProviderCapabilities } from './common.js';

/** 平台标识 */
export type Platform = 'qq' | 'qishui' | 'kugou' | 'netease';

/**
 * 平台鉴权方式。
 * 当前仅支持 qrcode 与 cookie；其余保留给未来扩展。
 */
export type AuthMethod =
  | 'qrcode'
  | 'cookie'
  | 'password'
  | 'sms'
  | 'email';

/** 鉴权方式详情（供前端动态渲染登录界面） */
export interface AuthMethodDetail {
  method: AuthMethod;
  /** 是否支持该方式 */
  supported: boolean;
  /** 是否需要验证码 */
  captchaRequired?: boolean;
  /** 附加说明 */
  note?: string;
}

/** 二维码登录会话 */
export interface QrcodeSession {
  /** 二维码内容（可直接生成二维码图片） */
  qrcode: string;
  /** 二维码 key（轮询用） */
  unikey: string;
  /** 过期时间（unix 毫秒） */
  expiresAt: number;
  /** 二维码图片 URL（部分平台直接给出，可选） */
  imageUrl?: string;
}

/** 二维码轮询状态 */
export type QrcodeStatus = 'waiting' | 'scanned' | 'confirmed' | 'expired';

/** 二维码轮询结果 */
export interface QrcodePollResult {
  status: QrcodeStatus;
  /** 确认登录时返回当前登录 Cookie，供前端保存一份副本 */
  cookie?: string;
  /** 确认登录时返回用户资料 */
  profile?: UserProfile;
  /** 确认登录时返回会话 */
  session?: Session;
}

/** 用户资料 */
export interface UserProfile {
  id: string;
  nickname: string;
  avatarUrl?: string;
  vipType?: number;
  /** 平台标识：qq | qishui | kugou | netease */
  platform: Platform;
  raw?: unknown;
}

/** 登录会话 */
export interface Session {
  cookie?: string;
  token?: string;
  expiresAt?: number;
  /** 会话对应资料（本实现用于同进程导出/恢复登录态） */
  profile?: UserProfile;
}

/** 登出结果：上游注销是否确认与本地清理分开报告 */
export interface LogoutResult {
  /** 是否持有 Cookie 并向上游发出注销请求 */
  attempted: boolean;
  /** 上游 HTTP 与业务响应是否确认注销成功 */
  succeeded: boolean;
  /** 上游请求未确认时的归一错误码；本地登录态仍会清除 */
  code?: string;
}

/** 平台鉴权状态 */
export interface PlatformAuthState {
  platform: Platform;
  loggedIn: boolean;
  profile?: UserProfile;
  session?: Session;
  /** 该平台支持的鉴权方式 */
  methods: AuthMethodDetail[];
}

/** 平台能力（含鉴权方式） */
export interface PlatformCapabilities extends ProviderCapabilities {
  platform: Platform;
  authMethods: AuthMethodDetail[];
}
