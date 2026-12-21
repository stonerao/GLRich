import { ExtrudeGeometry, Mesh, Triangle, Vector3, type Group } from 'three'

function* topFaces(mesh: Mesh<ExtrudeGeometry>) {
  const position = mesh.geometry.getAttribute('position')
  const face = new Triangle()
  for (const { start, count, materialIndex } of mesh.geometry.groups) {
    if (materialIndex !== 0) continue
    // ExtrudeGeometry 的两组端面共用材质 0，后半组是顶面。
    for (let index = start + count / 2; index < start + count; index += 3) {
      face.a.fromBufferAttribute(position, index).add(mesh.position)
      face.b.fromBufferAttribute(position, index + 1).add(mesh.position)
      face.c.fromBufferAttribute(position, index + 2).add(mesh.position)
      yield face
    }
  }
}

export function regionLabelAnchor(region: Group, preferred?: Vector3): Vector3 {
  const weighted = new Vector3(), midpoint = new Vector3()
  const center = new Vector3(), fallback = new Vector3(), partFallback = new Vector3()
  let mainPart: Mesh<ExtrudeGeometry> | undefined
  let mainArea = 0

  for (const mesh of region.children) {
    if (!(mesh instanceof Mesh) || !(mesh.geometry instanceof ExtrudeGeometry)) continue
    weighted.set(0, 0, 0)
    let area = 0, largestFace = 0

    for (const face of topFaces(mesh)) {
      if (preferred && face.containsPoint(preferred)) return preferred.clone().setZ(face.a.z)
      const size = face.getArea()
      face.getMidpoint(midpoint)
      area += size
      weighted.addScaledVector(midpoint, size)
      if (size > largestFace) {
        largestFace = size
        partFallback.copy(midpoint)
      }
    }

    if (area > mainArea) {
      mainArea = area
      mainPart = mesh
      center.copy(weighted).divideScalar(area)
      fallback.copy(partFallback)
    }
  }

  // 凹形、内孔和离散岛屿可能让加权中心落到区域外，使用主图块内的三角形中心。
  if (mainPart) {
    for (const face of topFaces(mainPart)) {
      if (face.containsPoint(center)) return center
    }
  }
  return fallback
}