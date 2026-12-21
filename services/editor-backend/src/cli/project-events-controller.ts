import { Controller, Get, Param, Query, Req, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { cliProjectIdSchema } from '@w3d/contracts/schemas';
import { z } from 'zod';
import { CliCredentialGuard } from './credentials';
import { requireCliProjectScope } from './project-access';
import { CliProjectEvents } from './project-events';
import { CliEnvelope, CliExceptionFilter, cliInput, type CliRequest } from './protocol';

const querySchema = z.strictObject({
  cursor: cliProjectIdSchema.optional(),
  limit: z.string().regex(/^[1-9]\d?$/).transform(Number).pipe(z.number().max(50)).optional(),
});

@Controller('api/cli/v1/projects/:projectId/changes')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
export class CliProjectEventsController {
  constructor(private readonly events: CliProjectEvents) {}

  @Get()
  read(@Req() { cli }: CliRequest, @Param('projectId') id: string, @Query() query: unknown) {
    const projectId = cliInput(cliProjectIdSchema, id);
    requireCliProjectScope(cli, projectId, 'project:read');
    const { cursor, limit = 20 } = cliInput(querySchema, query);
    return this.events.read(cli.userId, projectId, cursor, limit);
  }
}

@Controller('api/project/:projectId/cli-changes')
@UseGuards(AuthGuard('jwt'))
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
export class CliProjectEventsBrowserController {
  constructor(private readonly events: CliProjectEvents) {}

  @Get()
  read(@Req() { user }: CliRequest, @Param('projectId') id: string, @Query() query: unknown) {
    const { cursor, limit = 50 } = cliInput(querySchema, query);
    return this.events.read(user.id, cliInput(cliProjectIdSchema, id), cursor, limit);
  }
}
