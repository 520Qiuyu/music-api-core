import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Middleware } from 'koa';

interface PageEntry {
  file: string;
  type: string;
}

const HTML = 'text/html; charset=utf-8';
const JAVASCRIPT = 'application/javascript; charset=utf-8';
const CSS = 'text/css; charset=utf-8';

/** 允许由 Koa 直接返回的公开页面与静态资源（白名单，不接受任意文件路径）。 */
const LOGIN_HTML: PageEntry = { file: 'login/index.html', type: HTML };
const DOCS_HTML: PageEntry = { file: 'docs/index.html', type: HTML };
const SEARCH_HTML: PageEntry = { file: 'search/index.html', type: HTML };

const PAGE_FILES: Record<string, PageEntry> = {
  '/': { file: 'home.html', type: HTML },
  '/index.html': { file: 'home.html', type: HTML },
  '/home.html': { file: 'home.html', type: HTML },
  '/home/home.css': { file: 'home/home.css', type: CSS },
  '/home/home.js': { file: 'home/home.js', type: JAVASCRIPT },
  '/shared/site.css': { file: 'shared/site.css', type: CSS },
  '/docs/': DOCS_HTML,
  '/docs/index.html': DOCS_HTML,
  '/docs/docs.css': { file: 'docs/docs.css', type: CSS },
  '/docs/docs.js': { file: 'docs/docs.js', type: JAVASCRIPT },
  '/docs/data.js': { file: 'docs/data.js', type: JAVASCRIPT },
  '/search/': SEARCH_HTML,
  '/search/index.html': SEARCH_HTML,
  '/search/search.css': { file: 'search/search.css', type: CSS },
  '/search/search.js': { file: 'search/search.js', type: JAVASCRIPT },
  '/login/': LOGIN_HTML,
  '/login/index.html': LOGIN_HTML,
  '/login/index.js': { file: 'login/index.js', type: JAVASCRIPT },
  '/login/style.css': { file: 'login/style.css', type: CSS },
};

/**
 * 兼容不带目录的入口地址，仍然返回模块文件夹里的同一份 HTML。
 * 注入 <base> 后，模块内的 ./style.css、./docs.css 等相对路径继续指向自己的目录。
 */
const HTML_ALIASES: Record<string, { entry: PageEntry; base: string }> = {
  '/login': { entry: LOGIN_HTML, base: '/login/' },
  '/login.html': { entry: LOGIN_HTML, base: '/login/' },
  '/docs': { entry: DOCS_HTML, base: '/docs/' },
  '/docs.html': { entry: DOCS_HTML, base: '/docs/' },
  '/search': { entry: SEARCH_HTML, base: '/search/' },
  '/search.html': { entry: SEARCH_HTML, base: '/search/' },
};

function resolvePagesDir(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../pages'), // tsx: src/server → pages
    path.resolve(here, '../pages'), // dist/server.js → pages
    path.resolve(process.cwd(), 'pages'),
  ];
  return candidates.find((dir) => existsSync(path.join(dir, 'home.html'))) ?? null;
}

/** Koa 静态页面中间件：根路径返回文档首页，其余公开页面与资源走白名单。 */
export function staticPages(): Middleware {
  return async (ctx, next) => {
    if (ctx.method !== 'GET' && ctx.method !== 'HEAD') return next();

    const alias = HTML_ALIASES[ctx.path];
    const entry = alias ? alias.entry : PAGE_FILES[ctx.path];
    if (!entry) return next();

    const dir = resolvePagesDir();
    if (!dir) return next();

    let content: string | Buffer = await readFile(path.join(dir, entry.file));
    if (alias) {
      content = content
        .toString('utf8')
        .replace('<head>', `<head>\n  <base href="${alias.base}">`);
    }

    ctx.type = entry.type;
    ctx.set('Cache-Control', 'no-cache');
    ctx.body = content;
  };
}
