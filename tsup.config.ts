import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    server: 'src/server.ts',
    'server/entry': 'src/server/entry.ts',
  },
  format: ['esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  target: 'node18',
  splitting: false,
  shims: true,
  // 构建时把 Node/jsdom 使用的两份 web SDK 原样带到 dist/web-risk。
  publicDir: 'src/providers/qishui/vendor',
});
