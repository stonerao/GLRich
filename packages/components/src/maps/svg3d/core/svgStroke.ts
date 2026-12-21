import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { cssLength } from './cssTransform.js'
import { inheritedSvgStyle, type SvgStyles } from './svgStyles.js'
import { svgViewportSize } from './svgTransform.js'

export function svgStrokeStyle(node: Element, styles: SvgStyles): ReturnType<typeof SVGLoader.getStrokeStyle> | undefined {
  if (inheritedSvgStyle(node, styles, 'stroke', 'none').toLowerCase() === 'none') return
  try {
    const [width, height] = svgViewportSize(node, styles)
    const size = cssLength(inheritedSvgStyle(node, styles, 'stroke-width', '1'), Math.hypot(width, height) / Math.SQRT2, true)
    if (size <= 0) return
    const cap = inheritedSvgStyle(node, styles, 'stroke-linecap', 'butt').toLowerCase()
    const join = inheritedSvgStyle(node, styles, 'stroke-linejoin', 'miter').toLowerCase()
    const limit = Number(inheritedSvgStyle(node, styles, 'stroke-miterlimit', '4'))
    return SVGLoader.getStrokeStyle(size, undefined, join, cap, Number.isFinite(limit) && limit >= 1 ? limit : 4)
  } catch { return undefined }
}

export function expandSvgStrokeBounds(bounds: THREE.Box2, points: THREE.Vector2[], style: ReturnType<typeof SVGLoader.getStrokeStyle>, matrix: THREE.Matrix3): void {
  const mesh = SVGLoader.pointsToStroke(points, style, 30, 1e-9)
  if (!mesh) return
  const positions = mesh.getAttribute('position'), point = new THREE.Vector2()
  for (let index = 0; index < positions.count; index++) {
    bounds.expandByPoint(point.set(positions.getX(index), positions.getY(index)).applyMatrix3(matrix))
  }
  mesh.dispose()
}
