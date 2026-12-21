import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Request,
  StreamableFile,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Readable } from 'node:stream';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ConfirmAIModelingJobDto,
  RefineAIModelingJobDto,
  SaveAIModelingJobDto,
} from './dto/action.dto';
import { CreateAIModelingJobDto } from './dto/create.dto';
import { AIModelingService } from './service';

type AuthenticatedRequest = { user: { id: string } };

@ApiTags('AI建模')
@ApiBearerAuth('JWT-auth')
@Controller('w3d-api/ai-modeling')
@UseGuards(JwtAuthGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class AIModelingController {
  constructor(private readonly modelingService: AIModelingService) {}

  @Post('jobs')
  async create(
    @Request() request: AuthenticatedRequest,
    @Body() dto: CreateAIModelingJobDto,
  ) {
    return {
      success: true,
      data: await this.modelingService.create(request.user.id, dto),
    };
  }

  @Get('jobs/:jobId')
  async detail(
    @Request() request: AuthenticatedRequest,
    @Param('jobId') jobId: string,
  ) {
    return {
      success: true,
      data: await this.modelingService.findOwned(request.user.id, jobId),
    };
  }

  @Post('jobs/:jobId/confirm')
  async confirm(
    @Request() request: AuthenticatedRequest,
    @Param('jobId') jobId: string,
    @Body() dto: ConfirmAIModelingJobDto,
  ) {
    return {
      success: true,
      data: await this.modelingService.confirm(request.user.id, jobId, dto),
    };
  }

  @Post('jobs/:jobId/refine')
  async refine(
    @Request() request: AuthenticatedRequest,
    @Param('jobId') jobId: string,
    @Body() dto: RefineAIModelingJobDto,
  ) {
    return {
      success: true,
      data: await this.modelingService.refine(request.user.id, jobId, dto),
    };
  }

  @Post('jobs/:jobId/cancel')
  async cancel(
    @Request() request: AuthenticatedRequest,
    @Param('jobId') jobId: string,
  ) {
    return {
      success: true,
      data: await this.modelingService.cancel(request.user.id, jobId),
    };
  }

  @Post('jobs/:jobId/save')
  async save(
    @Request() request: AuthenticatedRequest,
    @Param('jobId') jobId: string,
    @Body() dto: SaveAIModelingJobDto,
  ) {
    return {
      success: true,
      data: await this.modelingService.save(request.user.id, jobId, dto),
    };
  }

  @Get('jobs/:jobId/download')
  async download(
    @Request() request: AuthenticatedRequest,
    @Param('jobId') jobId: string,
  ) {
    const artifact = await this.modelingService.download(
      request.user.id,
      jobId,
    );
    return new StreamableFile(Readable.from(artifact.buffer), {
      type: artifact.contentType || 'model/gltf-binary',
      disposition: 'attachment; filename="ai-model.glb"',
    });
  }

  @Get('jobs/:jobId/preview')
  async preview(
    @Request() request: AuthenticatedRequest,
    @Param('jobId') jobId: string,
  ) {
    const artifact = await this.modelingService.preview(request.user.id, jobId);
    return new StreamableFile(Readable.from(artifact.buffer), {
      type: artifact.contentType || 'image/png',
      disposition: 'inline; filename="ai-model-preview.png"',
    });
  }
}
