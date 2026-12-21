import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { cliCredentialIssueSchema } from '@w3d/contracts/schemas';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { z } from 'zod';
import { User } from '../users/entities/user.entity';
import { CliCredential } from './entities';
import { cliError, type CliRequest } from './protocol';
import { CLI_DURING_WRITE_PAUSE, CliRollout } from './rollout';

const DAY = 86_400_000;
const KEY_PATTERN = /^Bearer glrich_([a-f0-9-]{36})\.([\w-]{43})$/;
const digest = (value: string) => createHash('sha256').update(value).digest();
const invalidKey = () => cliError(401, 'CLI_KEY_INVALID', 'CLI Key 无效、已过期或已撤销');

export function credentialView({ id, name, hint, expiresAt, createdAt, revokedAt }: CliCredential) {
  return { keyId: id, name, hint, expiresAt, createdAt, revokedAt };
}

@Injectable()
export class CliCredentials {
  constructor(
    private readonly dataSource: DataSource,
    private readonly rollout: CliRollout,
  ) {}

  private get repository() {
    return this.dataSource.getRepository(CliCredential);
  }

  async authenticate(header?: string) {
    if (!header) throw cliError(401, 'CLI_AUTH_REQUIRED', '请提供 CLI Key');
    const match = KEY_PATTERN.exec(header);
    if (!match) throw invalidKey();
    const key = await this.repository.findOneBy({ id: match[1] });
    if (!key || !timingSafeEqual(digest(match[2]), Buffer.from(key.digest, 'hex'))) throw invalidKey();
    await this.assertActive(key, this.dataSource.manager);
    return key;
  }

  async lockActive(key: Pick<CliCredential, 'id'>, manager: EntityManager) {
    const current = await manager.getRepository(CliCredential).findOne({
      where: { id: key.id }, lock: { mode: 'pessimistic_write' },
    });
    if (!current) throw invalidKey();
    await this.assertActive(current, manager);
    return current;
  }

  async readActive(id: string, manager: EntityManager) {
    const key = await manager.getRepository(CliCredential).findOneBy({ id });
    if (!key) throw invalidKey();
    await this.assertActive(key, manager);
    return key;
  }

  private async assertActive(key: CliCredential, manager: EntityManager) {
    if (key.revokedAt || key.expiresAt.getTime() <= Date.now()) throw invalidKey();
    const user = await manager.getRepository(User).findOneBy({ id: key.userId, status: 1 });
    if (!user) throw invalidKey();
    this.rollout.assertAccount(key.userId);
  }

  async list(userId: string) {
    const keys = await this.repository.find({
      where: { userId, revokedAt: IsNull() }, order: { createdAt: 'DESC' },
    });
    return keys.map(credentialView);
  }

  async issue(userId: string, input: z.infer<typeof cliCredentialIssueSchema>) {
    this.rollout.assertAccount(userId);
    return this.insert(this.dataSource.manager, {
      name: input.name, userId, familyId: randomUUID(),
      expiresAt: new Date(Date.now() + input.expiresInDays * DAY),
    });
  }

  rotate(userId: string, id: string) {
    this.rollout.assertAccount(userId);
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(CliCredential);
      const key = await repository.findOne({
        where: { id, userId, revokedAt: IsNull() }, lock: { mode: 'pessimistic_write' },
      });
      if (!key) throw cliError(404, 'RESOURCE_NOT_FOUND', '凭据不存在');
      const { familyId, name, expiresAt } = key;
      if (expiresAt.getTime() <= Date.now()) {
        throw cliError(409, 'CLI_KEY_EXPIRED', '凭据已过期，请重新签发');
      }
      await repository.update({ id }, { revokedAt: new Date() });
      return this.insert(manager, { userId, familyId, name, expiresAt });
    });
  }

  async revoke(userId: string, id: string) {
    const update = await this.repository.update({ id, userId, revokedAt: IsNull() }, { revokedAt: new Date() });
    if (!update.affected) throw cliError(404, 'RESOURCE_NOT_FOUND', '凭据不存在');
    return { revoked: true };
  }

  private async insert(
    manager: EntityManager,
    input: Pick<CliCredential, 'name' | 'userId' | 'familyId' | 'expiresAt'>,
  ) {
    const repository = manager.getRepository(CliCredential);
    const secret = randomBytes(32).toString('base64url');
    const id = randomUUID();
    const key = repository.create({
      ...input, id, digest: digest(secret).toString('hex'), hint: secret.slice(-8), revokedAt: null,
      // 列保留以兼容历史数据审计；新 Key 不再使用 scope 与工程白名单。
      scopes: [], projectIds: [],
    });
    await repository.save(key);
    return { ...credentialView(key), key: `glrich_${id}.${secret}` };
  }
}

@Injectable()
export class CliCredentialGuard implements CanActivate {
  constructor(
    private readonly credentials: CliCredentials,
    private readonly rollout: CliRollout,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<CliRequest>();
    request.cli = await this.credentials.authenticate(request.headers.authorization);
    if (!['GET', 'HEAD'].includes(request.method) && !this.reflector.get(CLI_DURING_WRITE_PAUSE, context.getHandler())) {
      this.rollout.assertWrites();
    }
    return true;
  }
}
