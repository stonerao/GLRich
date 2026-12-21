import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { applySessionCommand, createIndustrialSession } from '@w3d/industrial';
import {
  industrialCommandRequestSchema,
  industrialCreateSessionSchema,
  industrialSessionStateSchema,
} from '@w3d/contracts/schemas';
import { IndustrialSession } from './entities/session';
import { IndustrialStoreService } from './store.service';
import { IndustrialFactsService } from './facts.service';
import {
  assertBusinessDate,
  businessToday,
  hashValue,
  parseInput,
} from './value';

@Injectable()
export class IndustrialSessionService {
  constructor(
    private readonly store: IndustrialStoreService,
    private readonly facts: IndustrialFactsService,
  ) {}

  async context(projectId: string, userId: string) {
    const project = await this.store.sources.authorize(
      this.store.database.manager,
      projectId,
      userId,
      false,
    );
    const permission = await this.store.sources.permission(project, userId, this.store.database.manager);
    return {
      businessProjectId: projectId,
      userId,
      permission,
      serverNowMs: Date.now(),
      canWriteBusiness:
        !project.config?.templateSource &&
        (permission === 'OWNER' || permission === 'EDIT'),
    };
  }

  async create(projectId: string, userId: string, input: unknown) {
    const request = parseInput(industrialCreateSessionSchema, input);
    return this.store.domain(async () =>
      this.store.database.transaction(async (manager) => {
        const host = await this.store.sources.authorize(
          manager,
          projectId,
          userId,
          true,
          true,
        );
        const requestHash = hashValue({ action: 'session.create', request });
        const replay = await this.store.replay(
          manager,
          projectId,
          userId,
          request.clientRequestId,
          requestHash,
        );
        if (replay) return replay;
        const source = await this.store.sources.resolve(
          manager,
          host,
          userId,
          request,
        );
        const nowMs = Date.now();
        assertBusinessDate(
          request.businessDate,
          businessToday(nowMs, source.businessRuntime.businessTimeZone),
        );
        const id = randomUUID();
        const config = source.businessRuntime;
        const state = createIndustrialSession(
          {
            sessionId: id,
            businessProjectId: projectId,
            configVersion: hashValue(config),
            businessDate: request.businessDate,
            ...config.defaults,
            operationsDuration: config.timeDomains.operations.durationSeconds,
            productionDuration: config.timeDomains.production.durationSeconds,
          },
          nowMs,
        );
        const session = manager.getRepository(IndustrialSession).create({
          id,
          businessProjectId: projectId,
          userId,
          version: 1,
          source,
          state: parseInput(industrialSessionStateSchema, state),
        });
        this.facts.profile(session);
        await manager.getRepository(IndustrialSession).save(session);
        return this.store.append(
          manager,
          session,
          userId,
          request.clientRequestId,
          requestHash,
          {
            kind: 'session.created',
            domain: 'session',
            payload: {
              sourceHash: source.sceneHash,
              configVersion: state.configVersion,
            },
          },
          nowMs,
        );
      }),
    );
  }

  async read(projectId: string, sessionId: string, userId: string) {
    return this.store.domain(async () =>
      this.store.database.transaction(async (manager) => {
        const session = await this.store.session(
          manager,
          projectId,
          sessionId,
          userId,
          false,
        );
        const serverNowMs = Date.now();
        return {
          session: this.store.response(session),
          serverNowMs,
          facts: this.facts.operations(session, serverNowMs),
        };
      }),
    );
  }

  command(
    projectId: string,
    sessionId: string,
    userId: string,
    input: unknown,
  ) {
    const request = parseInput(industrialCommandRequestSchema, input);
    return this.store.mutate(
      projectId,
      sessionId,
      userId,
      request,
      'session.command',
      (_manager, session, nowMs) => {
        const command = request.command;
        if (command.type === 'business.date')
          assertBusinessDate(
            command.date,
            businessToday(
              nowMs,
              session.source.businessRuntime.businessTimeZone,
            ),
          );
        if (
          command.type === 'operations.rate' &&
          !session.source.businessRuntime.timeDomains.operations.rates.includes(
            command.rate,
          )
        )
          throw new BadRequestException('该会话配置不支持所选倍速');
        const profile = this.facts.profile(session);
        session.state = parseInput(
          industrialSessionStateSchema,
          applySessionCommand(session.state, command, nowMs, profile),
        );
        const domain = command.type.startsWith('production.')
          ? 'production'
          : command.type.startsWith('business.')
            ? 'business'
            : 'operations';
        return {
          kind: command.type,
          domain,
          entityRef: 'id' in command ? command.id : undefined,
          payload: { command },
        };
      },
    );
  }
}
