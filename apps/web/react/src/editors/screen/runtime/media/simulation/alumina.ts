import type { MediaSimulation } from '../types'

let plant: HTMLCanvasElement | undefined

function plantBackground() {
  if (plant) return plant
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 540
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('当前环境不能绘制模拟厂区')
  ctx.fillStyle = '#385746'
  ctx.fillRect(0, 0, 960, 540)
  ctx.fillStyle = '#4a5155'
  ctx.fillRect(0, 350, 960, 75)
  ctx.fillRect(610, 0, 65, 540)
  ctx.strokeStyle = '#bdc1ab'
  ctx.setLineDash([22, 18])
  ctx.beginPath(); ctx.moveTo(0, 388); ctx.lineTo(960, 388); ctx.moveTo(643, 0); ctx.lineTo(643, 540); ctx.stroke()
  ctx.setLineDash([])
  for (let row = 0; row < 2; row++) {
    for (let column = 0; column < 3; column++) {
      const x = 45 + column * 185, y = 100 + row * 130
      ctx.fillStyle = '#213a3e'; ctx.fillRect(x + 12, y + 14, 145, 88)
      ctx.fillStyle = '#9cabb0'; ctx.fillRect(x, y, 145, 80)
      ctx.fillStyle = '#526d7b'; ctx.fillRect(x, y, 145, 25)
      ctx.strokeStyle = '#c3d0d1'; ctx.strokeRect(x, y, 145, 80)
      for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x + i * 24, y + 25); ctx.lineTo(x + i * 24, y + 80); ctx.stroke() }
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = 730 + i % 2 * 100, y = 115 + Math.floor(i / 2) * 85
    ctx.fillStyle = '#233c40'; ctx.beginPath(); ctx.ellipse(x + 7, y + 12, 34, 28, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#abb6b5'; ctx.beginPath(); ctx.ellipse(x, y, 34, 28, 0, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = '#d1d9d6'; ctx.stroke()
  }
  plant = canvas
  return plant
}

/** 源 mock/monitor.js 的绘图命令与墙钟时序；暂停和预算仍由平台播放器管理。 */
export function createAluminaSimulation(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  canvas.width = 960
  canvas.height = 540
  const background = plantBackground()
  return {
    interval: 1000,
    draw(metadata: MediaSimulation) {
      const label = metadata.label || metadata.ref
      const offset = Number(label.match(/\d+$/)?.[0] || 0) * 57
      context.fillStyle = '#09202d'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(background, 0, 0)
      const x = (Date.now() / 110 + offset) % 1000 - 40
      context.fillStyle = '#e6c169'; context.fillRect(x, 360, 40, 18)
      context.fillStyle = '#234354'; context.fillRect(x + 27, 362, 9, 12)
      context.fillStyle = 'rgba(0, 0, 0, 0.65)'
      context.fillRect(0, 0, 960, 70)
      context.fillRect(0, 475, 960, 65)
      context.font = '24px sans-serif'
      context.fillStyle = '#71e5ff'
      context.fillText('模拟监控 · 本地演示画面', 24, 42)
      context.fillStyle = '#ffffff'
      context.font = '18px sans-serif'
      context.fillText(label.slice(0, 50), 24, 515)
      context.fillText(new Date().toLocaleString('zh-CN'), 670, 42)
      context.fillStyle = '#58e1a0'
      context.beginPath()
      context.arc(925, 508, 6, 0, Math.PI * 2)
      context.fill()
    }
  }
}
