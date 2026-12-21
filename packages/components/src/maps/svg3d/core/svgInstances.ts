import type { SvgStyles } from './svgStyles.js'

const svgNamespace = 'http://www.w3.org/2000/svg'
const xlinkNamespace = 'http://www.w3.org/1999/xlink'
const definitions = new Set(['defs', 'symbol', 'clippath', 'mask', 'pattern', 'marker', 'filter', 'lineargradient', 'radialgradient', 'metadata'])

function property(node: Element, name: string, styles?: SvgStyles): string {
  return ((styles ? styles.css(node, name) : (node as SVGElement).style?.getPropertyValue(name)) || node.getAttribute(name) || '').trim().toLowerCase()
}

function displayed(node: Element, styles?: SvgStyles): boolean {
  for (let current: Element | null = node; current; current = current.parentElement) {
    if (property(current, 'display', styles) === 'none') return false
  }
  return true
}

export function isVisibleSvgShape(node: Element, styles?: SvgStyles): boolean {
  let visibility = ''
  for (let current: Element | null = node; current; current = current.parentElement) {
    if (definitions.has(current.localName.toLowerCase()) || property(current, 'display', styles) === 'none') return false
    const value = property(current, 'visibility', styles)
    if (!visibility && value && value !== 'inherit' && value !== 'unset') visibility = value
  }
  return visibility !== 'hidden' && visibility !== 'collapse'
}

function copyAttributes(source: Element, target: Element, omitted: Set<string> = new Set()): void {
  for (const attribute of Array.from(source.attributes)) {
    if (!omitted.has(attribute.localName)) target.setAttributeNS(attribute.namespaceURI, attribute.name, attribute.value)
  }
}

export function svgElementsById(root: SVGSVGElement): Map<string, Element> {
  const byId = new Map<string, Element>()
  for (const element of [root, ...Array.from(root.querySelectorAll('[id]'))]) {
    const id = element.getAttribute('id')
    if (id && !byId.has(id)) byId.set(id, element)
  }
  return byId
}

export function expandSvgInstances(root: SVGSVGElement, styles?: SvgStyles, byId = svgElementsById(root)): void {
  const doc = root.ownerDocument
  const expand = (parent: Element, active: Set<string>) => {
    for (const child of Array.from(parent.children)) {
      const kind = child.localName.toLowerCase()
      if (kind !== 'use') {
        if (!definitions.has(kind)) expand(child, active)
        continue
      }
      if (!displayed(child)) continue
      const href = child.getAttribute('href') || child.getAttributeNS(xlinkNamespace, 'href') || ''
      const hidden = styles && !displayed(child, styles)
      if (!href.startsWith('#')) { if (hidden) continue; throw new Error('SVG use 暂不支持外部引用：' + href) }
      const id = href.slice(1), target = byId.get(id)
      if (!target) { if (hidden) continue; throw new Error('SVG use 引用不存在：' + href) }
      if (active.has(id)) { if (hidden) continue; throw new Error('SVG use 引用存在循环：' + href) }
      const targetKind = target.localName.toLowerCase()
      if (definitions.has(targetKind) && targetKind !== 'symbol') { if (hidden) continue; throw new Error('SVG use 不支持引用该定义：' + href) }

      const wrapper = doc.createElementNS(svgNamespace, 'g')
      copyAttributes(child, wrapper, new Set(['href', 'x', 'y', 'width', 'height']))
      styles?.transfer(child, wrapper)
      const placement = doc.createElementNS(svgNamespace, 'svg')
      styles?.synthetic(placement)
      placement.setAttribute('x', child.getAttribute('x') || '0')
      placement.setAttribute('y', child.getAttribute('y') || '0')
      placement.setAttribute('width', '100%')
      placement.setAttribute('height', '100%')
      placement.setAttribute('overflow', 'visible')
      for (const name of ['x', 'y']) {
        const value = styles?.css(child, name)
        if (value) styles?.override(placement, name, value)
      }
      let instance: Element
      if (targetKind === 'symbol') {
        instance = doc.createElementNS(svgNamespace, 'svg')
        copyAttributes(target, instance)
        styles?.transfer(target, instance)
        for (const node of Array.from(target.childNodes)) instance.appendChild(node.cloneNode(true))
      } else instance = target.cloneNode(true) as Element
      if (targetKind === 'symbol' || targetKind === 'svg') {
        for (const name of ['width', 'height']) {
          const value = child.getAttribute(name)
          if (value !== null) instance.setAttribute(name, value)
          const styled = styles?.css(child, name) || value
          if (styled) styles?.override(instance, name, styled)
        }
      } else if (['path', 'rect', 'polygon', 'polyline', 'circle', 'ellipse'].includes(targetKind)) {
        const name = child.getAttribute('data-name') || child.getAttribute('name') || (!target.getAttribute('data-name') && !target.getAttribute('name') ? child.getAttribute('id') : '')
        if (name) instance.setAttribute('data-name', name)
      }
      placement.appendChild(instance); wrapper.appendChild(placement); child.replaceWith(wrapper)
      expand(wrapper, new Set([...active, id]))
    }
  }
  expand(root, new Set())
}
