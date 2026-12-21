// 边框着色器 - 用于实现可变粗细的边框线
import * as THREE from 'three'

// 简化的边框顶点着色器
export const BorderVertexShader = `
  uniform float u_width;
  attribute vec3 nextPosition;
  attribute vec3 prevPosition;
  attribute float side;

  void main() {
    vec3 dir = normalize(nextPosition - prevPosition);
    vec3 normal = normalize(vec3(-dir.y, dir.x, 0.0));
    vec3 offset = normal * u_width * side * 0.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position + offset, 1.0);
  }
`

// 简化的边框片段着色器
export const BorderFragmentShader = `
  uniform vec3 u_color;
  uniform float u_opacity;

  void main() {
    gl_FragColor = vec4(u_color, u_opacity);
  }
`

const TexturedBorderVertexShader = `
  uniform float u_width;
  attribute vec3 nextPosition;
  attribute vec3 prevPosition;
  attribute float side;
  varying vec2 v_borderUv;

  void main() {
    v_borderUv = uv;
    vec3 dir = normalize(nextPosition - prevPosition);
    vec3 normal = normalize(vec3(-dir.y, dir.x, 0.0));
    vec3 offset = normal * u_width * side * 0.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position + offset, 1.0);
  }
`

const TexturedBorderFragmentShader = `
  uniform vec3 u_color;
  uniform float u_opacity;
  uniform sampler2D u_map;
  varying vec2 v_borderUv;

  void main() {
    vec4 texel = texture2D(u_map, v_borderUv);
    gl_FragColor = vec4(u_color * texel.rgb, u_opacity * texel.a);
  }
`

/**
 * 简化点数组 - Douglas-Peucker 算法
 */
function simplifyPoints(points: THREE.Vector2[], tolerance: number): THREE.Vector2[] {
  if (points.length <= 2) return points

  let maxDist = 0
  let maxIndex = 0
  const start = points[0]
  const end = points[points.length - 1]

  for (let i = 1; i < points.length - 1; i++) {
    const dist = perpendicularDistance(points[i], start, end)
    if (dist > maxDist) {
      maxDist = dist
      maxIndex = i
    }
  }

  if (maxDist > tolerance) {
    const left = simplifyPoints(points.slice(0, maxIndex + 1), tolerance)
    const right = simplifyPoints(points.slice(maxIndex), tolerance)
    return left.slice(0, -1).concat(right)
  }

  return [start, end]
}

function perpendicularDistance(point: THREE.Vector2, lineStart: THREE.Vector2, lineEnd: THREE.Vector2): number {
  const dx = lineEnd.x - lineStart.x
  const dy = lineEnd.y - lineStart.y

  if (dx === 0 && dy === 0) {
    return Math.sqrt(Math.pow(point.x - lineStart.x, 2) + Math.pow(point.y - lineStart.y, 2))
  }

  const t = ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / (dx * dx + dy * dy)
  const nearestX = lineStart.x + t * dx
  const nearestY = lineStart.y + t * dy

  return Math.sqrt(Math.pow(point.x - nearestX, 2) + Math.pow(point.y - nearestY, 2))
}

/**
 * 创建单个区域的边框几何体 - 优化版
 */
export function createBorderGeometry(points: THREE.Vector2[], depth: number): THREE.BufferGeometry {
  if (points.length < 2) return new THREE.BufferGeometry()

  // 简化点数，容差根据点数动态调整
  const tolerance = points.length > 100 ? 0.5 : (points.length > 50 ? 0.3 : 0.1)
  const simplified = simplifyPoints(points, tolerance)

  if (simplified.length < 2) return new THREE.BufferGeometry()

  const positions: number[] = []
  const nextPositions: number[] = []
  const prevPositions: number[] = []
  const sides: number[] = []
  const indices: number[] = []

  // 闭合路径
  const closedPoints = [...simplified, simplified[0]]
  const z = depth + 0.1
  const len = closedPoints.length

  for (let i = 0; i < len - 1; i++) {
    const curr = closedPoints[i]
    const next = closedPoints[i + 1]
    const prev = closedPoints[(i - 1 + len - 1) % (len - 1)]
    const nextNext = closedPoints[(i + 2) % (len - 1)]

    const baseIndex = i * 4

    // 4 个顶点
    positions.push(curr.x, curr.y, z, curr.x, curr.y, z, next.x, next.y, z, next.x, next.y, z)
    prevPositions.push(prev.x, prev.y, z, prev.x, prev.y, z, curr.x, curr.y, z, curr.x, curr.y, z)
    nextPositions.push(next.x, next.y, z, next.x, next.y, z, nextNext.x, nextNext.y, z, nextNext.x, nextNext.y, z)
    sides.push(1, -1, 1, -1)

    indices.push(baseIndex, baseIndex + 1, baseIndex + 2, baseIndex + 1, baseIndex + 3, baseIndex + 2)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('prevPosition', new THREE.Float32BufferAttribute(prevPositions, 3))
  geometry.setAttribute('nextPosition', new THREE.Float32BufferAttribute(nextPositions, 3))
  geometry.setAttribute('side', new THREE.Float32BufferAttribute(sides, 1))
  geometry.setIndex(indices)

  return geometry
}

/**
 * 批量创建边框几何体 - 合并多个区域的边框
 */
export function createMergedBorderGeometry(
  allPoints: THREE.Vector2[][],
  depth: number,
  tolerance: number = 0.3,
  textureCoordinates: boolean = false,
  heightOffset = 0.5
): THREE.BufferGeometry {
  const positions: number[] = []
  const nextPositions: number[] = []
  const prevPositions: number[] = []
  const sides: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  let vertexOffset = 0
  // 增加 z 偏移，确保边框始终在区块上方
  const z = depth + heightOffset

  for (const points of allPoints) {
    if (points.length < 3) continue

    // 简化点数
    const simplified = simplifyPoints(points, tolerance)
    if (simplified.length < 3) continue

    // 闭合路径
    const closedPoints = [...simplified, simplified[0]]
    const len = closedPoints.length
    const length = textureCoordinates ? closedPoints.slice(1).reduce((sum, point, index) => sum + point.distanceTo(closedPoints[index]), 0) : 0
    let distance = 0

    for (let i = 0; i < len - 1; i++) {
      const curr = closedPoints[i]
      const next = closedPoints[i + 1]
      const prev = closedPoints[(i - 1 + len - 1) % (len - 1)]
      const nextNext = closedPoints[(i + 2) % (len - 1)]

      const baseIndex = vertexOffset

      positions.push(curr.x, curr.y, z, curr.x, curr.y, z, next.x, next.y, z, next.x, next.y, z)
      prevPositions.push(prev.x, prev.y, z, prev.x, prev.y, z, curr.x, curr.y, z, curr.x, curr.y, z)
      nextPositions.push(next.x, next.y, z, next.x, next.y, z, nextNext.x, nextNext.y, z, nextNext.x, nextNext.y, z)
      sides.push(1, -1, 1, -1)

      if (textureCoordinates) {
        const start = length ? distance / length : 0
        distance += curr.distanceTo(next)
        const end = length ? distance / length : 0
        uvs.push(start, 1, start, 0, end, 1, end, 0)
      }

      indices.push(baseIndex, baseIndex + 1, baseIndex + 2, baseIndex + 1, baseIndex + 3, baseIndex + 2)
      vertexOffset += 4
    }
  }

  if (positions.length === 0) return new THREE.BufferGeometry()

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('prevPosition', new THREE.Float32BufferAttribute(prevPositions, 3))
  geometry.setAttribute('nextPosition', new THREE.Float32BufferAttribute(nextPositions, 3))
  geometry.setAttribute('side', new THREE.Float32BufferAttribute(sides, 1))
  if (textureCoordinates) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)

  return geometry
}

/**
 * 创建边框材质
 */
export function createBorderMaterial(color: THREE.Color, opacity: number, width: number, texture?: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      u_color: { value: color },
      u_opacity: { value: opacity },
      u_width: { value: width },
      ...(texture ? { u_map: { value: texture } } : {})
    },
    vertexShader: texture ? TexturedBorderVertexShader : BorderVertexShader,
    fragmentShader: texture ? TexturedBorderFragmentShader : BorderFragmentShader,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,  // 禁用深度测试，确保边框始终可见
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  })
}
