const clamp = (value: number, min: number, max: number) => {
  return Math.min(max, Math.max(min, value))
}

const normalizeHexColor = (value: string, showAlpha: boolean) => {
  let hex = value.trim()
  if (hex.startsWith('#')) hex = hex.slice(1)
  if (!/^[0-9a-fA-F]{3,4}$|^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(hex)) return null

  if (hex.length === 3 || hex.length === 4) {
    hex = hex.split('').map(char => char + char).join('')
  }

  if (!showAlpha && hex.length === 8) {
    hex = hex.slice(0, 6)
  }

  return `#${hex.toUpperCase()}`
}

const parseRgbChannel = (value: string) => {
  const trimmed = value.trim()
  if (!trimmed) return null

  if (trimmed.endsWith('%')) {
    const percent = Number.parseFloat(trimmed.slice(0, -1))
    if (!Number.isFinite(percent)) return null
    return Math.round(clamp(percent, 0, 100) * 2.55)
  }

  const channel = Number(trimmed)
  if (!Number.isFinite(channel)) return null
  return Math.round(clamp(channel, 0, 255))
}

const parseAlpha = (value?: string) => {
  if (value === undefined) return 1

  const trimmed = value.trim()
  if (!trimmed) return 1

  if (trimmed.endsWith('%')) {
    const percent = Number.parseFloat(trimmed.slice(0, -1))
    if (!Number.isFinite(percent)) return null
    return clamp(percent / 100, 0, 1)
  }

  const alpha = Number(trimmed)
  if (!Number.isFinite(alpha)) return null
  return clamp(alpha > 1 ? alpha / 100 : alpha, 0, 1)
}

const formatAlpha = (alpha: number) => {
  return String(Number(alpha.toFixed(2)))
}

const normalizeRgbParts = (parts: string[], showAlpha: boolean) => {
  if (parts.length < 3 || parts.length > 4) return null

  const r = parseRgbChannel(parts[0])
  const g = parseRgbChannel(parts[1])
  const b = parseRgbChannel(parts[2])
  const alpha = parseAlpha(parts[3])

  if (r === null || g === null || b === null || alpha === null) return null

  return showAlpha
    ? `rgba(${r}, ${g}, ${b}, ${formatAlpha(alpha)})`
    : `rgb(${r}, ${g}, ${b})`
}

const splitRgbFunctionBody = (body: string) => {
  if (body.includes(',')) {
    return body.split(',').map(item => item.trim()).filter(Boolean)
  }

  const [channels, alpha] = body.split('/').map(item => item.trim())
  const parts = channels.split(/\s+/).filter(Boolean)
  if (alpha) parts.push(alpha)
  return parts
}

export const normalizeColorClipboardValue = (value: unknown, showAlpha = true) => {
  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  if (!trimmed) return null

  const rgbMatch = trimmed.match(/^rgba?\((.*)\)$/i)
  if (rgbMatch) {
    return normalizeRgbParts(splitRgbFunctionBody(rgbMatch[1]), showAlpha)
  }

  const hexColor = normalizeHexColor(trimmed, showAlpha)
  if (hexColor) return hexColor

  const looseParts = trimmed
    .replace(/[\uFF0C/]/g, ',')
    .split(/[,\s]+/)
    .map(item => item.trim())
    .filter(Boolean)

  return normalizeRgbParts(looseParts, showAlpha)
}

export const hasSelectedColorText = () => {
  const activeElement = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null

  if (
    activeElement &&
    typeof activeElement.selectionStart === 'number' &&
    typeof activeElement.selectionEnd === 'number' &&
    activeElement.selectionStart !== activeElement.selectionEnd
  ) {
    return true
  }

  return !!window.getSelection()?.toString()
}

