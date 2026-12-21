import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { lstat, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { In, Repository } from 'typeorm';
import { ProjectsService } from '../projects/projects.service';
import {
  AGENT_ATTACHMENT_STORAGE_ROOT,
  AGENT_ATTACHMENT_TMP_ROOT,
  MAX_AGENT_ATTACHMENT_BYTES,
  MAX_AGENT_ATTACHMENT_FILES,
  MAX_AGENT_ATTACHMENTS_TOTAL_BYTES,
  MAX_AGENT_VISION_ATTACHMENTS,
  MAX_AGENT_VISION_TOTAL_BYTES,
} from './agent-attachment.constants';
import { AgentAttachmentParserService } from './agent-attachment-parser.service';
import { AgentAttachmentDeferredParserService } from './agent-attachment-deferred-parser.service';
import { AgentConversationAccessService } from './agent-conversation-access.service';
import {
  AgentAttachmentStatus,
  AgentAttachmentType,
  AgentAttachmentOwnerContext,
  ValidatedAgentAttachment,
} from './agent-attachment.types';
import { AgentRunService } from './agent-run.service';
import { AgentUsagePolicyService } from './agent-usage-policy.service';
import { UploadAgentAttachmentsDto } from './dto/agent-attachment.dto';
import { AgentAttachment } from './entities/agent-attachment.entity';

export interface OwnedAgentAttachmentFile {
  attachment: AgentAttachment;
  filePath: string;
}

@Injectable()
export class AgentAttachmentService {
  constructor(
    @InjectRepository(AgentAttachment)
    private readonly attachmentRepository: Repository<AgentAttachment>,
    private readonly parser: AgentAttachmentParserService,
    private readonly deferredParser: AgentAttachmentDeferredParserService,
    private readonly conversationAccess: AgentConversationAccessService,
    private readonly runService: AgentRunService,
    private readonly projectsService: ProjectsService,
    private readonly usagePolicy: AgentUsagePolicyService,
  ) {}

  async uploadMany(
    userId: string,
    files: Express.Multer.File[] | undefined,
    dto: UploadAgentAttachmentsDto,
  ): Promise<AgentAttachment[]> {
    this.assertUploadBatch(files);
    const ownerContext = await this.resolveOwnerContext(userId, dto);
    const validatedFiles: ValidatedAgentAttachment[] = [];
    for (const file of files) {
      this.assertTemporaryPath(file.path);
      validatedFiles.push(await this.parser.validate(file));
    }

    const incomingBytes = files.reduce((total, file) => total + file.size, 0);
    return this.usagePolicy.withUploadQuota(
      userId,
      incomingBytes,
      files.length,
      async () => {
        const attachments: AgentAttachment[] = [];
        try {
          for (const file of validatedFiles) {
            attachments.push(await this.persist(userId, ownerContext, file));
          }
        } catch (error) {
          await this.rollbackPersistedAttachments(attachments);
          throw error;
        }
        this.deferredParser.schedule(attachments);
        return attachments;
      },
    );
  }

  async getOwned(
    userId: string,
    attachmentId: string,
  ): Promise<AgentAttachment> {
    const attachment = await this.attachmentRepository.findOne({
      where: { id: attachmentId, userId },
    });
    if (!attachment) {
      throw new NotFoundException('Agent 附件不存在');
    }
    return attachment;
  }

  /** 校验附件归属、解析状态和项目范围，防止通过 ID 读取其他用户资源。 */
  async getReadyForRun(
    userId: string,
    attachmentIds: string[] | undefined,
    projectId?: string,
  ): Promise<AgentAttachment[]> {
    const uniqueIds = [...new Set(attachmentIds ?? [])];
    if (!uniqueIds.length) return [];
    const attachments = await this.attachmentRepository.find({
      where: { id: In(uniqueIds), userId },
    });
    if (attachments.length !== uniqueIds.length) {
      throw new NotFoundException('Agent 附件不存在');
    }
    for (const attachment of attachments) {
      if (attachment.status !== AgentAttachmentStatus.READY) {
        throw new BadRequestException(
          `附件 ${attachment.originalName} 尚未完成安全解析`,
        );
      }
      if (
        projectId &&
        attachment.projectId &&
        attachment.projectId !== projectId
      ) {
        throw new BadRequestException('附件不属于当前项目');
      }
    }
    const attachmentMap = new Map(
      attachments.map((attachment) => [attachment.id, attachment]),
    );
    return uniqueIds.map((id) => attachmentMap.get(id)!);
  }

  /**
   * 仅把已校验的私有图片转换为模型请求数据，限制数量和总大小，避免 Base64 放大拖垮进程。
   */
  async readVisionDataUrls(
    userId: string,
    attachments: AgentAttachment[],
  ): Promise<string[]> {
    const images = attachments.filter(
      (attachment) => attachment.fileType === AgentAttachmentType.IMAGE,
    );
    const totalBytes = images.reduce(
      (total, attachment) => total + attachment.fileSize,
      0,
    );
    if (
      images.length > MAX_AGENT_VISION_ATTACHMENTS ||
      totalBytes > MAX_AGENT_VISION_TOTAL_BYTES
    ) {
      throw new BadRequestException(
        '单次规划最多使用 3 张图片，合计不超过 15MB',
      );
    }

    const dataUrls: string[] = [];
    for (const image of images) {
      const owned = await this.readOwnedFile(userId, image.id);
      const buffer = await readFile(owned.filePath);
      if (buffer.length !== image.fileSize) {
        throw new InternalServerErrorException('Agent 图片大小校验失败');
      }
      dataUrls.push(
        `data:${image.mimeType};base64,${buffer.toString('base64')}`,
      );
    }
    return dataUrls;
  }

  /** 将一次性上传的附件绑定到 Run；禁止在不同 Run 之间偷换引用。 */
  async bindToRun(
    userId: string,
    runId: string,
    attachments: AgentAttachment[],
  ): Promise<void> {
    for (const attachment of attachments) {
      if (attachment.userId !== userId) {
        throw new NotFoundException('Agent 附件不存在');
      }
      if (attachment.runId && attachment.runId !== runId) {
        throw new BadRequestException('附件已绑定到其他 Agent Run');
      }
      if (attachment.runId !== runId) {
        attachment.runId = runId;
        await this.attachmentRepository.save(attachment);
      }
    }
  }

  async readOwnedFile(
    userId: string,
    attachmentId: string,
  ): Promise<OwnedAgentAttachmentFile> {
    const attachment = await this.attachmentRepository
      .createQueryBuilder('attachment')
      .addSelect('attachment.storageKey')
      .where('attachment.id = :attachmentId', { attachmentId })
      .andWhere('attachment.userId = :userId', { userId })
      .getOne();
    if (!attachment) {
      throw new NotFoundException('Agent 附件不存在');
    }

    try {
      const filePath = this.resolveStoragePath(attachment.storageKey);
      const fileStat = await lstat(filePath);
      if (!fileStat.isFile() || fileStat.isSymbolicLink()) {
        throw new Error('invalid private attachment file');
      }
      return { attachment, filePath };
    } catch (error) {
      if (this.isMissingFileError(error)) {
        throw new NotFoundException('Agent 附件原文件不存在');
      }
      throw new InternalServerErrorException('读取 Agent 附件失败');
    }
  }

  private async persist(
    userId: string,
    context: AgentAttachmentOwnerContext,
    file: ValidatedAgentAttachment,
  ): Promise<AgentAttachment> {
    const id = this.extractTemporaryId(file.temporaryPath);
    const storageKey = `objects/${id}`;
    const storagePath = this.resolveStoragePath(storageKey);
    await this.moveIntoPrivateStorage(file.temporaryPath, storagePath);

    const attachment = this.attachmentRepository.create({
      id,
      userId,
      ...context,
      originalName: file.originalName,
      extension: file.extension,
      mimeType: file.mimeType,
      fileType: file.fileType,
      fileSize: file.fileSize,
      sha256: file.sha256,
      storageKey,
      extractedText: file.extractedText,
      parseError: file.parseError,
      parserVersion: null,
      status: file.status,
    });

    try {
      return await this.attachmentRepository.save(attachment);
    } catch (error) {
      await rm(storagePath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async moveIntoPrivateStorage(source: string, target: string) {
    await mkdir(dirname(target), { recursive: true });
    await rename(source, target);
  }

  private async resolveOwnerContext(
    userId: string,
    dto: UploadAgentAttachmentsDto,
  ): Promise<AgentAttachmentOwnerContext> {
    if (dto.runId) {
      const run = await this.runService.getOwnedRun(userId, dto.runId);
      this.assertSameOptionalId('projectId', dto.projectId, run.projectId);
      this.assertSameOptionalId(
        'conversationId',
        dto.conversationId,
        run.conversationId,
      );
      return {
        projectId: run.projectId,
        conversationId: run.conversationId,
        runId: run.id,
      };
    }

    if (dto.projectId) {
      await this.projectsService.findOneAccessibleByUser(dto.projectId, userId);
    }
    if (dto.conversationId) {
      await this.conversationAccess.assertOwned(userId, dto.conversationId);
    }
    return {
      projectId: dto.projectId ?? null,
      conversationId: dto.conversationId ?? null,
      runId: null,
    };
  }

  private assertUploadBatch(
    files: Express.Multer.File[] | undefined,
  ): asserts files is Express.Multer.File[] {
    if (!files?.length) {
      throw new BadRequestException('请至少上传一个附件');
    }
    if (files.length > MAX_AGENT_ATTACHMENT_FILES) {
      throw new BadRequestException('单次最多上传 5 个附件');
    }
    const totalBytes = files.reduce((total, file) => total + file.size, 0);
    if (
      files.some(
        (file) => file.size < 1 || file.size > MAX_AGENT_ATTACHMENT_BYTES,
      ) ||
      totalBytes > MAX_AGENT_ATTACHMENTS_TOTAL_BYTES
    ) {
      throw new BadRequestException('附件必须满足单个 10MB、总计 50MB 限制');
    }
  }

  private assertSameOptionalId(
    field: string,
    requested: string | undefined,
    actual: string | null,
  ) {
    if (requested && requested !== actual) {
      throw new BadRequestException(`${field} 与 Agent Run 不一致`);
    }
  }

  private assertTemporaryPath(filePath: string) {
    this.assertContainedPath(AGENT_ATTACHMENT_TMP_ROOT, filePath);
    this.extractTemporaryId(filePath);
  }

  private extractTemporaryId(filePath: string): string {
    const relativePath = relative(AGENT_ATTACHMENT_TMP_ROOT, resolve(filePath));
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        relativePath,
      )
    ) {
      throw new BadRequestException('附件临时文件名非法');
    }
    return relativePath;
  }

  private resolveStoragePath(storageKey: string): string {
    const absolutePath = resolve(AGENT_ATTACHMENT_STORAGE_ROOT, storageKey);
    this.assertContainedPath(AGENT_ATTACHMENT_STORAGE_ROOT, absolutePath);
    return absolutePath;
  }

  private assertContainedPath(root: string, filePath: string) {
    const relativePath = relative(root, resolve(filePath));
    if (
      !relativePath ||
      relativePath.startsWith(`..${sep}`) ||
      relativePath === '..' ||
      isAbsolute(relativePath)
    ) {
      throw new BadRequestException('Agent 附件路径非法');
    }
  }

  private isMissingFileError(error: unknown): boolean {
    return (
      error instanceof Error &&
      'code' in error &&
      (error as NodeJS.ErrnoException).code === 'ENOENT'
    );
  }

  private async rollbackPersistedAttachments(
    attachments: AgentAttachment[],
  ): Promise<void> {
    await Promise.allSettled(
      attachments.map(async (attachment) => {
        await this.attachmentRepository.delete({ id: attachment.id });
        await rm(this.resolveStoragePath(attachment.storageKey), {
          force: true,
        });
      }),
    );
  }
}
