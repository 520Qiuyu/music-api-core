import { describe, expect, it } from 'vitest';
import type { IncomingHttpHeaders } from 'node:http';
import type { QishuiRequestArgs } from 'qishui-sign/request';
import { GlobalStore } from '../../src/infra/store.js';
import {
  QISHUI_ACTIVE_KEY,
  QISHUI_SESSION_KEY,
  QISHUI_SESSIONS_KEY,
  QishuiLoginClient,
  QishuiLoginError,
  type NativeQishuiRequester,
} from '../../src/providers/qishui/login-client.js';
import {
  PassportRiskClient,
  type PassportCallOptions,
  type PassportCallResponse,
  type PassportTransport,
} from '../../src/providers/qishui/passport-risk-client.js';

interface PassportCall {
  endpoint: string;
  options: PassportCallOptions;
}

function okResponse(
  json: unknown,
  url = 'https://api.qishui.com/passport/web/check_qrconnect/',
  headers: IncomingHttpHeaders = {},
): PassportCallResponse {
  return { status: 200, headers, json, text: JSON.stringify(json), url };
}

function qrResponse(calls: PassportCall[]): PassportCallResponse {
  const headers = {
    'set-cookie': ['passport_csrf_token=csrf-1; Path=/', 'ttwid=wid-1; Path=/'],
  };
  return okResponse(
    {
      data: {
        error_code: 0,
        token: 'upstream-qr-token',
        qrcode_index_url: 'https://bff-pc.qishui.com/light/invoke/scan_login?token=landing-token',
        expire_time: 120,
      },
    },
    'https://api.qishui.com/passport/web/get_qrcode/',
    headers,
  );
}

describe('QishuiLoginClient', () => {
  it('取码、等待、已扫码、确认、业务校验后返回会话', async () => {
    let now = 1_800_000_000_000;
    const calls: PassportCall[] = [];
    const pollResponses = [
      okResponse({ data: { status: '1' } }),
      okResponse({ data: { status: '2' } }),
      okResponse(
        { data: { status: '3' } },
        'https://api.qishui.com/passport/web/check_qrconnect/',
        { 'set-cookie': ['sessionid=session-secret; Path=/'] },
      ),
    ];
    const nativeCalls: QishuiRequestArgs[] = [];
    const passport: PassportTransport = {
      async passportCall(endpoint, options = {}) {
        calls.push({ endpoint, options });
        if (endpoint === '/passport/web/get_qrcode/') return qrResponse(calls);
        if (endpoint === '/passport/web/logout/') {
          return okResponse({ message: 'success', data: {} }, 'https://api.qishui.com/passport/web/logout/');
        }
        const next = pollResponses.shift();
        if (!next) throw new Error('Unexpected poll');
        return next;
      },
    };
    const nativeRequest: NativeQishuiRequester = async (args) => {
      nativeCalls.push(args);
      return {
        status: 200,
        headers: {},
        json: {
          status_code: 0,
          my_info: {
            uid: 987654,
            nickname: '汽水测试账号',
            avatar_url: 'https://img.example.test/avatar.png',
            private_info: 'keep-private',
          },
        },
        url: 'https://api.qishui.com/luna/pc/me?iid=',
      };
    };
    const client = new QishuiLoginClient({
      deviceId: '1234567890123',
      installId: '2234567890123',
      passport,
      nativeRequest,
      now: () => now,
      computerName: 'TEST-PC',
    });

    const start = await client.qrcodeStart();
    expect(start.qrcode).toBe(start.imageUrl);
    expect(start.qrcode).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
    expect(start.expiresAt).toBe(now + 120_000);
    expect(start.unikey.length).toBeGreaterThanOrEqual(20);
    expect(start.unikey).not.toBe('upstream-qr-token');
    expect(calls[0]?.endpoint).toBe('/passport/web/get_qrcode/');
    expect(calls[0]?.options.cookie).toBe('');

    expect(await client.qrcodePoll(start.unikey)).toEqual({ status: 'waiting' });
    expect(await client.qrcodePoll(start.unikey)).toEqual({ status: 'scanned' });
    const pollCall = calls[1];
    expect(pollCall?.endpoint).toBe('/passport/web/check_qrconnect/');
    expect(pollCall?.options.token).toBe('upstream-qr-token');
    expect(pollCall?.options.next).toBe('https://bff-pc.qishui.com/light/invoke/scan_login?token=landing-token');
    expect(pollCall?.options.cookie).toContain('passport_csrf_token=csrf-1');
    expect(pollCall?.options.cookie).toContain('ttwid=wid-1');

    now += 1000;
    const confirmed = await client.qrcodePoll(start.unikey);
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.profile).toEqual({
      id: '987654',
      nickname: '汽水测试账号',
      avatarUrl: 'https://img.example.test/avatar.png',
      platform: 'qishui',
    });
    expect(confirmed.profile?.raw).toBeUndefined();
    expect(confirmed.session).toMatchObject({
      expiresAt: now + 24 * 60 * 60 * 1000,
      profile: confirmed.profile,
    });
    expect(confirmed.session?.cookie).toContain('sessionid=session-secret');
    expect(confirmed.session?.cookie).toContain('passport_csrf_token=csrf-1');
    expect(confirmed.cookie).toBe(confirmed.session?.cookie);
    expect(confirmed.cookie).toContain('sessionid=session-secret');

    expect(nativeCalls).toHaveLength(1);
    expect(nativeCalls[0]).toMatchObject({
      path: '/luna/pc/me',
      method: 'GET',
      query: { iid: '' },
      deviceId: '1234567890123',
      headers: {
        'x-luna-is-local-user': '1',
        'x-luna-is-background-req': '0',
        'x-luna-background-type': 'foreground',
      },
      options: {
        iid: '2234567890123',
        versionName: '4.0.0',
        versionCode: '40000000',
      },
    });
    expect(nativeCalls[0]?.cookie).toContain('sessionid=session-secret');
    expect(client.profile()).toEqual(confirmed.profile);
    expect(client.exportSession()).toEqual(confirmed.session);

    const again = await client.qrcodePoll(start.unikey);
    expect(again).toEqual(confirmed);
    expect(calls).toHaveLength(4);

    const logoutResult = await client.logout();
    expect(logoutResult).toEqual({ attempted: true, succeeded: true });
    expect(calls).toHaveLength(5);
    expect(calls[4]?.endpoint).toBe('/passport/web/logout/');
    expect(calls[4]?.options.cookie).toContain('sessionid=session-secret');
    expect(client.profile()).toBeNull();
    expect(client.exportSession()).toBeNull();
    expect(await client.qrcodePoll(start.unikey)).toEqual({ status: 'expired' });
  });

  it('本地过期后停止轮询，旧 unikey 不再触发上游请求', async () => {
    let now = 1_800_000_000_000;
    let polls = 0;
    const passport: PassportTransport = {
      async passportCall(endpoint) {
        if (endpoint === '/passport/web/get_qrcode/') {
          return okResponse(
            { data: { token: 'qr-token', qrcode_index_url: 'https://bff-pc.qishui.com/scan?token=qr-token', expire_time: 5 } },
            'https://api.qishui.com/passport/web/get_qrcode/',
          );
        }
        polls++;
        return okResponse({ data: { status: 'new' } });
      },
    };
    const client = new QishuiLoginClient({
      passport,
      nativeRequest: async () => { throw new Error('native request should not run'); },
      now: () => now,
    });
    const start = await client.qrcodeStart();
    expect(await client.qrcodePoll(start.unikey)).toEqual({ status: 'waiting' });
    expect(polls).toBe(1);
    now += 5000;
    expect(await client.qrcodePoll(start.unikey)).toEqual({ status: 'expired' });
    expect(polls).toBe(1);
  });

  it('轮询容错两次，连续三次失败后终止并清空令牌', async () => {
    let now = 1_800_000_000_000;
    let polls = 0;
    const passport: PassportTransport = {
      async passportCall(endpoint) {
        if (endpoint === '/passport/web/get_qrcode/') {
          return okResponse(
            { data: { token: 'qr-token', qrcode_index_url: 'https://bff-pc.qishui.com/scan?token=qr-token' } },
            'https://api.qishui.com/passport/web/get_qrcode/',
          );
        }
        polls++;
        throw new QishuiLoginError('QISHUI_NETWORK', 'offline');
      },
    };
    const client = new QishuiLoginClient({
      passport,
      nativeRequest: async () => { throw new Error('native request should not run'); },
      now: () => now,
    });
    const start = await client.qrcodeStart();
    expect(await client.qrcodePoll(start.unikey)).toEqual({ status: 'waiting' });
    expect(await client.qrcodePoll(start.unikey)).toEqual({ status: 'waiting' });
    await expect(client.qrcodePoll(start.unikey)).rejects.toMatchObject({ code: 'QR_POLL_FAILED' });
    expect(polls).toBe(3);
    expect(await client.qrcodePoll(start.unikey)).toEqual({ status: 'expired' });
    expect(polls).toBe(3);
  });

  it('新二维码使旧 unikey 失效', async () => {
    let issued = 0;
    const passport: PassportTransport = {
      async passportCall(endpoint) {
        if (endpoint === '/passport/web/get_qrcode/') {
          issued++;
          return okResponse(
            { data: { token: `token-${issued}`, qrcode_index_url: `https://bff-pc.qishui.com/scan?token=token-${issued}` } },
            'https://api.qishui.com/passport/web/get_qrcode/',
          );
        }
        return okResponse({ data: { status: 'new' } });
      },
    };
    const client = new QishuiLoginClient({
      passport,
      nativeRequest: async () => { throw new Error('native request should not run'); },
    });
    const first = await client.qrcodeStart();
    const second = await client.qrcodeStart();
    expect(second.unikey).not.toBe(first.unikey);
    expect(await client.qrcodePoll(first.unikey)).toEqual({ status: 'expired' });
    expect(await client.qrcodePoll(second.unikey)).toEqual({ status: 'waiting' });
  });

  it('Cookie 登录用原生业务接口验证，不创建二维码', async () => {
    let now = 1_800_000_000_000;
    let nativeCalls = 0;
    const client = new QishuiLoginClient({
      passport: {
        async passportCall(endpoint) {
          if (endpoint === '/passport/web/logout/') {
            return okResponse({ message: 'success', data: {} }, 'https://api.qishui.com/passport/web/logout/');
          }
          throw new Error('passport should not run for QR login');
        },
      },
      nativeRequest: async (args) => {
        nativeCalls++;
        expect(args.cookie).toBe('sessionid=cookie-session; uid=42');
        return {
          status: 200,
          headers: {},
          json: { status_code: 0, my_info: { user_id: '42', nickname: 'Cookie 用户' } },
          url: 'https://api.qishui.com/luna/pc/me',
        };
      },
      now: () => now,
    });

    const profile = await client.loginByCookie('sessionid=cookie-session; uid=42');
    expect(profile).toEqual({ id: '42', nickname: 'Cookie 用户', platform: 'qishui' });
    expect(nativeCalls).toBe(1);
    expect(client.exportSession()?.cookie).toBe('sessionid=cookie-session; uid=42');

    const exported = client.exportSession();
    const logoutResult = await client.logout();
    expect(logoutResult).toEqual({ attempted: true, succeeded: true });
    client.restoreSession(exported!);
    expect(client.profile()).toEqual(profile);
    now += 24 * 60 * 60 * 1000 + 1;
    expect(client.profile()).toBeNull();
    expect(client.exportSession()).toBeNull();
  });

  it('上游注销未确认时返回归一错误码，同时仍清除本地登录态', async () => {
    const logoutCalls: PassportCall[] = [];
    const client = new QishuiLoginClient({
      passport: {
        async passportCall(endpoint, options = {}) {
          logoutCalls.push({ endpoint, options });
          return okResponse(
            { message: 'error', data: { error_code: 4031 } },
            'https://api.qishui.com/passport/web/logout/',
          );
        },
      },
      nativeRequest: async () => ({
        status: 200,
        headers: {},
        json: { status_code: 0, my_info: { user_id: '42', nickname: 'Cookie 用户' } },
        url: 'https://api.qishui.com/luna/pc/me',
      }),
    });

    await client.loginByCookie('sessionid=cookie-session; uid=42');
    const result = await client.logout();
    expect(result).toEqual({ attempted: true, succeeded: false, code: 'QISHUI_BUSINESS_ERROR' });
    expect(logoutCalls).toHaveLength(1);
    expect(logoutCalls[0]?.endpoint).toBe('/passport/web/logout/');
    expect(logoutCalls[0]?.options.cookie).toContain('sessionid=cookie-session');
    expect(client.profile()).toBeNull();
    expect(client.exportSession()).toBeNull();
  });

  it('本地没有 Cookie 时登出不请求上游', async () => {
    let passportCalls = 0;
    const client = new QishuiLoginClient({
      passport: {
        async passportCall() {
          passportCalls++;
          throw new Error('passport should not run');
        },
      },
      nativeRequest: async () => { throw new Error('native should not run'); },
    });
    expect(await client.logout()).toEqual({ attempted: false, succeeded: false });
    expect(passportCalls).toBe(0);
  });

  it('登录成功后写入全局 Store 的多会话集合，新 Client 可恢复并在登出时移除当前账号', async () => {
    let now = 1_800_000_000_000;
    const store = new GlobalStore();
    const profile = { user_id: '42', nickname: '持久化账号' };
    const first = new QishuiLoginClient({
      store,
      now: () => now,
      passport: {
        async passportCall() {
          throw new Error('passport should not run during cookie login');
        },
      },
      nativeRequest: async () => ({
        status: 200,
        headers: {},
        json: { status_code: 0, my_info: profile },
        url: 'https://api.qishui.com/luna/pc/me',
      }),
    });

    await first.loginByCookie('sessionid=persisted-session; uid=42');
    const saved = store.getList<{ accountId: string; cookie: string; expiresAt: number; profile: { nickname: string } }>(QISHUI_SESSIONS_KEY)[0];
    expect(saved?.accountId).toBe('42');
    expect(saved?.cookie).toContain('sessionid=persisted-session');
    expect(saved?.expiresAt).toBe(now + 24 * 60 * 60 * 1000);
    expect(saved?.profile.nickname).toBe('持久化账号');
    expect(store.get(QISHUI_ACTIVE_KEY)).toBe('42');

    // close 只释放内存资源，不删除已保存的会话
    await first.close();
    expect(store.getList(QISHUI_SESSIONS_KEY)).toHaveLength(1);

    let logoutCalls = 0;
    const second = new QishuiLoginClient({
      store,
      now: () => now,
      passport: {
        async passportCall(endpoint) {
          logoutCalls++;
          expect(endpoint).toBe('/passport/web/logout/');
          return okResponse({ message: 'success', data: {} }, 'https://api.qishui.com/passport/web/logout/');
        },
      },
      nativeRequest: async () => { throw new Error('restored session should not request /luna/pc/me'); },
    });
    expect(second.profile()).toEqual({ id: '42', nickname: '持久化账号', platform: 'qishui' });
    expect(second.exportSession()?.cookie).toContain('sessionid=persisted-session');

    expect(await second.logout()).toEqual({ attempted: true, succeeded: true });
    expect(logoutCalls).toBe(1);
    expect(store.getList(QISHUI_SESSIONS_KEY)).toEqual([]);
    expect(store.get(QISHUI_ACTIVE_KEY)).toBeNull();
  });

  it('启动时发现旧版单会话键已过期会丢弃并完成迁移清理', () => {
    const now = 1_800_000_000_000;
    const store = new GlobalStore();
    store.set(QISHUI_SESSION_KEY, {
      cookie: 'sessionid=expired-session',
      expiresAt: now - 1,
      profile: { id: '42', nickname: '过期账号', platform: 'qishui' },
    });
    const client = new QishuiLoginClient({
      store,
      now: () => now,
      passport: { async passportCall() { throw new Error('passport should not run'); } },
      nativeRequest: async () => { throw new Error('native should not run'); },
    });
    expect(client.profile()).toBeNull();
    expect(store.get(QISHUI_SESSION_KEY)).toBeUndefined();
    expect(store.getList(QISHUI_SESSIONS_KEY)).toEqual([]);
  });

  it('运行中会话到期后 profile 会清掉 Store 集合里的当前登录态', () => {
    let now = 1_800_000_000_000;
    const store = new GlobalStore();
    const client = new QishuiLoginClient({
      store,
      now: () => now,
      passport: { async passportCall() { throw new Error('passport should not run'); } },
      nativeRequest: async () => { throw new Error('native should not run'); },
    });
    client.restoreSession({
      cookie: 'sessionid=short-session',
      expiresAt: now + 1000,
      profile: { id: '42', nickname: '短期账号', platform: 'qishui' },
    });
    expect(store.getList(QISHUI_SESSIONS_KEY)).toHaveLength(1);
    now += 1001;
    expect(client.profile()).toBeNull();
    expect(store.getList(QISHUI_SESSIONS_KEY)).toEqual([]);
    expect(store.get(QISHUI_ACTIVE_KEY)).toBeNull();
  });

  it('同一平台保存多个账号 Cookie，登出只移除当前账号，并支持切换其它已保存账号', async () => {
    let now = 1_800_000_000_000;
    const store = new GlobalStore();
    let logoutAccountCookie = '';
    const passport = {
      async passportCall(endpoint: string, options: { cookie?: string } = {}) {
        expect(endpoint).toBe('/passport/web/logout/');
        logoutAccountCookie = options.cookie || '';
        return okResponse({ message: 'success', data: {} }, 'https://api.qishui.com/passport/web/logout/');
      },
    };
    const nativeRequest: NativeQishuiRequester = async (args) => {
      const cookie = args.cookie || '';
      const isFirst = cookie.includes('sessionid=account-a');
      return {
        status: 200,
        headers: {},
        json: {
          status_code: 0,
          my_info: isFirst
            ? { uid: 'account-a', nickname: '账号甲' }
            : { uid: 'account-b', nickname: '账号乙' },
        },
        url: 'https://api.qishui.com/luna/pc/me',
      };
    };
    const client = new QishuiLoginClient({ store, now: () => now, passport, nativeRequest });

    await client.loginByCookie('sessionid=account-a; uid=1001');
    now += 1000;
    await client.loginByCookie('sessionid=account-b; uid=1002');
    const sessions = store.getList<{ accountId: string; cookie: string }>(QISHUI_SESSIONS_KEY);
    expect(sessions.map((session) => session.accountId)).toEqual(['account-b', 'account-a']);
    expect(sessions[0]?.cookie).toContain('sessionid=account-b');
    expect(sessions[1]?.cookie).toContain('sessionid=account-a');
    expect(store.get(QISHUI_ACTIVE_KEY)).toBe('account-b');
    expect(client.getCookie()).toBe(sessions[0]?.cookie);

    expect(await client.logout()).toEqual({ attempted: true, succeeded: true });
    expect(logoutAccountCookie).toContain('sessionid=account-b');
    expect(client.profile()).toBeNull();
    expect(store.getList<{ accountId: string }>(QISHUI_SESSIONS_KEY).map((session) => session.accountId)).toEqual(['account-a']);
    expect(store.get(QISHUI_ACTIVE_KEY)).toBeNull();
    // 即使当前没有激活账号，业务请求仍默认取 Store 会话集合中的第一个 Cookie
    expect(client.getCookie()).toContain('sessionid=account-a');

    // 显式登出后重启不会自动激活其它账号，但其它账号 Cookie 仍保留在 Store
    const afterLogoutRestart = new QishuiLoginClient({ store, now: () => now, passport, nativeRequest });
    expect(afterLogoutRestart.profile()).toBeNull();
    expect(afterLogoutRestart.listStoredSessions().map((session) => session.accountId)).toEqual(['account-a']);
    const switched = afterLogoutRestart.switchSession('account-a');
    expect(switched?.cookie).toContain('sessionid=account-a');
    expect(afterLogoutRestart.profile()).toMatchObject({ id: 'account-a', nickname: '账号甲' });
    expect(store.get(QISHUI_ACTIVE_KEY)).toBe('account-a');

    const restarted = new QishuiLoginClient({ store, now: () => now, passport, nativeRequest });
    expect(restarted.profile()).toMatchObject({ id: 'account-a', nickname: '账号甲' });
    expect(restarted.exportSession()?.cookie).toContain('sessionid=account-a');
  });

  it('缺少 sessionid 的 Cookie 登录直接报错', async () => {
    const client = new QishuiLoginClient({
      passport: { async passportCall() { throw new Error('passport should not run'); } },
      nativeRequest: async () => { throw new Error('native should not run'); },
    });
    await expect(client.loginByCookie('uid=42')).rejects.toMatchObject({ code: 'COOKIE_MISSING_SESSION' });
  });
});

describe('PassportRiskClient', () => {
  it('使用完整 4.0.0 通用参数，a_bogus 留给本地 SDK 追加', () => {
    const client = new PassportRiskClient({
      deviceId: '1234567890123',
      installId: '2234567890123',
      timeout: 1234,
    });
    const params = client.params();
    expect(Object.keys(params)).toHaveLength(24);
    expect(params).toMatchObject({
      aid: '386088',
      passport_jssdk_version: '2.4.13',
      p_bd: '1.0.0.41',
      request_host: 'app://resources',
      is_from_iesaccountsaas: '1',
      device_id: '1234567890123',
      install_id: '2234567890123',
      device_platform: 'PC',
      version_code: '4.0.0',
    });
    expect(params.biz_trace_id).toMatch(/^[a-f0-9]{8}$/);
    expect(params).not.toHaveProperty('a_bogus');
    expect(params).not.toHaveProperty('msToken');
  });

  it('校验非数字设备 ID', () => {
    expect(() => new PassportRiskClient({ deviceId: 'not-a-device' })).toThrowError(/deviceId/);
  });

  it('logout URL 使用参考 demo 的 web passport 参数', () => {
    const client = new PassportRiskClient({ deviceId: '1234567890123' });
    const url = client.buildPassportUrl('/passport/web/logout/');
    expect(url.origin + url.pathname).toBe('https://api.qishui.com/passport/web/logout/');
    expect(url.searchParams.get('aid')).toBe('386088');
    expect(url.searchParams.get('next')).toBe('https://www.qishui.com');
    expect(url.searchParams.get('need_redirect')).toBe('0');
    expect(url.searchParams.get('is_from_ttaccountsdk')).toBe('1');
    expect(url.searchParams.get('account_sdk_source')).toBe('web');
    expect(url.searchParams.get('passport_jssdk_version')).toBe('2.4.13');
    expect(url.searchParams.get('a_bogus')).toBeNull();
    expect(url.searchParams.get('token')).toBeNull();
  });
});
