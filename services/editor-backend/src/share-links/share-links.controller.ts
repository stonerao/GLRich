import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ShareLinksService } from './share-links.service';

@Controller()
export class ShareLinksController {
  constructor(private readonly shareLinksService: ShareLinksService) {}

  @UseGuards(JwtAuthGuard)
  @Get('api/project-share-link/list')
  list(@Request() req: any, @Query('shareId') shareId: string) {
    return this.shareLinksService.list(req.user.id, shareId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('api/project-share-link/create')
  create(@Request() req: any, @Body() body: any) {
    return this.shareLinksService.create(req.user.id, body);
  }

  @UseGuards(JwtAuthGuard)
  @Post('api/project-share-link/update')
  update(@Request() req: any, @Body() body: any) {
    return this.shareLinksService.update(req.user.id, body);
  }

  @UseGuards(JwtAuthGuard)
  @Post('api/project-share-link/status')
  updateStatus(
    @Request() req: any,
    @Query('id') id: string,
    @Query('status') status: string,
  ) {
    return this.shareLinksService.updateStatus(req.user.id, id, Number(status));
  }

  @UseGuards(JwtAuthGuard)
  @Post('api/project-share-link/delete')
  remove(@Request() req: any, @Query('id') id: string) {
    return this.shareLinksService.remove(req.user.id, id);
  }

  @Public()
  @Get('api/public/short-link/:code/resolve')
  resolve(@Request() req: any) {
    return this.shareLinksService.resolve(req.params.code);
  }
}
