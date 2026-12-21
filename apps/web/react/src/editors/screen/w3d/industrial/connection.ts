import { IndustrialSessionSynchronizer, businessDateAt } from '@w3d/industrial'
import type { IndustrialBusinessRuntime, IndustrialCreateSession } from '@w3d/contracts/schemas'
import {
  commandIndustrialSessionApi,
  createIndustrialSessionApi,
  readIndustrialSessionApi,
  type IndustrialResponse,
  type IndustrialSessionRecord
} from '../../../../api/industrial'
import { canonical, httpStatus, type IndustrialHostTarget, type RemoteCommand } from './model'
import { readSession, writeSession, type StoredSession } from './storage'

const activeConnections = new Map<string, IndustrialConnection>()

export class IndustrialConnection {
  synchronizer!: IndustrialSessionSynchronizer
  session!: IndustrialSessionRecord
  observation!: {
    snapshot: { state: IndustrialSessionRecord['state']; version: number; serverNowMs: number }
    timing: { sentAtMs: number; receivedAtMs: number }
  }
  private stored: StoredSession
  private reading: Promise<IndustrialResponse> | null = null
  private pending = Promise.resolve<unknown>(undefined)
  private active: boolean
  private readonly storageKey: string

  constructor(
    readonly key: string,
    readonly target: IndustrialHostTarget,
    readonly config: IndustrialBusinessRuntime,
    selected?: { sessionId: string; storageKey: string }
  ) {
    this.storageKey = selected?.storageKey || key
    const current = readSession(this.storageKey), id = selected?.sessionId || current.sessionId
    this.stored = { ...(id ? readSession(`${this.storageKey}:session:${id}`) : {}), ...(!selected || current.sessionId === id ? current : {}), ...(id ? { sessionId: id } : {}) }
    this.active = !selected
    if (this.active) activeConnections.set(this.storageKey, this)
  }

  async activate() {
    if (!this.active) await this.resumePending()
    this.active = true
    activeConnections.set(this.storageKey, this)
    this.persist()
  }
  deactivate() {
    this.active = false
    if (activeConnections.get(this.storageKey) === this) activeConnections.delete(this.storageKey)
  }

  async initialize(): Promise<void> {
    if (!this.stored.sessionId) {
      const source = this.target.source!
      const revision = Number(source.revision.split(':')[0])
      const request: IndustrialCreateSession = this.stored.createRequest || {
        clientRequestId: crypto.randomUUID(),
        sourceSceneProjectId: source.projectId,
        ...(source.kind === 'published'
          ? { sourceReleaseId: source.releaseId }
          : Number.isInteger(revision)
            ? { sourceRevision: revision }
            : {}),
        ...(!this.target.standalone ? { pageUid: this.target.pageUid, sceneInstanceId: this.target.sceneInstanceId } : {}),
        ...(this.target.businessReleaseId ? { businessReleaseId: this.target.businessReleaseId } : {}),
        businessDate: businessDateAt(this.target.serverNowMs!, this.config.businessTimeZone)
      }
      this.stored.createRequest = request
      this.persist()
      const result = await this.retry(() => createIndustrialSessionApi(this.target.projectId, request))
      this.stored.sessionId = result.session.id
      delete this.stored.createRequest
      this.persist()
    }
    this.synchronizer = new IndustrialSessionSynchronizer(this.stored.sessionId)
    await this.refresh()
    if (this.active) await this.resumePending()
  }

  private async resumePending() {
    if (this.stored.pendingCommand) {
      try {
        await this.send(this.stored.pendingCommand)
      } catch (error) {
        if (httpStatus(error) !== 409) throw error
      }
      await this.refresh()
    }
  }

  refresh(): Promise<IndustrialResponse> {
    if (this.reading) return this.reading
    const sentAtMs = performance.now()
    this.reading = readIndustrialSessionApi(this.target.projectId, this.stored.sessionId!)
      .then(result => {
        this.assertTarget(result.session)
        if (!this.session || result.session.version >= this.session.version) this.session = result.session
        this.observation = {
          snapshot: { state: result.session.state, version: result.session.version, serverNowMs: result.serverNowMs },
          timing: { sentAtMs, receivedAtMs: performance.now() }
        }
        this.synchronizer.observe(this.observation.snapshot, this.observation.timing)
        return result
      })
      .finally(() => {
        this.reading = null
      })
    return this.reading
  }

  command(request: RemoteCommand, signal: AbortSignal) {
    const run = async () => {
      if (signal.aborted) throw new DOMException('场景已关闭', 'AbortError')
      if (request.sessionId !== this.session.id) throw new Error('业务命令不属于当前会话')
      const prior = this.stored.pendingCommand
      if (prior && canonical(prior.command) !== canonical(request.command)) {
        await this.send(prior, signal)
        await this.refresh()
        throw new Error('上一条操作已确认，请重新执行当前操作')
      }
      return this.send(prior || request, signal)
    }
    const result = this.pending.then(run)
    this.pending = result.catch(() => undefined)
    return result
  }

  private async send(request: RemoteCommand, signal?: AbortSignal) {
    this.stored.pendingCommand = request
    this.persist()
    try {
      const { sessionId, ...input } = request
      const result = await this.retry(
        () => commandIndustrialSessionApi(this.target.projectId, sessionId, input, signal),
        signal
      )
      this.assertTarget(result.session)
      const receipt = { state: result.session.state, version: result.session.version }
      this.synchronizer.applyReceipt(receipt)
      if (!this.session || result.session.version >= this.session.version) this.session = result.session
      delete this.stored.pendingCommand
      this.persist()
      return receipt
    } catch (error) {
      const status = httpStatus(error)
      if (status && status >= 400 && status < 500) {
        delete this.stored.pendingCommand
        this.persist()
      }
      if (status === 409) await this.refresh()
      throw error
    }
  }

  private assertTarget(session: IndustrialSessionRecord) {
    const source = this.target.source!
    if (
      session.businessProjectId !== this.target.projectId ||
      session.source.sourceSceneProjectId !== source.projectId ||
      (session.source.businessReleaseId || '') !== (this.target.businessReleaseId || '')
    )
      throw new Error('业务会话与当前宿主不一致')
    if (
      source.kind === 'published'
        ? session.source.sourceReleaseId !== source.releaseId
        : session.source.sourceRevision !== Number(source.revision.split(':')[0])
    )
      throw new Error('业务会话与当前场景版本不一致')
  }

  private persist() {
    if (this.stored.sessionId) writeSession(`${this.storageKey}:session:${this.stored.sessionId}`, this.stored)
    if (this.active && activeConnections.get(this.storageKey) === this) writeSession(this.storageKey, this.stored)
  }

  private async retry<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    try {
      return await run()
    } catch (error) {
      if (signal?.aborted || (httpStatus(error) && httpStatus(error)! < 500)) throw error
      return run()
    }
  }
}

const connections = new Map<string, { connection: IndustrialConnection; pending: Promise<IndustrialConnection>; references: number }>()

export function acquireConnection(key: string, target: IndustrialHostTarget, config: IndustrialBusinessRuntime, selected?: { sessionId: string; storageKey: string }) {
  const existing = connections.get(key)
  if (existing) {
    existing.references++
    return existing.pending
  }
  const connection = new IndustrialConnection(key, target, config, selected)
  const pending = connection
    .initialize()
    .then(() => connection)
    .catch(error => {
      connection.deactivate()
      if (connections.get(key)?.connection === connection) connections.delete(key)
      throw error
    })
  connections.set(key, { connection, pending, references: 1 })
  return pending
}

export function releaseConnection(key: string, connection: IndustrialConnection) {
  const entry = connections.get(key)
  if (!entry || entry.connection !== connection) return
  entry.references--
  if (entry.references === 0) { entry.connection.deactivate(); connections.delete(key) }
}
