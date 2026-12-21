import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { Project } from './entities/project.entity';
import { ProjectCreationRequest } from './entities/project-creation-request.entity';

function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, ordered(item)]));
  }
  return value;
}

export function projectRequestHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(ordered(value))).digest('hex');
}

export function projectFileHash(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

export async function createProjectOnce(
  dataSource: DataSource,
  userId: string,
  requestId: string | undefined,
  operation: 'create' | 'copy' | 'import' | 'community-copy',
  fingerprint: () => unknown,
  create: (manager?: EntityManager) => Promise<Project>,
): Promise<Project> {
  if (requestId === undefined) return create();
  if (!isUUID(requestId)) throw new BadRequestException('请求标识必须是 UUID');
  const key = requestId.toLowerCase();
  const requestHash = projectRequestHash(fingerprint());

  return dataSource.transaction(async (manager) => {
    const user = await manager.getRepository(User).findOne({
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) throw new NotFoundException('用户不存在');
    const requests = manager.getRepository(ProjectCreationRequest);
    const previous = await requests.findOne({ where: { userId, requestId: key } });
    if (previous) {
      if (previous.operation !== operation || previous.requestHash !== requestHash) {
        throw new ConflictException('请求标识已用于其他项目操作');
      }
      const project = await manager.getRepository(Project).findOne({ where: { id: previous.projectId, userId } });
      if (!project) throw new ConflictException('该请求创建的项目已被删除，请使用新请求');
      return project;
    }

    const project = await create(manager);
    await requests.insert({ userId, requestId: key, operation, requestHash, projectId: project.id });
    return project;
  });
}
