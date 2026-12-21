import type { MediaSimulation } from '../types'

export function createGenericSimulation(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  canvas.width = 640
  canvas.height = 360
  return {
    interval: 200,
    draw(metadata: MediaSimulation, tick: number) {
      const offline = () => metadata.connection === 'offline'
      ctx.fillStyle = '#102431'; ctx.fillRect(0, 0, 640, 360)
      const sky = ctx.createLinearGradient(0, 0, 0, 250)
      sky.addColorStop(0, '#274353'); sky.addColorStop(1, '#9eada9')
      ctx.fillStyle = sky; ctx.fillRect(0, 0, 640, 230)
      ctx.fillStyle = '#293d43'; ctx.fillRect(0, 230, 640, 130)
      ctx.fillStyle = '#71858a'; ctx.fillRect(52, 162, 250, 83); ctx.fillRect(330, 180, 232, 65)
      ctx.fillStyle = '#4a626b'; ctx.fillRect(72, 103, 30, 127); ctx.fillRect(128, 123, 28, 107)
      ctx.fillStyle = '#b1c1bd'
      for (let x = 68; x < 540; x += 42) ctx.fillRect(x, 197, 19, 20)
      ctx.strokeStyle = '#6f858c'; ctx.lineWidth = 2
      for (let x = -200; x < 900; x += 95) { ctx.beginPath(); ctx.moveTo(320 + (x - 320) * .5, 248); ctx.lineTo(x, 360); ctx.stroke() }
      ctx.fillStyle = '#d1b05f'; ctx.fillRect(84 + tick * 2 % 420, 270, 32, 16)
      ctx.fillStyle = 'rgba(3,12,19,.8)'; ctx.fillRect(0, 0, 640, 58); ctx.fillRect(0, 324, 640, 36)
      ctx.font = 'bold 18px sans-serif'; ctx.fillStyle = '#eef6f7'; ctx.fillText(metadata.label || metadata.ref, 16, 26, 420)
      ctx.font = '12px sans-serif'; ctx.fillStyle = '#aac2cb'; ctx.fillText(metadata.ref, 16, 46, 420)
      ctx.fillStyle = '#ffdc82'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('模拟画面', 528, 29)
      ctx.font = '13px sans-serif'; ctx.fillStyle = offline() ? '#ffbc9b' : '#b6e5c3'
      ctx.fillText(offline() ? '模拟通道离线 · 保留末帧' : '模拟通道 · 非真实监控视频', 16, 347)
      ctx.fillStyle = '#d7e4e8'
      const updated = metadata.updatedAt == null ? '--' : String(metadata.updatedAt)
      ctx.fillText(`更新 ${updated}  告警 ${metadata.alarmCount ?? '未知'}`, 300, 347, 325)
    }
  }
}
