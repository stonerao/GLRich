import { Body, Controller, HttpException, Param, Post, Req, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { CliOperation, CliDraftPlan } from './entities';
import { CliCredentials } from './credentials';
import { CliProjectAccess } from './project-access';
import { CliProjects } from './projects';
import { applyPageChanges } from './page-document';
import { draftEditorSession, locatePage } from './draft-target';
import { editorHash, editorPending, editorStatus, type EditorIdentity } from './editor-draft';
import { cliError, cliInput, CliEnvelope, CliExceptionFilter, type CliRequest } from './protocol';

const identity = z.strictObject({ sessionId: z.uuid(), pageUid: z.string().min(1).max(128) });
const decision = identity.extend({ planId: z.uuid(), decision: z.enum(['accept', 'conflict', 'synced']), detail: z.string().max(512).optional() });

@Controller('api/project/:projectId/cli-editor')
@UseGuards(AuthGuard('jwt'))
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
export class CliEditorDraftController {
  constructor(private readonly db: DataSource, private readonly keys: CliCredentials, private readonly access: CliProjectAccess,
    private readonly drafts: CliProjects) {}

  @Post('poll')
  async poll(@Req() { user }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    const editor = { ...cliInput(identity, body), userId: user.id, projectId };
    const op = await this.db.getRepository(CliOperation).createQueryBuilder('op')
      .innerJoin(CliDraftPlan, 'plan', 'plan.id = op.planId')
      .where('plan.projectId = :projectId AND plan.pageUid = :pageUid AND plan.expiresAt > CURRENT_TIMESTAMP(6)', editor)
      .andWhere('op.requestHash = :hash', { hash: editorHash(editor) })
      .andWhere(`((JSON_UNQUOTE(JSON_EXTRACT(op.receipt, '$.status')) = 'running' AND op.createdAt > TIMESTAMPADD(SECOND, -60, CURRENT_TIMESTAMP(6))) OR JSON_UNQUOTE(JSON_EXTRACT(op.receipt, '$.editorSynced')) = 'false')`)
      .orderBy("CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(op.receipt, '$.status')) = 'running' THEN 0 ELSE 1 END", 'ASC')
      .addOrderBy('op.createdAt', 'ASC').getOne();
    if (!op?.planId) return { job: null };
    const project = await this.authorize(op, editor);
    const page = locatePage(project, editor.pageUid);
    const receipt = op.receipt;
    if (editorPending(receipt)) {
      if (editorStatus(receipt).status !== 'running') return { job: null };
      if (project.draftRevision !== receipt.baseRevision) {
        await this.finish(op, 'PROJECT_REVISION_CONFLICT', '工程版本已变化，请重新预检');
        return { job: null };
      }
      const plan = await this.db.getRepository(CliDraftPlan).findOneByOrFail({ id: op.planId });
      const content = await applyPageChanges(page.contentJson, plan.changes, { width: page.width, height: page.height });
      return { job: { planId: plan.id, baseRevision: plan.baseRevision, content } };
    }
    if ('editorSynced' in receipt) return { job: { planId: op.planId, baseRevision: receipt.previousRevision,
      revision: receipt.draftRevision, head: project.draftRevision, content: page.contentJson } };
    return { job: null };
  }

  @Post('respond')
  async respond(@Req() { user }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    const input = cliInput(decision, body);
    const editor = { ...input, userId: user.id, projectId };
    const op = await this.db.getRepository(CliOperation).findOneBy({ planId: input.planId, requestHash: editorHash(editor) });
    if (!op) throw cliError(404, 'RESOURCE_NOT_FOUND', '当前画布没有此操作');
    await this.authorize(op, editor);
    if (input.decision === 'synced') {
      return this.finish(op);
    }
    if (input.decision === 'conflict') return this.finish(op, 'EDITOR_CONFLICT', input.detail || '画布有冲突的未保存修改');
    try {
      return await this.drafts.commitDraft({ id: op.keyId }, { planId: input.planId, operationId: op.operationId }, editor);
    } catch (reason) {
      if (!(reason instanceof HttpException) || reason.getStatus() >= 500) throw reason;
      const response = reason.getResponse() as { code?: string; message?: string };
      return this.finish(op, response.code || 'EDITOR_COMMIT_FAILED', response.message || '画布提交失败');
    }
  }

  private async authorize(op: CliOperation, editor: EditorIdentity) {
    const key = await this.keys.readActive(op.keyId, this.db.manager);
    if (key.userId !== editor.userId) throw cliError(403, 'CLI_SCOPE_DENIED', '凭据属于其他账号');
    const project = await this.access.require(key, editor.projectId, 'draft:write');
    if (draftEditorSession(locatePage(project, editor.pageUid), key.userId) !== editor.sessionId) throw cliError(409, 'PAGE_LOCK_CONFLICT', '画布会话已变化');
    return project;
  }

  private finish(op: CliOperation, code?: string, message = '') {
    return this.db.transaction(async manager => {
      await this.keys.lockActive({ id: op.keyId }, manager);
      const repo = manager.getRepository(CliOperation);
      const where = { familyId: op.familyId, operationId: op.operationId };
      const { receipt } = await repo.findOneByOrFail(where);
      if (editorPending(receipt) && receipt.status === 'running' && code) {
        receipt.status = 'failed';
        receipt.error = { code, message };
      } else if (!code && 'editorSynced' in receipt) receipt.editorSynced = true;
      else return receipt;
      await repo.update(where, { receipt });
      return receipt;
    });
  }
}
