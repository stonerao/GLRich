import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { biQueryRequestSchema } from '@w3d/contracts/schemas';
import { DataAccessService } from '../data-access.service';
import type { DataAccessUserContext } from '../db-source.service';
import { executeAnalysisQuery } from './query';
import { analysisColumns } from './columns';

@Injectable()
export class DataAccessAnalysisService {
  constructor(private readonly access: DataAccessService) {}

  schema(
    accessCode: string,
    user: DataAccessUserContext,
    params: Record<string, any> = {},
    accessId?: string,
  ) {
    const parsed = biQueryRequestSchema.safeParse({
      kind: 'aggregate',
      aggregate: 'count',
      accessCode,
      accessId,
      params,
    });
    if (!parsed.success) throw new BadRequestException('分析来源参数格式无效');
    return this.access.withAnalysisSource(
      accessCode,
      parsed.data.params,
      user,
      (source) => Promise.resolve({ columns: analysisColumns(source) }),
      parsed.data.accessId,
    );
  }

  async query(
    accessCode: string,
    input: Record<string, unknown>,
    user: DataAccessUserContext,
  ) {
    const parsed = biQueryRequestSchema.safeParse({ ...input, accessCode });
    if (!parsed.success)
      throw new BadRequestException(
        '分析查询格式无效：' +
          parsed.error.issues
            .map((issue) => issue.path.join('.') + ' ' + issue.message)
            .join('；'),
      );
    try {
      return await this.access.withAnalysisSource(
        accessCode,
        parsed.data.params,
        user,
        (source) => executeAnalysisQuery(source, parsed.data),
        parsed.data.accessId,
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (error instanceof RangeError)
        throw new BadRequestException(error.message);
      throw new BadRequestException(
        '分析查询失败，请检查来源字段、参数和数据库能力',
        { cause: error },
      );
    }
  }
}
