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
import { CreateProjectFromTemplateDto } from './dto/create-project-from-template.dto';
import { CreateProjectTemplateDto } from './dto/create-project-template.dto';
import { QueryProjectTemplateDto } from './dto/query-project-template.dto';
import { UpdateProjectTemplateDto } from './dto/update-project-template.dto';
import { ProjectTemplatesService } from './project-templates.service';
import { getLayoutLibrary, instantiateLayout, type LayoutFamily, type LayoutFeedbackInput } from '../agent/dashboard/layout-library';
import { getSceneBlueprint, sceneBlueprintCatalog } from '../agent/scene/catalog';

@UseGuards(JwtAuthGuard)
@Controller('api/project-template')
export class ProjectTemplatesController {
  constructor(private readonly projectTemplatesService: ProjectTemplatesService) {}

  @Get('scene-blueprints')
  sceneBlueprints() { return sceneBlueprintCatalog(); }

  @Get('scene-blueprint')
  sceneBlueprint(@Query('key') key: string, @Query('sourceHash') sourceHash: string) {
    return getSceneBlueprint(key, sourceHash);
  }

  @Post('layout-feedback')
  approveLayout(@Request() req: any, @Body() body: LayoutFeedbackInput) {
    return this.projectTemplatesService.approveLayout(req.user.id, body);
  }

  @Get('layout-library')
  layoutLibrary() {
    const library = getLayoutLibrary();
    return { version: library.version, pages: library.pages.map(({ regions: _regions, slots: _slots, ...page }) => page) };
  }

  @Get('layout-page')
  layoutPage(
    @Query('family') family: LayoutFamily,
    @Query('key') key: string,
    @Query('version') version: string,
    @Query('contentHash') contentHash: string,
    @Query('catalogVersion') catalogVersion: string,
    @Query('dataMode') dataMode: string,
  ) {
    return instantiateLayout({ family, key, version: Number(version), contentHash, catalogVersion,
      name: '', componentCount: 0 }, dataMode === 'sample' ? 'sample' : 'pending');
  }

  @Post('create')
  create(@Request() req: any, @Body() body: CreateProjectTemplateDto) {
    return this.projectTemplatesService.create(req.user.id, body);
  }

  @Get('list')
  list(@Request() req: any, @Query() query: QueryProjectTemplateDto) {
    return this.projectTemplatesService.list(req.user.id, query);
  }

  @Get('detail')
  detail(@Request() req: any, @Query('id') id: string) {
    return this.projectTemplatesService.detail(req.user.id, id);
  }

  @Post('update')
  update(@Request() req: any, @Body() body: UpdateProjectTemplateDto) {
    return this.projectTemplatesService.update(req.user.id, body);
  }

  @Post('delete')
  remove(@Request() req: any, @Query('id') id: string) {
    return this.projectTemplatesService.remove(req.user.id, id);
  }

  @Post('create-project')
  createProject(@Request() req: any, @Body() body: CreateProjectFromTemplateDto) {
    return this.projectTemplatesService.createProject(req.user.id, body);
  }
}
