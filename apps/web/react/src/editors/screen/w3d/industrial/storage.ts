import type { IndustrialCreateSession } from '@w3d/contracts/schemas'
import type { RemoteCommand } from './model'

export interface StoredSession {
  sessionId?: string
  createRequest?: IndustrialCreateSession
  pendingCommand?: RemoteCommand
}

const prefix = 'glrich:industrial:'
let tabPromise: Promise<string> | undefined

export function readSession(key: string): StoredSession {
  try {
    return JSON.parse(sessionStorage.getItem(prefix + key) || '{}') as StoredSession
  } catch {
    return {}
  }
}

export function writeSession(key: string, state: StoredSession) {
  try {
    sessionStorage.setItem(prefix + key, JSON.stringify(state))
  } catch {
    /* 存储不可用时仍保留当前页的内存会话。 */
  }
}

export function tabIdentity(): Promise<string> {
  if (tabPromise) return tabPromise
  tabPromise = new Promise(resolve => {
    let id: string
    try {
      id = sessionStorage.getItem(prefix + 'tab') || crypto.randomUUID()
    } catch {
      id = crypto.randomUUID()
    }
    const finish = () => {
      try {
        sessionStorage.setItem(prefix + 'tab', id)
      } catch {
        /* 私密窗口可能禁用存储。 */
      }
      resolve(id)
    }
    if (typeof BroadcastChannel === 'undefined') {
      finish()
      return
    }
    // 浏览器复制标签页会复制 sessionStorage，先与仍在运行的原标签区分身份。
    const owner = crypto.randomUUID()
    const channel = new BroadcastChannel('glrich-industrial-tabs')
    channel.onmessage = event => {
      const message = event.data as { type: string; id: string; owner: string }
      if (message.id !== id || message.owner === owner) return
      if (message.type === 'claim') channel.postMessage({ type: 'occupied', id, owner: message.owner })
    }
    const receive = (event: MessageEvent) => {
      const message = event.data as { type: string; id: string; owner: string }
      if (message.type === 'occupied' && message.owner === owner && message.id === id) id = crypto.randomUUID()
    }
    channel.addEventListener('message', receive)
    channel.postMessage({ type: 'claim', id, owner })
    setTimeout(() => {
      channel.removeEventListener('message', receive)
      finish()
    }, 100)
    window.addEventListener('pagehide', () => channel.close(), { once: true })
  })
  return tabPromise
}
