import { IndustrialSessionSynchronizer } from '@w3d/industrial'
import { loadIndustrialRuntimeInstaller } from '@w3d/editor-w3d-react/runtime'
import type { IndustrialBusinessRuntime, IndustrialSessionCommand } from '@w3d/contracts/schemas'
import { fetchIndustrialContext, fetchPublishedIndustrialPage, resumeIndustrialSessionApi, type IndustrialResumeResponse } from '../../../../api/industrial'
import { acquireConnection, releaseConnection, type IndustrialConnection } from './connection'
import {
  canonical,
  errorMessage,
  httpStatus,
  renderData,
  snapshotHash,
  type IndustrialHostState,
  type IndustrialHostTarget,
  type IndustrialRuntimeHandle,
  type IndustrialScene
} from './model'
import { readSession, tabIdentity } from './storage'
import { standaloneSource } from './standalone'

const sandboxes = new Map<string, IndustrialSessionSynchronizer>()

function findComponent(value: unknown, id: string): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object') return undefined
  if (Array.isArray(value)) return value.map(item => findComponent(item, id)).find(Boolean)
  const item = value as Record<string, unknown>
  if (item.id === id) return item
  return ['componentList', 'components', 'groupList', 'childrenList', 'children']
    .map(key => findComponent(item[key], id))
    .find(Boolean)
}

export class IndustrialHost {
  private state: IndustrialHostState = {
    phase: 'waiting',
    mode: null,
    canWriteBusiness: false,
    message: '等待业务运行实例'
  }
  private scene: IndustrialScene | null = null
  private runtime: IndustrialRuntimeHandle | null = null
  private connection: IndustrialConnection | null = null
  private connectionKey: string | null = null
  private stopStatus: (() => void) | undefined
  private polling: ReturnType<typeof setInterval>
  private refreshing: ReturnType<typeof setInterval> | undefined
  private generation = 0
  private disposed = false
  private readyWaiters = new Map<(value: IndustrialHostState) => void, ReturnType<typeof setTimeout>>()
  private activeTarget: IndustrialHostTarget | null = null
  private retained: { response: IndustrialResumeResponse; storageKey: string; projectId: string; savedSourceKey?: string } | null = null
  private resuming = false
  private readonly abort = new AbortController()

  constructor(
    private readonly options: {
      getScene: () => IndustrialScene | null
      getTarget: () => IndustrialHostTarget
      onStatus: (state: IndustrialHostState) => void
      ensureAssetsReady?: () => Promise<void>
      restoreSource?: (source: IndustrialResumeResponse['sourceView']) => Promise<void>
    }
  ) {
    this.polling = setInterval(() => this.poll(), 200)
    this.poll()
  }

  getStatus() {
    return this.state
  }

  ready(timeoutMs = 120000): Promise<IndustrialHostState> {
    if (['ready', 'error', 'disabled'].includes(this.state.phase)) return Promise.resolve(this.state)
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.readyWaiters.delete(resolve)
        resolve({
          phase: 'error',
          mode: null,
          canWriteBusiness: false,
          message: '业务会话尚未就绪，请检查场景加载状态'
        })
      }, timeoutMs)
      this.readyWaiters.set(resolve, timer)
    })
  }

  async command(command: IndustrialSessionCommand) {
    if (this.state.phase !== 'ready' || !this.runtime) throw new Error(this.state.message || '业务会话尚未就绪')
    return this.runtime.command(command)
  }

  async historyContext() {
    const target = this.options.getTarget()
    if (!target.projectId || target.shareCode) throw new Error('请在已登录的项目中查看项目记录')
    return { ...await fetchIndustrialContext(target.projectId, this.abort.signal), canResumeHost: target.preview }
  }

  async resume(sessionId: string, taskId?: string) {
    if (this.resuming) throw new Error('正在恢复来源会话，请稍候')
    this.resuming = true
    try {
      if (!this.options.getTarget().preview || this.options.getTarget().shareCode) throw new Error('编辑演示只读，请在项目独立预览中恢复正式会话')
      const context = await this.historyContext(), target = this.options.getTarget()
      if (!context.canWriteBusiness) throw new Error('当前账号没有正式业务写权限')
      const response = await resumeIndustrialSessionApi(context.businessProjectId, sessionId, taskId, this.abort.signal)
      await this.validateRetained(response, target.projectId, sessionId)
      const source = target.retainedSource ? target.projectData! : standaloneSource(target)?.projectData || target.projectData!
      const key = this.retained?.storageKey || await this.storageKey(target, context.userId, source)
      this.retained = { response, storageKey: key, projectId: target.projectId, savedSourceKey: target.savedSourceKey }
      this.retry()
      const state = await this.ready(600000)
      if (state.phase !== 'ready' || state.sessionId !== sessionId || state.mode !== 'remote') throw new Error(state.message || '来源会话未恢复')
      const task = response.taskContext
      if (task?.origin === 'operations' && state.sessionState?.operationsScenario !== task.scenario)
        await this.command({ type: 'operations.scenario', scenario: task.scenario } as IndustrialSessionCommand)
      if (task?.origin === 'business') {
        if (this.state.sessionState?.businessScenario !== task.scenario) await this.command({ type: 'business.scenario', scenario: task.scenario } as IndustrialSessionCommand)
        if (this.state.sessionState?.businessDate !== task.businessDate) await this.command({ type: 'business.date', date: task.businessDate })
      }
      return this.getStatus()
    } finally { this.resuming = false }
  }

  viewerReady() {
    // 固定源恢复已由当前 bind 等待首帧，不能在该回调中取消刚恢复的连接。
    if (this.retained) return
    const identity = (target: IndustrialHostTarget) => canonical([
      target.projectId, target.pageUid, target.sceneInstanceId, target.preview,
      target.shareCode || '', target.businessReleaseId || '', target.source,
      Boolean(target.retainedSource), target.savedSourceKey ?? target.projectData
    ])
    // 资源首帧可能晚于业务就绪，同一已绑定来源的重复通知不能清空当前会话。
    if (this.state.phase === 'ready' && this.current(this.generation) && this.activeTarget
      && identity(this.activeTarget) === identity(this.options.getTarget())) return
    this.retry()
  }

  private async validateRetained(response: IndustrialResumeResponse, projectId: string, sessionId: string) {
    const source = response.sourceView, session = response.session
    if (session.id !== sessionId || session.businessProjectId !== projectId || source.projectSource.projectId !== session.source.sourceSceneProjectId ||
      source.sceneHash !== session.source.sceneHash || await snapshotHash(source.projectData) !== source.sceneHash ||
      await snapshotHash(renderData(source.projectData)) !== session.source.renderHash ||
      await snapshotHash(source.projectData.businessRuntime) !== session.state.configVersion ||
      canonical(source.projectData.businessRuntime) !== canonical(session.businessRuntime)) throw new Error('会话固定来源指纹不一致，不能恢复')
  }

  private async storageKey(target: IndustrialHostTarget, actor: string, sourceData: Record<string, unknown>) {
    return snapshotHash({ tab: await tabIdentity(), actor, projectId: target.projectId, source: target.source?.projectId,
      revision: target.source?.revision, release: target.businessReleaseId || '', configHash: await snapshotHash(sourceData.businessRuntime),
      ...(target.preview || target.shareCode ? {} : { sceneInstanceId: target.sceneInstanceId }) })
  }

  async refresh() {
    const run = this.generation
    try {
      if (this.connection) {
        const connection = this.connection
        await connection.refresh()
        if (this.connection === connection)
          this.runtime?.restoreSession(connection.observation.snapshot, connection.observation.timing)
        return this.getStatus()
      }
      if (this.activeTarget?.shareCode) await this.validateShare(this.activeTarget)
      return this.getStatus()
    } catch (error) {
      if (this.current(run)) this.fail(error)
      throw error
    }
  }

  retry() {
    this.generation++
    this.detach()
    this.runtime = null
    this.scene = null
    this.poll()
  }

  dispose() {
    this.disposed = true
    this.generation++
    this.abort.abort()
    clearInterval(this.polling)
    this.detach()
    this.setState({ phase: 'disabled', mode: null, canWriteBusiness: false, message: '场景已关闭' })
  }

  private poll() {
    if (this.disposed) return
    const scene = this.options.getScene()
    const runtime = scene?.getRuntimeService('industrial') || null
    if (!runtime) {
      if (this.runtime) {
        this.generation++
        this.detach()
        this.runtime = null
        this.scene = null
      }
      const enabled = Boolean(
        (this.options.getTarget().projectData?.businessRuntime as { enabled?: boolean } | undefined)?.enabled
      )
      if (this.state.phase !== (enabled ? 'waiting' : 'disabled'))
        this.setState({
          phase: enabled ? 'waiting' : 'disabled',
          mode: null,
          canWriteBusiness: false,
          message: enabled ? '等待业务运行实例' : '当前场景未启用工业业务'
        })
      return
    }
    if (runtime === this.runtime && scene === this.scene) return
    this.generation++
    this.detach()
    this.scene = scene
    this.runtime = runtime
    const run = this.generation
    const target = this.options.getTarget()
    this.activeTarget = target
    this.setState({ phase: 'connecting', mode: null, canWriteBusiness: false, message: '正在连接业务会话…' })
    runtime.connect({ mode: 'remote' })
    void this.bind(target, run).catch(error => {
      if (this.current(run)) this.fail(error)
    })
  }

  private async bind(target: IndustrialHostTarget, run: number) {
    await this.options.ensureAssetsReady?.()
    if (!this.current(run)) return
    if (this.retained && (this.retained.projectId !== target.projectId || this.retained.savedSourceKey !== target.savedSourceKey)) this.retained = null
    const exported = target.retainedSource ? null : standaloneSource(target)
    const sourceData = exported?.projectData || target.projectData!
    const config = sourceData.businessRuntime as IndustrialBusinessRuntime
    let actor = 'editor'
    let remote = false
    if (target.shareCode) {
      const published = await this.validateShare(target)
      target = { ...target, projectId: published.projectId, businessReleaseId: published.releaseId }
      actor = `share:${target.shareCode}`
    } else if (target.preview && target.projectId) {
      const context = await fetchIndustrialContext(target.projectId, this.abort.signal)
      actor = context.userId
      remote = context.canWriteBusiness
      target = { ...target, serverNowMs: context.serverNowMs }
    }
    if (!this.current(run)) return
    this.activeTarget = target
    const storageKey = this.retained?.storageKey || await this.storageKey(target, actor, sourceData)
    if (!this.current(run)) return
    if (remote) {
      if (!target.source || (target.standalone ? target.source.projectId !== target.projectId || Boolean(target.pageUid || target.sceneInstanceId || target.businessReleaseId) : !target.pageUid)) throw new Error('请先保存当前场景或页面并选择匹配的三维源项目')
      const selectedId = this.retained?.response.session.id || readSession(storageKey).sessionId
      if (selectedId && !this.retained) {
        const response = await resumeIndustrialSessionApi(target.projectId, selectedId, undefined, this.abort.signal)
        await this.validateRetained(response, target.projectId, selectedId)
        if (!this.current(run)) return
        this.retained = { response, storageKey, projectId: target.projectId, savedSourceKey: target.savedSourceKey }
      }
      const retained = this.retained
      const fixed = retained?.response.session.source
      if (retained && (canonical(retained.response.sourceView.projectData) !== canonical(sourceData) ||
        fixed!.sourceSceneProjectId !== target.source.projectId || (fixed!.businessReleaseId || '') !== (target.businessReleaseId || '') ||
        (target.source.kind === 'published' ? fixed!.sourceReleaseId !== target.source.releaseId : fixed!.sourceRevision !== Number(target.source.revision.split(':')[0])))) {
        if (!this.options.restoreSource) throw new Error('当前宿主不能加载会话保留的固定来源')
        await this.options.restoreSource(retained.response.sourceView)
        if (this.current(run)) this.retry()
        return
      }
      const key = retained ? `${storageKey}:resume:${retained.response.session.id}` : storageKey
      const connection = await acquireConnection(key, target, config, retained ? { sessionId: retained.response.session.id, storageKey } : undefined)
      if (!this.current(run)) { releaseConnection(key, connection); return }
      // 先登记租用关系，后续读取或快照核验失败也由 detach 释放。
      this.connection = connection
      this.connectionKey = key
      await connection.refresh()
      if (!this.current(run)) return
      if ((await snapshotHash(renderData(sourceData))) !== connection.session.source.renderHash)
        throw new Error('场景与已保存版本不同，请重新加载页面')
      if (!this.current(run)) return
      const runtimeConfig = (exported?.relocate(connection.session.businessRuntime) || connection.session.businessRuntime) as IndustrialBusinessRuntime
      if (canonical(this.runtime!.config) !== canonical(runtimeConfig)) {
        const install = await loadIndustrialRuntimeInstaller()
        if (!this.current(run)) return
        this.runtime = install(this.scene, runtimeConfig, {
          mode: 'remote'
        }) as IndustrialRuntimeHandle
      }
      this.runtime!.connect({
        mode: 'remote',
        synchronizer: connection.synchronizer,
        command: async (request, signal) => {
          try {
            return await connection.command(request, signal)
          } catch (error) {
            if (this.current(run) && [401, 403].includes(httpStatus(error) || 0)) this.fail(error)
            throw error
          }
        }
      })
      this.runtime!.restoreSession(connection.observation.snapshot, connection.observation.timing)
      if (retained) {
        const readiness = this.scene!.getRuntimeService('readiness') as unknown as { wait(options: { signal: AbortSignal }): Promise<{ renderReady: boolean }> } | null
        if (!readiness || !(await readiness.wait({ signal: this.abort.signal })).renderReady) throw new Error('固定来源场景尚未完成资源与首帧校验')
        if (!this.current(run)) return
        await connection.activate()
        if (!this.current(run)) return
        this.runtime!.restoreSession(connection.observation.snapshot, connection.observation.timing)
      }
      this.listen('remote')
      this.refreshing = setInterval(() => {
        void this.refresh().catch(error => {
          if (this.current(run)) this.fail(error)
        })
      }, 15000)
    } else {
      const key = storageKey
      let synchronizer = sandboxes.get(key)
      this.runtime!.connect({ mode: 'sandbox', synchronizer })
      if (!synchronizer) {
        const observation = this.runtime!.getSessionSnapshot()!
        const now = this.scene!.getFrameTime()
        synchronizer = new IndustrialSessionSynchronizer(observation.state.sessionId)
        synchronizer.observe(observation, { sentAtMs: now, receivedAtMs: now })
        sandboxes.set(key, synchronizer)
        this.runtime!.connect({ mode: 'sandbox', synchronizer })
      }
      this.listen('sandbox')
      if (target.shareCode)
        this.refreshing = setInterval(() => {
          void this.validateShare(target).catch(error => {
            if (this.current(run)) this.fail(error)
          })
        }, 15000)
    }
  }

  private listen(mode: 'remote' | 'sandbox') {
    this.stopStatus = this.runtime!.subscribe(snapshot => {
      if (this.disposed) return
      this.setState({
        phase: 'ready',
        mode,
        canWriteBusiness: mode === 'remote',
        message: mode === 'sandbox' ? '本地演示，不写入业务记录' : '',
        sessionId: String(snapshot.sessionId || ''),
        businessProjectId: this.connection?.session.businessProjectId,
        sessionState: this.runtime?.getSessionSnapshot()?.state,
        version: Number(snapshot.version || 0),
        snapshot
      })
    })
  }

  private async validateShare(target: IndustrialHostTarget) {
    if (!target.pageUid) throw new Error('缺少发布页面身份')
    const page = await fetchPublishedIndustrialPage(target.shareCode!, target.pageUid, this.abort.signal)
    const component = findComponent(JSON.parse(page.publishedContentJson), target.sceneInstanceId)
    const option = component?.option as { projectData?: unknown; projectSource?: unknown } | undefined
    if (
      !page.releaseId ||
      !option ||
      canonical(option.projectData) !== canonical(target.projectData) ||
      canonical(option.projectSource) !== canonical(target.source)
    )
      throw new Error('当前场景与发布快照不一致，请重新加载分享页面')
    return page
  }

  private detach() {
    this.stopStatus?.()
    this.stopStatus = undefined
    clearInterval(this.refreshing)
    this.refreshing = undefined
    if (this.connection && this.connectionKey) releaseConnection(this.connectionKey, this.connection)
    this.connection = null
    this.connectionKey = null
  }

  private fail(error: unknown) {
    this.detach()
    this.runtime?.connect({ mode: 'remote' })
    this.setState({ phase: 'error', mode: null, canWriteBusiness: false, message: errorMessage(error) })
  }

  private current(run: number) {
    const scene = this.scene, runtime = this.runtime
    // 场景服务可能先于轮询被替换，旧异步回执不能重新连接已释放的运行实例。
    return !this.disposed && run === this.generation && !!scene && !!runtime
      && this.options.getScene() === scene && scene.getRuntimeService('industrial') === runtime
  }

  private setState(state: IndustrialHostState) {
    this.state = state
    this.options.onStatus(state)
    if (['ready', 'error', 'disabled'].includes(state.phase)) {
      this.readyWaiters.forEach((timer, resolve) => {
        clearTimeout(timer)
        resolve(state)
      })
      this.readyWaiters.clear()
    }
  }
}
