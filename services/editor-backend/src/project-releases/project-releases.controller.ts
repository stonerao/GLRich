import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ProjectReleasesService } from './project-releases.service';

@UseGuards(JwtAuthGuard)
@Controller('api/project-release')
export class ProjectReleasesController {
  constructor(
    private readonly projectReleasesService: ProjectReleasesService,
  ) {}

  @Get('list')
  list(@Request() req: any, @Query('projectId') projectId: string) {
    return this.projectReleasesService.list(req.user.id, projectId);
  }

  @Get('current')
  current(@Request() req: any, @Query('projectId') projectId: string) {
    return this.projectReleasesService.getCurrentPublished(req.user.id, projectId);
  }

  @Get('detail')
  detail(@Request() req: any, @Query('projectId') projectId: string, @Query('releaseId') releaseId: string, @Query('view') view?: string) {
    if (view === 'screen') return this.projectReleasesService.getScreenSnapshot(req.user.id, projectId, releaseId);
    return this.projectReleasesService.getSnapshot(req.user.id, projectId, releaseId);
  }

  @Get('pages')
  listPages(@Request() req: any, @Query('releaseId') releaseId: string) {
    return this.projectReleasesService.listPages(req.user.id, releaseId);
  }

  @Post('create')
  create(
    @Request() req: any,
    @Body()
    body: {
      projectId: string;
      versionRemark?: string;
      publishNow?: boolean;
      expectedRevision?: number;
    },
  ) {
    return this.projectReleasesService.create(
      req.user.id,
      body.projectId,
      body.versionRemark,
      body.publishNow === true,
      body.expectedRevision,
    );
  }

  @Post('publish')
  publish(@Request() req: any, @Body() body: any) {
    return this.projectReleasesService.publish(
      req.user.id,
      body.projectId,
      body.releaseId,
    );
  }

  @Post('restore-draft')
  restoreDraft(
    @Request() req: any,
    @Body() body: { projectId: string; releaseId: string; expectedRevision?: number },
  ) {
    return this.projectReleasesService.restoreDraft(
      req.user.id,
      body.projectId,
      body.releaseId,
      body.expectedRevision,
    );
  }
}
