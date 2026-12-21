import * as THREE from 'three'
import { parseColorString } from '../core/geometry/materialFactory'

export interface LayerHoverTarget {
  object: THREE.Object3D
  setHover(active: boolean): void
}

const targets = new WeakMap<object, LayerHoverTarget[]>()

export function addLayerHover(owner: object, object: THREE.Object3D, update: (active: boolean) => void): void {
  let active = false
  const target = { object, setHover(value: boolean) { if (value !== active) { active = value; update(value) } } }
  const list = targets.get(owner)
  if (list) list.push(target)
  else targets.set(owner, [target])
}

export function addColorHover(owner: object, object: THREE.Object3D, material: THREE.Material & { color: THREE.Color }, color: string, opacity: (value: number | null) => void, changed?: (active: boolean) => void): void {
  const originalColor = material.color.clone()
  const hover = parseColorString(color, NaN)
  addLayerHover(owner, object, active => {
    if (active) {
      originalColor.copy(material.color)
      material.color.copy(hover.color)
      if (Number.isFinite(hover.opacity)) opacity(hover.opacity)
    } else {
      material.color.copy(originalColor)
      if (Number.isFinite(hover.opacity)) opacity(null)
    }
    changed?.(active)
  })
}

export function layerHovers(owner: object): readonly LayerHoverTarget[] {
  return targets.get(owner) || []
}

export function clearLayerHovers(owner: object, remove = false): void {
  targets.get(owner)?.forEach(target => target.setHover(false))
  if (remove) targets.delete(owner)
}
