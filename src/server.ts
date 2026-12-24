#!/usr/bin/env node
import { loadConfig } from './config/index.js';
import { createLogger } from './infra/logger.js';
import { createServices } from './services/index.js';
import { createApp } from './server/app.js';

const config = loadConfig();
const logger = createLogger(config.logLevel, true);

const services = createServices({ provider: config.provider, logger });
const app = createApp({ services, config });

const server = app.listen(config.port, () => {
  logger.info(`music-api-core server listening on http://localhost:${config.port}`);
});

// 优雅退出
const shutdown = (signal: string) => {
  logger.info(`${signal} received, shutting down...`);
  server.close(() => {
    logger.info('server closed');
    process.exit(0);
  });
  // 兜底：5s 后强制退出
  setTimeout(() => process.exit(1), 5000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
