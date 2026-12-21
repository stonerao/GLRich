type Specificity = [number, number, number]
type Declaration = { value: string; important: boolean }
type StyleRule = { selector: string; specificity: Specificity; declarations: Map<string, Declaration> }

const supported = new Set(['display', 'visibility', 'fill', 'fill-rule', 'fill-opacity', 'color', 'opacity', 'clip-path', 'clip-rule', 'mask-image', 'mask-mode', 'mask-type',
  'filter', 'mix-blend-mode', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'overflow', 'transform', 'transform-origin',
  'transform-box', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry'])

export function splitSvgMask(value: string): { image: string; mode: string } {
  const text = value.trim(), keyword = text.toLowerCase()
  if (['inherit', 'initial', 'unset'].includes(keyword)) return { image: keyword, mode: keyword }
  const match = /^(?:(alpha|luminance|match-source)\s+)?(none|url\([^)]*\))(?:\s+(alpha|luminance|match-source))?$/i.exec(text)
  if (!match || match[1] && match[3]) return { image: text, mode: 'match-source' }
  return { image: match[2], mode: (match[1] || match[3])?.toLowerCase() || 'match-source' }
}

function readDeclarations(style: CSSStyleDeclaration): Map<string, Declaration> {
  const result = new Map<string, Declaration>()
  const add = (name: string, value: string, important: boolean) => {
    if (value && (important || !result.get(name)?.important)) result.set(name, { value, important })
  }
  for (let index = 0; index < style.length; index++) {
    const name = style[index].toLowerCase(), value = style.getPropertyValue(name).trim(), important = style.getPropertyPriority(name).toLowerCase() === 'important'
    if (name === 'mask') {
      const { image, mode } = splitSvgMask(value)
      add('mask-image', image, important)
      add('mask-mode', mode, important)
    } else if (supported.has(name)) add(name, value, important)
  }
  return result
}

function blocks(text: string): string[] {
  const result: string[] = []
  let start = 0, depth = 0, quote = '', comment = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index], next = text[index + 1]
    if (comment) { if (char === '*' && next === '/') { comment = false; index++ } continue }
    if (quote) { if (char === '\\') index++; else if (char === quote) quote = ''; continue }
    if (char === '/' && next === '*') { comment = true; index++; continue }
    if (char === '\\') { index++; continue }
    if (char === '"' || char === "'") { quote = char; continue }
    if (char === '{') depth++
    else if (char === '}' && depth > 0 && --depth === 0) { result.push(text.slice(start, index + 1)); start = index + 1 }
    else if (char === ';' && depth === 0) start = index + 1
  }
  return result
}

function selectors(text: string): string[] {
  const result: string[] = []
  let start = 0, bracket = 0, parentheses = 0, quote = ''
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === '\\') { index++; continue }
    if (quote) { if (char === quote) quote = ''; continue }
    if (char === '"' || char === "'") { quote = char; continue }
    if (char === '[') bracket++
    else if (char === ']') bracket--
    else if (char === '(') parentheses++
    else if (char === ')') parentheses--
    else if (char === ',' && bracket === 0 && parentheses === 0) { result.push(text.slice(start, index).trim()); start = index + 1 }
  }
  result.push(text.slice(start).trim())
  return result.filter(Boolean)
}

function identifierEnd(text: string, start: number): number {
  let index = start
  while (index < text.length) {
    const char = text[index]
    if (char === '\\' && index + 1 < text.length) {
      index++
      const hex = /^[0-9a-fA-F]{1,6}/.exec(text.slice(index))
      if (hex) { index += hex[0].length; if (/\s/.test(text[index] || '')) index++ } else index++
    } else if (/[-_a-zA-Z0-9\u0080-\uffff]/.test(char)) index++
    else break
  }
  return index
}

// 只计算可明确判定的基础选择器；伪类、命名空间和条件规则不猜测优先级。
function specificity(selector: string): Specificity | null {
  const result: Specificity = [0, 0, 0]
  let index = 0, typeAllowed = true, found = false
  while (index < selector.length) {
    const char = selector[index]
    if (/\s/.test(char) || ['>', '+', '~'].includes(char)) { typeAllowed = true; index++; continue }
    if (char === '#' || char === '.') {
      const end = identifierEnd(selector, index + 1)
      if (end === index + 1) return null
      result[char === '#' ? 0 : 1]++; index = end; typeAllowed = false; found = true; continue
    }
    if (char === '[') {
      let end = index + 1, quote = ''
      for (; end < selector.length; end++) {
        const next = selector[end]
        if (next === '\\') { end++; continue }
        if (quote) { if (next === quote) quote = ''; continue }
        if (next === '"' || next === "'") quote = next
        else if (next === ']') break
      }
      if (end === selector.length) return null
      result[1]++; index = end + 1; typeAllowed = false; found = true; continue
    }
    if (char === '*') { if (!typeAllowed) return null; index++; typeAllowed = false; found = true; continue }
    const end = identifierEnd(selector, index)
    if (!typeAllowed || end === index) return null
    result[2]++; index = end; typeAllowed = false; found = true
  }
  return found ? result : null
}

function compare(left: Specificity, right: Specificity): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2]
}

function readRules(root: SVGSVGElement): StyleRule[] {
  const rules: StyleRule[] = []
  const Sheet = globalThis.CSSStyleSheet || globalThis.window?.CSSStyleSheet
  if (!Sheet) return rules
  for (const element of Array.from(root.querySelectorAll('style'))) {
    const type = (element.getAttribute('type') || 'text/css').trim().toLowerCase(), media = (element.getAttribute('media') || 'all').trim().toLowerCase()
    if (type !== 'text/css' || media !== 'all') continue
    const sheet = new Sheet()
    for (const block of blocks(element.textContent || '')) {
      const content = block.replace(/^(?:\s|\/\*[\s\S]*?\*\/)+/, '')
      if (!content || content.startsWith('@')) continue
      try { sheet.insertRule(content, sheet.cssRules.length) } catch { continue }
    }
    for (const item of Array.from(sheet.cssRules)) {
      if (item.type !== 1) continue
      const rule = item as CSSStyleRule, declarations = readDeclarations(rule.style)
      if (!declarations.size) continue
      for (const selector of selectors(rule.selectorText)) {
        const weight = specificity(selector)
        if (weight) rules.push({ selector, specificity: weight, declarations })
      }
    }
  }
  return rules
}

export interface SvgStyles {
  css(node: Element, property: string): string
  transfer(source: Element, target: Element): void
  synthetic(node: Element): void
  override(node: Element, property: string, value: string): void
}

export function svgStyleValue(node: Element, styles: SvgStyles, name: string): string {
  return (styles.css(node, name) || node.getAttribute(name) || '').trim()
}

export function inheritedSvgStyle(node: Element, styles: SvgStyles, name: string, fallback: string): string {
  for (let current: Element | null = node; current; current = current.parentElement) {
    const value = svgStyleValue(current, styles, name), keyword = value.toLowerCase()
    if (keyword === 'initial') return fallback
    if (value && keyword !== 'inherit' && keyword !== 'unset') return value
  }
  return fallback
}

export function createSvgStyles(root: SVGSVGElement): SvgStyles {
  const rules = readRules(root), cache = new WeakMap<Element, Map<string, string>>(), overrides = new WeakMap<Element, Map<string, string>>()
  const resolve = (node: Element) => {
    const existing = cache.get(node)
    if (existing) return existing
    const selected = new Map<string, Declaration & { specificity: Specificity }>()
    for (const rule of rules) {
      let matches = false
      try { matches = node.matches(rule.selector) } catch { continue }
      if (!matches) continue
      for (const [name, declaration] of rule.declarations) {
        const previous = selected.get(name)
        if (!previous || Number(declaration.important) > Number(previous.important) || declaration.important === previous.important && compare(rule.specificity, previous.specificity) >= 0) selected.set(name, { ...declaration, specificity: rule.specificity })
      }
    }
    const result = new Map<string, string>(), inline = (node as SVGElement).style
    for (const [name, declaration] of selected) result.set(name, declaration.value)
    if (inline) for (const [name, declaration] of readDeclarations(inline)) {
      if (declaration.important || !selected.get(name)?.important) result.set(name, declaration.value)
    }
    cache.set(node, result)
    return result
  }
  return {
    css: (node, property) => overrides.get(node)?.get(property) ?? resolve(node).get(property) ?? '',
    transfer: (source, target) => { cache.set(target, new Map(resolve(source))) },
    synthetic: node => { cache.set(node, new Map()) },
    override: (node, property, value) => {
      const values = overrides.get(node) || new Map<string, string>()
      values.set(property, value); overrides.set(node, values)
    }
  }
}
