import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CopyCommunityProjectDto } from './dto/copy-community-project.dto';
import { QueryCommunityProjectDto } from './dto/query-community-project.dto';
import { SubmitCommunityProjectDto } from './dto/submit-community-project.dto';
import { ProjectCommunityService } from './project-community.service';

@UseGuards(JwtAuthGuard)
@Controller('api/project-community')
export class ProjectCommunityController {
  constructor(private readonly projectCommunityService: ProjectCommunityService) {}

  @Post('submit')
  submit(@Request() req: any, @Body() body: SubmitCommunityProjectDto) {
    return this.projectCommunityService.submit(req.user.id, body);
  }

  @Get('list')
  list(@Request() req: any, @Query() query: QueryCommunityProjectDto) {
    return this.projectCommunityService.list(req.user.id, query);
  }

  @Get('detail')
  detail(@Request() req: any, @Query('id') id: string) {
    return this.projectCommunityService.detail(req.user.id, id);
  }

  @Post('copy')
  copy(@Request() req: any, @Body() body: CopyCommunityProjectDto) {
    return this.projectCommunityService.copyToProject(req.user.id, body);
  }

  @Post('idempotent/copy')
  copyIdempotent(@Request() req: any, @Body() body: CopyCommunityProjectDto, @Headers('idempotency-key') requestId?: string) {
    if (requestId === undefined) throw new BadRequestException('缺少请求标识');
    return this.projectCommunityService.copyToProject(req.user.id, body, requestId);
  }

  @Post('delete')
  remove(@Request() req: any, @Query('id') id: string) {
    return this.projectCommunityService.remove(req.user.id, id);
  }
}
