import type { CreateProjectFromTemplateDTO } from '../../../api/types/projectTemplate'

export interface PendingTemplateCreation {
  actorId: string
  templateName: string
  request: CreateProjectFromTemplateDTO
}

const storageKey = (actorId: string) => `glrich:template-creation:${actorId}`

export function readPendingCreation(storage: Storage, actorId: string): PendingTemplateCreation | null {
  const value = storage.getItem(storageKey(actorId))
  if (!value) return null
  const pending: PendingTemplateCreation = JSON.parse(value)
  if (pending.actorId !== actorId || !pending.request?.clientRequestId || !pending.request.templateId)
    throw new Error('无法读取待确认的创建进度，请先到项目列表确认创建结果')
  return pending
}

export function savePendingCreation(storage: Storage, pending: PendingTemplateCreation): void {
  storage.setItem(storageKey(pending.actorId), JSON.stringify(pending))
}

export function clearPendingCreation(storage: Storage, pending: PendingTemplateCreation): void {
  const current = readPendingCreation(storage, pending.actorId)
  if (current?.request.clientRequestId === pending.request.clientRequestId)
    storage.removeItem(storageKey(pending.actorId))
}

export function isDefiniteCreationFailure(error: any): boolean {
  // 断连、超时和服务端异常可能发生在提交后，必须保留原请求确认结果。
  return [400, 403, 404, 409].includes(Number(error?.response?.status ?? error?.statusCode))
}
