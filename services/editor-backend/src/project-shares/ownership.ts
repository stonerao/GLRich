import { NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { ProjectsService } from '../projects/projects.service';
import { ProjectShare } from './entities/project-share.entity';

export async function lockOwnedShare(
  manager: EntityManager,
  projects: ProjectsService,
  id: string,
  userId: string,
) {
  const share = await manager
    .getRepository(ProjectShare)
    .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  if (!share) throw new NotFoundException('分享不存在');
  const project = await projects.findOwnedPublicationSource(
    share.projectId,
    userId,
    share.createdBy,
    manager,
  );
  return { share, project };
}
