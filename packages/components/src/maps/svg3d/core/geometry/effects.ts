import * as THREE from 'three'
import { createMergedBorderGeometry } from '../../shaders.js'
import type { BuildParams, MapBaseLayer, MapOuterGlow, RegionObject } from '../types.js'
import { svgRegionMatrix, transformSvgGeometry } from '../svgTransform.js'
import { parseColorString } from './materialFactory.js'
import { shapePolygons, unionSvgPolygons } from './svgPolygons.js'

const glowVertexShader = `
  uniform float u_width;
  attribute vec3 nextPosition;
  attribute vec3 prevPosition;
  attribute float side;
  varying float v_edge;

  void main() {
    vec2 direction = nextPosition.xy - prevPosition.xy;
    vec2 normal = vec2(-direction.y, direction.x) / max(length(direction), 0.00001);
    v_edge = side;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(normal * u_width * side * 0.5, 0.0), 1.0);
  }
`

const glowFragmentShader = `
  uniform vec3 u_color;
  uniform float u_opacity;
  varying float v_edge;

  void main() {
    float halo = 1.0 - smoothstep(0.0, 1.0, abs(v_edge));
    gl_FragColor = vec4(u_color, u_opacity * halo * halo);
    #include <colorspace_fragment>
  }
`

function ignoreRaycast() {}

export function createMapBase(regions: Record<string, RegionObject>, params: BuildParams, depth: number, layer: MapBaseLayer): THREE.Group {
  const base = new THREE.Group()
  base.name = 'Map base'
  const { color, opacity } = parseColorString(layer.color, 1)
  const material = new THREE.MeshPhongMaterial({ color, opacity, transparent: opacity < 1, side: THREE.DoubleSide })

  for (const region of Object.values(regions)) {
    for (const surface of region.mesh.children) {
      if (!(surface instanceof THREE.Mesh) || !(surface.geometry instanceof THREE.ExtrudeGeometry)) continue
      let geometry = surface.geometry
      if (depth === 0) {
        const { shapes, options } = geometry.parameters
        geometry = new THREE.ExtrudeGeometry(shapes, { ...options, depth: layer.thickness })
        if (!params.isGeoJson) transformSvgGeometry(geometry, region.data)
      }
      const plate = new THREE.Mesh(geometry, material)
      plate.position.copy(surface.position)
      plate.position.z -= layer.gap + layer.thickness
      if (depth > 0) plate.scale.z = layer.thickness / depth
      plate.raycast = ignoreRaycast
      base.add(plate)
    }
  }
  return base
}

export function exteriorRings(regions: Record<string, RegionObject>, params: BuildParams): THREE.Vector2[][] {
  const identity = new THREE.Matrix3()
  const polygons = Object.values(regions).flatMap(({ data }) => {
    const shapes = params.shapeCache?.get(data._id)?.shapes ?? []
    return shapePolygons(shapes, params.isGeoJson ? identity : svgRegionMatrix(data))
  })
  let outlines = polygons
  try { outlines = unionSvgPolygons(polygons) }
  catch { /* 自定义地图的相交或退化轮廓无法合并时，仍可绘制实际区域边界。 */ }
  return outlines.map(([ring]) => {
    const points = ring.map(([x, y]) => new THREE.Vector2(x, y))
    if (points.length > 1 && points[0].equals(points[points.length - 1])) points.pop()
    return points
  })
}

export function outlineWidth(params: BuildParams, size: number): number {
  return Math.max(Math.abs(params.mapWidth), Math.abs(params.mapHeight)) * size / 100
}

export function createOutlineGlow(
  rings: THREE.Vector2[][], color: string, width: number, intensity: number, additive: boolean
): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined {
  const geometry = createMergedBorderGeometry(rings, 0, width * 0.06, false, 0.04)
  if (!geometry.attributes.position) { geometry.dispose(); return }
  const parsed = parseColorString(color, 1)
  const material = new THREE.ShaderMaterial({
    uniforms: { u_width: { value: width }, u_color: { value: parsed.color }, u_opacity: { value: intensity * parsed.opacity } },
    vertexShader: glowVertexShader,
    fragmentShader: glowFragmentShader,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
  })
  const outline = new THREE.Mesh(geometry, material)
  outline.name = 'Map outline glow'
  outline.raycast = ignoreRaycast
  outline.renderOrder = 998
  return outline
}

export function attachMapGlow(
  group: THREE.Group, readRings: () => THREE.Vector2[][], params: BuildParams, topZ: number, bottomZ: number
): (glow: MapOuterGlow) => void {
  let width: number | undefined
  let top: ReturnType<typeof createOutlineGlow>
  let bottom: ReturnType<typeof createOutlineGlow>

  return glow => {
    const enabled = glow.glowShow && glow.glowSize > 0 && glow.glowIntensity > 0
    if (!enabled) {
      if (top) top.visible = false
      if (bottom) bottom.visible = false
      return
    }

    const nextWidth = outlineWidth(params, glow.glowSize)
    if (nextWidth !== width) {
      width = nextWidth
      if (top && bottom) {
        group.remove(top, bottom)
        top.geometry.dispose()
        top.material.dispose()
      }
      top = createOutlineGlow(readRings(), glow.glowColor, width, glow.glowIntensity, glow.isGlowBlending)
      bottom = top?.clone()
      if (top && bottom) {
        top.position.z = topZ
        bottom.position.z = bottomZ
        bottom.raycast = ignoreRaycast
        group.add(top, bottom)
      }
    }
    if (!top || !bottom) return

    const { color, opacity } = parseColorString(glow.glowColor, 1)
    top.material.uniforms.u_color.value.copy(color)
    top.material.uniforms.u_opacity.value = opacity * glow.glowIntensity
    top.material.blending = glow.isGlowBlending ? THREE.AdditiveBlending : THREE.NormalBlending
    top.visible = glow.glowPlace !== 2
    bottom.visible = glow.glowPlace === 2 || (glow.glowPlace === 3 && topZ !== bottomZ)
  }
}
