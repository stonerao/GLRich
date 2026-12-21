import { HttpException, Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { DataSource, In, LessThanOrEqual, MoreThan, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { cliRuntimeAnalysisComponentTypeSchema, type CliRuntimeTourAction, type CliRuntimeTourResult, type cliRuntimeCaptureUploadSchema,
  type cliRuntimeComponentListSchema, type cliRuntimeInvokeSchema, type cliRuntimeLayerListSchema, type cliRuntimePageControlListSchema,
  type cliRuntimePollSchema, type cliRuntimeVariableListSchema } from '@w3d/contracts/schemas';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { Project } from '../projects/entities/project.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import { ProjectsService } from '../projects/projects.service';
import { CliCredentials } from './credentials';
import { CliCredential, CliExportJob, CliOperation } from './entities';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';
import { CliRollout } from './rollout';
import { CliRuntimeSession, isRuntimeReceipt, runtimeStatus, scopeForRuntimeAction, type RuntimeReceipt, type RuntimeTarget } from './runtime-session';
import { confirmsCamera, pageOf, requireRuntimePage, runtimeCameraViews, runtimePageDocument, runtimeSceneDocument, runtimeVisibilityTargets, sameTarget, sceneOf, sessionTarget } from './runtime-target';
import { reserveRuntimeCapture, runtimeFingerprint, storeRuntimeCapture, validateRuntimePng } from './runtime-capture';
import { sceneComponents, sceneComponentSummary } from './scene-document';
import { animationOutcome } from './runtime-animation';
import { listPageVariables, resolvePageVariable } from './page-variables';
import { assertRuntimeVariableValue, variableOutcome } from './runtime-variables';
import { allowsPageControl, pageControlOutcome, pageControlTypesFor, runtimePageControlType } from './runtime-page-controls';
import { runtimeLayerSummary } from './page-document';

const scope = 'runtime:control';
const heartbeatMs = 20_000;
const consentMs = 30 * 60_000;
const invocationMs = 16_000;
const captureMs = 45_000;
const digest = (proof: string) => createHash('sha256').update(proof).digest();
const noSession = () => cliError(409, 'RUNTIME_OFFLINE', '预览会话已离线或未授权');
const layerControlDenied = (target: RuntimeTarget) => cliError(409, 'RUNTIME_LAYER_CONTROL_NOT_ALLOWED',
  sceneOf(target) ? '目标标签页尚未允许控制三维组件显隐' : '目标标签页尚未允许控制二维图层显隐');
const tourDenied = () => cliError(409, 'RUNTIME_TOUR_NOT_ALLOWED', '目标标签页尚未允许控制定点漫游');
const animationDenied = () => cliError(409, 'RUNTIME_ANIMATION_NOT_ALLOWED', '目标标签页尚未允许控制模型动画');
const pageVariablesDenied = () => cliError(409, 'RUNTIME_PAGE_VARIABLES_NOT_ALLOWED', '目标标签页尚未允许读写页面变量');
const pageControlsDenied = () => cliError(409, 'RUNTIME_PAGE_CONTROLS_NOT_ALLOWED', '目标标签页尚未允许操作二维控件');
const analysisControlsDenied = () => cliError(409, 'RUNTIME_ANALYSIS_CONTROLS_NOT_ALLOWED', '目标标签页尚未允许操作分析查询');

function tourOutcome(action: CliRuntimeTourAction, result: CliRuntimeTourResult, now: number): Partial<RuntimeReceipt> {
  const command = action.type === 'w3d.tour.control' ? action.command : undefined;
  const invalid = {
    status: command ? 'unconfirmed' : 'failed', code: 'RUNTIME_TOUR_STATE_INVALID',
  } as const;
  if (!result.ok && result.reason === 'unavailable') return { status: 'failed', code: 'RUNTIME_TOUR_UNAVAILABLE', browserApplied: false };
  if (!result.ok && result.reason === 'unconfirmed') return { status: 'unconfirmed', code: 'RUNTIME_TOUR_UNCONFIRMED' };
  if (!('tour' in result)) return invalid;
  const { tour } = result;
  if (tour.viewIndex !== null && tour.viewIndex >= tour.viewCount || tour.state !== 'idle' && tour.viewCount < 2) return invalid;
  const observedTour = { ...tour, componentId: action.componentId };
  if (!result.ok) {
    return command && tour.state !== command.expectedState
      ? { status: 'failed', code: 'RUNTIME_TOUR_STATE_CHANGED', runtimeExecuted: true, browserApplied: false, observedTour }
      : invalid;
  }
  if (result.previousState !== command?.expectedState) return invalid;
  if (command) {
    const completed = tour.state === 'idle' && tour.loopCount > 0 && tour.completedLoops === tour.loopCount;
    const expected = command.mode === 'stop' ? tour.state === 'idle' : command.mode === 'pause' ? tour.state === 'paused' :
      tour.state === 'playing' || completed;
    if (!expected) return invalid;
  }
  return { status: 'succeeded', confirmedAt: new Date(now).toISOString(), runtimeExecuted: true, browserApplied: Boolean(command), observedTour };
}

function sessionView(session: CliRuntimeSession, canCapture = true) {
  return {
    sessionId: session.id, projectId: session.projectId, ...sessionTarget(session),
    mode: !session.sceneId ? 'release-preview' : session.pageUid ? 'release-embedded-w3d-preview' : 'release-w3d-preview',
    methods: [
      session.sceneId ? 'w3d.camera.apply-view' : 'preview.navigate',
      ...(session.sceneId && session.allowCameraRead ? ['w3d.camera.inspect'] : []),
      ...(session.sceneId && session.allowCameraTours ? ['w3d.tour.inspect', 'w3d.tour.control'] : []),
      ...(session.sceneId && session.allowModelAnimations ? ['w3d.animation.inspect', 'w3d.animation.control'] : []),
      ...(!session.sceneId && session.allowPageVariables ? ['preview.variable.inspect', 'preview.variable.set'] : []),
      ...(!session.sceneId && (session.allowPageControls || session.allowAnalysisControls) ? ['preview.control.inspect', 'preview.control.act'] : []),
      ...(session.sceneId && session.allowCameraFocus ? ['w3d.camera.focus-component'] : []),
      ...(canCapture && session.allowCapture ? ['preview.capture'] : []),
      ...(session.sceneId && session.allowModelTargets ? ['w3d.model.targets'] : []),
      ...(session.allowLayerControl ? [session.sceneId ? 'w3d.component.set-visible' : 'preview.layer.set-visible'] : []),
      ...(session.allowVisibilityRead ? [session.sceneId ? 'w3d.component.inspect' : 'preview.layer.inspect'] : []),
    ],
    onlineUntil: session.onlineUntil, consentUntil: session.consentUntil,
  };
}

@Injectable()
export class CliRuntime {
  constructor(
    private readonly db: DataSource,
    private readonly projects: ProjectsService,
    private readonly credentials: CliCredentials,
    private readonly access: CliProjectAccess,
    private readonly rollout: CliRollout,
  ) {}

  async list(key: CliCredential, projectId: string) {
    this.rollout.assertWrites();
    await this.access.require(key, projectId, scope);
    const now = new Date();
    const sessions = await this.db.getRepository(CliRuntimeSession).find({
      where: { projectId, userId: key.userId, onlineUntil: MoreThan(now), consentUntil: MoreThan(now) }, order: { onlineUntil: 'DESC' },
    });
    if (!sessions.length) return [];
    const screenReleaseIds = [...new Set(sessions.filter((session) => !session.sceneId).map((session) => session.releaseId))];
    const pages = screenReleaseIds.length ? await this.db.getRepository(ProjectReleasePage).find({
      select: { releaseId: true, pageUid: true, pageName: true },
      where: { projectId, releaseId: In(screenReleaseIds) },
      order: { sortOrder: 'ASC', pageUid: 'ASC' },
    }) : [];
    const describes = await Promise.all(sessions.map(async (session) => {
      const view = sessionView(session);
      if (session.sceneId) {
        const views = await runtimeCameraViews(this.db.manager, projectId, sessionTarget(session));
        if (!views) return null;
        const methods = views.length ? view.methods : view.methods.filter(method => method !== 'w3d.camera.apply-view');
        return methods.length ? { ...view, methods, cameraViews: views.map(({ id, name }) => ({ id, name })) } : null;
      }
      return { ...view, pages: pages.filter((page) => page.releaseId === session.releaseId).map(({ pageUid, pageName }) => ({ pageUid, pageName })) };
    }));
    return describes.filter((view) => view !== null);
  }

  private async readSessionTarget(key: CliCredential, projectId: string, sessionId: string, target: RuntimeTarget) {
    this.rollout.assertWrites();
    await this.access.require(key, projectId, scope);
    const session = await this.db.manager.findOneBy(CliRuntimeSession, { id: sessionId, userId: key.userId, projectId });
    if (!session || session.onlineUntil.getTime() <= Date.now() || session.consentUntil.getTime() <= Date.now()) throw noSession();
    if (!sameTarget(sessionTarget(session), target)) throw cliError(409, 'RUNTIME_TARGET_CHANGED', '预览目标已变化，请读取会话现状', { current: sessionView(session) });
    return session;
  }

  async variables(key: CliCredential, projectId: string, query: z.infer<typeof cliRuntimeVariableListSchema>) {
    const { sessionId, match, offset, limit, ...target } = query;
    const session = await this.readSessionTarget(key, projectId, sessionId, target);
    if (!session.allowPageVariables) throw pageVariablesDenied();
    const { document } = await runtimePageDocument(this.db.manager, projectId, target.releaseId, target.pageUid);
    const needle = match?.toLowerCase();
    const variables = listPageVariables(document, false).variables
      .filter(({ id, name, type }) => !needle || [id, name, type].some(value => value.toLowerCase().includes(needle)))
      .map(({ id, name, type }) => ({ id, name, type }));
    const items = variables.slice(offset, offset + limit);
    return { target, sessionId, items, total: variables.length, nextOffset: offset + items.length < variables.length ? offset + items.length : null };
  }

  async controls(key: CliCredential, projectId: string, query: z.infer<typeof cliRuntimePageControlListSchema>) {
    const { sessionId, match, offset, limit, ...target } = query;
    const session = await this.readSessionTarget(key, projectId, sessionId, target);
    if (!session.allowPageControls && !session.allowAnalysisControls) throw pageControlsDenied();
    const { layers } = await runtimePageDocument(this.db.manager, projectId, target.releaseId, target.pageUid);
    const needle = match?.toLowerCase();
    const filtered = layers.flatMap(layer => {
      const type = runtimePageControlType(layer.type, layer.component);
      if (!type || !allowsPageControl(session, type)) return [];
      const summary = runtimeLayerSummary(layer);
      return !needle || [summary.id, summary.name, type].some(value => value.toLowerCase().includes(needle)) ? [summary] : [];
    });
    const items = filtered.slice(offset, offset + limit);
    return { target, sessionId, items, total: filtered.length, nextOffset: offset + items.length < filtered.length ? offset + items.length : null };
  }

  async layers(key: CliCredential, projectId: string, query: z.infer<typeof cliRuntimeLayerListSchema | typeof cliRuntimeComponentListSchema>, type?: 'CameraTour' | 'ModelLoader') {
    const { sessionId, match, offset, limit, ...target } = query;
    const session = await this.readSessionTarget(key, projectId, sessionId, target);
    if (type === 'CameraTour') {
      if (!session.allowCameraTours) throw tourDenied();
    } else if (type === 'ModelLoader') {
      if (!session.allowModelAnimations) throw animationDenied();
    } else if (!session.allowLayerControl && !session.allowVisibilityRead && !(sceneOf(target) && session.allowCameraFocus)) {
      throw layerControlDenied(target);
    }
    const layers = await runtimeVisibilityTargets(this.db.manager, projectId, target);
    const needle = match?.toLowerCase();
    const filtered = layers.filter(layer => (type === undefined || layer.type === type) &&
      (!needle || [layer.id, layer.name, layer.type].some(value => value.toLowerCase().includes(needle))));
    const items = filtered.slice(offset, offset + limit);
    return { target, sessionId, items, total: filtered.length, nextOffset: offset + items.length < filtered.length ? offset + items.length : null };
  }

  register(userId: string, projectId: string, target: RuntimeTarget, {
    allowCapture = false, allowModelTargets = false, allowLayerControl = false, allowCameraFocus = false,
    allowVisibilityRead = false, allowCameraRead = false, allowCameraTours = false, allowModelAnimations = false, allowPageVariables = false,
    allowPageControls = false, allowAnalysisControls = false,
  } = {}) {
    this.rollout.assertAccount(userId);
    this.rollout.assertWrites();
    return this.db.transaction('READ COMMITTED', async (manager) => {
      await this.browserProject(manager, userId, projectId, true);
      const pageUid = pageOf(target), sceneId = sceneOf(target);
      if (sceneId) {
        const views = await runtimeCameraViews(manager, projectId, target);
        if (!views) throw cliError(404, 'RESOURCE_NOT_FOUND', '当前预览版本不存在该独立三维场景');
        if (!views.length && !allowCapture && !allowModelTargets && !allowLayerControl && !allowCameraFocus && !allowVisibilityRead && !allowCameraRead && !allowCameraTours && !allowModelAnimations) {
          throw cliError(409, 'RUNTIME_VIEW_UNAVAILABLE', '该版本没有已保存的可用相机视角');
        }
      } else if (pageUid) {
        await requireRuntimePage(manager, projectId, target.releaseId, pageUid);
      }
      const sessions = manager.getRepository(CliRuntimeSession);
      const now = Date.now();
      await sessions.delete({ projectId, userId, onlineUntil: LessThanOrEqual(new Date(now)) });
      if (await sessions.countBy({ projectId, userId }) >= 12) throw cliError(429, 'RATE_LIMITED', '同一工程最多开启 12 个预览控制会话');
      const proof = randomBytes(32).toString('hex');
      const session = sessions.create({
        id: randomUUID(), projectId, userId, digest: digest(proof).toString('hex'), releaseId: target.releaseId, pageUid, sceneId,
        allowCapture, allowModelTargets, allowLayerControl, allowCameraFocus, allowVisibilityRead, allowCameraRead, allowCameraTours, allowModelAnimations,
        allowPageVariables, allowPageControls, allowAnalysisControls,
        onlineUntil: new Date(now + heartbeatMs), consentUntil: new Date(now + consentMs), pending: null,
      });
      await sessions.insert(session);
      return { ...sessionView(session), proof };
    });
  }

  invoke(principal: CliCredential, projectId: string, input: z.infer<typeof cliRuntimeInvokeSchema>) {
    const requestHash = projectRequestHash({ projectId, input, command: 'runtime.invoke' });
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const key = await this.credentials.lockActive(principal, manager);
      const action = input.action.type;
      const runtimeScope = scopeForRuntimeAction(action);
      await this.access.require(key, projectId, runtimeScope, manager);
      const operations = manager.getRepository(CliOperation);
      const operationKey = { familyId: key.familyId, operationId: input.operationId };
      const previous = await operations.findOneBy(operationKey);
      if (previous) {
        if (previous.requestHash !== requestHash || !isRuntimeReceipt(previous.receipt)) {
          throw cliError(409, 'OPERATION_ID_REUSED', '操作 ID 已用于其他请求');
        }
        return runtimeStatus(previous.receipt);
      }
      const session = await this.lockSession(manager, key.userId, projectId, input.sessionId);
      const now = Date.now();
      if (session.onlineUntil.getTime() <= now || session.consentUntil.getTime() <= now) throw noSession();
      if (!sameTarget(sessionTarget(session), input.expected)) {
        throw cliError(409, 'RUNTIME_TARGET_CHANGED', '预览目标已变化，请读取会话现状', { current: sessionView(session) });
      }
      const pending = await this.pendingOperation(manager, session);
      if (pending && ['queued', 'running'].includes(pending.receipt.status)) {
        throw cliError(409, 'RUNTIME_BUSY', '目标预览正在处理另一操作');
      }
      let target: RuntimeTarget = input.expected;
      let cameraView: RuntimeReceipt['cameraView'];
      let focusComponentId: RuntimeReceipt['focusComponentId'];
      let modelTargetQuery: RuntimeReceipt['modelTargetQuery'];
      let modelAsset: RuntimeReceipt['modelAsset'];
      let layerVisibility: RuntimeReceipt['layerVisibility'];
      let inspectComponentId: RuntimeReceipt['inspectComponentId'];
      let tourAction: RuntimeReceipt['tourAction'];
      let animationAction: RuntimeReceipt['animationAction'];
      let variable: Pick<RuntimeReceipt, 'variableAction' | 'variableTarget'> | undefined;
      let control: Pick<RuntimeReceipt, 'pageControlAction' | 'pageControlType'> | undefined;
      if (input.action.type === 'preview.navigate') {
        target = { releaseId: session.releaseId, pageUid: input.action.pageUid };
        if (sameTarget(target, input.expected)) throw cliError(400, 'INVALID_ARGUMENT', '目标页已经打开');
        await requireRuntimePage(manager, projectId, session.releaseId, input.action.pageUid);
      } else if (input.action.type === 'w3d.camera.apply-view') {
        const { viewId } = input.action;
        const views = await runtimeCameraViews(manager, projectId, input.expected);
        cameraView = views?.find((view) => view.id === viewId);
        if (!cameraView) throw cliError(404, 'RESOURCE_NOT_FOUND', '当前固定版本不存在所选相机视角');
      } else if (input.action.type === 'w3d.camera.inspect') {
        if (!session.allowCameraRead) throw cliError(409, 'RUNTIME_CAMERA_READ_NOT_ALLOWED', '目标标签页尚未允许读取当前相机');
        if (!await runtimeSceneDocument(manager, projectId, input.expected)) {
          throw cliError(404, 'RESOURCE_NOT_FOUND', '当前预览版本不存在该独立三维场景');
        }
      } else if (input.action.type === 'w3d.tour.inspect' || input.action.type === 'w3d.tour.control') {
        if (!session.allowCameraTours) throw tourDenied();
        const components = await runtimeVisibilityTargets(manager, projectId, input.expected);
        const { componentId } = input.action;
        if (!components.some(component => component.id === componentId && component.type === 'CameraTour')) {
          throw cliError(404, 'RESOURCE_NOT_FOUND', '当前固定版本不存在指定的定点漫游组件');
        }
        tourAction = input.action;
      } else if (input.action.type === 'w3d.animation.inspect' || input.action.type === 'w3d.animation.control') {
        if (!session.allowModelAnimations) throw animationDenied();
        const components = await runtimeVisibilityTargets(manager, projectId, input.expected);
        const { componentId } = input.action;
        if (!components.some(component => component.id === componentId && component.type === 'ModelLoader')) {
          throw cliError(404, 'RESOURCE_NOT_FOUND', '当前固定版本不存在指定的模型加载器');
        }
        animationAction = input.action;
      } else if (input.action.type === 'preview.variable.inspect' || input.action.type === 'preview.variable.set') {
        const { releaseId, pageUid } = session;
        if (!session.allowPageVariables || !pageUid) throw pageVariablesDenied();
        const { document } = await runtimePageDocument(manager, projectId, releaseId, pageUid);
        const { id, type, ref } = resolvePageVariable(document, { id: input.action.variableId }, new Map());
        if (input.action.type === 'preview.variable.set') assertRuntimeVariableValue(type, input.action.value);
        variable = { variableAction: input.action, variableTarget: { id, type, ref } };
      } else if (input.action.type === 'preview.control.inspect' || input.action.type === 'preview.control.act') {
        const pageUid = pageOf(input.expected);
        if (!pageUid || (!session.allowPageControls && !session.allowAnalysisControls)) throw pageControlsDenied();
        const action = input.action;
        const { layers } = await runtimePageDocument(manager, projectId, input.expected.releaseId, pageUid);
        const layer = layers.find(({ id }) => id === action.componentId);
        if (!layer) throw cliError(404, 'RESOURCE_NOT_FOUND', '当前固定页面不存在指定控件');
        const type = runtimePageControlType(layer.type, layer.component);
        if (!type || action.type === 'preview.control.act' && !pageControlTypesFor[action.command.kind].includes(type)) {
          throw cliError(422, 'RUNTIME_CONTROL_METHOD_UNAVAILABLE', '控件类型不支持此在线动作');
        }
        if (!allowsPageControl(session, type)) throw cliRuntimeAnalysisComponentTypeSchema.safeParse(type).success ? analysisControlsDenied() : pageControlsDenied();
        control = { pageControlAction: action, pageControlType: type };
      } else if (input.action.type === 'w3d.camera.focus-component') {
        if (!session.allowCameraFocus) throw cliError(409, 'RUNTIME_CAMERA_FOCUS_NOT_ALLOWED', '目标标签页尚未允许聚焦组件');
        const { componentId } = input.action;
        const components = await runtimeVisibilityTargets(manager, projectId, input.expected);
        if (!components.some(component => component.id === componentId)) throw cliError(404, 'RESOURCE_NOT_FOUND', '当前固定版本的场景不存在指定组件');
        focusComponentId = componentId;
      } else if (input.action.type === 'w3d.model.targets') {
        if (!session.allowModelTargets) throw cliError(409, 'RUNTIME_MODEL_TARGETS_NOT_ALLOWED', '目标标签页尚未允许读取模型目标');
        const document = await runtimeSceneDocument(manager, projectId, input.expected);
        const { componentId, match, offset, limit } = input.action;
        const component = document && sceneComponents(document).find(item => item.id === componentId);
        if (!component || component.type !== 'ModelLoader') throw cliError(404, 'RESOURCE_NOT_FOUND', '当前固定版本不存在指定的模型加载器');
        modelTargetQuery = { componentId, match, offset, limit };
        const model = sceneComponentSummary(component).model;
        if (model) modelAsset = { id: model.id, version: model.version };
      } else if (input.action.type === 'preview.layer.set-visible' || input.action.type === 'w3d.component.set-visible' ||
          input.action.type === 'preview.layer.inspect' || input.action.type === 'w3d.component.inspect') {
        const visibility = input.action;
        const changesVisibility = 'visible' in visibility;
        if (changesVisibility && !session.allowLayerControl) throw layerControlDenied(input.expected);
        if (!changesVisibility && !session.allowVisibilityRead) throw cliError(409, 'RUNTIME_VISIBILITY_READ_NOT_ALLOWED', '目标标签页尚未允许读取实际显隐');
        const { componentId } = visibility;
        const layers = await runtimeVisibilityTargets(manager, projectId, input.expected);
        if (!layers.some(layer => layer.id === componentId)) throw cliError(404, 'RESOURCE_NOT_FOUND',
          sceneOf(input.expected) ? '当前固定版本的场景不存在指定组件' : '当前固定版本的页面不存在指定图层');
        if (changesVisibility) layerVisibility = { componentId, visible: visibility.visible };
        else inspectComponentId = componentId;
      }
      const receipt: RuntimeReceipt = {
        action, runtimeScope, status: 'queued', operationId: input.operationId, projectId, sessionId: session.id,
        from: input.expected, target, expiresAt: new Date(Math.min(now + (action === 'preview.capture' ? captureMs : invocationMs), session.consentUntil.getTime())).toISOString(),
        runtimeExecuted: false, browserApplied: false, draftCommitted: false,
        ...(cameraView ? { cameraView } : {}),
        ...(focusComponentId ? { focusComponentId } : {}),
        ...(modelTargetQuery ? { modelTargetQuery } : {}),
        ...(modelAsset ? { modelAsset } : {}),
        ...(layerVisibility ? { layerVisibility } : {}),
        ...(inspectComponentId ? { inspectComponentId } : {}),
        ...(tourAction ? { tourAction } : {}),
        ...(animationAction ? { animationAction } : {}),
        ...variable,
        ...control,
      };
      if (action === 'preview.capture') {
        if (!session.allowCapture) throw cliError(409, 'RUNTIME_CAPTURE_NOT_ALLOWED', '目标标签页尚未允许截图');
        receipt.sourceFingerprint = await runtimeFingerprint(manager, projectId, target);
        receipt.captureId = await reserveRuntimeCapture(manager, key, receipt);
      }
      await operations.insert({ ...operationKey, keyId: key.id, planId: null, requestHash, receipt });
      await manager.update(CliRuntimeSession, session.id, { pending: operationKey });
      return receipt;
    });
  }

  poll(userId: string, projectId: string, sessionId: string, input: z.infer<typeof cliRuntimePollSchema>) {
    return this.db.transaction('READ COMMITTED', async (manager) => {
      await this.browserProject(manager, userId, projectId);
      const session = await this.lockSession(manager, userId, projectId, sessionId, input.proof);
      const now = Date.now();
      if (session.onlineUntil.getTime() <= now || session.consentUntil.getTime() <= now || session.releaseId !== input.target.releaseId) throw noSession();
      const pageUid = pageOf(input.target);
      if (session.sceneId !== sceneOf(input.target) || (session.sceneId && session.pageUid !== pageUid)) throw noSession();
      if (session.pageUid !== pageUid && pageUid) await requireRuntimePage(manager, projectId, session.releaseId, pageUid);
      session.pageUid = pageUid;
      session.onlineUntil = new Date(Math.min(now + heartbeatMs, session.consentUntil.getTime()));
      const pending = await this.pendingOperation(manager, session);
      let command: { receipt: RuntimeReceipt; remainingMs: number } | undefined;
      if (pending?.receipt.status === 'queued') {
        const receipt = pending.receipt;
        if (!sameTarget(receipt.from, input.target)) {
          await this.updateReceipt(manager, pending.key, { ...receipt, status: 'failed', code: 'RUNTIME_TARGET_CHANGED' });
          session.pending = null;
        } else if (this.rollout.writes === 'paused') {
          await this.updateReceipt(manager, pending.key, { ...receipt, status: 'failed', code: 'CLI_WRITES_PAUSED' });
          session.pending = null;
        } else if (!await this.canDispatch(manager, pending.keyId, projectId, receipt.action)) {
          await this.updateReceipt(manager, pending.key, { ...receipt, status: 'failed', code: 'RUNTIME_ACCESS_REVOKED' });
          session.pending = null;
        } else {
          await this.updateReceipt(manager, pending.key, { ...receipt, status: 'running', runtimeExecuted: null, browserApplied: null });
          command = { receipt, remainingMs: Math.max(0, Date.parse(receipt.expiresAt) - Date.now()) };
          if (receipt.action === 'preview.capture') session.onlineUntil = new Date(Math.max(session.onlineUntil.getTime(), Date.parse(receipt.expiresAt)));
        }
      } else if (pending?.receipt.status === 'running') {
        const receipt = pending.receipt;
        const correctTarget = sameTarget(receipt.target, input.target);
        const cameraConfirmed = receipt.cameraView ? confirmsCamera(receipt.cameraView.camera, input.appliedCamera) : !input.appliedCamera;
        if (receipt.action === 'preview.capture') {
          if (correctTarget && input.captureFailedOperationId === receipt.operationId) {
            await this.updateReceipt(manager, pending.key, { ...receipt, status: 'failed', code: 'RUNTIME_CAPTURE_FAILED', browserApplied: false });
            session.pending = null;
          }
        } else if (receipt.action === 'w3d.camera.inspect') {
          const response = input.cameraInspect;
          if (correctTarget && session.allowCameraRead && response?.operationId === receipt.operationId) {
            const { result } = response;
            const allowed = await this.canDispatch(manager, pending.keyId, projectId, receipt.action);
            if (allowed && result.ok && Math.abs(Math.hypot(...result.camera.direction) - 1) <= 1e-6) {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'succeeded', confirmedAt: new Date(now).toISOString(), runtimeExecuted: true, browserApplied: false,
                observedCamera: result.camera,
              });
            } else {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'failed', browserApplied: false,
                code: !allowed ? 'RUNTIME_ACCESS_REVOKED' : result.ok ? 'RUNTIME_CAMERA_STATE_INVALID' : 'RUNTIME_CAMERA_STATE_UNAVAILABLE',
              });
            }
            session.pending = null;
          }
        } else if (receipt.action === 'w3d.tour.inspect' || receipt.action === 'w3d.tour.control') {
          const response = input.cameraTour, action = receipt.tourAction;
          if (correctTarget && session.allowCameraTours && action && response?.operationId === receipt.operationId &&
              response.componentId === action.componentId) {
            const allowed = await this.canDispatch(manager, pending.keyId, projectId, receipt.action);
            const result = allowed ? tourOutcome(action, response.result, now) :
              { status: 'unconfirmed' as const, code: 'RUNTIME_ACCESS_REVOKED' };
            await this.updateReceipt(manager, pending.key, { ...receipt, ...result });
            session.pending = null;
          }
        } else if (receipt.action === 'w3d.animation.inspect' || receipt.action === 'w3d.animation.control') {
          const response = input.modelAnimation, action = receipt.animationAction;
          if (correctTarget && session.allowModelAnimations && action && response?.operationId === receipt.operationId &&
              response.componentId === action.componentId) {
            const allowed = await this.canDispatch(manager, pending.keyId, projectId, receipt.action);
            const result = allowed ? animationOutcome(action, response.result, now) :
              { status: 'unconfirmed' as const, code: 'RUNTIME_ACCESS_REVOKED' };
            await this.updateReceipt(manager, pending.key, { ...receipt, ...result });
            session.pending = null;
          }
        } else if (receipt.action === 'preview.variable.inspect' || receipt.action === 'preview.variable.set') {
          const response = input.pageVariable, action = receipt.variableAction, target = receipt.variableTarget;
          if (correctTarget && session.allowPageVariables && action && target && response?.operationId === receipt.operationId && response.variableId === target.id) {
            const allowed = await this.canDispatch(manager, pending.keyId, projectId, receipt.action);
            const outcome = allowed ? variableOutcome(action, target, response.result, now) :
              { status: 'unconfirmed' as const, code: 'RUNTIME_ACCESS_REVOKED' };
            await this.updateReceipt(manager, pending.key, { ...receipt, ...outcome });
            session.pending = null;
          }
        } else if (receipt.action === 'preview.control.inspect' || receipt.action === 'preview.control.act') {
          const response = input.pageControl, action = receipt.pageControlAction, type = receipt.pageControlType;
          if (action && type && allowsPageControl(session, type) && response?.operationId === receipt.operationId &&
              response.pageUid === pageOf(receipt.from) && response.componentId === action.componentId) {
            const allowed = await this.canDispatch(manager, pending.keyId, projectId, receipt.action);
            const outcome = allowed ? pageControlOutcome(action, type, response.result, now) :
              { status: 'unconfirmed' as const, code: 'RUNTIME_ACCESS_REVOKED' };
            await this.updateReceipt(manager, pending.key, { ...receipt, ...outcome });
            session.pending = null;
          }
        } else if (receipt.action === 'w3d.camera.focus-component') {
          const response = input.cameraFocus;
          if (correctTarget && session.allowCameraFocus && response?.operationId === receipt.operationId && response.componentId === receipt.focusComponentId) {
            const { result } = response;
            const allowed = await this.canDispatch(manager, pending.keyId, projectId, receipt.action);
            if (allowed && result.ok && result.camera.position.some((value, axis) => value !== result.camera.lookAt[axis])) {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'succeeded', confirmedAt: new Date(now).toISOString(), runtimeExecuted: true, browserApplied: true, appliedCamera: result.camera,
              });
            } else {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'failed', browserApplied: false,
                code: !allowed ? 'RUNTIME_ACCESS_REVOKED' : result.ok ? 'RUNTIME_CAMERA_FOCUS_INVALID' : 'RUNTIME_CAMERA_FOCUS_UNAVAILABLE',
              });
            }
            session.pending = null;
          }
        } else if (receipt.action === 'w3d.model.targets') {
          const response = input.modelTargets;
          const query = receipt.modelTargetQuery;
          if (correctTarget && session.allowModelTargets && response?.operationId === receipt.operationId &&
              query && response.componentId === query.componentId) {
            const result = response.result;
            const allowed = await this.canDispatch(manager, pending.keyId, projectId, receipt.action);
            const count = result.ok ? Math.max(0, Math.min(query.limit, result.total - query.offset)) : 0;
            if (allowed && result.ok && result.items.length === count) {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'succeeded', confirmedAt: new Date(now).toISOString(), runtimeExecuted: true, browserApplied: true,
                modelTargets: { total: result.total, items: result.items, nextOffset: query.offset + count < result.total ? query.offset + count : null },
              });
            } else {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'failed', runtimeExecuted: false, browserApplied: false,
                code: !allowed ? 'RUNTIME_ACCESS_REVOKED' : result.ok ? 'RUNTIME_MODEL_TARGETS_INVALID' : 'RUNTIME_MODEL_TARGETS_UNAVAILABLE',
              });
            }
            session.pending = null;
          }
        } else if (receipt.action === 'preview.layer.inspect' || receipt.action === 'w3d.component.inspect') {
          const response = input.layerVisibility;
          if (correctTarget && session.allowVisibilityRead && response?.operationId === receipt.operationId && response.componentId === receipt.inspectComponentId) {
            const { result } = response;
            const allowed = await this.canDispatch(manager, pending.keyId, projectId, receipt.action);
            if (allowed && result.ok && (result.mounted || !result.visible)) {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'succeeded', confirmedAt: new Date(now).toISOString(), runtimeExecuted: true, browserApplied: false,
                observedLayer: { componentId: response.componentId, mounted: result.mounted, visible: result.visible },
              });
            } else {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'failed', browserApplied: false,
                code: !allowed ? 'RUNTIME_ACCESS_REVOKED' : result.ok ? 'RUNTIME_VISIBILITY_STATE_INVALID' : 'RUNTIME_VISIBILITY_STATE_UNAVAILABLE',
              });
            }
            session.pending = null;
          }
        } else if (receipt.action === 'preview.layer.set-visible' || receipt.action === 'w3d.component.set-visible') {
          const response = input.layerVisibility;
          const requested = receipt.layerVisibility;
          if (correctTarget && session.allowLayerControl && requested && response?.operationId === receipt.operationId && response.componentId === requested.componentId) {
            const { result } = response;
            const allowed = await this.canDispatch(manager, pending.keyId, projectId, receipt.action);
            if (allowed && result.ok && result.visible === requested.visible &&
                (receipt.action === 'w3d.component.set-visible' ? result.mounted : result.visible || !result.mounted)) {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'succeeded', confirmedAt: new Date(now).toISOString(), runtimeExecuted: true, browserApplied: true,
                appliedLayer: { ...requested, mounted: result.mounted },
              });
            } else {
              await this.updateReceipt(manager, pending.key, {
                ...receipt, status: 'failed', browserApplied: false,
                code: !allowed ? 'RUNTIME_ACCESS_REVOKED' : result.ok ? 'RUNTIME_LAYER_STATE_CHANGED' : 'RUNTIME_LAYER_UNAVAILABLE',
              });
            }
            session.pending = null;
          }
        } else if (input.appliedOperationId === receipt.operationId && correctTarget && cameraConfirmed) {
          await this.updateReceipt(manager, pending.key, {
            ...receipt, status: 'succeeded', confirmedAt: new Date(now).toISOString(), runtimeExecuted: true, browserApplied: true,
            ...(input.appliedCamera ? { appliedCamera: input.appliedCamera } : {}),
          });
          session.pending = null;
        }
      } else {
        session.pending = null;
      }
      await manager.getRepository(CliRuntimeSession).save(session);
      return { ...sessionView(session), command, awaitingOperationId: session.pending?.operationId };
    });
  }

  async completeCapture(userId: string, projectId: string, sessionId: string, captureId: string, input: z.infer<typeof cliRuntimeCaptureUploadSchema>, file: Buffer) {
    const where = { id: captureId, projectId, purpose: 'runtime-capture' as const };
    const reservation = await this.db.manager.findOneBy(CliExportJob, where);
    if (!reservation) throw noSession();
    const image = await validateRuntimePng(file);
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const key = await this.credentials.lockActive({ id: reservation.keyId }, manager);
      if (key.userId !== userId) throw noSession();
      await this.access.require(key, projectId, 'runtime:capture', manager);
      const session = await this.lockSession(manager, userId, projectId, sessionId, input.proof);
      if (!session.allowCapture) throw noSession();
      const job = await manager.findOne(CliExportJob, { where, lock: { mode: 'pessimistic_write' } });
      if (!job) throw noSession();
      const operationKey = { familyId: job.familyId, operationId: job.operationId };
      const receipt = (await manager.findOneBy(CliOperation, operationKey))?.receipt;
      if (!receipt || !isRuntimeReceipt(receipt) || receipt.action !== 'preview.capture' || receipt.sessionId !== sessionId || !sameTarget(receipt.target, input.target)) throw noSession();
      if (receipt.status === 'succeeded' && receipt.artifact) {
        if (receipt.artifact.sha256 !== image.sha256) throw cliError(409, 'OPERATION_ID_REUSED', '该次截图已保存');
        return receipt;
      }
      const now = Date.now();
      if (!sameTarget(sessionTarget(session), input.target) || session.pending?.operationId !== job.operationId || session.pending.familyId !== job.familyId ||
          session.onlineUntil.getTime() <= now || session.consentUntil.getTime() <= now || runtimeStatus(receipt).status !== 'running') throw noSession();
      if (Math.abs(now - Date.parse(input.capturedAt)) > 5 * 60_000) throw cliError(409, 'RUNTIME_CAPTURE_TIME_INVALID', '预览设备的截图时间偏差过大');
      if (receipt.sourceFingerprint !== await runtimeFingerprint(manager, projectId, input.target)) throw cliError(409, 'RUNTIME_TARGET_CHANGED', '截图版本内容已变化');
      const artifact = await storeRuntimeCapture(manager, job, receipt, file, input.capturedAt, image);
      const completed: RuntimeReceipt = { ...receipt, artifact, status: 'succeeded', confirmedAt: new Date().toISOString(), runtimeExecuted: true, browserApplied: true };
      await this.updateReceipt(manager, operationKey, completed);
      await manager.update(CliRuntimeSession, session.id, { pending: null, onlineUntil: new Date(Math.min(Date.now() + heartbeatMs, session.consentUntil.getTime())) });
      return completed;
    });
  }

  close(userId: string, projectId: string, sessionId: string, proof: string) {
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const session = await this.lockSession(manager, userId, projectId, sessionId, proof);
      const pending = await this.pendingOperation(manager, session);
      if (pending?.receipt.status === 'queued') {
        await this.updateReceipt(manager, pending.key, { ...pending.receipt, status: 'failed', code: 'RUNTIME_OFFLINE' });
      } else if (pending?.receipt.status === 'running') {
        await this.updateReceipt(manager, pending.key, { ...pending.receipt, status: 'unconfirmed', code: 'RUNTIME_RECEIPT_MISSING' });
      }
      await manager.delete(CliRuntimeSession, session.id);
      return { closed: true };
    });
  }

  private async browserProject(manager: EntityManager, userId: string, projectId: string, lock = false) {
    const project = await manager.findOne(Project, {
      where: { id: projectId }, ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!project || project.config?.templateSource) throw noSession();
    const permission = await this.projects.getCurrentUserPermission(project, userId, false, manager);
    if (permission !== 'OWNER' && permission !== 'EDIT') throw noSession();
  }

  private async lockSession(manager: EntityManager, userId: string, projectId: string, id: string, proof?: string) {
    const session = await manager.findOne(CliRuntimeSession, {
      where: { id, userId, projectId }, lock: { mode: 'pessimistic_write' },
    });
    if (!session || (proof && !timingSafeEqual(digest(proof), Buffer.from(session.digest, 'hex')))) throw noSession();
    return session;
  }

  private async pendingOperation(manager: EntityManager, session: CliRuntimeSession) {
    if (!session.pending) return;
    const operation = await manager.findOneBy(CliOperation, session.pending);
    const receipt = operation?.receipt;
    if (receipt && isRuntimeReceipt(receipt)) {
      return { key: session.pending, keyId: operation.keyId, receipt: runtimeStatus(receipt) };
    }
  }

  private updateReceipt(manager: EntityManager, key: NonNullable<CliRuntimeSession['pending']>, receipt: RuntimeReceipt) {
    return manager.update(CliOperation, key, { receipt });
  }

  private async canDispatch(manager: EntityManager, keyId: string, projectId: string, action: RuntimeReceipt['action']) {
    try {
      const key = await this.credentials.readActive(keyId, manager);
      await this.access.require(key, projectId, scopeForRuntimeAction(action), manager);
      return true;
    } catch (error) {
      if (error instanceof HttpException && [401, 403, 404].includes(error.getStatus())) return false;
      throw error;
    }
  }
}
