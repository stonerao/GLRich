export type EnglishTokenMode = 'char' | 'word'

export interface TextWrapConfig {
  enabled?: boolean
  /**
   * 普通折行：每行 token 数（中文按字符；英文按字符或按单词由 englishMode 决定）
   */
  perLine?: number
  /**
   * 英文计数方式：按字符 / 按单词
   */
  englishMode?: EnglishTokenMode
  /**
   * 竖排模式：按列排列，再转置输出为多行文本
   */
  vertical?: boolean
  /**
   * 竖排：每列 N 个 token 后换列
   */
  verticalColumnSize?: number
  /**
   * 竖排：列与列之间的间隔空格数量
   */
  columnGap?: number
}

type TokenKind = 'cjk' | 'word' | 'punct' | 'other'

interface Token {
  text: string
  kind: TokenKind
}

const isCjkChar = (ch: string) => /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/.test(ch)
const isWhitespace = (ch: string) => /\s/.test(ch)
const isAsciiWordChar = (ch: string) => /[A-Za-z0-9]/.test(ch)

const clampInt = (v: unknown, min: number, max: number) => {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return min
  return Math.max(min, Math.min(max, Math.floor(n)))
}

const tokenize = (input: string, englishMode: EnglishTokenMode): Token[] => {
  const s = input ?? ''
  const tokens: Token[] = []
  for (let i = 0; i < s.length; ) {
    const ch = s[i]
    if (!ch) break
    if (isWhitespace(ch)) {
      i++
      continue
    }
    if (isCjkChar(ch)) {
      tokens.push({ text: ch, kind: 'cjk' })
      i++
      continue
    }
    if (englishMode === 'char') {
      tokens.push({ text: ch, kind: isAsciiWordChar(ch) ? 'word' : 'other' })
      i++
      continue
    }

    // englishMode === 'word'
    if (isAsciiWordChar(ch)) {
      let j = i + 1
      while (j < s.length) {
        const cj = s[j]
        if (!cj || isWhitespace(cj) || isCjkChar(cj)) break
        // 允许把常见的连接符纳入单词（foo-bar / foo_bar / foo'bar）
        if (isAsciiWordChar(cj) || cj === '-' || cj === '_' || cj === "'") {
          j++
          continue
        }
        break
      }
      tokens.push({ text: s.slice(i, j), kind: 'word' })
      i = j
      continue
    }

    // 符号/标点：单独作为 token，不参与“每行单词数”的计数
    tokens.push({ text: ch, kind: 'punct' })
    i++
  }
  return tokens
}

interface Unit {
  text: string
  kind: 'latinWord' | 'cjk' | 'other'
  countable: boolean
}

const tokensToUnits = (tokens: Token[], englishMode: EnglishTokenMode): Unit[] => {
  if (englishMode === 'char') {
    return tokens.map(t => ({
      text: t.text,
      kind: t.kind === 'cjk' ? 'cjk' : t.kind === 'word' ? 'latinWord' : 'other',
      countable: true
    }))
  }

  // englishMode === 'word'：把“单词 + 紧随其后的标点”合并为一个 unit
  const units: Unit[] = []
  let pendingPunct = ''
  const flushPunct = () => {
    if (pendingPunct) {
      units.push({ text: pendingPunct, kind: 'other', countable: false })
      pendingPunct = ''
    }
  }
  for (const t of tokens) {
    if (t.kind === 'punct') {
      pendingPunct += t.text
      continue
    }
    if (t.kind === 'word') {
      units.push({ text: t.text + pendingPunct, kind: 'latinWord', countable: true })
      pendingPunct = ''
      continue
    }
    if (t.kind === 'cjk') {
      // 中文仍按字符计数，但在 word 模式下也作为可计数 unit
      units.push({ text: t.text + pendingPunct, kind: 'cjk', countable: true })
      pendingPunct = ''
      continue
    }
    // 其他字符
    flushPunct()
    units.push({ text: t.text, kind: 'other', countable: true })
  }
  flushPunct()
  return units
}

const joinUnitsInline = (units: Unit[], englishMode: EnglishTokenMode) => {
  let out = ''
  for (let i = 0; i < units.length; i++) {
    const cur = units[i]
    const prev = units[i - 1]
    if (englishMode === 'word' && prev && prev.kind === 'latinWord' && cur.kind === 'latinWord') {
      out += ' '
    }
    out += cur.text
  }
  return out
}

export const wrapText = (value: unknown, cfg?: TextWrapConfig): string => {
  const raw = value === null || value === undefined ? '' : String(value)
  const enabled = cfg?.enabled === true
  if (!enabled) return raw

  const englishMode: EnglishTokenMode = cfg?.englishMode === 'word' ? 'word' : 'char'
  const perLine = clampInt(cfg?.perLine ?? 6, 1, 999)
  const vertical = cfg?.vertical === true
  const verticalColumnSize = clampInt(cfg?.verticalColumnSize ?? perLine, 1, 999)
  const columnGap = clampInt(cfg?.columnGap ?? 1, 0, 20)

  const tokens = tokenize(raw, englishMode)
  const units = tokensToUnits(tokens, englishMode)
  if (units.length === 0) return ''

  if (!vertical) {
    const lines: string[] = []
    let buf: Unit[] = []
    let count = 0
    for (const u of units) {
      const inc = u.countable ? 1 : 0
      if (count + inc > perLine && buf.length > 0) {
        lines.push(joinUnitsInline(buf, englishMode))
        buf = []
        count = 0
      }
      buf.push(u)
      count += inc
    }
    if (buf.length > 0) lines.push(joinUnitsInline(buf, englishMode))
    return lines.join('\n')
  }

  // 竖排：按列切分为多个列，再转置输出为 verticalColumnSize 行
  const cols: Unit[][] = []
  let col: Unit[] = []
  let colCount = 0
  for (const u of units) {
    const inc = u.countable ? 1 : 0
    if (colCount + inc > verticalColumnSize && col.length > 0) {
      cols.push(col)
      col = []
      colCount = 0
    }
    col.push(u)
    colCount += inc
  }
  if (col.length > 0) cols.push(col)

  const gap = columnGap > 0 ? ' '.repeat(columnGap) : ''
  const lines: string[] = []
  for (let row = 0; row < verticalColumnSize; row++) {
    const rowPieces: string[] = []
    for (let c = 0; c < cols.length; c++) {
      const cell = cols[c][row]
      if (!cell) continue
      rowPieces.push(cell.text)
    }
    lines.push(rowPieces.join(gap))
  }
  // 去掉尾部空行
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop()
  return lines.join('\n')
}


