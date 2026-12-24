import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server/app.js';
import { createServices } from '../../src/services/index.js';
import { loadConfig } from '../../src/config/index.js';
import { createLogger } from '../../src/infra/logger.js';

function buildApp() {
  const config = loadConfig({
    ...process.env,
    API_KEYS: '',
    PROVIDER: 'netease',
  } as NodeJS.ProcessEnv);
  const services = createServices({ provider: 'netease', logger: createLogger('silent') });
  return createApp({ services, config });
}

describe('HTTP 服务骨架', () => {
  it('GET /health 返回 ok', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(0);
    expect(res.body.data).toEqual({ status: 'ok' });
  });

  it('GET /api/v1/platforms 返回四个平台', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/api/v1/platforms');
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(0);
    expect(res.body.data).toEqual(['qq', 'qishui', 'kugou', 'netease']);
  });

  it('GET /api/v1/auth/methods 返回各平台鉴权方式', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/api/v1/auth/methods');
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(0);
    const platforms = res.body.data.map((p: { platform: string }) => p.platform);
    expect(platforms).toEqual(['qq', 'qishui', 'kugou', 'netease']);
  });

  it('未实现接口返回业务码 1000 且消息含 Not implemented', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/api/v1/songs/123');
    expect(res.body.code).toBe(1000);
    expect(res.body.message).toContain('Not implemented');
  });
});
