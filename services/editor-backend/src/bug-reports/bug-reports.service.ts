import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UsersService } from '../users/users.service';
import {
  BUG_REPORT_SEVERITIES,
  BUG_REPORT_STATUSES,
  CreateBugReportDto,
  QueryBugReportDto,
  UpdateBugReportDto,
} from './dto/bug-report.dto';
import { BugReport } from './entities/bug-report.entity';

@Injectable()
export class BugReportsService {
  constructor(
    @InjectRepository(BugReport)
    private readonly bugReportRepository: Repository<BugReport>,
    private readonly usersService: UsersService,
  ) {}

  async create(userId: string, dto: CreateBugReportDto) {
    const title = dto.title?.trim();
    const description = dto.description?.trim();

    if (!title) {
      throw new BadRequestException('问题标题不能为空');
    }
    if (!description) {
      throw new BadRequestException('问题描述不能为空');
    }

    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new BadRequestException('用户不存在');
    }

    const report = this.bugReportRepository.create({
      title,
      description,
      steps: dto.steps?.trim() || null,
      severity: dto.severity || 'medium',
      status: 'open',
      route: dto.route?.trim() || null,
      browserInfo: dto.browserInfo?.trim() || null,
      screenshotUrl: dto.screenshotUrl?.trim() || null,
      reporterId: user.id,
      reporterName: user.nickname || user.username,
    });

    return this.bugReportRepository.save(report);
  }

  async list(query: QueryBugReportDto) {
    const pageNum = Math.max(Number(query.pageNum) || 1, 1);
    const pageSize = Math.min(Math.max(Number(query.pageSize) || 20, 1), 100);
    const qb = this.bugReportRepository.createQueryBuilder('b');

    const keyword = String(query.keyword || '').trim();
    if (keyword) {
      qb.andWhere(
        '(b.title LIKE :keyword OR b.description LIKE :keyword OR b.steps LIKE :keyword)',
        { keyword: `%${keyword}%` },
      );
    }

    const status = String(query.status || '').trim();
    if (status) {
      if (!BUG_REPORT_STATUSES.includes(status as any)) {
        throw new BadRequestException('无效的处理状态');
      }
      qb.andWhere('b.status = :status', { status });
    }

    const severity = String(query.severity || '').trim();
    if (severity) {
      if (!BUG_REPORT_SEVERITIES.includes(severity as any)) {
        throw new BadRequestException('无效的严重程度');
      }
      qb.andWhere('b.severity = :severity', { severity });
    }

    const reporterName = String(query.reporterName || '').trim();
    if (reporterName) {
      qb.andWhere('b.reporterName LIKE :reporterName', {
        reporterName: `%${reporterName}%`,
      });
    }

    qb.orderBy('b.updatedAt', 'DESC')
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

  async listMine(userId: string, query: QueryBugReportDto) {
    const pageNum = Math.max(Number(query.pageNum) || 1, 1);
    const pageSize = Math.min(Math.max(Number(query.pageSize) || 20, 1), 100);
    const qb = this.bugReportRepository
      .createQueryBuilder('b')
      .where('b.reporterId = :userId', { userId });

    qb.orderBy('b.updatedAt', 'DESC')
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
    const report = await this.bugReportRepository.findOne({ where: { id } });
    if (!report) {
      throw new NotFoundException('Bug 记录不存在');
    }
    return report;
  }

  async update(id: string, userId: string, dto: UpdateBugReportDto) {
    const report = await this.detail(id);

    if (dto.severity !== undefined) {
      report.severity = dto.severity;
    }
    if (dto.status !== undefined) {
      report.status = dto.status;
    }
    if (dto.adminRemark !== undefined) {
      report.adminRemark = dto.adminRemark?.trim() || null;
    }

    const handler = await this.usersService.findById(userId);
    report.handlerId = handler?.id || userId;
    report.handlerName = handler?.nickname || handler?.username || null;

    return this.bugReportRepository.save(report);
  }

  async remove(id: string) {
    const report = await this.detail(id);
    await this.bugReportRepository.remove(report);
    return { success: true };
  }
}
