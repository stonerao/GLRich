import type { BridgeSnapshot, LibraryTarget, ModelExport } from './types'

export class BlenderBridgeClient {
  readonly baseUrl: string
  token = ''
  readonly receiverId = crypto.randomUUID()
  private receiverHeader = 'X-GLRich-Receiver'

  constructor(port: number) {
    this.baseUrl = `http://127.0.0.1:${port}`
  }

  private get headers() {
    return { Authorization: `Bearer ${this.token}`, [this.receiverHeader]: this.receiverId }
  }

  private async request(path: string, body?: unknown, signal?: AbortSignal, timeout = 8000) {
    const controller = new AbortController()
    const abort = () => controller.abort()
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) controller.abort()
    const timer = window.setTimeout(abort, timeout)
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: body === undefined ? 'GET' : 'POST', signal: controller.signal,
        headers: path === '/status' ? undefined : { 'Content-Type': 'application/json', ...this.headers },
        body: body === undefined ? undefined : JSON.stringify(body)
      })
      const data = await response.json()
      if (!response.ok) throw Object.assign(new Error(data.error || '本机服务请求失败'), { status: response.status })
      return data
    } catch (failure) {
      if (signal?.aborted) throw failure
      if (failure instanceof TypeError) throw new Error('无法连接 Blender，请确认插件已启用，并允许浏览器访问本地网络')
      if (controller.signal.aborted) throw new Error('Blender 响应超时，请重新检测')
      throw failure
    } finally {
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }

  async detect(signal?: AbortSignal) {
    const status = await this.request('/status', undefined, signal)
    if (!['glrich-blender', 'vfd-blender'].includes(status.service) || status.protocol !== 1 || !status.capabilities?.includes('model-upload')) {
      throw new Error('当前端口的插件不是兼容的 GLRich 模型库插件，请检查端口或更新插件')
    }
    this.receiverHeader = status.service === 'glrich-blender' ? 'X-GLRich-Receiver' : 'X-VFD-Receiver'
    return status.version as string
  }

  async pair(code: string, signal?: AbortSignal) {
    const result = await this.request('/pair', { code }, signal)
    this.token = result.token
  }

  connect(target: LibraryTarget, signal?: AbortSignal): Promise<BridgeSnapshot> { return this.request('/receiver', { target }, signal) }
  disconnect(): Promise<unknown> { return this.request('/disconnect', {}, undefined, 2000) }
  snapshot(signal?: AbortSignal): Promise<BridgeSnapshot> { return this.request('/exports', undefined, signal) }
  claim(id: string, signal?: AbortSignal): Promise<ModelExport> { return this.request(`/exports/${id}/claim`, {}, signal) }
  progress(id: string, job: NonNullable<ModelExport['job']>, signal?: AbortSignal): Promise<ModelExport> { return this.request(`/exports/${id}/progress`, job, signal) }
  retry(id: string, signal?: AbortSignal): Promise<unknown> { return this.request(`/exports/${id}/retry`, {}, signal) }

  async file(entry: ModelExport, signal: AbortSignal) {
    const response = await fetch(`${this.baseUrl}/exports/${entry.exportId}/file`, {
      headers: this.headers, signal
    })
    if (!response.ok) throw new Error('导出的模型文件不可用，请重新导出')
    return new File([await response.blob()], entry.fileName, { type: 'model/gltf-binary' })
  }

  async *events(signal: AbortSignal): AsyncGenerator<BridgeSnapshot> {
    const response = await fetch(`${this.baseUrl}/events`, {
      headers: this.headers, signal
    })
    if (!response.ok || !response.body) throw new Error('Blender 接收连接已失效，请重新检测')
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let pending = ''
    try {
      while (!signal.aborted) {
        const chunk = await reader.read()
        if (chunk.done) throw new Error('Blender 连接已断开，请重新检测')
        pending += decoder.decode(chunk.value, { stream: true })
        let separator = pending.indexOf('\n\n')
        while (separator >= 0) {
          const event = pending.slice(0, separator)
          pending = pending.slice(separator + 2)
          if (event.startsWith('data: ')) {
            const snapshot = JSON.parse(event.slice(6)) as Partial<BridgeSnapshot>
            if (snapshot.exports) yield snapshot as BridgeSnapshot
          }
          separator = pending.indexOf('\n\n')
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined)
      reader.releaseLock()
    }
  }
}
