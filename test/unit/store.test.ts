import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GlobalStore } from '../../src/infra/store.js';

const temporaryDirs: string[] = [];

async function temporaryStoreFile(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'music-store-test-'));
  temporaryDirs.push(dir);
  return path.join(dir, 'nested', 'session.json');
}

async function waitForFile(file: string, timeoutMs = 1500): Promise<string> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      return await readFile(file, 'utf8');
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
  }
  throw new Error(`Timed out waiting for ${file}`);
}

afterEach(async () => {
  await Promise.all(temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('GlobalStore', () => {
  it('内存模式支持 set/get/has/delete/clear 与重复 close', async () => {
    const store = new GlobalStore();
    expect(store.get('missing')).toBeUndefined();
    store.set('a', { value: 1 });
    store.set('b', [1, 2, 3]);
    store.setList('auth.qishui.sessions', [{ accountId: 'a', cookie: 'sessionid=a' }, { accountId: 'b', cookie: 'sessionid=b' }]);
    const list = store.getList<{ accountId: string }>('auth.qishui.sessions');
    expect(list.map((item) => item.accountId)).toEqual(['a', 'b']);
    list.pop();
    expect(store.getList('auth.qishui.sessions')).toHaveLength(2);
    expect(store.has('a')).toBe(true);
    expect(store.get<{ value: number }>('a')).toEqual({ value: 1 });
    expect(store.delete('a')).toBe(true);
    expect(store.delete('a')).toBe(false);
    store.clear();
    expect(store.has('b')).toBe(false);
    await store.flush();
    await store.close();
    await store.close();
    expect(() => store.set('after-close', 1)).toThrowError(/已关闭/);
  });

  it('set 后 flush 原子写盘，新的 Store 启动时从磁盘恢复', async () => {
    const file = await temporaryStoreFile();
    const store = new GlobalStore({ file, flushIntervalMs: 60_000, debounceMs: 60_000 });
    const session = {
      cookie: 'sessionid=fixture-session; passport_csrf_token=fixture-csrf',
      expiresAt: 1_800_000_000_000,
      profile: { id: '42', nickname: 'Fixture', platform: 'qishui' },
    };
    store.set('auth.qishui.session', session);
    expect(store.get('auth.qishui.session')).toEqual(session);
    await store.flush();

    const envelope = JSON.parse(await readFile(file, 'utf8')) as {
      version: number;
      updatedAt: number;
      data: Record<string, unknown>;
    };
    expect(envelope.version).toBe(1);
    expect(envelope.updatedAt).toBeGreaterThan(0);
    expect(envelope.data['auth.qishui.session']).toEqual(session);

    const reloaded = new GlobalStore({ file, flushIntervalMs: 60_000, debounceMs: 60_000 });
    expect(reloaded.get('auth.qishui.session')).toEqual(session);
    await reloaded.close();
    await store.close();
  });

  it('后台定时器会把脏数据写回磁盘', async () => {
    const file = await temporaryStoreFile();
    const store = new GlobalStore({ file, flushIntervalMs: 20, debounceMs: 60_000 });
    store.set('counter', 7);
    const raw = await waitForFile(file);
    const envelope = JSON.parse(raw) as { data: Record<string, unknown> };
    expect(envelope.data.counter).toBe(7);
    await store.close();
  });

  it('close 会写回最后一批变更并清掉已删除的键', async () => {
    const file = await temporaryStoreFile();
    const first = new GlobalStore({ file, flushIntervalMs: 60_000, debounceMs: 60_000 });
    first.set('auth.qishui.session', { cookie: 'sessionid=fixture' });
    first.set('other', { enabled: true });
    await first.close();
    expect(JSON.parse(await readFile(file, 'utf8')).data).toEqual({
      'auth.qishui.session': { cookie: 'sessionid=fixture' },
      other: { enabled: true },
    });

    const second = new GlobalStore({ file, flushIntervalMs: 60_000, debounceMs: 60_000 });
    second.delete('auth.qishui.session');
    await second.close();
    expect(JSON.parse(await readFile(file, 'utf8')).data).toEqual({ other: { enabled: true } });
  });

  it('启动时遇到损坏文件会报错，不静默覆盖', async () => {
    const file = await temporaryStoreFile();
    const { mkdir } = await import('node:fs/promises');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, '{not-json', 'utf8');
    expect(() => new GlobalStore({ file })).toThrowError(/不是合法 JSON/);
  });
});
