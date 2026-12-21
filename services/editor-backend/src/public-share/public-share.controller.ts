import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { ExecuteDataAccessDto } from '../data-access/dto/data-access.dto';
import { PublicShareService } from './public-share.service';
import { ok } from '../api-compat/api-response';

@Public()
@Controller('api/public/share')
export class PublicShareController {
  constructor(private readonly publicShareService: PublicShareService) {}

  @Get(':shareCode')
  getShareProject(
    @Param('shareCode') shareCode: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    return this.publicShareService.getShareProject(shareCode, shareToken);
  }

  @Get(':shareCode/page/:pageUid')
  getSharePage(
    @Param('shareCode') shareCode: string,
    @Param('pageUid') pageUid: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    return this.publicShareService.getSharePage(shareCode, pageUid, shareToken);
  }

  @Get(':shareCode/check')
  checkShare(
    @Param('shareCode') shareCode: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    return this.publicShareService.checkShare(shareCode, shareToken);
  }

  @Post(':shareCode/verify')
  verifySharePassword(
    @Param('shareCode') shareCode: string,
    @Body() body: { password?: string },
  ) {
    return this.publicShareService.verifySharePassword(shareCode, body?.password || '');
  }

  @Post(':shareCode/token')
  getShareToken(
    @Param('shareCode') shareCode: string,
    @Body() body: { password?: string },
  ) {
    return this.publicShareService.getShareToken(shareCode, body?.password || '');
  }

  @Post(':shareCode/data-access/execute')
  executeDataAccess(
    @Param('shareCode') shareCode: string,
    @Headers('x-share-token') shareToken: string | undefined,
    @Body() dto: ExecuteDataAccessDto,
  ) {
    return this.publicShareService.executeDataAccess(shareCode, shareToken, dto);
  }

  @Post(':shareCode/data-query/query/:modelId')
  @HttpCode(200)
  async queryDataModel(
    @Param('shareCode') shareCode: string,
    @Param('modelId') modelId: string,
    @Headers('x-share-token') shareToken: string | undefined,
    @Body() input: unknown,
  ) {
    return ok(
      await this.publicShareService.queryDataModel(
        shareCode,
        shareToken,
        modelId,
        input,
      ),
    );
  }

  @Post(':shareCode/page/:pageUid/analysis/:componentId')
  @HttpCode(200)
  async queryPublishedAnalysis(
    @Param('shareCode') shareCode: string,
    @Headers('x-share-token') shareToken: string | undefined,
    @Param('pageUid') pageUid: string,
    @Param('componentId') componentId: string,
    @Body() input: unknown,
  ) {
    return ok(await this.publicShareService.queryPublishedAnalysis(shareCode, shareToken, pageUid, componentId, input));
  }

  @Post(':shareCode/demo-control/send')
  sendDemoControlCommand(
    @Param('shareCode') shareCode: string,
    @Headers('x-share-token') shareToken: string | undefined,
    @Body() dto: any,
  ) {
    return this.publicShareService.sendDemoControlCommand(shareCode, shareToken, dto);
  }
}
