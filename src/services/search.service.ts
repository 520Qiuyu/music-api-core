import { ErrorCodes, MusicApiError } from '../errors/index.js';
import { cacheKey } from '../infra/cache.js';
import type { SearchRequest, SearchResult, SearchType } from '../types/index.js';
import { resolveProvider, type ServiceDeps } from './context.js';

/** 搜索服务：统一入口按 type 分派，含参数校验与结果缓存 */
export class SearchService {
  constructor(private readonly deps: ServiceDeps) {}

  async search(req: SearchRequest): Promise<SearchResult> {
    const type: SearchType = req.type ?? 'song';
    const keyword = req.keyword.trim();
    const page = req.page ?? 1;
    const pageSize = req.pageSize ?? 30;
    if (!keyword) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, '搜索关键词需为非空字符串');
    }
    if (!Number.isInteger(page) || page < 1) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'page 应为正整数');
    }
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'pageSize 应为 1–100 的整数');
    }

    const normalized: SearchRequest = { ...req, keyword, type, page, pageSize };
    const provider = resolveProvider(this.deps, normalized.platform);
    const key = cacheKey(
      'search',
      provider.platform,
      type,
      keyword,
      page,
      pageSize,
      normalized.cursor ?? '',
      normalized.searchId ?? '',
    );
    const cached = this.deps.cache.get<SearchResult>(key);
    if (cached) return cached;

    let result: SearchResult;
    switch (type) {
      case 'playlist':
        result = await provider.searchPlaylists(normalized);
        break;
      case 'artist':
        result = await provider.searchArtists(normalized);
        break;
      case 'album':
        result = await provider.searchAlbums(normalized);
        break;
      default:
        result = await provider.search(normalized);
    }
    this.deps.cache.set(key, result, 60);
    return result;
  }
}
