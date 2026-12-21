import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository, type EntityManager } from 'typeorm';
import type { DataAccessUserContext } from '../db-source.service';
import { DataAccess } from '../entities/data-access.entity';
import { DataAccessGroup } from '../entities/data-access-group.entity';
import { HttpSource } from '../entities/http-source.entity';
import { DataModel } from '../../data-model/entities/model';
import { DataModelGroup } from '../../data-model/entities/group';
import type {
  CreateHttpSourceDto,
  SourceAuthDto,
  UpdateHttpSourceDto,
} from './dto';
import {
  emptyAuth,
  sourceIds,
  type PublicSourceAuth,
  type SourceAuth,
} from './types';
import { SourceTokenCache, exchangeToken } from './auth';
import type { AuthRequestPolicy } from './types';

@Injectable()
export class HttpSourceService {
  private readonly tokens = new SourceTokenCache();
  constructor(
    @InjectRepository(HttpSource)
    private readonly sources: Repository<HttpSource>,
    @InjectRepository(DataAccess)
    private readonly accesses: Repository<DataAccess>,
    @InjectRepository(DataAccessGroup)
    private readonly groups: Repository<DataAccessGroup>,
    @InjectRepository(DataModel)
    private readonly models: Repository<DataModel>,
    @InjectRepository(DataModelGroup)
    private readonly modelGroups: Repository<DataModelGroup>,
  ) {}
  private public(source: HttpSource) {
    const { authConfig: _auth, ...metadata } = source;
    return {
      ...metadata,
      authMode: source.authConfig?.mode || 'none',
      authConfigured: Boolean(
        source.authConfig && source.authConfig.mode !== 'none',
      ),
    };
  }
  async find(id: string, user: DataAccessUserContext, sources = this.sources) {
    const source = await sources.findOneBy({ id });
    if (!source) throw new NotFoundException('HTTP来源不存在');
    if (
      source.ownerId !== user.id &&
      user.isSuperAdmin !== true &&
      user.isSuperAdmin !== 1
    )
      throw new ForbiddenException('无权使用此HTTP来源');
    return source;
  }
  async list(user: DataAccessUserContext) {
    return (
      await this.sources.find({
        where:
          user.isSuperAdmin === true || user.isSuperAdmin === 1
            ? {}
            : { ownerId: user.id },
        order: { updatedAt: 'DESC' },
      })
    ).map((source) => this.public(source));
  }
  async create(dto: CreateHttpSourceDto, user: DataAccessUserContext, manager?: EntityManager) {
    if (!dto.sourceName.trim())
      throw new BadRequestException('HTTP来源名称不能为空');
    const sources = manager?.getRepository(HttpSource) ?? this.sources;
    return this.public(
      await sources.save(
        sources.create({
          sourceName: dto.sourceName.trim(),
          remark: dto.remark || '',
          status: dto.status ?? 1,
          ownerId: user.id,
          authConfig: null,
        }),
      ),
    );
  }
  async update(
    id: string,
    dto: UpdateHttpSourceDto,
    user: DataAccessUserContext,
    manager?: EntityManager,
  ) {
    const sources = manager?.getRepository(HttpSource) ?? this.sources;
    const source = await this.find(id, user, sources);
    const patch: Partial<HttpSource> = {};
    if (dto.sourceName !== undefined) {
      if (!dto.sourceName.trim())
        throw new BadRequestException('HTTP来源名称不能为空');
      patch.sourceName = dto.sourceName.trim();
    }
    if (dto.remark !== undefined) patch.remark = dto.remark;
    if (dto.status !== undefined) patch.status = dto.status;
    if (Object.keys(patch).length) await sources.update(source.id, patch);
    const saved = await this.find(id, user, sources);
    this.tokens.clear(id);
    return this.public(saved);
  }
  async dependencies(id: string, user: DataAccessUserContext) {
    await this.find(id, user);
    const accesses = await this.accesses.find({
      select: { id: true, httpConfig: true, blueprintData: true },
    });
    return {
      accesses: accesses.filter((access) => sourceIds(access).includes(id))
        .length,
      groups: await this.groups.countBy({ httpSourceId: id }),
      models: await this.models.countBy({ datasourceId: id, modelType: 'API' }),
      modelGroups: await this.modelGroups.countBy({ datasourceId: id }),
    };
  }
  async remove(id: string, user: DataAccessUserContext) {
    const source = await this.find(id, user);
    const dependencies = await this.dependencies(id, user);
    if (
      dependencies.accesses ||
      dependencies.groups ||
      dependencies.models ||
      dependencies.modelGroups
    )
      throw new ConflictException(
        'HTTP来源仍有接入、模型或文件夹，请先调整引用和文件夹',
      );
    await this.sources.remove(source);
    this.tokens.clear(id);
    return { deleted: true };
  }
  async getAuth(
    id: string,
    user: DataAccessUserContext,
  ): Promise<PublicSourceAuth> {
    return this.redact((await this.find(id, user)).authConfig || emptyAuth());
  }
  private redact(config: SourceAuth): PublicSourceAuth {
    return {
      ...config,
      apiKey: '',
      apiKeyConfigured: Boolean(config.apiKey),
      authParams: config.authParams.map((param) => ({
        ...param,
        value: '',
        valueConfigured: Boolean(param.value),
      })),
    };
  }
  private mergeAuth(previous: SourceAuth, dto: SourceAuthDto): SourceAuth {
    const ids = dto.authParams.map((param) => param.id).filter(Boolean);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('认证参数标识不能重复');
    const config: SourceAuth = {
      ...previous,
      mode: dto.mode,
      authUrl: dto.authUrl?.trim() || '',
      requestMethod: dto.requestMethod,
      bodyType: dto.bodyType,
      tokenKey: dto.tokenKey,
      tokenExpiry: dto.tokenExpiry,
      apiKey: dto.clearApiKey ? '' : dto.apiKey || previous.apiKey,
      authParams: dto.authParams.map((param) => ({
        id: param.id || randomUUID(),
        name: param.name.trim(),
        location: param.location,
        encoding: param.encoding,
        value: param.clearValue
          ? ''
          : param.value ||
            previous.authParams.find((old) => old.id === param.id)?.value ||
            '',
      })),
    };
    for (const param of config.authParams) {
      if (
        !param.name ||
        /[\r\n\0]/.test(param.name) ||
        (param.location === 'header' &&
          !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(param.name))
      )
        throw new BadRequestException('认证参数名称无效');
      if (/\{\{\s*auth\.[^{}]*\}\}|【apiKey】/.test(param.value))
        throw new BadRequestException('认证请求不能引用尚未取得的ApiKey');
    }
    if (config.mode === 'static' && !config.apiKey)
      throw new BadRequestException('请填写ApiKey');
    if (config.mode === 'exchange') {
      let url: URL;
      try {
        url = new URL(config.authUrl);
      } catch {
        throw new BadRequestException('认证地址格式无效');
      }
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        /\{\{|【apiKey】/.test(config.authUrl)
      )
        throw new BadRequestException('认证地址仅支持固定HTTP/HTTPS地址');
      if (!config.tokenKey.trim())
        throw new BadRequestException('请填写Token响应路径');
    }
    return config;
  }
  async saveAuth(id: string, dto: SourceAuthDto, user: DataAccessUserContext) {
    const source = await this.find(id, user);
    source.authConfig = this.mergeAuth(source.authConfig || emptyAuth(), dto);
    await this.sources.update(source.id, { authConfig: source.authConfig });
    this.tokens.clear(id);
    return this.redact(source.authConfig);
  }
  async authConfig(
    id: string,
    user: DataAccessUserContext,
    draft?: SourceAuthDto,
  ) {
    const source = await this.find(id, user);
    if (source.status !== 1) throw new BadRequestException('HTTP来源已停用');
    const config = draft
      ? this.mergeAuth(source.authConfig || emptyAuth(), draft)
      : source.authConfig || emptyAuth();
    return config.mode === 'exchange'
      ? config
      : {
          ...config,
          authUrl: '',
          authParams: [],
          apiKey: config.mode === 'static' ? config.apiKey : '',
        };
  }
  async token(
    id: string,
    config: SourceAuth,
    policy: AuthRequestPolicy,
    test = false,
  ) {
    const resolved = {
        ...config,
        apiKey: policy.renderValue(config.apiKey),
        authParams: config.authParams.map((param) => ({
          ...param,
          value: policy.renderValue(param.value),
        })),
      },
      request = () =>
        exchangeToken(resolved, { ...policy, renderValue: (value) => value });
    return test ? request() : this.tokens.get(id, resolved, request);
  }
  async revisions(config: unknown, user: DataAccessUserContext) {
    return Promise.all(
      sourceIds(config)
        .sort()
        .map(async (id) => {
          const source = await this.find(id, user);
          if (source.status !== 1)
            throw new BadRequestException('HTTP来源已停用');
          return [id, source.revision, source.status];
        }),
    );
  }
}
