import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { EntityManager } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { ProjectsService } from '../projects/projects.service';
import { normalizeProjectPageIds } from '../projects/page-identity';
import { AgentRunScope, AgentSnapshotKind } from './agent.types';
import { AgentRun } from './entities/agent-run.entity';
import { AgentSnapshot } from './entities/agent-snapshot.entity';
import { AgentStep } from './entities/agent-step.entity';
import { industrialWriteAction, verifyIndustrialWriteReceipt } from './industrial/write-receipt';
import { assertW3DRuntimeMethod, isW3DRuntimeMethod, verifyW3DRuntimeReceipt } from './w3d-runtime-receipt';

/** 为客户端写工具建立可校验的页面前置快照，并验证写后 revision。 */
@Injectable()
export class AgentSnapshotService {
  constructor(private readonly projectsService: ProjectsService) {}

  async ensureBeforeSnapshot(
    manager: EntityManager,
    userId: string,
    run: AgentRun,
    step: AgentStep,
  ): Promise<void> {
    const project = await this.lockEditableProject(
      manager,
      userId,
      run.projectId,
    );
    if (industrialWriteAction(step.toolName)) return;
    const baseRevision = this.parseRevision(step.baseRevision);
    if (project.draftRevision !== baseRevision) {
      throw new ConflictException({
        code: 'AGENT_TARGET_REVISION_CHANGED',
        message: '项目已被其他操作修改，请重新生成 Agent 计划',
        expectedRevision: baseRevision,
        currentRevision: project.draftRevision,
      });
    }
    if (isW3DRuntimeMethod(step.toolName)) assertW3DRuntimeMethod(project, run, step);

    const repository = manager.getRepository(AgentSnapshot);
    const snapshotKey = `before:${step.id}`;
    if (await repository.exists({ where: { runId: run.id, snapshotKey } })) {
      return;
    }
    const standaloneW3D = run.scope === AgentRunScope.W3D && !run.pageUid;
    if (standaloneW3D && project.projectType !== '3d') throw new ConflictException('独立三维写入目标不是三维项目');
    const target = standaloneW3D ? { projectType: project.projectType, name: project.name, config: project.config } : { page: this.findPage(project, run.pageUid) };
    const contentJson = JSON.stringify({
      projectId: project.id,
      pageUid: run.pageUid,
      draftRevision: project.draftRevision,
      ...target,
    });
    if (Buffer.byteLength(contentJson, 'utf8') > 20 * 1024 * 1024) {
      throw new ConflictException({
        code: 'AGENT_SNAPSHOT_TOO_LARGE',
        message: '当前文档过大，暂不能由 Agent 安全写入',
      });
    }
    await repository.save(
      repository.create({
        id: randomUUID(),
        runId: run.id,
        stepId: step.id,
        snapshotKey,
        kind: AgentSnapshotKind.BEFORE,
        projectId: project.id,
        pageUid: run.pageUid,
        targetType: standaloneW3D ? 'W3D_PROJECT' : 'PROJECT_PAGE',
        targetId: run.pageUid || project.id,
        sourceRevision: String(project.draftRevision),
        schemaVersion: 1,
        checksum: createHash('sha256').update(contentJson).digest('hex'),
        contentJson,
      }),
    );
  }

  async verifyClientWrite(
    manager: EntityManager,
    userId: string,
    run: AgentRun,
    step: AgentStep,
    resultJson: Record<string, unknown> | undefined,
  ): Promise<number | null> {
    if (industrialWriteAction(step.toolName)) {
      await this.lockEditableProject(manager, userId, run.projectId);
      await verifyIndustrialWriteReceipt(manager, userId, run, step, resultJson);
      return null;
    }
    if (isW3DRuntimeMethod(step.toolName)) {
      const project = await this.lockEditableProject(manager, userId, run.projectId);
      this.parseRevision(step.baseRevision);
      verifyW3DRuntimeReceipt(project, run, step, resultJson);
      return null;
    }
    const baseRevision = this.parseRevision(step.baseRevision);
    const reportedRevision = Number(resultJson?.draftRevision);
    if (
      !Number.isInteger(reportedRevision) ||
      reportedRevision !== baseRevision + 1
    ) {
      throw new ConflictException({
        code: 'AGENT_WRITE_RESULT_INVALID',
        message: '客户端没有返回有效的项目写入版本',
      });
    }
    const project = await this.lockEditableProject(
      manager,
      userId,
      run.projectId,
    );
    if (project.draftRevision !== reportedRevision) {
      throw new ConflictException({
        code: 'AGENT_WRITE_NOT_COMMITTED',
        message: '项目写入版本与 Agent 回执不一致',
      });
    }
    return reportedRevision;
  }

  private async lockEditableProject(
    manager: EntityManager,
    userId: string,
    projectId: string | null,
  ): Promise<Project> {
    if (!projectId) {
      throw new ConflictException('Agent 写工具缺少 projectId');
    }
    const project = await manager
      .getRepository(Project)
      .createQueryBuilder('project')
      .setLock('pessimistic_read')
      .where('project.id = :projectId', { projectId })
      .getOne();
    if (!project || !(await this.projectsService.canEditProject(project, userId, manager, true))) {
      throw new NotFoundException('项目不存在');
    }
    return project;
  }

  private findPage(project: Project, pageUid: string | null): unknown {
    if (!pageUid) throw new ConflictException('Agent 写工具缺少 pageUid');
    const config = project.config as { pages?: Array<{ id?: string; pageUid?: string }> };
    const page = normalizeProjectPageIds(project.id, config?.pages || []).find((item) => item.pageUid === pageUid);
    if (!page) throw new NotFoundException('页面不存在');
    return page;
  }

  private parseRevision(value: string | null): number {
    const revision = Number(value);
    if (!Number.isInteger(revision) || revision < 1) {
      throw new ConflictException('Agent 写工具缺少有效 baseRevision');
    }
    return revision;
  }
}
