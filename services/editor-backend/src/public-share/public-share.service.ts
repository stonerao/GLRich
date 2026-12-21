import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type EntityManager } from 'typeorm';
import { dataBlueprintOutputSchema } from '@w3d/contracts/schemas';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { withoutDraftBiSource } from '../project-releases/draft-bi-source';
import { withoutRetiredMapConfiguration } from '../project-releases/retired-components';
import { Project } from '../projects/entities/project.entity';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import {
  admitShareToken,
  assertShareRead,
  hashShareToken,
  hasShareCredential,
} from '../project-shares/access';
import { DataAccessService } from '../data-access/data-access.service';
import { DataAccessAnalysisService } from '../data-access/analysis/service';
import { DataModelQueryService } from '../data-model/query/service';
import { ExecuteDataAccessDto } from '../data-access/dto/data-access.dto';
import { ApiCompatRemoteControlService } from '../api-compat/services/api-compat-remote-control.service';
import { authorizePublishedAnalysis } from './analysis-policy';
import { authorizeCameraRequest, publishedCameraPolicy, type PublishedCameraPolicy } from './camera-policy';
import {
  collectPublishedSceneAccessCodes,
  projectPublicStandaloneScene,
  readStandaloneScene,
  publishedFixedDataAccessKey,
  publishedBlueprintAccessKey,
} from './scene-data';

type PublishedDataReferences = {
  accessCodes: Set<string>;
  accessBlueprintOutputs: Set<string>;
  fixedDataAccesses: Set<string>;
  modelIds: Set<string>;
  cameraPolicies: Map<string, PublishedCameraPolicy[]>;
};

type DemoControlSendDto = {
  type?: 'business' | 'event';
  demoSessionId?: string;
  demoIdleTimeoutMs?: number;
  demoIdleTimeoutMinutes?: number;
  sourcePageUid?: string;
  command?: string;
  params?: Record<string, any>;
  targetPageUid?: string;
  targetComponentId?: string;
  targetTriggerKey?: string;
  pageId?: string;
  componentId?: string;
  componentAction?: string;
  action?: string;
  eventData?: any;
};

@Injectable()
export class PublicShareService {
  private readonly releaseDataReferenceCache = new Map<
    string,
    PublishedDataReferences
  >();

  constructor(
    @InjectRepository(ProjectShare)
    private readonly projectShareRepository: Repository<ProjectShare>,
    @InjectRepository(ProjectReleasePage)
    private readonly releasePageRepository: Repository<ProjectReleasePage>,
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    private readonly dataAccessService: DataAccessService,
    private readonly remoteControlService: ApiCompatRemoteControlService,
    private readonly dataModelQueries: DataModelQueryService,
    private readonly analysisQueries: DataAccessAnalysisService,
  ) {}

  async getShareProject(shareCode: string, shareToken?: string) {
    return this.projectShareRepository.manager.transaction(async (manager) => {
      const share = await this.findActiveShare(shareCode, manager);
      this.assertShareAccessible(share, shareToken);
      this.checkShareToken(share, shareToken);

      const project = await manager
        .withRepository(this.projectRepository)
        .findOne({
          where: { id: share.projectId },
        });
      const release = await manager
        .getRepository(ProjectRelease)
        .findOne({
          where: { id: share.releaseId, projectId: share.projectId },
        });
      if (!release) throw new NotFoundException('Release not found');

      const pages = await manager
        .withRepository(this.releasePageRepository)
        .find({
          where: { releaseId: share.releaseId },
          order: { sortOrder: 'ASC', createdAt: 'ASC' },
        });
      const nativeScene = readStandaloneScene(release.projectType, release.configSnapshot);
      if (release.projectType === '3d' && !nativeScene && !pages.length) {
        throw new NotFoundException('发布版本没有可查看的三维场景');
      }
      const publishedSceneName = typeof nativeScene?.name === 'string' ? nativeScene.name.trim() : '';
      const admittedToken =
        shareToken && hasShareCredential(share, hashShareToken(shareToken))
          ? shareToken
          : globalThis.crypto.randomUUID();
      if (!hasShareCredential(share, hashShareToken(admittedToken), true)) {
        await manager.update(ProjectShare, share.id, {
          visitCount: share.visitCount + 1,
          tokens: admitShareToken(share, admittedToken),
        });
      }

      return {
        shareCode: share.shareCode,
        shareToken: admittedToken,
        projectId: share.projectId,
        releaseId: share.releaseId,
        projectName:
          publishedSceneName ||
          project?.name ||
          release.configSnapshot?.projectName ||
          share.shareName ||
          '已删除工程',
        description:
          project?.description || release.configSnapshot?.description || '',
        pageFolders: release.pageFolders || [],
        hasPassword: share.hasPassword === 1,
        routeNavConfig: share.routeNavConfig || null,
        ...(nativeScene ? { sceneData: projectPublicStandaloneScene(nativeScene) } : {}),
        pages: pages.map((page) => ({
          pageUid: page.pageUid,
          pageName: page.pageName,
          sourcePageId: page.sourcePageId,
          pageCode: page.pageCode,
          description: page.description,
          folderId: page.folderId,
          sortOrder: page.sortOrder,
          width: page.width,
          height: page.height,
          backgroundColor: page.backgroundColor,
          backgroundImage: page.backgroundImage,
          isHome: page.isHome === 1,
          id: page.id,
          projectId: page.projectId,
          pageRole: this.normalizePageRole((page as any).pageRole),
          parentPageUid: page.parentPageUid,
          defaultChildPageUid: page.defaultChildPageUid,
        })),
      };
    });
  }
  async getSharePage(shareCode: string, pageUid: string, shareToken?: string) {
    const share = await this.findActiveShare(shareCode);
    assertShareRead(share, hashShareToken(shareToken));

    const page = await this.releasePageRepository.findOne({
      where: { releaseId: share.releaseId, pageUid },
    });
    if (!page) {
      throw new NotFoundException('Page not found');
    }

    return {
      pageUid: page.pageUid,
      pageName: page.pageName,
      sourcePageId: page.sourcePageId,
      pageCode: page.pageCode,
      description: page.description,
      folderId: page.folderId,
      sortOrder: page.sortOrder,
      isHome: page.isHome === 1,
      width: page.width,
      height: page.height,
      backgroundColor: page.backgroundColor,
      backgroundImage: page.backgroundImage,
      id: page.id,
      projectId: page.projectId,
      pageRole: this.normalizePageRole((page as any).pageRole),
      parentPageUid: page.parentPageUid,
      defaultChildPageUid: page.defaultChildPageUid,
      publishedContentJson: withoutRetiredMapConfiguration(withoutDraftBiSource(page.contentJson || '')),
      releaseId: share.releaseId,
    };
  }

  async checkShare(shareCode: string, shareToken?: string) {
    const share = await this.projectShareRepository.findOne({
      where: { shareCode },
    });
    if (!share) {
      return {
        valid: false,
        hasPassword: false,
        isExpired: false,
        isDisabled: false,
        isOverLimit: false,
        message: 'Share not found',
        reasonCode: 'SHARE_NOT_FOUND',
      };
    }

    const flags = this.getShareFlags(share, shareToken);
    return {
      valid: !flags.isExpired && !flags.isDisabled && !flags.isOverLimit,
      hasPassword: share.hasPassword === 1,
      ...flags,
      message: flags.isExpired
        ? 'Share expired'
        : flags.isDisabled
          ? 'Share disabled'
          : flags.isOverLimit
            ? 'Share visit limit reached'
            : 'Share is valid',
    };
  }

  async verifySharePassword(shareCode: string, password: string) {
    const share = await this.findActiveShare(shareCode);
    this.assertShareAccessible(share);

    return {
      success: share.password === (password || ''),
    };
  }

  async getShareToken(shareCode: string, password: string) {
    return this.projectShareRepository.manager.transaction(async (manager) => {
      const share = await this.findActiveShare(shareCode, manager);
      this.assertShareAccessible(share);

      if (share.hasPassword === 1 && share.password !== (password || '')) {
        throw new ForbiddenException('Invalid password');
      }

      const token = globalThis.crypto.randomUUID();
      await manager.update(ProjectShare, share.id, {
        tokens: [...(share.tokens || []), token].slice(-20),
      });

      return {
        shareToken: token,
      };
    });
  }
  async executeDataAccess(
    shareCode: string,
    shareToken: string | undefined,
    dto: ExecuteDataAccessDto,
  ) {
    if (dto.previewConfig) {
      throw new BadRequestException('公共分享不允许覆盖数据接入配置');
    }
    const share = await this.findActiveShare(shareCode);
    assertShareRead(share, hashShareToken(shareToken));
    const references = dto.accessId || dto.blueprintOutput
      ? await this.releaseDataReferences(share.releaseId)
      : await this.assertReleaseAllowsDataReference(share.releaseId, 'accessCodes', dto.accessCode);
    const blueprintOutput = dto.blueprintOutput && dataBlueprintOutputSchema.safeParse(dto.blueprintOutput);
    if (blueprintOutput && !blueprintOutput.success)
      throw new BadRequestException('蓝图输出选择无效');
    if (dto.accessId && !references.fixedDataAccesses.has(publishedFixedDataAccessKey(dto.accessId, dto.accessCode, dto.params, dto.completeResult === true, blueprintOutput?.data))) {
      throw new ForbiddenException('当前发布版本未授权该固定数据接入、参数或读取方式');
    }
    if (!dto.accessId && blueprintOutput?.data && !references.accessBlueprintOutputs.has(publishedBlueprintAccessKey(dto.accessCode, blueprintOutput.data)))
      throw new ForbiddenException('当前发布版本未授权该蓝图输出');

    const project = await this.projectRepository.findOne({
      where: { id: share.projectId },
    });
    try {
      const policies = references.cameraPolicies.get(dto.accessCode.trim());
      const request = policies ? { ...dto, params: authorizeCameraRequest(policies, dto.params) } : dto;
      const result = await this.dataAccessService.execute(request, {
        id: project?.userId || share.createdBy,
        isSuperAdmin: false,
      });
      return { data: result.data as unknown, total: result.total,
        ...(result.blueprintOutputApplied ? { blueprintOutputApplied: true } : {}),
        ...(result.complete !== undefined ? { complete: result.complete } : {}),
        ...(result.completeLimit !== undefined ? { completeLimit: result.completeLimit } : {}) };
    } catch (error) {
      if (error && typeof error === 'object') {
        const safeError = error as Record<string, unknown>;
        delete safeError.debug;
        delete safeError.httpDebug;
      }
      throw error;
    }
  }

  async queryDataModel(
    shareCode: string,
    shareToken: string | undefined,
    modelId: string,
    input: unknown,
  ) {
    const share = await this.findActiveShare(shareCode);
    assertShareRead(share, hashShareToken(shareToken));
    const references = await this.assertReleaseAllowsDataReference(
      share.releaseId,
      'modelIds',
      modelId,
    );
    const project = await this.projectRepository.findOne({
      where: { id: share.projectId },
    });
    return this.dataModelQueries.query(modelId, input, {
      id: project?.userId || share.createdBy,
      isSuperAdmin: false,
    }, new Set(references.cameraPolicies.keys()));
  }

  async queryPublishedAnalysis(shareCode: string, shareToken: string | undefined, pageUid: string, componentId: string, input: unknown) {
    const share = await this.findActiveShare(shareCode);
    assertShareRead(share, hashShareToken(shareToken));
    const page = await this.releasePageRepository.findOne({ where: { releaseId: share.releaseId, pageUid }, select: ['contentJson'] });
    if (!page) throw new NotFoundException('发布页面不存在');
    const request = authorizePublishedAnalysis(this.parseContentJson(page.contentJson), componentId, input);
    const references = await this.releaseDataReferences(share.releaseId);
    if (references.cameraPolicies.has(request.accessCode.trim()))
      throw new ForbiddenException('摄像头接入不能通过公开分析查询访问');
    const project = await this.projectRepository.findOne({ where: { id: share.projectId } });
    return this.analysisQueries.query(request.accessCode, request, { id: project?.userId || share.createdBy, isSuperAdmin: false });
  }

  async sendDemoControlCommand(
    shareCode: string,
    shareToken: string | undefined,
    dto: DemoControlSendDto,
  ) {
    const share = await this.findActiveShare(shareCode);
    assertShareRead(share, hashShareToken(shareToken));

    const demoSessionId = String(dto.demoSessionId || '').trim();
    const demoIdleTimeoutMs = this.normalizeDemoIdleTimeoutMs(
      dto.demoIdleTimeoutMs,
      dto.demoIdleTimeoutMinutes,
    );
    const sourcePageUid = String(dto.sourcePageUid || '').trim();
    const controlType = dto.type === 'business' || dto.command ? 'business' : 'event';

    if (!demoSessionId || !sourcePageUid) {
      throw new BadRequestException('demoSessionId/sourcePageUid 不能为空');
    }

    const pages = await this.releasePageRepository.find({
      where: { releaseId: share.releaseId },
    });
    const sourcePage = pages.find((page) => page.pageUid === sourcePageUid);

    if (!sourcePage || this.normalizePageRole((sourcePage as any).pageRole) !== 'control') {
      throw new ForbiddenException('来源页面不是操作页');
    }

    if (controlType === 'business') {
      const command = String(dto.command || '').trim();
      if (!command) {
        throw new BadRequestException('command 不能为空');
      }
      if (!['prevPage', 'nextPage', 'switchToPage'].includes(command)) {
        throw new BadRequestException('不支持的业务指令');
      }

      const commandParams = { ...(dto.params || {}) };
      let targetPageUid = '';
      if (command === 'switchToPage') {
        const rawTargetPage = String(
          commandParams.targetPageUid ||
            commandParams.pageUid ||
            commandParams.pageName ||
            dto.targetPageUid ||
            dto.pageId ||
            '',
        ).trim();
        if (!rawTargetPage) {
          throw new BadRequestException('switchToPage 需要目标页面');
        }

        const targetPage = pages.find(
          (page) => page.pageUid === rawTargetPage || page.pageName === rawTargetPage,
        );
        if (!targetPage) {
          throw new NotFoundException('目标页面不存在');
        }
        if (this.normalizePageRole((targetPage as any).pageRole) === 'control') {
          throw new BadRequestException('目标页面不能是操作页');
        }

        const targetContent = this.parseContentJson(targetPage.contentJson);
        if (!this.isDemoModeEnabled(targetContent)) {
          throw new ForbiddenException('目标页面未开启演示模式');
        }

        targetPageUid = targetPage.pageUid;
        commandParams.pageName = targetPage.pageUid;
        commandParams.pageUid = targetPage.pageUid;
        commandParams.targetPageUid = targetPage.pageUid;
      }

      const result = await this.remoteControlService.acceptMessage({
        type: 'business',
        projectId: share.projectId,
        shareCode: share.shareCode,
        releaseId: share.releaseId,
        demoSessionId,
        demoIdleTimeoutMs,
        sourcePageUid,
        command,
        params: commandParams,
        targetPageUid: targetPageUid || undefined,
        timestamp: Date.now(),
      });

      return {
        accepted: true,
        delivered: result.delivered,
        executed: result.delivered > 0,
        failed: result.delivered > 0 ? null : 'NO_DISPLAY_CLIENT',
        demoSessionId,
        demoIdleTimeoutMs,
      };
    }

    const targetPageUid = String(dto.targetPageUid || dto.pageId || '').trim();
    const targetComponentId = String(dto.targetComponentId || dto.componentId || '').trim();
    const targetTriggerKey = String(
      dto.targetTriggerKey || dto.componentAction || dto.action || '',
    ).trim();

    if (!targetPageUid || !targetComponentId || !targetTriggerKey) {
      throw new BadRequestException('targetPageUid/targetComponentId/targetTriggerKey 不能为空');
    }

    const targetPage = pages.find((page) => page.pageUid === targetPageUid);
    if (!targetPage) {
      throw new NotFoundException('目标页面不存在');
    }

    if (this.normalizePageRole((targetPage as any).pageRole) === 'control') {
      throw new BadRequestException('目标页面不能是操作页');
    }

    const targetContent = this.parseContentJson(targetPage.contentJson);
    if (!this.isDemoModeEnabled(targetContent)) {
      throw new ForbiddenException('目标页面未开启演示模式');
    }

    const targetComponent = this.findComponentById(
      this.getContentComponentList(targetContent),
      targetComponentId,
    );
    if (!targetComponent) {
      throw new NotFoundException('目标组件不存在');
    }

    if (!this.hasBaseEvent(targetComponent, targetTriggerKey)) {
      throw new BadRequestException('目标组件事件不存在');
    }

    const result = await this.remoteControlService.acceptMessage({
      type: 'event',
      projectId: share.projectId,
      shareCode: share.shareCode,
      releaseId: share.releaseId,
      demoSessionId,
      demoIdleTimeoutMs,
      sourcePageUid,
      pageId: targetPageUid,
      targetPageUid,
      componentId: targetComponentId,
      targetComponentId,
      componentAction: targetTriggerKey,
      targetTriggerKey,
      eventData: {
        ...(dto.eventData || {}),
        remoteControlSource: 'share',
        demoSessionId,
      },
      timestamp: Date.now(),
    });

    return {
      accepted: true,
      delivered: result.delivered,
      executed: result.delivered > 0,
      failed: result.delivered > 0 ? null : 'NO_DISPLAY_CLIENT',
      demoSessionId,
      demoIdleTimeoutMs,
    };
  }

  private normalizeDemoIdleTimeoutMs(value?: number, minutes?: number) {
    const fallback = 60 * 60 * 1000;
    const numeric = Number(value || 0) || Number(minutes || 0) * 60 * 1000 || fallback;
    if (!Number.isFinite(numeric) || numeric <= 0) {
      return fallback;
    }
    return Math.min(24 * 60 * 60 * 1000, Math.max(60 * 1000, Math.round(numeric)));
  }

  private async findActiveShare(shareCode: string, manager?: EntityManager) {
    // 计数和令牌写入先锁住当前分享，再检查权限与限额，避免旧读取复活已删除记录。
    const repository = manager
      ? manager.withRepository(this.projectShareRepository)
      : this.projectShareRepository;
    const initial = await repository.findOne({
      where: { shareCode, status: 1 },
    });
    const share =
      initial && manager
        ? await manager.withRepository(this.projectShareRepository).findOne({
            where: { id: initial.id, status: 1 },
            lock: { mode: 'pessimistic_write' },
          })
        : initial;
    if (!share) {
      throw new NotFoundException('Share not found');
    }

    return share;
  }
  private assertShareAccessible(share: ProjectShare, shareToken?: string) {
    const flags = this.getShareFlags(share, shareToken);
    if (flags.isDisabled) {
      throw new ForbiddenException('Share disabled');
    }
    if (flags.isExpired) {
      throw new ForbiddenException('Share expired');
    }
    if (flags.isOverLimit) {
      throw new ForbiddenException('Share visit limit reached');
    }
  }

  private checkShareToken(share: ProjectShare, shareToken?: string) {
    if (share.hasPassword !== 1) {
      return;
    }

    if (!hasShareCredential(share, hashShareToken(shareToken))) {
      throw new UnauthorizedException('Invalid share token');
    }
  }

  private async assertReleaseAllowsDataReference(
    releaseId: string,
    kind: 'accessCodes' | 'modelIds',
    reference: string,
  ): Promise<PublishedDataReferences> {
    const references = await this.releaseDataReferences(releaseId);
    if (!references[kind].has(reference.trim())) {
      throw new ForbiddenException(
        kind === 'modelIds'
          ? '当前发布版本未授权该数据模型'
          : '当前发布版本未授权该数据接入',
      );
    }
    return references;
  }

  private async releaseDataReferences(releaseId: string): Promise<PublishedDataReferences> {
    let references = this.releaseDataReferenceCache.get(releaseId);
    if (!references) {
      const pages = await this.releasePageRepository.find({
        where: { releaseId },
        select: ['contentJson'],
      });
      const collected: PublishedDataReferences = {
        accessCodes: new Set(),
        accessBlueprintOutputs: new Set(),
        fixedDataAccesses: new Set(),
        modelIds: new Set(),
        cameraPolicies: new Map(),
      };
      pages.forEach((page) => {
        const content: unknown = this.parseContentJson(page.contentJson);
        const global = this.asRecord(
          this.asRecord(content).requestGlobalConfig,
        );
        this.collectPublishedDataReferences(
          this.getContentComponentListSafe(content),
          collected,
          Array.isArray(global.requestDataPond) ? global.requestDataPond : [],
          Array.isArray(global.projectDataSources) ? global.projectDataSources : [],
        );
      });
      const nativeRelease = await this.projectShareRepository.manager
        .getRepository(ProjectRelease)
        .findOne({
          where: { id: releaseId, projectType: '3d' },
          select: { projectType: true, configSnapshot: true },
        });
      const nativeScene = nativeRelease && readStandaloneScene(nativeRelease.projectType, nativeRelease.configSnapshot);
      if (nativeScene) {
        collectPublishedSceneAccessCodes(
          projectPublicStandaloneScene(nativeScene),
          collected.accessCodes,
          collected.fixedDataAccesses,
        );
      }
      if (this.releaseDataReferenceCache.size >= 100) {
        const oldestKey: unknown = this.releaseDataReferenceCache
          .keys()
          .next().value;
        if (typeof oldestKey === 'string') {
          this.releaseDataReferenceCache.delete(oldestKey);
        }
      }
      references = collected;
      this.releaseDataReferenceCache.set(releaseId, collected);
    }

    return references;
  }

  private collectPublishedDataReferences(
    componentList: unknown[],
    result: PublishedDataReferences,
    dataPonds: unknown[] = [],
    projectSources: unknown[] = [],
  ): void {
    for (const value of componentList) {
      const component = this.asRecord(value);
      const componentKey = component.key || this.asRecord(component.chartConfig).key;
      let request = this.asRecord(component.request);
      const mode = Number(request.requestDataType);
      const sharedOutput = mode === 2 || mode === 5 ? request.accessBlueprintOutput : undefined;
      if (mode === 5) {
        const source = projectSources.map(item => this.asRecord(item)).find(item => item.id === request.projectDataSourceId);
        request = this.asRecord(source?.request);
      } else if (mode === 2) {
        const pondId = request.requestDataPondId;
        const pond =
          typeof pondId === 'string' && pondId
            ? dataPonds
                .map((value) => this.asRecord(value))
                .find((value) => value.dataPondId === pondId)
            : undefined;
        request = this.asRecord(pond?.dataPondRequestConfig);
      }
      const dataAccessConfig = this.asRecord(request.dataAccessConfig);
      if (request.requestDataType === 4 || request.requestDataType === '4') {
        const rawAccessCode =
          dataAccessConfig.accessCode || request.requestDataAccessCode;
        const accessCode =
          typeof rawAccessCode === 'string' ? rawAccessCode.trim() : '';
        const override = sharedOutput !== undefined ? sharedOutput : dataAccessConfig.blueprintOutput;
        const output = override === undefined ? undefined : dataBlueprintOutputSchema.safeParse(override);
        if (accessCode && output?.success !== false && Object.hasOwn(dataAccessConfig, 'fixedBinding')) {
          const fixed = this.asRecord(dataAccessConfig.fixedBinding);
          if (typeof fixed.id === 'string' && fixed.id) {
            const parameters = this.asRecord(dataAccessConfig.parameters), option = this.asRecord(component.option);
            result.fixedDataAccesses.add(publishedFixedDataAccessKey(fixed.id, accessCode, parameters, false, output?.data));
            const period = (componentKey === 'IndicatorCard' || componentKey === 'LineCommon') && option.comparisonMode === 'period';
            const analysisTable = componentKey === 'TablesBasic' && fixed.analysisTable === true &&
              (option.analysisMode === 'records' || option.analysisMode === 'detail') && !this.asRecord(option.biQuery).enabled;
            if ((period || analysisTable) && option.dataMode === 'bound' && fixed.completeResult === true) {
              result.fixedDataAccesses.add(publishedFixedDataAccessKey(fixed.id, accessCode, parameters, true, output?.data));
            }
          }
        } else if (accessCode && output?.success !== false) {
          if (output?.data) result.accessBlueprintOutputs.add(publishedBlueprintAccessKey(accessCode, output.data));
          else result.accessCodes.add(accessCode);
        }
      }
      if (Number(request.requestDataType) === 3) {
        const modelId = this.asRecord(request.dataModelConfig).modelId;
        if (typeof modelId === 'string' && modelId.trim())
          result.modelIds.add(modelId.trim());
      }
      if (componentKey === 'W3DEditor') {
        collectPublishedSceneAccessCodes(
          this.asRecord(component.option).projectData,
          result.accessCodes,
          result.fixedDataAccesses,
        );
      }
      if (componentKey === 'CameraGateway') {
        const gateway = this.asRecord(
          this.asRecord(component.option).cameraGateway,
        );
        const accessCode = this.asRecord(gateway.access).accessCode;
        if (typeof accessCode === 'string' && accessCode.trim()) {
          const code = accessCode.trim();
          result.accessCodes.add(code);
          const policies = result.cameraPolicies.get(code) || [];
          policies.push(publishedCameraPolicy(gateway));
          result.cameraPolicies.set(code, policies);
        }
      }
      if (componentKey === 'SvgMap3D') {
        const layers = this.asRecord(this.asRecord(component.option).svgMap3D)
          .layers;
        for (const value of Array.isArray(layers) ? layers : []) {
          const binding = this.asRecord(this.asRecord(value).dataBinding);
          if (
            binding.sourceType === 'model' &&
            typeof binding.modelId === 'string' &&
            binding.modelId.trim()
          )
            result.modelIds.add(binding.modelId.trim());
        }
      }
      const groupList: unknown[] = Array.isArray(component.groupList)
        ? component.groupList
        : [];
      const childrenList: unknown[] = Array.isArray(component.childrenList)
        ? component.childrenList
        : [];
      this.collectPublishedDataReferences(
        [...groupList, ...childrenList],
        result,
        dataPonds,
        projectSources,
      );
    }
  }

  private getContentComponentListSafe(content: unknown): unknown[] {
    const record = this.asRecord(content);
    if (Array.isArray(record.componentList)) return record.componentList;
    if (Array.isArray(record.components)) return record.components;
    return [];
  }

  private asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  private getShareFlags(share: ProjectShare, shareToken?: string) {
    const now = Date.now();
    const expireAt = share.expireTime ? new Date(share.expireTime).getTime() : 0;

    return {
      isExpired: Boolean(expireAt && expireAt <= now),
      isDisabled: Number(share.status) !== 1,
      isOverLimit: Boolean(
        share.maxVisitCount &&
          share.visitCount >= share.maxVisitCount &&
          !hasShareCredential(share, hashShareToken(shareToken), true),
      ),
    };
  }

  private normalizePageRole(value: unknown): 'display' | 'control' {
    return value === 'control' ? 'control' : 'display';
  }

  private parseContentJson(contentJson?: string | null) {
    if (!contentJson) {
      return {};
    }

    try {
      return JSON.parse(contentJson);
    } catch {
      return {};
    }
  }

  private isDemoModeEnabled(content: any) {
    return Boolean(content?.editCanvasConfig?.demoMode?.enabled);
  }

  private getContentComponentList(content: any) {
    if (Array.isArray(content?.componentList)) {
      return content.componentList;
    }
    if (Array.isArray(content?.components)) {
      return content.components;
    }
    return [];
  }

  private findComponentById(componentList: any[], componentId: string): any | null {
    for (const component of componentList || []) {
      if (!component) {
        continue;
      }
      if (component.id === componentId || component.uuid === componentId) {
        return component;
      }
      const children = [
        ...(Array.isArray(component.groupList) ? component.groupList : []),
        ...(Array.isArray(component.childrenList) ? component.childrenList : []),
      ];
      const matched = this.findComponentById(children, componentId);
      if (matched) {
        return matched;
      }
    }
    return null;
  }

  private hasBaseEvent(component: any, triggerKey: string) {
    const baseEvent = component?.events?.baseEvent;
    return Boolean(baseEvent && Object.prototype.hasOwnProperty.call(baseEvent, triggerKey));
  }
}
