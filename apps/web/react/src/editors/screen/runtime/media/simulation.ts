import type { MediaSimulation, MediaState } from './types'
import { createAluminaSimulation } from './simulation/alumina'
import { createGenericSimulation } from './simulation/generic'

/** 模拟图像只用于演示通道；复用播放器预算和可见性生命周期。 */
export function createSimulationPlayback(canvas: HTMLCanvasElement, initial: MediaSimulation, report: (status: MediaState['status'], message: string) => void) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前环境不能绘制模拟画面')
  const renderer = initial.preset === 'alumina' ? createAluminaSimulation(canvas, context) : createGenericSimulation(canvas, context)
  let metadata = { ...initial }
  let tick = 0
  let hasFrame = false
  let disposed = false
  let wantsPlay = false
  let timer: ReturnType<typeof setInterval> | undefined
  const offline = () => metadata.connection === 'offline'
  function draw() {
    renderer.draw(metadata, tick)
    hasFrame = true
  }
  function sync() {
    clearInterval(timer); timer = undefined
    if (disposed) return
    // 暂停、离线和元数据更新都保留当前像素；恢复后直接采样当下墙钟，不补历史帧。
    if (!hasFrame || (wantsPlay && !offline())) draw()
    if (offline()) report('paused', '模拟通道离线，保留末帧')
    else if (!wantsPlay) report('paused', '模拟画面已暂停')
    else {
      report('playing', '模拟画面播放中')
      timer = setInterval(() => { tick++; draw() }, renderer.interval)
    }
  }
  return {
    play() { if (!disposed) { wantsPlay = true; sync() } },
    pause() { if (!disposed) { wantsPlay = false; sync() } },
    update(next: MediaSimulation) {
      if (disposed) return
      const wasOffline = offline()
      metadata = { ...next }
      if (wasOffline !== offline()) sync()
    },
    dispose() { disposed = true; clearInterval(timer); timer = undefined }
  }
}
