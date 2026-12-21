/**
 * Shape 解析模块 - 处理 SVG 和 GeoJSON 路径解析
 */
import * as THREE from 'three'
import { absolutize, normalize, parsePath } from 'path-data-parser'

// Shape 缓存
export interface ShapeCache {
  shapes: THREE.Shape[]
  points: THREE.Vector2[][]
}

const shapeCache = new Map<string, ShapeCache>()

// 压缩后的圆弧标志位可与彼此及终点相连，按参数位置拆开再交给通用解析器。
function separateArcFlags(pathData: string): string | null {
  let valid = true
  const number = /[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?/y
  const result = pathData.replace(/([Aa])([^aAcChHlLmMqQsStTvVzZ]*)/g, (original, command: string, parameters: string) => {
    const groups: string[] = []
    let index = 0
    while (index < parameters.length) {
      while (index < parameters.length && /[\s,]/.test(parameters[index])) index++
      if (index === parameters.length) break
      const values: string[] = []
      for (let i = 0; i < 7; i++) {
        while (index < parameters.length && /[\s,]/.test(parameters[index])) index++
        if (i === 3 || i === 4) {
          const flag = parameters[index]
          if (flag !== '0' && flag !== '1') { valid = false; return original }
          values.push(flag)
          index++
        } else {
          number.lastIndex = index
          const match = number.exec(parameters)
          if (!match) { valid = false; return original }
          values.push(match[0])
          index = number.lastIndex
        }
      }
      groups.push(values.join(' '))
    }
    if (!groups.length) { valid = false; return original }
    return command + ' ' + groups.join(' ')
  })
  return valid ? result : null
}

/**
 * 清除 Shape 缓存
 */
export function clearShapeCache(): void {

  shapeCache.clear()
}

/**
 * 获取缓存的 shapes
 */
export function getCachedShapes(regionId: string, cache = shapeCache): THREE.Shape[] {
  const cached = cache.get(regionId)
  return cached?.shapes || []
}

/**
 * 获取缓存的 points
 */
export function getCachedPoints(regionId: string): THREE.Vector2[][] {
  const cached = shapeCache.get(regionId)
  return cached?.points || []
}

/**
 * 获取所有缓存的边框点
 */
export function getAllCachedBorderPoints(cache = shapeCache): THREE.Vector2[][] {
  const allPoints: THREE.Vector2[][] = []
  cache.forEach((cache) => {
    allPoints.push(...cache.points)
  })
  return allPoints
}

/**
 * 解析 SVG 路径为 Three.js Shape
 */
export function parseSvgPath(pathData: string, fillRule: 'nonzero' | 'evenodd' = 'nonzero'): THREE.Shape[] {
  return parseValidSvgPath(pathData, fillRule) ?? []
}

export function parseValidSvgPath(pathData: string, fillRule: 'nonzero' | 'evenodd'): THREE.Shape[] | undefined {
  if (!pathData.trim()) return []
  if (/[zZ][,\s]*[-+.\d]/.test(pathData)) return
  const normalizedPath = separateArcFlags(pathData)
  if (!normalizedPath) return

  const path = new THREE.ShapePath() as THREE.ShapePath & { userData: { style: { fillRule: 'nonzero' | 'evenodd' } } }
  path.userData = { style: { fillRule } }
  try {
    let startX = 0, startY = 0
    for (const { key, data } of normalize(absolutize(parsePath(normalizedPath)))) {
      if (data.some(value => !Number.isFinite(value))) return
      if (key === 'M') {
        startX = data[0]; startY = -data[1]
        path.moveTo(startX, startY)
      } else if (key === 'L') path.lineTo(data[0], -data[1])
      else if (key === 'C') path.bezierCurveTo(data[0], -data[1], data[2], -data[3], data[4], -data[5])
      else if (key === 'Z' && path.currentPath) {
        if (path.currentPath.curves.length) path.currentPath.closePath()
        path.currentPath.currentPoint.set(startX, startY)
      }
    }
    return path.toShapes()
  } catch {
    return undefined
  }
}

/**
 * 确保点集为顺时针方向
 */
function ensureClockwise(points: { x: number; y: number }[]): void {
  let sum = 0
  for (let i = 0; i < points.length - 1; i++) {
    sum += (points[i + 1].x - points[i].x) * (points[i + 1].y + points[i].y)
  }
  if (sum < 0) points.reverse()
}

/**
 * 确保点集为逆时针方向
 */
function ensureCounterClockwise(points: { x: number; y: number }[]): void {
  let sum = 0
  for (let i = 0; i < points.length - 1; i++) {
    sum += (points[i + 1].x - points[i].x) * (points[i + 1].y + points[i].y)
  }
  if (sum > 0) points.reverse()
}

/**
 * 解析 GeoJSON 坐标为 Three.js Shape - 带缓存
 */
export function parseGeoJsonCoordinates(
  regionId: string,
  coordinates: any[],
  type: string,
  scale: number,
  coordinateRange: number[],
  cache = shapeCache
): THREE.Shape[] {
  // 使用 regionId 作为缓存 key
  const cached = cache.get(regionId)
  if (cached) return cached.shapes

  const shapes: THREE.Shape[] = []
  const allPoints: THREE.Vector2[][] = []
  if (!coordinates || !coordinateRange) return shapes

  const processPolygon = (polygonCoords: any[]) => {
    if (!polygonCoords || polygonCoords.length === 0) return

    const shape = new THREE.Shape()
    let hasOuterRing = false

    polygonCoords.forEach((ring: any[], ringIndex: number) => {
      const points = ring.map((coord: number[]) => ({ x: coord[0], y: coord[1] }))

      if (ringIndex === 0) {
        ensureClockwise(points)
        if (points.length > 0) {
          const startX = (-points[0].x + coordinateRange[2]) * scale
          const startY = (-points[0].y + coordinateRange[1]) * scale
          shape.moveTo(startX, startY)

          for (let i = 1; i < points.length; i++) {
            const x = (-points[i].x + coordinateRange[2]) * scale
            const y = (-points[i].y + coordinateRange[1]) * scale
            shape.lineTo(x, y)
          }
          shape.closePath()
          hasOuterRing = true
        }
      } else {
        ensureCounterClockwise(points)
        if (points.length > 0) {
          const hole = new THREE.Path()
          const startX = (-points[0].x + coordinateRange[2]) * scale
          const startY = (-points[0].y + coordinateRange[1]) * scale
          hole.moveTo(startX, startY)

          for (let i = 1; i < points.length; i++) {
            const x = (-points[i].x + coordinateRange[2]) * scale
            const y = (-points[i].y + coordinateRange[1]) * scale
            hole.lineTo(x, y)
          }
          hole.closePath()
          shape.holes.push(hole)
        }
      }
    })

    if (hasOuterRing) {
      shapes.push(shape)
      // 缓存 points 用于边框，减少点数提升性能
      allPoints.push(shape.getPoints(30))
    }
  }

  if (type === 'Polygon') {
    processPolygon(coordinates)
  } else if (type === 'MultiPolygon') {
    coordinates.forEach((polygon: any[]) => processPolygon(polygon))
  }

  // 存入缓存
  cache.set(regionId, { shapes, points: allPoints })

  return shapes
}

/**
 * 计算 GeoJSON 区域中心点
 */
export function calculateGeoJsonCenter(
  coordinates: any[],
  type: string,
  scale: number,
  coordinateRange: number[]
): { x: number; y: number } {
  let sumX = 0, sumY = 0, count = 0

  const processRing = (ring: number[][]) => {
    ring.forEach((coord) => {
      const x = (-coord[0] + coordinateRange[2]) * scale
      const y = (-coord[1] + coordinateRange[1]) * scale
      sumX += x
      sumY += y
      count++
    })
  }

  if (type === 'Polygon' && coordinates[0]) {
    processRing(coordinates[0])
  } else if (type === 'MultiPolygon') {
    coordinates.forEach((polygon) => {
      if (polygon[0]) processRing(polygon[0])
    })
  }

  return count > 0 ? { x: sumX / count, y: sumY / count } : { x: 0, y: 0 }
}
