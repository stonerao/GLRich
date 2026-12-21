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
import { ProjectSharesService } from './project-shares.service';

@UseGuards(JwtAuthGuard)
@Controller('api/project-share-v2')
export class ProjectSharesController {
  constructor(private readonly projectSharesService: ProjectSharesService) {}

  @Get('list')
  list(@Request() req: any, @Query('projectId') projectId?: string) {
    return this.projectSharesService.list(req.user.id, projectId);
  }

  @Get('detail')
  detail(@Request() req: any, @Query('id') id: string) {
    return this.projectSharesService.detail(req.user.id, id);
  }

  @Post('create')
  create(@Request() req: any, @Body() body: any) {
    return this.projectSharesService.create(req.user.id, body);
  }

  @Post('update')
  update(@Request() req: any, @Body() body: any) {
    return this.projectSharesService.update(req.user.id, body);
  }

  @Post('delete')
  remove(@Request() req: any, @Query('id') id: string) {
    return this.projectSharesService.remove(req.user.id, id);
  }

  @Post('status')
  updateStatus(
    @Request() req: any,
    @Query('id') id: string,
    @Query('status') status: string,
  ) {
    return this.projectSharesService.updateStatus(
      req.user.id,
      id,
      Number(status),
    );
  }

  @Get('by-project')
  findByProject(@Request() req: any, @Query('projectId') projectId: string) {
    return this.projectSharesService.findByProject(req.user.id, projectId);
  }
}
