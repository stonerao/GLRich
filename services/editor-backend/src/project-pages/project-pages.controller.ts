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
import { ProjectPagesService } from './project-pages.service';

@UseGuards(JwtAuthGuard)
@Controller('api/project-draft/page')
export class ProjectPagesController {
  constructor(private readonly projectPagesService: ProjectPagesService) {}

  @Get('list')
  list(@Request() req: any, @Query('projectId') projectId: string) {
    return this.projectPagesService.listPages(req.user.id, projectId);
  }

  @Get('detail')
  detail(
    @Request() req: any,
    @Query('projectId') projectId: string,
    @Query('pageUid') pageUid: string,
  ) {
    return this.projectPagesService.getPageDetail(
      req.user.id,
      projectId,
      pageUid,
    );
  }

  @Post('create')
  create(@Request() req: any, @Body() body: any) {
    return this.projectPagesService.createPage(req.user.id, body.projectId, body);
  }

  @Post('save')
  save(@Request() req: any, @Body() body: any) {
    return this.projectPagesService.savePage(
      req.user.id,
      body.projectId,
      body.pageUid,
      body.contentJson,
      body.expectedRevision,
      body.lockSessionId,
    );
  }
}
