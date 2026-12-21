import { standaloneApiBaseUrl, standaloneExportPayload } from '../../../../runtime/export-payload'
import { canonical, type IndustrialHostTarget } from './model'

type RecordValue = Record<string, unknown>

const record = (value: unknown): RecordValue | null => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : null

const resourceSource = (value: unknown): value is string => typeof value === 'string' && !/[\u0000-\u0020]/.test(value) && (/^(?:https?:\/\/|\/|\.\.?\/)/.test(value) || /^[^:?#]+\.[a-z0-9]+(?:[?#].*)?$/i.test(value))

function components(value: unknown): RecordValue[] {
  if (Array.isArray(value)) return value.flatMap(components)
  const item = record(value)
  if (!item) return []
  return [item, ...components(item.groupList), ...components(item.childrenList)]
}

function relocate(value: unknown, entries: Array<[string, string]>): unknown {
  if (typeof value === 'string') {
    const externalRanges = Array.from(value.matchAll(/(?:https?:)?\/\/[^\s"'<>\`\\)]+/gi), match => ({
      start: match.index, end: match.index + match[0].length
    }))
    const replacements: Array<{ start: number; end: number; destination: string }> = []
    for (const [from, destination] of entries) {
      let start = value.indexOf(from)
      while (start >= 0) {
        const end = start + from.length
        const external = externalRanges.find(range => range.start <= start && start < range.end)
        if (
          (!external || (external.start === start && external.end === end)) &&
          !replacements.some(match => start < match.end && end > match.start)
        ) replacements.push({ start, end, destination })
        start = value.indexOf(from, end)
      }
    }
    replacements.sort((a, b) => a.start - b.start)
    let cursor = 0
    return replacements.map(({ start, end, destination }) => {
      const text = value.slice(cursor, start) + destination
      cursor = end
      return text
    }).join('') + value.slice(cursor)
  }
  if (Array.isArray(value)) return value.map(item => relocate(item, entries))
  const item = record(value)
  return item ? Object.fromEntries(Object.entries(item).map(([key, child]) => [key, relocate(child, entries)])) : value
}

export function standaloneSource(target: IndustrialHostTarget): { projectData: RecordValue; relocate: (value: unknown) => unknown } | null {
  const payload = standaloneExportPayload()
  if (!payload) return null
  const fail = () => { throw new Error('导出场景与原保存快照或资源重定位清单不一致，请重新导出') }
  const envelope = record(payload.industrialRuntime)
  if (!target.preview || target.shareCode || !standaloneApiBaseUrl() || record(payload.project)?.id !== target.projectId || envelope?.version !== 1 || envelope.mode !== 'online' || !Array.isArray(envelope.sourceSnapshots) || !Array.isArray(envelope.resourceRelocations)) return fail()
  const pages = (payload.pages as unknown[]).map(record).filter(page => page && (page.pageUid || page.id) === target.pageUid)
  if (pages.length !== 1 || typeof pages[0]?.contentJson !== 'string') return fail()
  let content: RecordValue | null
  try { content = record(JSON.parse(pages[0].contentJson)) } catch { return fail() }
  const matches = components(content?.componentList).filter(component => component.id === target.sceneInstanceId && component.key === 'W3DEditor')
  const option = record(matches[0]?.option)
  if (matches.length !== 1 || canonical(option?.projectData) !== canonical(target.projectData) || canonical(option?.projectSource) !== canonical(target.source)) return fail()
  const snapshots = envelope.sourceSnapshots.map(record).filter(snapshot => snapshot?.pageUid === target.pageUid && snapshot.sceneInstanceId === target.sceneInstanceId)
  const snapshot = snapshots[0]
  const projectData = record(snapshot?.projectData)
  if (snapshots.length !== 1 || !projectData || canonical(snapshot?.projectSource) !== canonical(target.source)) return fail()
  const entries: Array<[string, string]> = []
  const seen = new Set<string>()
  for (const item of envelope.resourceRelocations) {
    const entry = record(item)
    if (!entry || !resourceSource(entry.from) || typeof entry.to !== 'string' || !/^(?:\/|\.\/)resources\/[0-9a-z]+-[^/\\%?#\u0000-\u0020]+(?:\?[^#\u0000-\u0020]*)?(?:#[^\u0000-\u0020]*)?$/i.test(entry.to) || typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(entry.sha256) || !Number.isSafeInteger(entry.byteLength) || Number(entry.byteLength) < 0 || seen.has(entry.from)) return fail()
    seen.add(entry.from)
    entries.push([entry.from, entry.to])
  }
  entries.sort((a, b) => b[0].length - a[0].length)
  // 本地URL只改变资源位置；原数据仍须通过远程会话的权威renderHash核验。
  if (canonical(relocate(projectData, entries)) !== canonical(target.projectData)) return fail()
  return { projectData, relocate: value => relocate(value, entries) }
}
