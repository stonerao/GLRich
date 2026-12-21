import * as THREE from 'three'
import type { MultiPolygon } from 'polygon-clipping'
import { expandSvgInstances } from './svgInstances.js'
import { readSvgShapes, type SvgShape } from './svgShape.js'
import type { SvgStyles } from './svgStyles.js'
import { readSvgTransform, svgRegionMatrix, svgViewportBox, svgViewportSize } from './svgTransform.js'
import { parseSvgPath, parseValidSvgPath } from './geometry/shapeParser.js'
import { parseClippedSvgShapes } from './geometry/svgClip.js'
import { intersectSvgPolygons, shapePolygons, unionSvgPolygons } from './geometry/svgPolygons.js'
import { readCssClip, resolveCssClip, type CssClip } from './cssClip.js'
import { expandSvgStrokeBounds, svgStrokeStyle } from './svgStroke.js'
import { preserveMaskPaint, readSvgMask, resolveMaskPaint, svgMaskRegion, type SvgMaskMode, type SvgMaskReference } from './svgMask.js'

const svgNamespace = 'http://www.w3.org/2000/svg'
type Clip = { definition: Element } | CssClip
type Restriction = Clip | SvgMaskReference
type DefinitionMode = 'clip' | SvgMaskMode

function matrix(transform: SvgShape['transform']): THREE.Matrix3 {
  return svgRegionMatrix({ pathTrans: transform.translation, pathTransform: transform.linear })
}

function clipValue(node: Element, styles: SvgStyles): string {
  const value = (styles.css(node, 'clip-path') || node.getAttribute('clip-path') || '').trim()
  return value.toLowerCase() === 'inherit' ? (node.parentElement ? clipValue(node.parentElement, styles) : '') : value
}

function readClip(node: Element, elements: Map<string, Element>, styles: SvgStyles): Clip | undefined {
  const value = clipValue(node, styles)
  const match = /^url\(\s*(['"]?)#([^'"\s)]+)\1\s*\)$/i.exec(value)
  if (!match) return readCssClip(value)
  const definition = elements.get(match[2])
  if (definition?.localName.toLowerCase() === 'clippath') return { definition }
}

function copyStyles(source: Element, target: Element, styles: SvgStyles): void {
  styles.transfer(source, target)
  Array.from(source.children).forEach((child, index) => copyStyles(child, target.children[index], styles))
}

function definitionViewport(definition: Element, size: [number, number], styles: SvgStyles, mode: DefinitionMode): SVGSVGElement {
  const doc = definition.ownerDocument
  const root = doc.createElementNS(svgNamespace, 'svg')
  styles.synthetic(root)
  root.setAttribute('viewBox', `0 0 ${size[0]} ${size[1]}`)
  const group = doc.createElementNS(svgNamespace, 'g')
  for (const attribute of Array.from(definition.attributes)) group.setAttributeNS(attribute.namespaceURI, attribute.name, attribute.value)
  for (const child of Array.from(definition.children)) group.appendChild(child.cloneNode(true))
  copyStyles(definition, group, styles)
  styles.override(group, 'display', 'inline')
  if (mode !== 'clip') preserveMaskPaint(definition, group, styles)
  root.appendChild(group)
  return root
}

function boundsInLocalSpace(shapes: SvgShape[], transform: THREE.Matrix3, strokeStyles?: SvgStyles): THREE.Box2 {
  const bounds = new THREE.Box2(), inverse = transform.clone().invert()
  for (const shape of shapes) {
    const local = inverse.clone().multiply(matrix(shape.transform))
    const stroke = strokeStyles && svgStrokeStyle(shape.node, strokeStyles)
    for (const contour of parseSvgPath(shape.path, shape.fillRule)) {
      if (stroke) for (const ring of [contour, ...contour.holes]) expandSvgStrokeBounds(bounds, ring.getPoints(30), stroke, local)
      for (const point of contour.getPoints(30)) bounds.expandByPoint(point.applyMatrix3(local))
    }
  }
  return bounds
}

function projectClip(polygons: MultiPolygon, transform: THREE.Matrix3): MultiPolygon {
  return polygons.map(polygon => polygon.map(ring => ring.map(([x, y]) => {
    const point = new THREE.Vector2(x, y).applyMatrix3(transform)
    return [point.x, point.y]
  })))
}

export function readSvgClips(shapes: SvgShape[], elements: Map<string, Element>, styles: SvgStyles): Map<Element, MultiPolygon[]> {
  const cache = new Map<Element, Map<string, MultiPolygon | undefined>>()

  function readDefinition(definition: Element, size: [number, number], active: Set<Element>, mode: DefinitionMode): MultiPolygon | undefined {
    if (active.has(definition)) throw Error(`SVG ${mode === 'clip' ? 'clipPath' : 'mask'} 引用存在循环：${definition.getAttribute('id')}`)
    const variants = cache.get(definition) ?? new Map<string, MultiPolygon | undefined>(), key = [mode, ...size].join(',')
    if (variants.has(key)) return variants.get(key)
    const root = definitionViewport(definition, size, styles, mode)
    try { expandSvgInstances(root, styles, elements) }
    catch (error) {
      if (mode === 'clip') throw error
      variants.set(key, undefined)
      cache.set(definition, variants)
      return undefined
    }
    const painting = mode !== 'clip', members = readSvgShapes(root, styles, painting ? 'fill-rule' : 'clip-rule')
    const clips = resolve(members, new Set([...active, definition]), painting)
    const contours = (item: SvgShape) => shapePolygons(parseClippedSvgShapes({
      _id: '', name: '', isBorder: false, path: item.path, fillRule: item.fillRule,
      pathTrans: item.transform.translation, pathTransform: item.transform.linear,
      viewportClips: item.transform.viewportClips, pathClips: clips.get(item.node)
    }), matrix(item.transform))
    const polygons = painting ? resolveMaskPaint(root, members, mode, styles, contours) : unionSvgPolygons(members.flatMap(contours))
    variants.set(key, polygons)
    cache.set(definition, variants)
    return polygons
  }

  function compileRestriction(node: Element, clip: Restriction, shapes: SvgShape[], active: Set<Element>): MultiPolygon | undefined {
    const transform = matrix(readSvgTransform(node, styles))
    if (transform.determinant() === 0) return []
    if ('mask' in clip) {
      const { mask, mode } = clip
      if (!mask) return []
      const regionInBounds = mask.getAttribute('maskUnits') !== 'userSpaceOnUse'
      const contentInBounds = mask.getAttribute('maskContentUnits') === 'objectBoundingBox'
      let boundsTransform = transform
      if (regionInBounds || contentInBounds) {
        const bounds = boundsInLocalSpace(shapes, transform), size = bounds.getSize(new THREE.Vector2())
        if (size.x <= 0 || size.y <= 0) return []
        boundsTransform = transform.clone().multiply(new THREE.Matrix3().makeTranslation(bounds.min.x, bounds.max.y))
          .multiply(new THREE.Matrix3().makeScale(size.x, size.y))
      }
      const viewport = svgViewportSize(node, styles), maskRegion = svgMaskRegion(mask, regionInBounds ? [1, 1] : viewport, styles)
      if (!maskRegion?.length) return maskRegion
      const maskPaint = readDefinition(mask, contentInBounds ? [1, 1] : viewport, active, mode)
      return maskPaint && intersectSvgPolygons(projectClip(maskPaint, contentInBounds ? boundsTransform : transform),
        projectClip(maskRegion, regionInBounds ? boundsTransform : transform))
    }
    if ('definition' in clip) {
      const bounded = clip.definition.getAttribute('clipPathUnits') === 'objectBoundingBox'
      if (bounded) {
        const bounds = boundsInLocalSpace(shapes, transform), size = bounds.getSize(new THREE.Vector2())
        if (size.x <= 0 || size.y <= 0) return []
        // 归一化裁剪坐标的原点是目标包围盒的左上角。
        transform.multiply(new THREE.Matrix3().makeTranslation(bounds.min.x, bounds.max.y))
          .multiply(new THREE.Matrix3().makeScale(size.x, size.y))
      }
      const contours = readDefinition(clip.definition, bounded ? [1, 1] : svgViewportSize(node, styles), active, 'clip')
      return contours && projectClip(contours, transform)
    }
    let [x, y, width, height] = svgViewportBox(node, styles)
    if (clip.box !== 'view-box') {
      const bounds = boundsInLocalSpace(shapes, transform, clip.box === 'stroke-box' ? styles : undefined)
      const size = bounds.getSize(new THREE.Vector2())
      x = bounds.min.x; y = -bounds.max.y; width = size.x; height = size.y
    }
    const resolved = resolveCssClip(clip, [width, height])
    if (!resolved) return
    if (width <= 0 || height <= 0) return []
    const contours = parseValidSvgPath(resolved.path, resolved.fillRule)
    if (!contours) return
    transform.multiply(new THREE.Matrix3().makeTranslation(x, -y))
    return unionSvgPolygons(shapePolygons(contours.filter(contour => contour.curves.length > 1), transform))
  }

  function resolve(entries: SvgShape[], active: Set<Element>, allowMasks: boolean): Map<Element, MultiPolygon[]> {
    const owners = new Map<Element, { restrictions: Restriction[]; shapes: SvgShape[] }>(), checked = new Map<Element, Restriction[]>()
    const memberships = new Map<Element, Element[]>()
    for (const item of entries) {
      if (!item.path) continue
      const scopes: Element[] = []
      for (let node: Element | null = item.node; node; node = node.parentElement) {
        let restrictions = checked.get(node)
        if (!restrictions) {
          restrictions = [readClip(node, elements, styles), allowMasks ? readSvgMask(node, elements, styles) : undefined].filter(item => item !== undefined)
          checked.set(node, restrictions)
        }
        if (!restrictions.length) continue
        scopes.push(node)
        const prior = owners.get(node)
        if (prior) prior.shapes.push(item)
        else owners.set(node, { restrictions, shapes: [item] })
      }
      if (scopes.length) memberships.set(item.node, scopes)
    }

    const compiled = new Map<Element, MultiPolygon[]>()
    for (const [node, { restrictions, shapes }] of owners) {
      const polygons = restrictions.map(item => compileRestriction(node, item, shapes, active)).filter(item => item !== undefined)
      compiled.set(node, polygons)
    }
    const result = new Map<Element, MultiPolygon[]>()
    for (const [node, scopes] of memberships) {
      const clips = scopes.flatMap(scope => compiled.get(scope) ?? [])
      if (clips.length) result.set(node, clips)
    }
    return result
  }

  return resolve(shapes, new Set(), true)
}
