import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, UploadedFile, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { cliProjectIdSchema, cliRuntimeCaptureUploadSchema, cliRuntimeComponentListSchema, cliRuntimeInvokeSchema, cliRuntimeLayerListSchema,
  cliRuntimePageControlListSchema, cliRuntimePollSchema, cliRuntimeRegisterSchema, cliRuntimeVariableListSchema } from '@w3d/contracts/schemas';
import { memoryStorage } from 'multer';
import { CliCredentialGuard } from './credentials';
import { CliEnvelope, CliExceptionFilter, cliError, cliInput, type CliRequest } from './protocol';
import { CliRuntime } from './runtime';
import { CLI_CAPTURE_BYTES } from './runtime-capture';
import { z } from 'zod';

@Controller('api/cli/v1/projects/:projectId/runtime')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
export class CliRuntimeController {
  constructor(private readonly runtime: CliRuntime) {}

  @Get('sessions')
  list(@Req() { cli }: CliRequest, @Param('projectId') projectId: string) {
    return this.runtime.list(cli, cliInput(cliProjectIdSchema, projectId));
  }

  @Get('layers')
  layers(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.runtime.layers(cli, cliInput(cliProjectIdSchema, projectId), cliInput(cliRuntimeLayerListSchema, query));
  }

  @Get('variables')
  variables(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.runtime.variables(cli, cliInput(cliProjectIdSchema, projectId), cliInput(cliRuntimeVariableListSchema, query));
  }

  @Get('controls')
  controls(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.runtime.controls(cli, cliInput(cliProjectIdSchema, projectId), cliInput(cliRuntimePageControlListSchema, query));
  }

  @Get('components')
  components(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.runtime.layers(cli, cliInput(cliProjectIdSchema, projectId), cliInput(cliRuntimeComponentListSchema, query));
  }

  @Get('tours')
  tours(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.runtime.layers(cli, cliInput(cliProjectIdSchema, projectId), cliInput(cliRuntimeComponentListSchema, query), 'CameraTour');
  }

  @Get('models')
  models(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.runtime.layers(cli, cliInput(cliProjectIdSchema, projectId), cliInput(cliRuntimeComponentListSchema, query), 'ModelLoader');
  }

  @Post('invocations')
  @HttpCode(202)
  invoke(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.runtime.invoke(cli, cliInput(cliProjectIdSchema, projectId), cliInput(cliRuntimeInvokeSchema, body));
  }
}

@Controller('api/project/:projectId/cli-runtime/sessions')
@UseGuards(AuthGuard('jwt'))
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
export class CliRuntimeBrowserController {
  constructor(private readonly runtime: CliRuntime) {}

  @Post()
  register(@Req() { user }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    const { allowCapture, allowModelTargets, allowLayerControl, allowCameraFocus, allowVisibilityRead, allowCameraRead, allowCameraTours, allowModelAnimations,
      allowPageVariables, allowPageControls, allowAnalysisControls, ...target } =
      cliInput(cliRuntimeRegisterSchema, body);
    return this.runtime.register(user.id, cliInput(cliProjectIdSchema, projectId), target,
      { allowCapture, allowModelTargets, allowLayerControl, allowCameraFocus, allowVisibilityRead, allowCameraRead, allowCameraTours, allowModelAnimations, allowPageVariables, allowPageControls, allowAnalysisControls });
  }

  @Post(':sessionId/poll')
  @HttpCode(200)
  poll(@Req() { user }: CliRequest, @Param('projectId') projectId: string, @Param('sessionId') sessionId: string, @Body() body: unknown) {
    return this.runtime.poll(user.id, cliInput(cliProjectIdSchema, projectId), cliInput(cliProjectIdSchema, sessionId), cliInput(cliRuntimePollSchema, body));
  }

  @Post(':sessionId/close')
  @HttpCode(200)
  close(@Req() { user }: CliRequest, @Param('projectId') projectId: string, @Param('sessionId') sessionId: string, @Body() body: unknown) {
    const { proof } = cliInput(cliRuntimePollSchema.pick({ proof: true }), body);
    return this.runtime.close(user.id, cliInput(cliProjectIdSchema, projectId), cliInput(cliProjectIdSchema, sessionId), proof);
  }

  @Post(':sessionId/captures/:captureId')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { files: 1, fields: 1, fieldSize: 1024, fileSize: CLI_CAPTURE_BYTES } }))
  upload(@Req() { user }: CliRequest, @Param('projectId') projectId: string, @Param('sessionId') sessionId: string,
    @Param('captureId') captureId: string, @Body() body: unknown, @UploadedFile() file?: Express.Multer.File) {
    if (!file?.buffer || file.mimetype !== 'image/png') throw cliError(400, 'CAPTURE_PNG_INVALID', '须提供 PNG 截图');
    const { metadata } = cliInput(z.strictObject({ metadata: z.string() }), body);
    let parsed: unknown;
    try { parsed = JSON.parse(metadata); } catch { throw cliError(400, 'INVALID_ARGUMENT', '截图元数据须为 JSON'); }
    const input = cliInput(cliRuntimeCaptureUploadSchema, parsed);
    return this.runtime.completeCapture(user.id, cliInput(cliProjectIdSchema, projectId), cliInput(cliProjectIdSchema, sessionId),
      cliInput(cliProjectIdSchema, captureId), input, file.buffer);
  }
}
