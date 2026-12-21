import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { QueryOperationLogDto } from './dto/query-operation-log.dto';
import { OperationLog } from './entities/operation-log.entity';

export interface CreateOperationLogParams {
  userId?: string | null;
  username?: string | null;
  module: string;
  action: string;
  description: string;
  method: string;
  path: string;
  statusCode?: number | null;
  success: boolean;
  durationMs: number;
  ip?: string | null;
  userAgent?: string | null;
  requestBody?: string | null;
  responseMessage?: string | null;
}

@Injectable()
export class OperationLogsService {
  constructor(
    @InjectRepository(OperationLog)
    private readonly operationLogRepository: Repository<OperationLog>,
  ) {}

  async record(params: CreateOperationLogParams) {
    await this.operationLogRepository.save(
      this.operationLogRepository.create({
        ...params,
        success: params.success ? 1 : 0,
      }),
    );
  }

  async list(query: QueryOperationLogDto) {
    const pageNum = Math.max(Number(query.pageNum) || 1, 1);
    const pageSize = Math.min(Math.max(Number(query.pageSize) || 20, 1), 100);
    const qb = this.operationLogRepository.createQueryBuilder('l');

    const keyword = String(query.keyword || '').trim();
    if (keyword) {
      qb.andWhere(
        '(l.description LIKE :keyword OR l.path LIKE :keyword OR l.requestBody LIKE :keyword OR l.responseMessage LIKE :keyword)',
        { keyword: `%${keyword}%` },
      );
    }

    const username = String(query.username || '').trim();
    if (username) {
      qb.andWhere('l.username LIKE :username', { username: `%${username}%` });
    }

    const moduleName = String(query.module || '').trim();
    if (moduleName) {
      qb.andWhere('l.module = :moduleName', { moduleName });
    }

    const action = String(query.action || '').trim();
    if (action) {
      qb.andWhere('l.action = :action', { action });
    }

    if (query.success !== undefined && query.success !== null && query.success !== '') {
      qb.andWhere('l.success = :success', { success: Number(query.success) ? 1 : 0 });
    }

    const startTime = String(query.startTime || '').trim();
    if (startTime) {
      qb.andWhere('l.createdAt >= :startTime', { startTime });
    }

    const endTime = String(query.endTime || '').trim();
    if (endTime) {
      qb.andWhere('l.createdAt <= :endTime', { endTime });
    }

    qb.orderBy('l.createdAt', 'DESC')
      .skip((pageNum - 1) * pageSize)
      .take(pageSize);

    const [records, total] = await qb.getManyAndCount();
    return {
      records,
      total,
      pageNum,
      pageSize,
      pages: Math.ceil(total / pageSize),
    };
  }

  async detail(id: string) {
    return this.operationLogRepository.findOne({ where: { id } });
  }
}
