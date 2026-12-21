import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { getW3DRuntimePaths } from '../config/runtime-paths';

type ErrorDetails = Record<string, unknown> | string;

/**
 * 日志服务
 * 用于记录请求日志、错误日志和业务操作日志
 */
@Injectable()
export class LoggerService {
  private readonly logger = new Logger(LoggerService.name);
  private readonly logsDir = LoggerService.getLogsDir();
  private pendingWrites = new Map<string, string[]>();
  private flushScheduled = false;
  private flushing = false;
  private readonly recentErrors = new Map<
    string,
    { timestamp: number; suppressed: number }
  >();
  private readonly errorDedupeMs = Number(
    process.env.APP_ERROR_LOG_DEDUPE_MS ?? 5000,
  );

  constructor() {
    // 确保日志目录存在
    LoggerService.ensureLogsDir(this.logsDir);
  }

  static logProcessError(
    error: unknown,
    context: string,
    details?: ErrorDetails,
  ) {
    const service = new LoggerService();
    service.logError(error, context, details);
  }

  private static getLogsDir(): string {
    return getW3DRuntimePaths().logRoot;
  }

  private static ensureLogsDir(logsDir: string) {
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
  }

  /**
   * 记录请求日志
   * @param method HTTP 方法
   * @param url 请求 URL
   * @param statusCode 响应状态码
   * @param duration 请求耗时（毫秒）
   */
  logRequest(
    method: string,
    url: string,
    statusCode: number,
    duration: number,
  ) {
    const timestamp = new Date().toISOString();
    const message = `[${timestamp}] ${method} ${url} - ${statusCode} (${duration}ms)`;

    if (process.env.APP_CONSOLE_REQUEST_LOGS === 'true') {
      this.logger.log(message);
    }
    this.enqueueWrite('requests.log', message);
  }

  /**
   * 记录错误日志
   * @param error 错误对象
   * @param context 错误上下文
   */
  logError(error: unknown, context: string, details?: ErrorDetails) {
    const timestamp = new Date().toISOString();
    const errorInfo = this.normalizeError(error);
    const signature = `${context}|${errorInfo.name}|${errorInfo.message}`;
    const now = Date.now();
    const recent = this.recentErrors.get(signature);
    if (recent && now - recent.timestamp < this.errorDedupeMs) {
      recent.suppressed += 1;
      return;
    }

    const suppressedText = recent?.suppressed
      ? `repeated ${recent.suppressed} additional time(s) in the previous window`
      : '';
    this.recentErrors.set(signature, { timestamp: now, suppressed: 0 });
    this.pruneRecentErrors(now);

    const detailText = details ? this.formatDetails(details) : '';
    const summary = `[${timestamp}] [${context}] ${errorInfo.name}: ${errorInfo.message}`;
    const logBlock = [
      summary,
      suppressedText,
      detailText ? `details: ${detailText}` : '',
      errorInfo.stack,
    ]
      .filter(Boolean)
      .join('\n');

    this.logger.error(summary, errorInfo.stack);
    this.writeToFileSync('errors.log', logBlock + '\n');
  }

  /** 4xx 属于可预期请求失败，仅记录摘要，避免完整堆栈形成日志风暴。 */
  logClientError(context: string, statusCode: number, message: string) {
    const timestamp = new Date().toISOString();
    const summary = `[${timestamp}] [${context}] ${statusCode}: ${message}`;
    if (process.env.APP_CONSOLE_CLIENT_ERRORS === 'true') {
      this.logger.warn(summary);
    }
    this.enqueueWrite('client-errors.log', summary);
  }

  /**
   * 记录业务操作日志
   * @param action 操作名称
   * @param userId 用户ID
   * @param details 操作详情
   */
  logOperation(action: string, userId: string, details: string) {
    const timestamp = new Date().toISOString();
    const message = `[${timestamp}] [${action}] 用户ID: ${userId} - ${details}`;

    this.logger.log(message);
    this.enqueueWrite('operations.log', message);
  }

  /**
   * 将日志写入文件
   * @param filename 文件名
   * @param message 日志消息
   */
  private writeToFileSync(filename: string, message: string) {
    const filepath = path.join(this.logsDir, filename);
    try {
      fs.appendFileSync(filepath, message + '\n', 'utf-8');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown log write failure';
      this.logger.error(`Failed to write log file ${filepath}: ${message}`);
    }
  }

  /** 高频日志按事件循环批量异步写入，避免阻塞请求处理线程。 */
  private enqueueWrite(filename: string, message: string) {
    const queue = this.pendingWrites.get(filename) ?? [];
    queue.push(message);
    this.pendingWrites.set(filename, queue);
    this.scheduleFlush();
  }

  private scheduleFlush() {
    if (this.flushScheduled || this.flushing) return;
    this.flushScheduled = true;
    setImmediate(() => {
      this.flushScheduled = false;
      void this.flushPendingWrites();
    });
  }

  private async flushPendingWrites() {
    if (this.flushing || this.pendingWrites.size === 0) return;
    this.flushing = true;
    const batches = this.pendingWrites;
    this.pendingWrites = new Map();

    await Promise.all(
      Array.from(batches.entries()).map(async ([filename, messages]) => {
        const filepath = path.join(this.logsDir, filename);
        try {
          await fs.promises.appendFile(
            filepath,
            `${messages.join('\n')}\n`,
            'utf-8',
          );
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Unknown log write failure';
          this.logger.error(
            `Failed to write log file ${filepath}: ${errorMessage}`,
          );
        }
      }),
    );

    this.flushing = false;
    if (this.pendingWrites.size > 0) this.scheduleFlush();
  }

  private pruneRecentErrors(now: number) {
    if (this.recentErrors.size <= 500) return;
    for (const [signature, entry] of this.recentErrors) {
      if (now - entry.timestamp > this.errorDedupeMs) {
        this.recentErrors.delete(signature);
      }
    }
  }

  /**
   * 获取日志文件内容
   * @param filename 文件名
   * @returns 日志内容
   */
  getLogFile(filename: string): string {
    const filepath = path.join(this.logsDir, filename);
    if (fs.existsSync(filepath)) {
      return fs.readFileSync(filepath, 'utf-8');
    }
    return '日志文件不存在';
  }

  private normalizeError(error: unknown): {
    name: string;
    message: string;
    stack?: string;
  } {
    if (error instanceof Error) {
      return {
        name: error.name || 'Error',
        message: error.message || '(no message)',
        stack: error.stack,
      };
    }

    if (typeof error === 'object' && error !== null) {
      return {
        name: 'NonErrorObject',
        message: this.safeStringify(error),
      };
    }

    return {
      name: typeof error,
      message: String(error),
    };
  }

  private formatDetails(details: ErrorDetails): string {
    return typeof details === 'string' ? details : this.safeStringify(details);
  }

  private safeStringify(value: unknown): string {
    const seen = new WeakSet<object>();

    try {
      return JSON.stringify(
        value,
        (_key: string, currentValue: unknown) => {
          if (typeof currentValue === 'bigint') {
            return currentValue.toString();
          }

          if (typeof currentValue === 'object' && currentValue !== null) {
            if (seen.has(currentValue)) {
              return '[Circular]';
            }
            seen.add(currentValue);
          }

          return currentValue;
        },
        2,
      );
    } catch {
      return String(value);
    }
  }
}
