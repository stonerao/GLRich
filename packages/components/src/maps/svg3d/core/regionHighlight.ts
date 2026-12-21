import * as THREE from 'three'
import { parseColorString } from './geometry/materialFactory.js'
import type { RegionObject, SceneStyleConfig } from './types.js'

export function createRegionHighlight(region: RegionObject, style: SceneStyleConfig, liftHeight: number) {
  const restZ = region.mesh.position.z
  const { color, opacity } = parseColorString(style.highLightColor || '#0033df', 1)
  const borderColor = parseColorString(style.borderHLColor, 1).color
  const materials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  const clones = new Map<THREE.Material, THREE.Material>()
  const updates: Array<(value: number) => void> = []

  region.mesh.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return
    const original = node.material
    const source: THREE.Material[] = Array.isArray(original) ? original : [original]
    const next = source.map((material, index) => {
      const existing = clones.get(material)
      if (existing) return existing
      if (material instanceof THREE.MeshPhongMaterial) {
        const working = material.clone()
        clones.set(material, working)
        const initial = material.emissive.clone().multiplyScalar(material.emissiveIntensity)
        const geographic = material.userData.geographicTexture === true
        const target = color.clone().multiplyScalar(geographic ? 0.14 : 0.3)
        working.emissiveIntensity = 1
        const highlightSurface = style.sdkAppearance && Array.isArray(original) && index === 0 && !geographic
        updates.push(value => {
          working.emissive.lerpColors(initial, target, value)
          if (highlightSurface) {
            working.color.lerpColors(material.color, color, value)
            working.opacity = THREE.MathUtils.lerp(material.opacity, opacity, value)
          }
        })
        return working
      }
      if (style.sdkAppearance && node.userData.mapBorder && material instanceof THREE.ShaderMaterial) {
        const working = material.clone()
        clones.set(material, working)
        updates.push(value => working.uniforms.u_color.value.lerpColors(material.uniforms.u_color.value, borderColor, value))
        return working
      }
      return material
    })
    if (next.some((material, index) => material !== source[index])) {
      materials.set(node, original)
      node.material = Array.isArray(original) ? next : next[0]
    }
  })

  const outline = region.createHoverOutline?.()
  if (outline) {
    const uniform = outline.material.uniforms.u_opacity
    const intensity = uniform.value
    updates.push(value => { uniform.value = intensity * value })
    region.mesh.add(outline)
  }

  const apply = (value: number) => {
    region.mesh.position.z = restZ + liftHeight * value
    const label = region.label
    if (label?.userData.originalPosition) label.position.z = label.userData.originalPosition.z + region.mesh.position.z
    for (const update of updates) update(value)
  }

  apply(0)
  return {
    mesh: region.mesh,
    restZ,
    apply,
    restore() {
      apply(0)
      for (const [mesh, material] of materials) mesh.material = material
      for (const material of clones.values()) material.dispose()
      if (outline) {
        outline.removeFromParent()
        outline.geometry.dispose()
        outline.material.dispose()
      }
    }
  }
}
