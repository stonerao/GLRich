import { HttpException, Injectable } from '@nestjs/common';
import type { cliActionPlanSchema } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasesService } from '../project-releases/project-releases.service';
import { Project } from '../projects/entities/project.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import { ProjectsService } from '../projects/projects.service';
import {
  approvalProjectScope, approvalReviewSection, approvalScope, describeEffect,
  isAssetDeleteEffect, isCollaboratorEffect, isCompletedProjectDelete, isDataAccessUpdateEffect, isDataAccessQueryEffect, isDataModelGraphUpdateEffect, isDataModelQueryEffect, isDbConnectionEffect, isFileSchemaEffect, isOwnerApproval, isPageDeleteEffect, isProjectDeleteEffect, isShareEffect, isTemplateEffect,
} from './approval-effects';
import { CliAssetMaintenance } from './asset-maintenance';
import { CliCollaborators } from './collaborators';
import { CliCommunity } from './community';
import { CliCredentials } from './credentials';
import { CliDataAccessAuthoring } from './data-access-authoring';
import { CliDataAccessQueries } from './data-access-queries';
import { CliDataModelAuthoring } from './data-model-authoring';
import { CliDataModelQueries } from './data-model-queries';
import { CliDatabaseSources } from './database-sources';
import { assertRevision } from './draft-target';
import { CliOperation, CliReleaseApproval, type CliApprovalEffect, type CliApprovalReceipt, type CliCredential, type StoredFileSchemaEffect } from './entities';
import { assertFileSchemaBaseline } from './file-schema-dependencies';
import { CliPageManagement } from './page-management';
import { CliLibraryAuthoring } from './library-authoring';
import { CliProjectAccess, requireCliProjectScope, requireCliScope } from './project-access';
import { appendCliProjectApproval } from './project-events';
import { CliProjectLifecycle } from './project-lifecycle';
import { cliError } from './protocol';
import { CliRollout } from './rollout';
import { CliShares } from './shares';
import { CliTemplates } from './templates';

const PLAN_TTL_MS = 10 * 60_000;
const APPROVAL_TTL_MS = 24 * 60 * 60_000;
const notFound = () => cliError(404, 'APPROVAL_NOT_FOUND', '找不到该审批请求');
const releaseNotFound = () => cliError(404, 'RESOURCE_NOT_FOUND', '找不到该工程的版本快照');

export function approvalStatus(receipt: CliApprovalReceipt): CliApprovalReceipt {
  if (receipt.status !== 'pending' || Date.parse(receipt.expiresAt) > Date.now()) return receipt;
  return { ...receipt, status: 'expired', resolvedAt: receipt.expiresAt };
}

function approvalFailure(error: unknown, effect: CliApprovalEffect): NonNullable<CliApprovalReceipt['error']> {
  if (!(error instanceof HttpException) || error.getStatus() >= 500) throw error;
  const body = error.getResponse();
  const fields = typeof body === 'object'
    ? body as Partial<NonNullable<CliApprovalReceipt['error']>> & { expectedRevision?: number; currentRevision?: number }
    : {};
  const fallback = effect.action === 'library.publish' ? 'LIBRARY_PUBLISH_UNAVAILABLE'
    : effect.action === 'community.submit' ? 'COMMUNITY_SUBMIT_UNAVAILABLE'
    : isTemplateEffect(effect) ? 'TEMPLATE_ACTION_UNAVAILABLE'
    : isDataAccessUpdateEffect(effect) || isDataAccessQueryEffect(effect) ? 'DATA_ACCESS_UPDATE_UNAVAILABLE'
    : isDataModelGraphUpdateEffect(effect) ? 'DATA_MODEL_GRAPH_UNAVAILABLE'
    : isDataModelQueryEffect(effect) ? 'DATA_MODEL_QUERY_UNAVAILABLE'
    : isFileSchemaEffect(effect) ? 'FILE_SOURCE_SCHEMA_UNAVAILABLE'
    : isDbConnectionEffect(effect) ? 'DB_SOURCE_CONNECTION_UNAVAILABLE'
    : isAssetDeleteEffect(effect) ? 'ASSET_DELETE_UNAVAILABLE'
    : isProjectDeleteEffect(effect) ? 'PROJECT_DELETE_UNAVAILABLE'
    : isPageDeleteEffect(effect) ? 'PAGE_DELETE_UNAVAILABLE'
    : isCollaboratorEffect(effect) ? 'COLLABORATOR_ACTION_UNAVAILABLE'
    : isShareEffect(effect) ? 'SHARE_ACTION_UNAVAILABLE' : 'RELEASE_ACTION_UNAVAILABLE';
  return {
    code: fields.code ?? fallback,
    message: fields.message ?? (fallback === 'RELEASE_ACTION_UNAVAILABLE' ? '目标版本或申请权限已变化'
      : typeof body === 'string' ? body : '审批目标或申请权限已变化'),
    details: fields.details ?? (fields.code === 'PROJECT_REVISION_CONFLICT'
      ? { expectedRevision: fields.expectedRevision, currentRevision: fields.currentRevision } : undefined),
  };
}

@Injectable()
export class CliApprovals {
  constructor(
    private readonly db: DataSource,
    private readonly credentials: CliCredentials,
    private readonly access: CliProjectAccess,
    private readonly projects: ProjectsService,
    private readonly releases: ProjectReleasesService,
    private readonly shares: CliShares,
    private readonly collaborators: CliCollaborators,
    private readonly pageManagement: CliPageManagement,
    private readonly projectLifecycle: CliProjectLifecycle,
    private readonly assetMaintenance: CliAssetMaintenance,
    private readonly library: CliLibraryAuthoring,
    private readonly rollout: CliRollout,
    private readonly community: CliCommunity,
    private readonly templates: CliTemplates,
    private readonly dataAccess: CliDataAccessAuthoring,
    private readonly accessQueries: CliDataAccessQueries,
    private readonly dataModels: CliDataModelAuthoring,
    private readonly modelQueries: CliDataModelQueries,
    private readonly databaseSources: CliDatabaseSources,
  ) {}

  plan(principal: CliCredential, input: z.infer<typeof cliActionPlanSchema>) {
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const key = await this.credentials.lockActive(principal, manager);
      if (input.action === 'library.publish') {
        const effect = await this.library.plan(key, input, manager);
        return this.savePlan(manager, key, null, null, effect);
      }
      const { projectId } = input;
      const project = await this.access.require(key, projectId, approvalScope(input), manager, true);
      let effect: CliApprovalEffect, releaseId: string | null = null;
      if (input.action === 'release.publish') {
        releaseId = input.releaseId;
        const actual = await this.releases.currentReleaseId(manager, project);
        effect = { action: input.action, expectedCurrentReleaseId: input.expectedCurrentReleaseId === undefined ? actual : input.expectedCurrentReleaseId };
        if (effect.expectedCurrentReleaseId !== actual) await this.assertBaseline(manager, project, effect);
      } else if (input.action === 'release.restore-draft') {
        releaseId = input.releaseId;
        assertRevision(project, input.expectedRevision);
        effect = { action: input.action, expectedRevision: input.expectedRevision };
      } else if (input.action === 'community.submit') {
        releaseId = input.releaseId;
        effect = await this.community.planSubmit(manager, project, input);
      } else if (input.action === 'template.create' || input.action === 'template.update') {
        effect = await this.templates.plan(manager, project, input);
        releaseId = effect.releaseId;
      } else if (input.action === 'data-access.update') {
        effect = await this.dataAccess.planUpdate(manager, project.userId, input);
      } else if (input.action === 'data-access.configure-query') {
        effect = await this.accessQueries.plan(manager, project.userId, input);
      } else if (input.action === 'data-model.update-graph') {
        effect = await this.dataModels.planGraphUpdate(manager, project.userId, input);
      } else if (input.action === 'data-model.configure-query') {
        effect = await this.modelQueries.plan(manager, project.userId, input);
      } else if (input.action === 'db-source.configure') {
        effect = await this.databaseSources.plan(manager, project.userId, input);
      } else if (input.action === 'collaborator.grant' || input.action === 'collaborator.revoke') {
        effect = await this.collaborators.plan(manager, project, input);
      } else if (input.action === 'page.delete') {
        effect = this.pageManagement.planDelete(project, input);
      } else if (input.action === 'project.delete') {
        effect = await this.projectLifecycle.planDelete(manager, project, input);
      } else if (input.action === 'asset.delete') {
        effect = await this.assetMaintenance.planDelete(manager, project, input);
      } else {
        ({ effect, releaseId } = await this.shares.plan(manager, input));
      }
      return this.savePlan(manager, key, projectId, releaseId, effect);
    });
  }

  planFileSchema(manager: EntityManager, principal: CliCredential, projectId: string, effect: StoredFileSchemaEffect) {
    return manager.transaction('READ COMMITTED', async tx => {
      const key = await this.credentials.lockActive(principal, tx);
      const project = await this.access.require(key, projectId, 'data:source-schema', tx, true);
      await assertFileSchemaBaseline(tx, project.userId, effect);
      return this.savePlan(tx, key, projectId, null, effect);
    });
  }

  private async savePlan(manager: EntityManager, key: CliCredential, projectId: string | null, releaseId: string | null, effect: CliApprovalEffect) {
    const version = await this.releaseMetadata(manager, projectId, releaseId);
    const planId = randomUUID(), expiresAt = new Date(Date.now() + PLAN_TTL_MS);
    await manager.insert(CliReleaseApproval, {
      id: planId, keyId: key.id, familyId: key.familyId, requesterId: key.userId,
      projectId, releaseId, effect, expiresAt, operationId: null, reviewerId: null,
    });
    return { status: 'planned', planId, projectId, ...version, ...describeEffect(effect), expiresAt };
  }

  request(principal: CliCredential, { planId, operationId }: { planId: string; operationId: string }) {
    const requestHash = projectRequestHash({ action: 'approval.request', planId });
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const key = await this.credentials.lockActive(principal, manager);
      const operations = manager.getRepository(CliOperation);
      const previous = await operations.findOneBy({ familyId: key.familyId, operationId });
      if (previous) {
        if (previous.requestHash !== requestHash || !('approvalId' in previous.receipt)) {
          throw cliError(409, 'OPERATION_ID_REUSED', '操作 ID 已用于其他请求');
        }
        await this.checkReceiptAccess(key, previous.receipt, manager);
        return approvalStatus(previous.receipt);
      }
      const plans = manager.getRepository(CliReleaseApproval);
      const plan = await plans.findOne({ where: { id: planId, keyId: key.id }, lock: { mode: 'pessimistic_write' } });
      if (!plan) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到当前凭据的审批计划');
      if (plan.operationId) throw cliError(409, 'PLAN_ALREADY_USED', '该计划已提交审批，请查询原操作回执');
      if (plan.effect.action === 'library.publish') {
        await this.library.assertPlan(key, plan.effect, manager);
      } else {
        if (!plan.projectId) throw notFound();
        const project = await this.access.require(key, plan.projectId, approvalScope(plan.effect), manager, true);
        await this.assertBaseline(manager, project, plan.effect);
      }
      const version = await this.releaseMetadata(manager, plan.projectId, plan.releaseId);
      if (plan.expiresAt.getTime() <= Date.now()) throw cliError(410, 'PLAN_EXPIRED', '计划过期，请重新预检');
      const expiresAt = new Date(Date.now() + APPROVAL_TTL_MS);
      const approvalId = plan.id;
      const receipt = {
        ...describeEffect(plan.effect), ...version, status: 'pending', operationId, approvalId, projectId: plan.projectId,
        expiresAt: expiresAt.toISOString(),
        reviewPath: '/react/glrich/' + approvalReviewSection(plan.effect) + (plan.projectId ? '/' + plan.projectId : '') + '?approval=' + approvalId,
      } as CliApprovalReceipt;
      await plans.update({ id: planId }, { operationId, expiresAt });
      await operations.insert({ familyId: key.familyId, operationId, keyId: key.id, planId, requestHash, receipt });
      return receipt;
    });
  }

  async get(key: CliCredential, id: string) {
    const row = await this.db.getRepository(CliReleaseApproval).findOneBy({ id, familyId: key.familyId });
    const receipt = await this.receipt(this.db.manager, row);
    await this.checkReceiptAccess(key, receipt);
    return receipt;
  }

  withdraw(principal: CliCredential, id: string) {
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const key = await this.credentials.lockActive(principal, manager);
      const row = await manager.getRepository(CliReleaseApproval).findOne({
        where: { id, familyId: key.familyId }, lock: { mode: 'pessimistic_write' },
      });
      if (!row?.operationId) throw notFound();
      const receipt = await this.receipt(manager, row);
      await this.checkReceiptAccess(key, receipt, manager);
      if (receipt.status !== 'pending') return receipt;
      return this.finish(manager, row, receipt, { status: 'cancelled' });
    });
  }

  async review(userId: string, projectId: string | null, id: string) {
    const row = await this.db.getRepository(CliReleaseApproval).findOneBy({ id, projectId: projectId ?? IsNull() });
    if (!row?.operationId) throw notFound();
    const receipt = await this.receipt(this.db.manager, row);
    if (row.effect.action === 'library.publish') {
      await this.library.review(userId, row.effect);
      return { ...receipt, requesterId: row.requesterId };
    }
    if (!projectId) throw notFound();
    if (isCompletedProjectDelete(receipt)) {
      this.requireDeleteReviewer(userId, row);
      return { ...receipt, requesterId: row.requesterId };
    }
    const project = await this.reviewProject(this.db.manager, projectId, userId, row.effect);
    const release = row.releaseId ? await this.db.getRepository(ProjectRelease).findOne({
      where: { projectId, id: row.releaseId }, select: ['projectType'],
    }) : null;
    const query = isDataModelQueryEffect(row.effect) || isDataAccessQueryEffect(row.effect) ? row.effect.changes.query : undefined;
    return {
      ...receipt, projectName: project.name, projectType: row.releaseId ? release?.projectType : project.projectType, requesterId: row.requesterId,
      ...(query?.type === 'SQL' && { proposedStatement: query.statement }),
    };
  }

  async decide(userId: string, projectId: string | null, id: string, decision: 'approve' | 'reject', password?: string) {
    const where = { id, projectId: projectId ?? IsNull() };
    const preliminary = await this.db.getRepository(CliReleaseApproval).findOneBy(where);
    if (!preliminary?.operationId) throw notFound();
    return this.db.transaction('READ COMMITTED', async (manager) => {
      // 凭据、审批、工程按相同顺序加锁，凭据轮换和审批撤回均可与执行串行。
      const requester = decision === 'approve'
        ? await this.credentials.lockActive({ id: preliminary.keyId }, manager).catch((error) => approvalFailure(error, preliminary.effect))
        : null;
      const row = await manager.getRepository(CliReleaseApproval).findOne({
        where, lock: { mode: 'pessimistic_write' },
      });
      if (!row?.operationId) throw notFound();
      const receipt = await this.receipt(manager, row);
      if (isCompletedProjectDelete(receipt)) {
        this.requireDeleteReviewer(userId, row);
        return receipt;
      }
      const reviewer = row.effect.action === 'library.publish'
        ? await this.library.review(userId, row.effect) : undefined;
      const project = projectId ? await this.reviewProject(manager, projectId, userId, row.effect, true) : null;
      const finish = (terminal: Parameters<CliApprovals['finish']>[3]) => this.finish(manager, row, receipt, terminal, userId);
      if (receipt.status !== 'pending') return receipt;
      if (!requester) return finish({ status: 'rejected' });
      this.rollout.assertWrites();
      if ('code' in requester) return finish({ status: 'failed', error: requester });
      const needsPassword = 'protection' in row.effect && row.effect.protection === 'set';
      if (needsPassword !== Boolean(password)) {
        throw cliError(400, 'INVALID_ARGUMENT', needsPassword ? '批准前请输入新访问密码' : '该审批申请不需要访问密码');
      }

      // 回滚领域写入后才记录业务失败，数据库故障由外层事务回滚并保留待审批状态。
      const previousRevision = project?.draftRevision;
      await manager.query('SAVEPOINT cli_approval_effect');
      let result: CliApprovalReceipt['result'];
      try {
        if (row.effect.action === 'library.publish') {
          result = await this.library.publish(requester, reviewer!, row.effect, manager);
        } else if (!project || !projectId) {
          throw notFound();
        } else {
          await this.access.require(requester, projectId, approvalScope(row.effect), manager, true);
          result = await this.applyProjectEffect(manager, project, userId, row, password);
        }
      } catch (error) {
        const failure = approvalFailure(error, row.effect);
        await manager.query('ROLLBACK TO SAVEPOINT cli_approval_effect');
        return finish({ status: 'failed', error: failure });
      }
      const completed = await finish({ status: 'succeeded', result });
      if (previousRevision !== undefined) await appendCliProjectApproval(manager, completed, previousRevision);
      return completed;
    });
  }

  private async applyProjectEffect(manager: EntityManager, project: Project, userId: string, row: CliReleaseApproval, password?: string) {
    const { effect, releaseId } = row;
    if (isAssetDeleteEffect(effect)) return this.assetMaintenance.delete(manager, project, userId, effect);
    if (isProjectDeleteEffect(effect)) return this.projectLifecycle.delete(manager, project, userId, effect);
    if (isPageDeleteEffect(effect)) return this.pageManagement.delete(manager, project, userId, effect);
    if (isCollaboratorEffect(effect)) {
      await this.assertBaseline(manager, project, effect);
      return this.collaborators.apply(manager, project, userId, effect);
    }
    if (isShareEffect(effect)) {
      await this.assertBaseline(manager, project, effect);
      return this.shares.apply(manager, project, userId, effect, password);
    }
    if (effect.action === 'community.submit') return this.community.submit(manager, project, effect);
    if (isTemplateEffect(effect)) return this.templates.apply(manager, project, effect);
    if (isDataAccessUpdateEffect(effect)) return this.dataAccess.applyUpdate(manager, project.userId, effect);
    if (isDataAccessQueryEffect(effect)) return this.accessQueries.apply(manager, project.userId, effect);
    if (isDataModelGraphUpdateEffect(effect)) return this.dataModels.applyGraphUpdate(manager, project.userId, effect);
    if (isDataModelQueryEffect(effect)) return this.modelQueries.apply(manager, project.userId, effect);
    if (isDbConnectionEffect(effect)) return this.databaseSources.apply(manager, project.userId, effect);
    if (isFileSchemaEffect(effect)) {
      await assertFileSchemaBaseline(manager, project.userId, effect);
      return { authorizedPlanHash: effect.planHash };
    }
    if (!releaseId || effect.action === 'library.publish') throw releaseNotFound();
    return effect.action === 'release.publish'
      ? this.releases.publishInTransaction(manager, project, userId, releaseId, effect.expectedCurrentReleaseId)
      : this.releases.restoreDraftInTransaction(manager, project, userId, releaseId, effect.expectedRevision);
  }

  private async receipt(manager: EntityManager, row: CliReleaseApproval | null) {
    if (!row?.operationId) throw notFound();
    const operation = await manager.getRepository(CliOperation).findOneBy({ familyId: row.familyId, operationId: row.operationId });
    if (!operation || !('approvalId' in operation.receipt) || operation.receipt.approvalId !== row.id) throw notFound();
    return approvalStatus(operation.receipt);
  }

  private async checkReceiptAccess(key: CliCredential, receipt: CliApprovalReceipt, manager = this.db.manager) {
    if (receipt.action === 'library.publish') {
      await this.library.actor(key, receipt.libraryKind);
      return;
    }
    if (isCompletedProjectDelete(receipt)) {
      requireCliProjectScope(key, receipt.projectId, 'project:delete');
      return;
    }
    requireCliScope(key, approvalScope(receipt));
    await this.access.require(key, receipt.projectId, approvalProjectScope(receipt), manager);
  }

  private requireDeleteReviewer(userId: string, row: CliReleaseApproval) {
    if (userId !== row.reviewerId) throw notFound();
  }

  private async reviewProject(manager: EntityManager, id: string, userId: string, effect: CliApprovalEffect, lock = false) {
    const project = await manager.getRepository(Project).findOne({
      where: { id }, ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!project || project.config?.templateSource) throw notFound();
    const eligible = isOwnerApproval(effect) ? project.userId === userId
      : await this.projects.canEditProject(project, userId, manager, lock);
    if (!eligible) throw notFound();
    return project;
  }

  private async finish(
    manager: EntityManager, row: CliReleaseApproval, receipt: CliApprovalReceipt,
    terminal: Pick<CliApprovalReceipt, 'status' | 'error' | 'result'>, reviewerId?: string,
  ) {
    const updated = { ...receipt, ...terminal, resolvedAt: new Date().toISOString() };
    if (reviewerId) await manager.update(CliReleaseApproval, { id: row.id }, { reviewerId });
    await manager.update(CliOperation, { familyId: row.familyId, operationId: receipt.operationId }, { receipt: updated });
    return updated;
  }

  private async releaseMetadata(manager: EntityManager, projectId: string | null, id: string | null) {
    if (!id) return {};
    if (!projectId) throw releaseNotFound();
    const release = await manager.getRepository(ProjectRelease).findOne({
      where: { projectId, id }, select: ['id', 'versionNo', 'versionName'],
    });
    if (!release) throw releaseNotFound();
    return { releaseId: release.id, versionNo: release.versionNo, versionName: release.versionName };
  }

  private async assertBaseline(manager: EntityManager, project: Project, effect: Exclude<CliApprovalEffect, { action: 'library.publish' }>) {
    if (effect.action === 'community.submit') return this.community.assertSubmission(manager, project, effect);
    if (isTemplateEffect(effect)) return this.templates.assertPlan(manager, project, effect);
    if (isDataAccessUpdateEffect(effect)) return this.dataAccess.assertPlan(manager, project.userId, effect);
    if (isDataAccessQueryEffect(effect)) return this.accessQueries.assertPlan(manager, project.userId, effect);
    if (isDataModelGraphUpdateEffect(effect)) return this.dataModels.assertGraphPlan(manager, project.userId, effect);
    if (isDataModelQueryEffect(effect)) return this.modelQueries.assertPlan(manager, project.userId, effect);
    if (isDbConnectionEffect(effect)) return this.databaseSources.assertPlan(manager, project.userId, effect);
    if (isFileSchemaEffect(effect)) return assertFileSchemaBaseline(manager, project.userId, effect);
    if (isShareEffect(effect)) return this.shares.assertBaseline(manager, project.id, effect);
    if (isCollaboratorEffect(effect)) return this.collaborators.assertBaseline(manager, project, effect);
    if (isProjectDeleteEffect(effect)) return this.projectLifecycle.assertDelete(manager, project, effect);
    if (isAssetDeleteEffect(effect)) {
      await this.assetMaintenance.assertDelete(manager, project, effect);
      return;
    }
    if (isPageDeleteEffect(effect)) {
      this.pageManagement.assertDelete(project, effect);
      return;
    }
    if (effect.action === 'release.restore-draft') {
      assertRevision(project, effect.expectedRevision);
      return;
    }
    const currentReleaseId = await this.releases.currentReleaseId(manager, project);
    if (currentReleaseId !== effect.expectedCurrentReleaseId) {
      throw cliError(409, 'RELEASE_POINTER_CONFLICT', '线上版本已变化，请读取当前版本后重新预检', {
        expectedCurrentReleaseId: effect.expectedCurrentReleaseId, currentReleaseId,
      });
    }
  }
}
