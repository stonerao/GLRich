import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { cliPageOperationSchema, type CliPageOperation } from '@w3d/contracts/schemas';
import { DataAccessService } from '../data-access/data-access.service';
import type { DataAccessUserContext } from '../data-access/db-source.service';
import type { DataAccess } from '../data-access/entities/data-access.entity';
import { supportsFixedDataAccess } from '../data-access/runtime-reference';
import { DataModelService } from '../data-model/service';
import { DataModelQueryService } from '../data-model/query/service';
import type { DataModel } from '../data-model/entities/model';
import { dataAccessWriteResult, fixedDataAccessFields } from '../cli/data-access';
import { visibleModelFields } from '../cli/data-models';
import { applyPageChanges, planPageChanges, readPageDocument } from '../cli/page-document';
import { writePageDataAccess } from '../cli/page-data-access';
import { inspectPageEvents } from '../cli/page-events';
import { layoutDocument } from '../cli/page-structure';
import { ProjectsService } from '../projects/projects.service';
import { AgentRunService } from './agent-run.service';
import { pageEditTool, type PageEdit } from './page-edit';
import type { AgentDataSelectionDto } from './dto/agent-run.dto';

export async function preparePageEdits(content: string, edits: PageEdit[], binding?: { liveAccess: DataAccess } | {
  operation: Extract<CliPageOperation, { op: 'page.component.bind-model' | 'page.component.bind-data-access' }>;
  models?: Map<string, DataModel>; accesses?: Map<string, DataAccess>;
}) {
  const geometry = await import('@w3d/screen-core/author-layers');
  for (const edit of edits) {
    const { layers, document } = readPageDocument(content);
    const check = (target: PageEdit['target']) => {
      const found = layers.find(layer => layer.id === target.id);
      const title = (layer: typeof layers[number]) => (layer.component.chartConfig as { title?: string })?.title || layer.type;
      if (!found || title(found) !== target.name || (!target.pinned && layers.filter(layer => title(layer) === target.name).length !== 1))
        throw new ConflictException('组件已变化或名称不唯一，请重新选择「' + target.name + '」');
      return { id: found.id };
    };
    const target = check(edit.target);
    let op: CliPageOperation;
    if (edit.kind === 'bind') {
      if (!binding) throw new BadRequestException('请先选择要绑定的数据');
      if ('liveAccess' in binding) {
        const layer = layers.find(item => item.id === target.id)!;
        if (layer.locked || !['TablesBasic', 'ScreenDataTable'].includes(layer.type))
          throw new BadRequestException('动态数据接入需要可编辑的表格组件');
        const access = binding.liveAccess;
        const inputParams = access.inputParams || [];
        const previous = layer.component.request as { dataAccessConfig?: { accessCode?: string; parameters?: Record<string, unknown> } } | undefined;
        const existing = previous?.dataAccessConfig?.accessCode === access.accessCode ? previous.dataAccessConfig.parameters : undefined;
        const parameters = Object.fromEntries(inputParams.filter(p => p.name && (existing?.[p.name] ?? p.defaultValue) != null)
          .map(p => [p.name, existing?.[p.name] ?? p.defaultValue]));
        const missing = inputParams.find(p => p.required && (parameters[p.name] == null || parameters[p.name] === ''));
        if (missing) throw new BadRequestException('数据接入缺少必填参数「' + missing.name + '」，请在数据面板填写');
        if ((layer.component.variableBindings as Record<string, unknown> | undefined)?.dataset)
          throw new BadRequestException('请先解除表格数据集上的变量绑定');
        writePageDataAccess(layer.component, layer.type, {
          accessCode: access.accessCode, accessName: access.accessName, sourceType: access.sourceType,
          mode: access.mode === 'sql' ? 'sql' : 'table', resultType: access.resultType,
          parameters, inputParams: inputParams.map(({ name, type, required }) => ({ name, type, required: Boolean(required) })),
          outputFields: fixedDataAccessFields(access).map(({ name, type }) => ({ name, type: type ?? undefined })),
        });
        content = JSON.stringify(document);
        continue;
      }
      op = { ...binding.operation, target };
    } else if (edit.kind === 'refresh') {
      const receiver = check(edit.receiver);
      const component = layers.find(layer => layer.id === target.id)!.component;
      const events = inspectPageEvents(component, await import('@w3d/screen-core/blueprint'));
      if (!events.scriptedTriggers.some(item => item.trigger === 'click') && events.branches.some(branch =>
        branch.trigger === 'click' && branch.enabled && !branch.controlFlow && branch.actions.some(action =>
          action.action === 'requestData' && action.targets.includes(receiver.id)))) continue;
      op = { op: 'page.event.upsert', target, trigger: 'click', actions: [{ action: 'refresh-data', target: receiver }] };
    } else if (edit.kind === 'selection-layout') {
      const targets = [target, ...edit.others.map(check)];
      if (edit.layout.includes('等距')) {
        op = { op: 'page.component.distribute', targets, axis: edit.layout === '水平等距分布' ? 'x' : 'y' };
      } else {
        const alignments = { 左对齐: 'left', 右对齐: 'right', 顶端对齐: 'top', 底端对齐: 'bottom', 水平居中对齐: 'center', 垂直居中对齐: 'middle' } as const;
        op = { op: 'page.component.align', targets, to: 'selection', alignment: alignments[edit.layout as keyof typeof alignments] };
      }
    } else if (edit.kind === 'align') {
      op = { op: 'page.component.align', targets: [target], to: 'canvas', alignment: edit.alignment };
    } else if (edit.kind === 'move') {
      op = { op: 'page.component.move', targets: [target], dx: edit.dx, dy: edit.dy };
    } else {
      const anchor = check(edit.anchor);
      const screen = layoutDocument(document, {});
      const locations = geometry.withNavigationGeometry(screen, undefined, () => geometry.locateComponents(screen));
      const from = locations.find(item => item.component.id === target.id)!;
      const to = locations.find(item => item.component.id === anchor.id)!;
      if (from.component === to.component || from.ancestors.includes(to.component) || to.ancestors.includes(from.component))
        throw new BadRequestException('请选择两个独立的组件进行定位');
      const right = edit.corner.startsWith('右'), top = edit.corner.endsWith('上');
      op = { op: 'page.component.move', targets: [target],
        dx: to.world.x + (right ? to.world.w - from.world.w : 0) - from.world.x,
        dy: to.world.y + (top ? -from.world.h : to.world.h) - from.world.y };
    }
    const changes = await planPageChanges(content, [cliPageOperationSchema.parse(op)], undefined, binding && 'operation' in binding ? binding.models : undefined, binding && 'operation' in binding ? binding.accesses : undefined);
    if (changes.length) content = await applyPageChanges(content, changes);
  }
  return content;
}

@Injectable()
export class AgentPageEditService {
  constructor(private readonly runs: AgentRunService, private readonly projects: ProjectsService,
    private readonly models: DataModelService, private readonly queries: DataModelQueryService, private readonly accesses: DataAccessService) {}

  async prepare(user: DataAccessUserContext, runId: string, content: string) {
    const run = await this.runs.getOwnedRun(user.id, runId);
    const step = run.planJson?.steps.find(item => item.toolName === pageEditTool);
    if (run.scope !== 'CHART' || !step || !run.planHash || run.approvedPlanHash !== run.planHash || !run.projectId)
      throw new ForbiddenException('页面操作尚未获准');
    const project = await this.projects.findOneAccessibleByUser(run.projectId, user.id);
    if (!await this.projects.canEditProject(project, user.id)) throw new ForbiddenException('当前用户没有项目编辑权限');
    if (String(project.draftRevision) !== run.baseRevision) throw new ConflictException('页面版本已变化，请重新生成计划');
    const edits = step.input.edits as PageEdit[];
    const selection = run.contextJson?.selectedData;
    const binding = selection && edits.some(edit => edit.kind === 'bind') ? await this.binding(user, project.userId, selection) : undefined;
    return { content: await preparePageEdits(content, edits, binding) };
  }

  private async binding(user: DataAccessUserContext, owner: string, selection: AgentDataSelectionDto) {
    const target = { name: '当前表格' };
    if (selection.kind === 'model') {
      const model = await this.models.entity(selection.key, user);
      if (model.status !== 1 || model.modelName !== selection.name) throw new ConflictException('所选数据模型已变化，请重新选择');
      await this.queries.readOnlyContext(model, user);
      const columns = visibleModelFields(model).map(field => field.fieldName);
      return { operation: { op: 'page.component.bind-model' as const, target, dataModel: { id: model.id, version: model.version }, channels: { columns }, parameters: {} }, models: new Map([[model.id, model]]) };
    }
    const access = selection.resourceId ? await this.accesses.findById(selection.resourceId, user) : await this.accesses.findByAccessCode(selection.key, user);
    if (access.accessCode !== selection.key || access.ownerId !== owner || access.status !== 1 || access.accessName !== selection.name)
      throw new BadRequestException('请选择工程所有者可用的已启用数据接入');
    if (!supportsFixedDataAccess(access)) return { liveAccess: access };
    const columns = fixedDataAccessFields(access).map(field => field.name);
    return { operation: { op: 'page.component.bind-data-access' as const, target, dataAccess: { id: access.id, revision: dataAccessWriteResult(access).revision }, channels: { columns }, parameters: {} }, accesses: new Map([[access.id, access]]) };
  }
}
