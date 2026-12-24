import { pino, type Logger } from 'pino';

export type { Logger };

/** 创建日志器 */
export function createLogger(level = 'info', pretty = false): Logger {
  return pino({
    level,
    transport: pretty
      ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss' } }
      : undefined,
  });
}
