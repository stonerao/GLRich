import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Request,
  Res,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import { ok } from '../api-compat/api-response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  AgentAttachmentContentLengthInterceptor,
  AgentAttachmentTempCleanupInterceptor,
} from './agent-attachment.interceptors';
import { AgentAttachmentService } from './agent-attachment.service';
import { agentAttachmentMulterOptions } from './agent-attachment-upload';
import { UploadAgentAttachmentsDto } from './dto/agent-attachment.dto';
import { AgentAttachment } from './entities/agent-attachment.entity';

type AuthenticatedAgentRequest = {
  user: { id: string };
};

@Controller('api/agent/attachments')
@UseGuards(JwtAuthGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  }),
)
export class AgentAttachmentsController {
  constructor(private readonly attachmentService: AgentAttachmentService) {}

  @Post()
  @HttpCode(200)
  @UseInterceptors(
    AgentAttachmentContentLengthInterceptor,
    AgentAttachmentTempCleanupInterceptor,
    FilesInterceptor('files', 5, agentAttachmentMulterOptions),
  )
  async upload(
    @Request() request: AuthenticatedAgentRequest,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @Body() dto: UploadAgentAttachmentsDto,
  ) {
    const attachments = await this.attachmentService.uploadMany(
      request.user.id,
      files,
      dto,
    );
    return ok({ items: attachments.map((item) => this.toView(item)) });
  }

  @Get(':attachmentId')
  async detail(
    @Request() request: AuthenticatedAgentRequest,
    @Param('attachmentId', new ParseUUIDPipe()) attachmentId: string,
  ) {
    const attachment = await this.attachmentService.getOwned(
      request.user.id,
      attachmentId,
    );
    return ok(this.toView(attachment));
  }

  @Get(':attachmentId/file')
  async download(
    @Request() request: AuthenticatedAgentRequest,
    @Param('attachmentId', new ParseUUIDPipe()) attachmentId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { attachment, filePath } = await this.attachmentService.readOwnedFile(
      request.user.id,
      attachmentId,
    );
    const fallbackName = attachment.originalName.replace(/[^\x20-\x7e]/g, '_');
    response.setHeader('Content-Type', attachment.mimeType);
    response.setHeader('Content-Length', String(attachment.fileSize));
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${fallbackName.replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
    );
    return new StreamableFile(createReadStream(filePath));
  }

  private toView(attachment: AgentAttachment) {
    return {
      id: attachment.id,
      projectId: attachment.projectId,
      conversationId: attachment.conversationId,
      runId: attachment.runId,
      originalName: attachment.originalName,
      extension: attachment.extension,
      mimeType: attachment.mimeType,
      fileType: attachment.fileType,
      fileSize: attachment.fileSize,
      sha256: attachment.sha256,
      status: attachment.status,
      extractedTextLength: attachment.extractedText?.length ?? 0,
      parseError: attachment.parseError,
      parserVersion: attachment.parserVersion,
      createdAt: attachment.createdAt,
      updatedAt: attachment.updatedAt,
    };
  }
}
