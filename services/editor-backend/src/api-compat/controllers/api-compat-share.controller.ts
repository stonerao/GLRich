import { Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import { bizError, ok } from '../api-response';
import { ApiCompatProjectService } from '../services/api-compat-project.service';

@Controller('api/share')
export class ApiCompatShareController {
  constructor(private readonly projectCompatService: ApiCompatProjectService) {}

  @Get(':shareCode')
  async getShareProject(
    @Param('shareCode') shareCode: string,
    @Query('pageUid') pageUid?: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    try {
      const data = await this.projectCompatService.publicGetShareProject(
        shareCode,
        pageUid,
        shareToken,
      );
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取分享项目失败';
      return bizError(403, message);
    }
  }

  @Get(':shareCode/page')
  async getSharePageByUid(
    @Param('shareCode') shareCode: string,
    @Query('pageUid') pageUid: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    try {
      const data = await this.projectCompatService.publicGetSharePageByUid(
        shareCode,
        pageUid,
        shareToken,
      );
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取分享页面失败';
      return bizError(403, message);
    }
  }

  @Get(':shareCode/page/:pageId')
  async getSharePageById(
    @Param('shareCode') shareCode: string,
    @Param('pageId') pageId: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    try {
      const data = await this.projectCompatService.publicGetSharePageById(
        shareCode,
        pageId,
        shareToken,
      );
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取分享页面失败';
      return bizError(403, message);
    }
  }

  @Post(':shareCode/verify')
  async verifySharePassword(
    @Param('shareCode') shareCode: string,
    @Body() body: { password?: string },
  ) {
    try {
      const data = await this.projectCompatService.publicVerifySharePassword(
        shareCode,
        body.password || '',
      );
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '密码验证失败';
      return bizError(400, message);
    }
  }

  @Get(':shareCode/check')
  async checkShare(@Param('shareCode') shareCode: string) {
    try {
      const data = await this.projectCompatService.publicCheckShare(shareCode);
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '检查分享失败';
      return bizError(400, message);
    }
  }

  @Post(':shareCode/token')
  async getShareToken(
    @Param('shareCode') shareCode: string,
    @Body() body: { password?: string },
  ) {
    try {
      const data = await this.projectCompatService.publicGetShareToken(
        shareCode,
        body?.password,
      );
      return ok(data, '获取分享访问凭证成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取分享访问凭证失败';
      return bizError(403, message);
    }
  }
}
