import { Module } from '@nestjs/common';
import { LoggerService } from './logger.service';

/**
 * 日志模块
 * 提供日志记录功能
 */
@Module({
  providers: [LoggerService],
  exports: [LoggerService],
})
export class LoggerModule {}

