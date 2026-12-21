import * as THREE from 'three'
import { geoClipRectangle } from 'd3-geo'
import type { RegionData, SvgViewportClip } from '../types.js'
import { svgRegionMatrix } from '../svgTransform.js'
import { parseSvgPath } from './shapeParser.js'
import { intersectSvgShapes } from './svgPolygons.js'

function clipShape(shape: THREE.Shape, clip: SvgViewportClip, regionMatrix: THREE.Matrix3): THREE.Shape[] {
  const [a, b, c, d, e, f] = clip.transform
  const toRoot = new THREE.Matrix3().set(a, c, e, b, d, f, 0, 0, 1)
  if (toRoot.determinant() === 0 || regionMatrix.determinant() === 0) return []
  const flipY = new THREE.Matrix3().set(1, 0, 0, 0, -1, 0, 0, 0, 1)
  const toClip = toRoot.clone().invert().multiply(flipY).multiply(regionMatrix)
  const toShape = regionMatrix.clone().invert().multiply(flipY).multiply(toRoot)
  const rings = [shape, ...shape.holes].map(ring => ring.getPoints(30).map(point => point.applyMatrix3(toClip)))
  const right = clip.x + clip.width, bottom = clip.y + clip.height
  if (rings.every(ring => ring.every(point => point.x >= clip.x && point.x <= right && point.y >= clip.y && point.y <= bottom))) return [shape]

  // d3 的矩形裁剪可处理凹多边形分裂和孔洞，输入环需具有相反方向。
  rings.forEach((ring, index) => {
    if (ring.length > 1 && ring[0].equals(ring[ring.length - 1])) ring.pop()
    for (const point of ring) point.set((point.x - clip.x) / clip.width, (point.y - clip.y) / clip.height)
    if (THREE.ShapeUtils.isClockWise(ring) !== (index === 0)) ring.reverse()
  })
  const output: THREE.Vector2[][] = []
  let current: THREE.Vector2[] = []
  const sink = {
    polygonStart() {}, polygonEnd() {},
    lineStart() { current = []; output.push(current) },
    lineEnd() {},
    point(x: number, y: number) {
      const point = new THREE.Vector2(clip.x + x * clip.width, clip.y + y * clip.height).applyMatrix3(toShape)
      if (!current.length || !current[current.length - 1].equals(point)) current.push(point)
    }
  }
  const stream = geoClipRectangle(0, 0, 1, 1)(sink)
  stream.polygonStart()
  for (const ring of rings) {
    if (ring.length < 3) continue
    stream.lineStart()
    for (const point of ring) stream.point(point.x, point.y)
    stream.lineEnd()
  }
  stream.polygonEnd()
  const path = new THREE.ShapePath() as THREE.ShapePath & { userData: { style: { fillRule: 'evenodd' } } }
  path.userData = { style: { fillRule: 'evenodd' } }
  for (const ring of output) {
    if (ring.length > 1 && ring[0].equals(ring[ring.length - 1])) ring.pop()
    if (ring.length < 3 || THREE.ShapeUtils.area(ring) === 0) continue
    path.moveTo(ring[0].x, ring[0].y)
    for (const point of ring.slice(1)) path.lineTo(point.x, point.y)
    path.currentPath?.closePath()
  }
  return path.toShapes()
}

export function parseClippedSvgShapes(region: RegionData): THREE.Shape[] {
  let shapes = parseSvgPath(region.path || '', region.fillRule)
  if (!region.viewportClips?.length && !region.pathClips?.length) return shapes
  const matrix = svgRegionMatrix(region)
  for (const clip of region.viewportClips || []) {
    shapes = shapes.flatMap(shape => clipShape(shape, clip, matrix))
    if (!shapes.length) break
  }
  return region.pathClips?.length ? intersectSvgShapes(shapes, region.pathClips, matrix) : shapes
}
