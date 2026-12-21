import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Column, CreateDateColumn, DataSource, Entity, Index, LessThan, MoreThan, PrimaryGeneratedColumn, type EntityManager } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { ProjectsService } from '../projects/projects.service';
import type { CliApprovalReceipt, CliDraftReceipt, CliLifecycleReceipt } from './entities';
import { cliError } from './protocol';

const retainedEvents = 200;

@Entity('cli_project_events')
@Index('UQ_cli_project_event_cursor', ['cursor'], { unique: true })
@Index('IDX_cli_project_event_project', ['projectId', 'sequence'])
export class CliProjectEvent {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  sequence: string;

  @Column({ name: 'eventCursor', type: 'varchar', length: 36 })
  cursor: string;

  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Column({ type: 'varchar', length: 36 })
  operationId: string;

  @Column({ type: 'varchar', length: 24 })
  eventType: 'draft.updated' | 'release.changed';

  @Column({ type: 'varchar', length: 40 })
  action: string;

  @Column({ type: 'int', unsigned: true })
  draftRevision: number;

  @Column({ type: 'varchar', length: 36, nullable: true })
  releaseId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  pageUid: string | null;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  createdAt: Date;
}

type EventFields = Pick<CliProjectEvent, 'projectId' | 'operationId' | 'action' | 'draftRevision' | 'pageUid' | 'eventType' | 'releaseId'>;

async function append(manager: EntityManager, fields: EventFields) {
  const events = manager.getRepository(CliProjectEvent);
  await events.insert({ ...fields, cursor: randomUUID() });
  const oldest = (await events.find({
    where: { projectId: fields.projectId }, select: { sequence: true },
    order: { sequence: 'DESC' }, skip: retainedEvents - 1, take: 1,
  }))[0];
  if (oldest) await events.delete({ projectId: fields.projectId, sequence: LessThan(oldest.sequence) });
}

export async function appendCliProjectWrite(manager: EntityManager, receipt: CliDraftReceipt | CliLifecycleReceipt) {
  if ('previousRevision' in receipt && receipt.draftRevision === receipt.previousRevision) return;
  if ('action' in receipt && (receipt.action === 'asset.rename' || receipt.action === 'release.create')) return;
  await append(manager, {
    projectId: receipt.projectId, operationId: receipt.operationId, action: 'action' in receipt ? receipt.action : 'draft.apply',
    eventType: 'draft.updated', draftRevision: receipt.draftRevision, releaseId: null, pageUid: 'pageUid' in receipt ? receipt.pageUid ?? null : null,
  });
}

export async function appendCliProjectApproval(manager: EntityManager, receipt: CliApprovalReceipt, previousRevision: number) {
  const { action, result, operationId, projectId } = receipt;
  if (receipt.status !== 'succeeded' || !projectId || !result) return;
  if (action === 'release.publish' && 'currentPublishedReleaseId' in result) {
    if (receipt.expectedCurrentReleaseId !== result.currentPublishedReleaseId) await append(manager, {
      projectId, operationId, action, eventType: 'release.changed', draftRevision: previousRevision,
      releaseId: result.currentPublishedReleaseId, pageUid: null,
    });
  } else if ('draftRevision' in result && result.draftRevision !== previousRevision) {
    await append(manager, {
      projectId, operationId, action, eventType: 'draft.updated', draftRevision: result.draftRevision,
      releaseId: null, pageUid: 'pageUid' in result ? result.pageUid : null,
    });
  }
}

interface ProjectHead {
  userId: string;
  collaborators: unknown;
  template: unknown;
  draftRevision: number;
  currentPublishedReleaseId: string | null;
}

const decodeJson = (value: unknown): unknown => typeof value === 'string' ? JSON.parse(value) as unknown : value;

@Injectable()
export class CliProjectEvents {
  constructor(private readonly db: DataSource, private readonly projects: ProjectsService) {}

  read(userId: string, projectId: string, cursor: string | undefined, limit: number) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const project = await manager.getRepository(Project).createQueryBuilder('project')
        .select('project.userId', 'userId').addSelect('project.draftRevision', 'draftRevision')
        .addSelect('project.currentPublishedReleaseId', 'currentPublishedReleaseId')
        .addSelect("JSON_EXTRACT(project.config, '$.collaborators')", 'collaborators')
        .addSelect("JSON_EXTRACT(project.config, '$.templateSource')", 'template')
        .where('project.id = :projectId', { projectId }).getRawOne<ProjectHead>();
      if (!project || decodeJson(project.template)) throw cliError(404, 'RESOURCE_NOT_FOUND', '工程不存在或不可见');
      const collaborators = decodeJson(project.collaborators);
      const permission = await this.projects.getCurrentUserPermission({ userId: project.userId, config: { collaborators } }, userId, false, manager);
      if (!permission) throw cliError(404, 'RESOURCE_NOT_FOUND', '工程不存在或不可见');

      const events = manager.getRepository(CliProjectEvent);
      const after = cursor ? await events.findOne({ where: { projectId, cursor }, select: { sequence: true } }) : null;
      const state = { projectId, draftRevision: project.draftRevision, currentPublishedReleaseId: project.currentPublishedReleaseId };
      if (cursor && !after) {
        const latest = await events.findOne({ where: { projectId }, select: { cursor: true }, order: { sequence: 'DESC' } });
        return { state, events: [], cursor: latest?.cursor ?? null, hasMore: false, reset: true };
      }
      const rows = await events.find({
        where: { projectId, ...(after ? { sequence: MoreThan(after.sequence) } : {}) },
        order: { sequence: 'ASC' }, take: limit + 1,
      });
      const batch = rows.slice(0, limit).map(({ sequence: _sequence, ...row }) => row);
      return { state, events: batch, cursor: batch.at(-1)?.cursor ?? cursor ?? null, hasMore: rows.length > limit, reset: false };
    });
  }
}
