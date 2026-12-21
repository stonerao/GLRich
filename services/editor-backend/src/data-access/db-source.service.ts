import {
  Injectable,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository, type EntityManager } from 'typeorm';
import { DbSource } from './entities/db-source.entity';
import {
  CreateDbSourceDto,
  UpdateDbSourceDto,
  TestDbConnectionDto,
  TestSavedDbConnectionDto,
} from './dto/db-source.dto';
import { getDefaultDbPort, normalizeDbType } from './db-types';
import { disposeDatabaseAdapters, getDatabaseAdapter } from './adapters/database-adapter.registry';
import {
  DatabaseConnection,
  TableColumnInfo,
} from './adapters/database-adapter.interface';

export type DataAccessUserContext = {
  id: string;
  isSuperAdmin?: boolean | number | null;
};

@Injectable()
export class DbSourceService implements OnModuleDestroy {
  constructor(
    @InjectRepository(DbSource)
    private readonly dbSourceRepo: Repository<DbSource>,
  ) {}

  async onModuleDestroy() {
    await disposeDatabaseAdapters();
  }

  async create(dto: CreateDbSourceDto, user: DataAccessUserContext, manager?: EntityManager): Promise<DbSource> {
    const sources = manager?.getRepository(DbSource) ?? this.dbSourceRepo;
    const existing = await sources.findOne({
      where: { ownerId: user.id, dbCode: dto.dbCode },
    });
    if (existing) {
      throw new ConflictException(`数据库编码 ${dto.dbCode} 已存在`);
    }
    const { dbCode, dbName, host, port, username, password, database, remark } =
      dto;
    const dbType = normalizeDbType(dto.dbType);
    const entity = sources.create({
      dbCode,
      dbName,
      host,
      username,
      password,
      database,
      remark,
      ownerId: user.id,
      dbType,
      port: port || getDefaultDbPort(dbType),
    });
    return sources.save(entity);
  }

  async update(id: string, dto: UpdateDbSourceDto, user: DataAccessUserContext, manager?: EntityManager): Promise<DbSource> {
    const sources = manager?.getRepository(DbSource) ?? this.dbSourceRepo;
    const entity = await this.findById(id, user, sources);
    const {
      dbName,
      dbType,
      host,
      port,
      username,
      password,
      database,
      remark,
      status,
    } = dto;
    const nextDto: UpdateDbSourceDto = Object.fromEntries(
      Object.entries({
        dbName,
        dbType,
        host,
        port,
        username,
        password,
        database,
        remark,
        status,
      }).filter(([, value]) => value !== undefined),
    );
    if (nextDto.dbType) {
      nextDto.dbType = normalizeDbType(nextDto.dbType);
      if (!nextDto.port) {
        nextDto.port = getDefaultDbPort(nextDto.dbType);
      }
    }
    if (!Object.keys(nextDto).length) return entity;
    await sources.update(id, nextDto);
    return sources.findOneByOrFail({ id });
  }

  async findAll(user: DataAccessUserContext): Promise<DbSource[]> {
    return this.dbSourceRepo.find({
      where: this.isSuperAdmin(user) ? {} : { ownerId: user.id },
      order: { createdAt: 'DESC' },
    });
  }

  async findByDbCode(dbCode: string, user: DataAccessUserContext): Promise<DbSource> {
    const entity = this.isSuperAdmin(user)
      ? await this.dbSourceRepo.findOne({
          where: [
            { dbCode, ownerId: user.id },
            { dbCode },
          ],
          order: { ownerId: 'DESC', createdAt: 'DESC' },
        })
      : await this.dbSourceRepo.findOne({ where: { dbCode, ownerId: user.id } });
    if (!entity) {
      throw new NotFoundException(`数据库源 ${dbCode} 不存在`);
    }
    return entity;
  }

  async findByDbCodeForOwner(dbCode: string, ownerId: string | null): Promise<DbSource> {
    const entity = await this.dbSourceRepo.findOne({
      where: { dbCode, ownerId: ownerId ? ownerId : IsNull() },
    });
    if (!entity) {
      throw new NotFoundException(`数据库源 ${dbCode} 不存在`);
    }
    return entity;
  }

  async findById(id: string, user: DataAccessUserContext, sources = this.dbSourceRepo): Promise<DbSource> {
    const entity = await sources.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(`数据库源 ${id} 不存在`);
    }
    this.assertReadable(entity, user);
    return entity;
  }

  async remove(id: string, user: DataAccessUserContext): Promise<void> {
    const entity = await this.findById(id, user);
    await this.dbSourceRepo.remove(entity);
  }

  async testConnection(
    dto: TestDbConnectionDto,
  ): Promise<{ success: boolean; message: string }> {
    try {
      await getDatabaseAdapter(dto.dbType).test({
        ...dto,
        dbType: normalizeDbType(dto.dbType),
        port: dto.port || getDefaultDbPort(dto.dbType),
      });
      return { success: true, message: '连接成功' };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        message: `连接失败: ${dto.password ? message.replaceAll(dto.password, '******') : message}`,
      };
    }
  }

  async testSavedConnection(
    id: string,
    dto: TestSavedDbConnectionDto,
    user: DataAccessUserContext,
  ) {
    const source = await this.findById(id, user);
    if (!this.isSuperAdmin(user) && source.ownerId !== user.id) {
      throw new ForbiddenException('无权限测试此数据库源');
    }
    return this.testConnection({
      dbType: dto.dbType ?? source.dbType,
      host: dto.host ?? source.host,
      port: dto.port ?? (dto.dbType ? getDefaultDbPort(dto.dbType) : source.port),
      username: dto.username ?? source.username,
      password: dto.password || source.password,
      database: dto.database ?? source.database,
    });
  }

  /**
   * 获取指定数据库源的连接（供执行查询使用）
   */
  async getConnection(dbCode: string, user: DataAccessUserContext): Promise<DatabaseConnection> {
    const source = await this.findByDbCode(dbCode, user);
    return getDatabaseAdapter(source.dbType).connect(source);
  }

  /**
   * 获取数据库中所有表名
   */
  async getTables(dbCode: string, user: DataAccessUserContext): Promise<string[]> {
    const source = await this.findByDbCode(dbCode, user);
    return getDatabaseAdapter(source.dbType).getTables(source);
  }

  /**
   * 获取指定表的所有字段信息
   */
  async getTableColumns(
    dbCode: string,
    tableName: string,
    user: DataAccessUserContext,
  ): Promise<TableColumnInfo[]> {
    const source = await this.findByDbCode(dbCode, user);
    return getDatabaseAdapter(source.dbType).getTableColumns(source, tableName);
  }

  private assertReadable(entity: DbSource, user: DataAccessUserContext) {
    if (this.isSuperAdmin(user) || entity.ownerId === user.id) {
      return;
    }
    throw new ForbiddenException('无权限访问该数据库源');
  }

  private isSuperAdmin(user: DataAccessUserContext) {
    return user?.isSuperAdmin === true || Number(user?.isSuperAdmin || 0) === 1;
  }
}
