// 事件发射器 - 完整的事件系统
export type EventCallback = (...args: any[]) => void

export interface EventListener {
  callback: EventCallback
  triggerOnce: boolean
}

/**
 * 事件发射器
 * 支持的事件：
 * - onMouseIn: 鼠标移入区域
 * - onMouseOut: 鼠标移出区域
 * - onMouseDown: 鼠标点击
 * - onDblClick: 双击
 * - onSelected: 选中区域
 * - unSelected: 取消选中
 * - onCarousel: 轮播到某区域
 * - beforeEntrance: 入场动画前
 * - afterEntrance: 入场动画后
 * - onDrillDown: 下钻
 * - onDrillBack: 下钻返回
 */
export class EventEmitter {
  private listeners: Map<string, EventListener[]> = new Map()

  /**
   * 注册事件监听
   */
  on(eventName: string, callback: EventCallback, triggerOnce: boolean = false): void {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, [])
    }
    this.listeners.get(eventName)!.push({ callback, triggerOnce })
  }

  /**
   * 注册一次性事件监听
   */
  once(eventName: string, callback: EventCallback): void {
    this.on(eventName, callback, true)
  }

  /**
   * 移除事件监听
   */
  off(eventName: string, callback?: EventCallback): void {
    if (!callback) {
      this.listeners.delete(eventName)
      return
    }

    const listeners = this.listeners.get(eventName)
    if (listeners) {
      const index = listeners.findIndex(l => l.callback === callback)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }

  /**
   * 触发事件
   */
  emit(eventName: string, ...args: any[]): void {
    const listeners = this.listeners.get(eventName)
    if (!listeners) return

    const toRemove: number[] = []

    listeners.forEach((listener, index) => {
      try {
        listener.callback(...args)
      } catch (e) {
        console.error(`[EventEmitter] 事件 ${eventName} 回调执行错误:`, e)
      }

      if (listener.triggerOnce) {
        toRemove.push(index)
      }
    })

    // 移除一次性监听器
    for (let i = toRemove.length - 1; i >= 0; i--) {
      listeners.splice(toRemove[i], 1)
    }
  }

  /**
   * 检查是否有监听器
   */
  hasListeners(eventName: string): boolean {
    const listeners = this.listeners.get(eventName)
    return listeners !== undefined && listeners.length > 0
  }

  /**
   * 清除所有监听器
   */
  clear(): void {
    this.listeners.clear()
  }
}

// 区域信息接口
export interface AreaInfo {
  id: string
  name: string
  center?: [number, number]
  bounds?: [[number, number], [number, number]]
  properties?: Record<string, any>
  value?: number
}

// 事件数据接口
export interface MapEventData {
  areaInfo: AreaInfo
  event?: MouseEvent
  position?: { x: number; y: number }
}
