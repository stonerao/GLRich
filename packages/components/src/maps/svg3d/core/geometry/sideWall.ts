import * as THREE from 'three'
import type { MapSideWall, SceneStyleConfig } from '../types.js'
import { parseColorString } from './materialFactory.js'

// ExtrudeGeometry 在无倒角、单段挤出时，每段侧壁为 a,b,d / b,c,d 两个三角形。
export function applySideWallUv(geometry: THREE.ExtrudeGeometry): void {
  const { position, uv } = geometry.attributes
  for (const { start, count, materialIndex } of geometry.groups) {
    if (materialIndex !== 1) continue
    let ringStart = start, distance = 0
    for (let edge = start; edge < start + count; edge += 6) {
      const next = edge + 1
      const end = distance + Math.hypot(position.getX(next) - position.getX(edge), position.getY(next) - position.getY(edge))
      uv.setXY(edge, distance, 0)
      uv.setXY(edge + 1, end, 0)
      uv.setXY(edge + 2, distance, 1)
      uv.setXY(edge + 3, end, 0)
      uv.setXY(edge + 4, end, 1)
      uv.setXY(edge + 5, distance, 1)
      distance = end
      const closesRing = position.getX(next) === position.getX(ringStart) && position.getY(next) === position.getY(ringStart)
      if (closesRing || edge + 6 === start + count) {
        if (distance > 0) {
          for (let vertex = ringStart; vertex < edge + 6; vertex++) uv.setX(vertex, uv.getX(vertex) / distance)
        }
        ringStart = edge + 6
        distance = 0
      }
    }
  }
  uv.needsUpdate = true
}

export class SideWallMaterial {
  readonly material = new THREE.MeshPhongMaterial({ transparent: true, side: THREE.DoubleSide })
  private gradient?: { context: CanvasRenderingContext2D; texture: THREE.CanvasTexture }

  constructor(private style: SceneStyleConfig, private shadeSide: boolean, private image: THREE.Texture | null) {}

  update(config: MapSideWall): void {
    const sideColor = this.style.blockColor[1] || this.style.blockColor[0] || '#9fefef'
    const original = config.mode === 'style'
    const map = original ? null : config.mode === 'texture' && this.image ? this.image :
      this.paintGradient(config.topColor || sideColor, config.bottomColor)
    const vertexColors = original && this.shadeSide
    const { material } = this
    if (original) {
      const { color, opacity } = parseColorString(sideColor, 0.8)
      material.color.copy(color)
      material.opacity = opacity
    } else {
      material.color.set(0xffffff)
      material.opacity = 1
    }
    if (Boolean(material.map) !== Boolean(map) || material.vertexColors !== vertexColors) material.needsUpdate = true
    material.map = map
    material.vertexColors = vertexColors
  }

  private paintGradient(top: string, bottom: string): THREE.CanvasTexture {
    if (!this.gradient) {
      const canvas = document.createElement('canvas')
      canvas.width = 1
      canvas.height = 128
      const context = canvas.getContext('2d')
      if (!context) throw Error('无法创建地图侧壁渐变')
      const texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.generateMipmaps = false
      texture.minFilter = THREE.LinearFilter
      this.gradient = { context, texture }
    }
    const { context, texture } = this.gradient
    const height = context.canvas.height
    const gradient = context.createLinearGradient(0, 0, 0, height)
    context.fillStyle = '#9fefef'
    context.fillStyle = top
    gradient.addColorStop(0, context.fillStyle as string)
    context.fillStyle = '#102e58'
    context.fillStyle = bottom
    gradient.addColorStop(1, context.fillStyle as string)
    context.clearRect(0, 0, 1, height)
    context.fillStyle = gradient
    context.fillRect(0, 0, 1, height)
    texture.needsUpdate = true
    return texture
  }

  dispose(): void {
    this.gradient?.texture.dispose()
  }
}
