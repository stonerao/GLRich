import * as THREE from 'three'
import polygonClipping, { type MultiPolygon, type Ring } from 'polygon-clipping'

export function shapePolygons(shapes: THREE.Shape[], transform: THREE.Matrix3): MultiPolygon {
  return shapes.map(shape => [shape, ...shape.holes].map(ring => ring.getPoints(30).map(point => {
    point.applyMatrix3(transform)
    return [point.x, point.y]
  })))
}

export function unionSvgPolygons(polygons: MultiPolygon): MultiPolygon {
  return polygons.length ? polygonClipping.union(polygons) : []
}

export function intersectSvgPolygons(left: MultiPolygon, right: MultiPolygon): MultiPolygon {
  return left.length && right.length ? polygonClipping.intersection(left, right) : []
}

export function subtractSvgPolygons(left: MultiPolygon, right: MultiPolygon): MultiPolygon {
  return left.length && right.length ? polygonClipping.difference(left, right) : left
}

function drawRing(path: THREE.Path, ring: Ring, transform: THREE.Matrix3): void {
  const points = ring.map(([x, y]) => new THREE.Vector2(x, y).applyMatrix3(transform))
  path.setFromPoints(points).closePath()
}

export function intersectSvgShapes(shapes: THREE.Shape[], clips: MultiPolygon[], transform: THREE.Matrix3): THREE.Shape[] {
  if (!shapes.length || clips.some(clip => !clip.length) || transform.determinant() === 0) return []
  const subject = shapePolygons(shapes, transform), intersection = polygonClipping.intersection(subject, ...clips)
  const toShape = transform.clone().invert()
  return intersection.map(([contour, ...holes]) => {
    const shape = new THREE.Shape()
    drawRing(shape, contour, toShape)
    shape.holes = holes.map(ring => {
      const hole = new THREE.Path()
      drawRing(hole, ring, toShape)
      return hole
    })
    return shape
  })
}
