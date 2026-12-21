import { Box3 } from 'three';
import { getIndustrialAgentTool, validateIndustrialAgentArguments } from '@w3d/industrial';
import type { IndustrialWorkspace, IndustrialWorkbenchRegistry } from '../../../editors/screen/industrial/workspace/registry';
import { bindProductionRuntime } from '../../../editors/screen/industrial/production/runtime';
import { bindIndustrialControls } from '../../../editors/screen/industrial/controls/runtime';
import { sceneFeatureRef } from '../../../editors/screen/monitor/scene-adapter';
import { IndustrialObjectIndex, componentsOfType, uniqueReference, type IndustrialObject } from './objects';
import { IndustrialAgentCamera } from './camera';
import { executeIndustrialBusiness } from './business';
import type { IndustrialGestures } from './gestures';
import { requireUserValues, type IndustrialRunContext } from './run';
import { boundedIndustrialRead, industrialReadinessState, industrialSessionState, industrialWorkbenchState } from './state';
import type { IndustrialRuntimeHost } from './runtime';
import { industrialToolsForHost } from './capabilities';

export class IndustrialSemanticRuntime {
  private closed = false
  private currentScene: any
  private index: IndustrialObjectIndex | null = null
  private camera: IndustrialAgentCamera | null = null
  private selectedRef: string | null = null
  private readonly nextObjectQueries = new Map<string, { contextKey: string; query: Record<string, any> }>()
  private readonly visibility = new Map<object | string, { target: IndustrialObject['targets'][number]; original: boolean; applied: boolean; owner: string }>()
  private readonly visibilityOwners = new Map<string, () => void>()
  private readonly visibilityRestorers = new Map<string, Map<object | string, (owner: string) => unknown>>()
  private readonly owners = new Map<string, IndustrialRunContext>()
  private production: ReturnType<typeof bindProductionRuntime> | null = null
  private controls: ReturnType<typeof bindIndustrialControls> | null = null

  constructor(readonly host: IndustrialRuntimeHost, private readonly services: { workbenches: IndustrialWorkbenchRegistry; gestures: IndustrialGestures }) {}

  private sync() {
    if (this.closed) throw new Error('工业运行宿主已关闭')
    const scene = this.host.scene()
    if (!scene) throw new Error('工业三维场景尚未挂载')
    if (scene !== this.currentScene) {
      this.dispose()
      this.currentScene = scene
      this.index = new IndustrialObjectIndex(scene, () => this.services.workbenches.listIndustrialWorkbenches(this.host.scope()))
      this.camera = new IndustrialAgentCamera(scene)
      this.production = bindProductionRuntime(this.host.id, () => this.host.scene())
      this.controls = bindIndustrialControls(() => this.host.scene())
    }
    return scene
  }

  private selected(): IndustrialObject | null {
    const state = this.services.workbenches.getIndustrialWorkbench(this.host.scope())?.getState()
    if (state?.selectedId && ['operations', 'business'].includes(state.selectedOrigin))
      return this.index!.resolve(`${state.selectedOrigin}:${state.selectedId}`)
    return this.selectedRef ? this.index!.resolve(this.selectedRef) : null
  }

  private async workspace(workspace: IndustrialWorkspace | undefined, process: string | undefined, context: IndustrialRunContext, claim = true) {
    const result = await this.services.workbenches.activateIndustrialWorkbench(this.host.scope(), workspace, process, { ...context, claim })
    context.onRelease(() => this.services.workbenches.releaseIndustrialWorkbenchOwner(this.host.scope(), context.owner))
    return result
  }

  private async setVisible(item: IndustrialObject, visible: boolean, context: IndustrialRunContext) {
    if (!item.targets.length) throw new Error('对象没有独立显隐入口，请使用对应工作台筛选')
    if (!this.visibilityOwners.has(context.owner)) {
      this.visibilityOwners.set(context.owner, context.retain('visibility'))
      context.onRelease(() => { void this.restoreVisibility(context.owner).catch(error => console.error('恢复工业对象显隐失败', error)) })
    }
    for (const target of item.targets) {
      context.signal.throwIfAborted()
      const previous = this.visibility.get(target.key)
      const entry = { target, original: previous?.original ?? target.get(), applied: visible, owner: context.owner }
      if (target.restore) {
        if (!this.visibilityRestorers.has(context.owner)) this.visibilityRestorers.set(context.owner, new Map())
        this.visibilityRestorers.get(context.owner)!.set(target.key, target.restore)
      }
      await target.set(visible, context.owner)
      if (context.signal.aborted) {
        if (target.restore) await target.restore(context.owner)
        else if (target.get() === visible) await target.set(entry.original, context.owner)
        context.signal.throwIfAborted()
      }
      this.visibility.set(target.key, entry)
    }
  }

  private async restoreVisibility(owner?: string) {
    let restored = 0
    // SDK 前值链可能仍持有被新 owner 覆盖的旧层，停止旧运行也必须清除该层。
    for (const [key, callbacks] of [...this.visibilityRestorers]) {
      if (owner && key !== owner) continue
      for (const restore of callbacks.values()) await restore(key)
      this.visibilityRestorers.delete(key)
    }
    for (const [key, entry] of [...this.visibility]) {
      if (owner && entry.owner !== owner) continue
      const { target, original, applied } = entry
      if (target.restore) restored++
      else if (target.get() === applied) { await target.set(original, entry.owner); restored++ }
      if (this.visibility.get(key) === entry) this.visibility.delete(key)
    }
    for (const [key, release] of [...this.visibilityOwners]) {
      if ((owner && key !== owner) || [...this.visibility.values()].some(item => item.owner === key)) continue
      this.visibilityOwners.delete(key); release()
    }
    return { restored }
  }

  private async select(item: IndustrialObject, context: IndustrialRunContext) {
    if (item.source === 'operations' || item.source === 'business') {
      const workspace = await this.workspace(item.source, item.source === 'business' ? item.data?.processId || item.data?.targetProcess : undefined, context)
      await workspace.execute('select_object', { id: item.nativeId, origin: item.source }, context)
    }
    context.signal.throwIfAborted()
    this.selectedRef = item.ref
    return this.index!.describe(item)
  }

  async execute(name: string, params: Record<string, any>, context: IndustrialRunContext, preferred: { workspace?: IndustrialWorkspace; process?: string } = {}): Promise<any> {
    validateIndustrialAgentArguments(name, params as unknown)
    context.signal.throwIfAborted()
    const scene = this.sync(), identity = this.host.scope(), industrial = this.host.industrial()
    const runtime = scene.getRuntimeService('industrial')
    if (!runtime) throw new Error('当前场景没有工业运行服务')
    this.owners.set(context.owner, context)
    const sessionId = runtime.getSessionSnapshot()?.state.sessionId
    context.onRelease(() => this.owners.delete(context.owner))
    const check = () => {
      context.signal.throwIfAborted()
      if (this.closed) throw new Error('工业运行宿主已关闭')
      if (scene !== this.host.scene() || JSON.stringify(identity) !== JSON.stringify(this.host.scope())) throw new Error('页面或场景来源已切换')
      if (runtime !== scene.getRuntimeService('industrial') || sessionId !== runtime.getSessionSnapshot()?.state.sessionId) throw new Error('工业会话或配置已切换')
    }
    const descriptor = getIndustrialAgentTool(name)
    if (!industrialToolsForHost(this.host).some(tool => tool.name === name)) throw new Error('当前场景宿主没有提供该运行能力')
    const workspaceName = ['operations', 'business', 'production', 'dashboard'].includes(descriptor.domain)
      ? descriptor.domain as IndustrialWorkspace : preferred.workspace
    const workspace = async () => this.workspace(workspaceName, preferred.process, context, name !== 'read_details')
    const ui = async (action = name, input = params) => { const target = await workspace(); check(); const value = await target.execute(action, input, context); check(); return value }
    const command = async (input: any) => { check(); if (!industrial) throw new Error('工业会话尚未连接'); return industrial.command(input) }
    const flow = async (input: Record<string, any>) => {
      const target = await this.workspace('production', undefined, context)
      const { sources } = await this.production!.execute({ action: 'inspect' })
      const ref = target.getState().productionRef
      const source = ref ? uniqueReference(sources, ref, item => [item.featureRef], '生产组件') : sources.length === 1 ? sources[0] : null
      if (!source) throw new Error('生产实例不唯一，请在工作台指定稳定引用')
      check()
      this.camera?.relinquish(context)
      const value = await this.production!.execute({ ...input, featureRef: source.featureRef } as any, { owner: context.owner })
      check()
      context.retain(`production:${source.featureRef}`)
      return value
    }
    const renderReady = async () => { await scene.getRuntimeService('readiness').wait({ signal: context.signal }); check() }
    switch (name) {
      case 'get_page_state': return boundedIndustrialRead({
        ...identity, sceneRef: this.host.id, readiness: industrialReadinessState(scene.getRuntimeService('readiness').getSnapshot()),
        session: industrialSessionState(industrial?.getStatus()), camera: this.camera!.snapshot(), selected: this.selected() ? this.index!.describe(this.selected()!) : null,
        workspaces: this.services.workbenches.listIndustrialWorkbenches(identity).map(industrialWorkbenchState)
      }, '当前页面状态')
      case 'list_actions': return boundedIndustrialRead(industrialToolsForHost(this.host).map(item => ({ name: item.name, domain: item.domain, description: item.description,
        enabled: item.name === 'prepare_walk' ? componentsOfType(scene, 'FirstPersonControls').filter(component => component.config?.walk?.enabled && typeof component.prepareFromRef === 'function').length === 1 : ['create_task', 'advance_task', 'save_inspection_record', 'update_alarm', 'recover_signal'].includes(item.name)
          ? industrial?.getStatus().canWriteBusiness ? null : false : true,
        condition: item.name === 'prepare_walk' ? '等待真实地面拾取、净空校验与用户鼠标锁定手势' : ['create_task', 'advance_task', 'save_inspection_record', 'update_alarm', 'recover_signal'].includes(item.name)
          ? '正式权限与所选来源的 availableActions 由业务接口实时校验' : '' })), '动作目录')
      case 'get_scene_summary': await renderReady(); return this.index!.summary()
      case 'list_objects':
      case 'get_view_objects': {
        const filters = ['query', 'kind', 'area', 'inView']
        const key = (query: Record<string, any>) => JSON.stringify(filters.map(field => query[field] ?? null))
        const pageContext = (query: Record<string, any>) => {
          const state = runtime.getSessionSnapshot()?.state
          return JSON.stringify([identity, sessionId, state?.configVersion, state?.generation, query.inView ? this.camera!.snapshot() : null])
        }
        let query = { ...params }
        let cursor: string | undefined
        if (params.page === 'next') {
          if (params.offset !== undefined || params.limit !== undefined) throw new Error('续页只接受语义引用，不能指定 offset/limit')
          const candidates = [...this.nextObjectQueries].filter(([, item]) => item.contextKey === pageContext(item.query) && filters.every(field => params[field] === undefined || params[field] === item.query[field]))
          if (candidates.length !== 1) throw new Error(candidates.length ? '续页来源不唯一，请使用上一页返回的完整语义筛选' : '当前场景没有有效续页，请重新查询对象')
          cursor = candidates[0][0]
          query = candidates[0][1].query
        } else requireUserValues(context, params, ['offset', 'limit'])
        await renderReady()
        const actualQuery = name === 'get_view_objects' ? { ...query, inView: true } : query
        const page = this.index!.list(actualQuery)
        this.nextObjectQueries.delete(cursor || key(actualQuery))
        if (page.next) this.nextObjectQueries.set(key(actualQuery), { contextKey: pageContext(actualQuery), query: { ...actualQuery, offset: page.nextOffset, limit: page.limit } })
        return page
      }
      case 'get_object': await renderReady(); return boundedIndustrialRead(this.index!.describe(this.index!.resolve(params.ref)), '对象详情')
      case 'select_object': await renderReady(); return this.select(this.index!.resolve(params.ref), context)
      case 'focus_object': {
        await renderReady(); const item = this.index!.resolve(params.ref)
        const object = await this.select(item, context); check()
        return { object, camera: this.camera!.focus(item.bounds(), params.view, context) }
      }
      case 'zoom_camera': requireUserValues(context, params, ['factor']); return this.camera!.zoom(params.factor, context)
      case 'orbit_object': requireUserValues(context, params, ['degrees', 'elevation']); return this.camera!.orbit(params.degrees, params.elevation, context)
      case 'frame_objects': {
        await renderReady(); const box = new Box3()
        for (const ref of params.refs) box.union(this.index!.resolve(ref).bounds())
        return this.camera!.focus(box, 'current', context)
      }
      case 'restore_camera': return this.camera!.restore(context)
      case 'set_object_visibility': {
        await renderReady()
        const item = this.index!.resolve(params.ref); await this.setVisible(item, params.visible, context); check(); return this.index!.describe(item)
      }
      case 'isolate_objects': {
        await renderReady()
        const objects: IndustrialObject[] = params.refs.map((ref: string) => this.index!.resolve(ref))
        const selected = new Set(objects.flatMap(item => item.targets.map(target => target.key)))
          for (const item of this.index!.records()) if (item.targets.length) { check(); await this.setVisible(item, item.targets.some(target => selected.has(target.key)), context) }
        return { isolated: objects.map(item => item.ref) }
      }
      case 'restore_visibility': {
        check(); return this.restoreVisibility()
      }
      case 'set_workspace': { const target = await this.workspace(params.workspace, params.process, context); check(); return target.getState() }
      case 'set_render_mode': {
        const sources = componentsOfType(scene, 'WeatherLighting')
        if (sources.length !== 1) throw new Error('渲染模式组件不唯一或尚未配置')
        await sources[0].setVisualPreset(params.mode); check(); return sources[0].getVisualState()
      }
      case 'set_camera_preset': {
        this.camera?.relinquish(context)
        for (const target of componentsOfType(scene, 'RealtimeEntityTracker')) await target.releaseRuntimeFollow(context.owner)
        for (const target of componentsOfType(scene, 'InspectionPatrol')) await target.releaseRuntimeView(context.owner)
        check()
        return ui()
      }
      case 'set_fullscreen': {
        const element = document.documentElement
        if (!params.enabled) { if (document.fullscreenElement) await document.exitFullscreen(); return { fullscreen: !!document.fullscreenElement } }
        if (document.fullscreenElement === element) return { fullscreen: true }
        return this.services.gestures.prepareIndustrialGesture({ kind: 'fullscreen', message: '请点击进入全屏', valid: () => scene === this.host.scene(), confirm: () => element.requestFullscreen() }, context)
      }
      case 'prepare_walk': {
        await this.workspace('operations', undefined, context)
        const sources = componentsOfType(scene, 'FirstPersonControls').filter(component => component.config?.walk?.enabled)
        if (sources.length !== 1 || typeof sources[0].prepareFromRef !== 'function') throw new Error('漫游准备能力尚未配置：需要启用带碰撞资源的地面与人体净空校验模式')
        const target = sources[0]
        const ref = params.ref ? this.index!.resolve(params.ref).nativeId : ''
        this.camera?.relinquish(context)
        let state = target.getWalkState()
        if (state.phase !== 'paused' || (ref && state.targetRef !== ref)) state = await target.prepareFromRef(ref, { signal: context.signal })
        check()
        const generation = state.generation
        context.retain(`walk:${generation}`)
        const current = () => scene === this.host.scene() && componentsOfType(scene, 'FirstPersonControls').includes(target) && target.getWalkState().generation === generation
        context.signal.addEventListener('abort', () => {
          if (current() && ['loading', 'selecting', 'paused'].includes(target.getWalkState().phase)) target.exitPrepared()
        }, { once: true })
        if (state.phase !== 'paused') return { ...state, message: '碰撞资源已准备，请在场景中真实点击平坦地面；尚未开始漫游' }
        return { ...state, ...this.services.gestures.prepareIndustrialGesture({ kind: 'walk', message: '起点校验已通过，请点击继续漫游',
          valid: () => current() && target.getWalkState().phase === 'paused', confirm: () => target.resumePrepared() }, context) }
      }
      case 'exit_walk': {
        const rows = componentsOfType(scene, 'FirstPersonControls').filter(component => component.config?.walk?.enabled)
        for (const item of rows) await item.exitPrepared()
        return { states: rows.map(item => item.getWalkState()) }
      }
      case 'set_collision_debug': {
        const rows = componentsOfType(scene, 'FirstPersonControls').filter(component => component.config?.walk?.enabled)
        if (rows.length !== 1 || !rows[0].getWalkState().ready) throw new Error('碰撞数据尚未准备好')
        await rows[0].setWalkDebug(params.enabled); return rows[0].getWalkState()
      }
      case 'set_playback': {
        const target = await workspace(), domain = target.workspace === 'production' ? 'production' : 'operations'
        requireUserValues(context, params, ['seconds'])
        if (domain === 'production') {
          if (params.rate !== undefined && params.rate !== 1) throw new Error('生产时间域不支持运行倍速')
          if (params.restart) await flow({ action: 'seek', seconds: 0 })
          if (params.seconds !== undefined) await flow({ action: 'seek', seconds: params.seconds })
          if (params.playing !== undefined) await flow({ action: params.playing ? 'play' : 'pause' })
        } else {
          if (params.restart) await command({ type: 'operations.restart' })
          if (params.rate !== undefined) await command({ type: 'operations.rate', rate: params.rate })
          if (params.seconds !== undefined) await command({ type: 'operations.seek', seconds: params.seconds })
          if (params.playing !== undefined) await command({ type: params.playing ? 'operations.play' : 'operations.pause' })
        }
        return runtime.getControlState()
      }
      case 'set_scenario': { const target = await workspace(); await command({ type: target.workspace === 'business' ? 'business.scenario' : 'operations.scenario', scenario: params.scenario }); return runtime.getControlState() }
      case 'set_business_date': await this.workspace('business', preferred.process, context); requireUserValues(context, params, ['date']); await command({ type: 'business.date', date: params.date }); return runtime.getSessionSnapshot()
      case 'set_tracks': {
        await this.workspace('operations', undefined, context)
        const state = this.services.workbenches.getIndustrialWorkbench(identity, 'operations')!.getState(), sources = componentsOfType(scene, 'InspectionPatrol')
        const target = state.patrolRef ? uniqueReference(sources, state.patrolRef, item => [sceneFeatureRef(item)], '巡视组件') : sources.length === 1 ? sources[0] : null
        if (!target) throw new Error('巡视组件不唯一')
        return target.setTracks(params)
      }
      case 'follow_object': case 'set_inspection_view': case 'inspection_command': {
        await this.workspace('operations', undefined, context)
        const selected = params.ref ? this.index!.resolve(params.ref) : this.selected()
        if (name === 'set_inspection_view' && params.mode === 'exit') {
          for (const target of componentsOfType(scene, 'InspectionPatrol')) target.releaseRuntimeView(context.owner)
          return { released: true }
        }
        if (!selected || selected.source !== 'operations') throw new Error('请明确选择运行对象')
        const patrol = ['drone', 'robot'].includes(selected.kind), kind = patrol ? 'patrol' : 'tracker'
        const targets = componentsOfType(scene, patrol ? 'InspectionPatrol' : 'RealtimeEntityTracker').filter(item => item.getEntity(selected.nativeId))
        if (targets.length !== 1) throw new Error('运行对象在场景功能中的引用不唯一')
        const target = targets[0], featureRef = sceneFeatureRef(target)
        if (name === 'inspection_command') {
          const inspector = runtime.getControlState().inspectors.find((item: any) => item.id === selected.nativeId)
          if (!inspector) throw new Error('所选对象不是巡视设备')
          const option = params.action === 'route' ? uniqueReference(inspector.routes, params.routeRef, (item: any) => [item.id, item.name], '巡视路线') as any : inspector.actions[params.action]
          if (!option?.enabled) throw new Error(option?.reason || '当前巡视动作不可用')
          await command(option.command); return runtime.getControlState()
        }
        const visual: any = name === 'follow_object'
          ? params.enabled ? { action: patrol ? 'view' : 'follow', mode: 'external', entityRef: selected.nativeId } : { action: 'release' }
          : { action: 'view', mode: params.mode, entityRef: selected.nativeId }
        context.onRelease(() => patrol ? target.releaseRuntimeView(context.owner) : target.releaseRuntimeFollow(context.owner))
        this.camera?.relinquish(context)
        const value = await this.controls!.execute({ ...visual, kind, featureRef, owner: context.owner }, industrial!.getStatus())
        if (visual.action !== 'release') context.retain(`visual:${featureRef}`)
        return value
      }
      case 'set_flow_stage': {
        const workbench = await this.workspace('production', undefined, context)
        const inspected = await this.production!.execute({ action: 'inspect' })
        const ref = workbench.getState().productionRef
        const source = ref ? uniqueReference(inspected.sources, ref, item => [item.featureRef], '生产组件') : inspected.sources.length === 1 ? inspected.sources[0] : null
        if (!source) throw new Error('请在工作台指定唯一生产流程实例')
        const stages = source.catalog!.stages
        const stage = uniqueReference(stages, params.stage, item => [item.id, item.title], '生产章节')
        return flow({ action: 'selectStage', index: stages.indexOf(stage) })
      }
      case 'step_flow': return flow({ action: 'stepStage', direction: params.direction })
      case 'set_flow_branch': return flow({ action: 'setBranch', key: params.branch, enabled: params.enabled })
      case 'create_task': case 'advance_task': case 'update_alarm': case 'save_inspection_record': case 'recover_signal': {
        const target = await workspace(), selected = this.selected()
        if (!industrial) throw new Error('正式业务会话不可用')
        return executeIndustrialBusiness(industrial, name, params, selected, context, target.getState().cameraRef)
      }
      case 'set_animations': case 'reset_labels': return ui()
      case 'set_tour': {
        const value = await ui()
        if (params.enabled) context.retain(`tour:${params.kind}`)
        return value
      }
      case 'select_record': {
        const target = await workspace()
        const details = await target.execute('read_details', { section: 'records' }, context) as any
        const records = Array.isArray(details) ? details : details?.records
        if (!Array.isArray(records)) throw new Error('工作台未返回可选业务记录')
        const record = uniqueReference(records, params.recordRef, item => [item.ref, item.id, item.name, item.title].filter(Boolean), '业务记录')
        check()
        return target.execute('select_record', { index: records.indexOf(record) }, context)
      }
      case 'set_scene_only': case 'set_panel': case 'open_dashboard_metric': case 'set_filters': case 'read_details':
      case 'open_monitor': case 'close_dialog': case 'open_process_detail': case 'set_feature': case 'set_favorite':
      case 'step_tour': case 'focus_area': return ui()
      default: throw new Error(`工业语义处理器尚未接通：${name}`)
    }
  }

  close() { this.closed = true; this.dispose() }

  dispose() {
    this.nextObjectQueries.clear()
    for (const context of this.owners.values()) context.stop('三维场景已关闭或替换')
    this.owners.clear()
    this.camera?.dispose()
    this.production?.dispose()
    this.controls?.dispose()
    this.visibility.clear()
    this.selectedRef = null
    this.index = null
    this.camera = null
    this.currentScene = null
  }
}
