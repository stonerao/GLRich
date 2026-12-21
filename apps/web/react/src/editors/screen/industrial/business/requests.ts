import { executeIndustrialAction, type IndustrialMutation } from '../../../../api/industrial'
import { httpStatus } from '../../w3d/industrial/model'

export class IndustrialRequestQueue {
  pending: IndustrialMutation | null = null
  private readonly key: string
  constructor(
    readonly projectId: string,
    readonly sessionId: string,
    componentId: string
  ) {
    this.key = `glrich:industrial-action:${projectId}:${sessionId}:${componentId}`
    try {
      this.pending = JSON.parse(sessionStorage.getItem(this.key) || 'null')
    } catch {
      this.pending = null
    }
  }
  async send(request: IndustrialMutation) {
    if (request.input.sessionId !== this.sessionId) throw new Error('业务操作不属于当前会话')
    if (this.pending && JSON.stringify(this.pending) !== JSON.stringify(request))
      throw new Error('上一条操作结果尚未确认，请先重试该操作')
    this.pending = request
    this.persist()
    try {
      const result = await executeIndustrialAction(this.projectId, request)
      this.pending = null
      this.persist()
      return result
    } catch (error) {
      const status = httpStatus(error)
      if (status && status >= 400 && status < 500) {
        this.pending = null
        this.persist()
      }
      throw error
    }
  }
  private persist() {
    try {
      if (this.pending) sessionStorage.setItem(this.key, JSON.stringify(this.pending))
      else sessionStorage.removeItem(this.key)
    } catch {
      /* 存储不可用时仍在本组件内保留待确认操作。 */
    }
  }
}
