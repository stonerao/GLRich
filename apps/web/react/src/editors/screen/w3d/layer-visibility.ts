export type W3DLayerVisibilityItem = {
  componentId: string
  componentName?: string
  componentType?: string
  layer: number
}

export type W3DLayerVisibilitySyncConfig = {
  enabled: boolean
  items: W3DLayerVisibilityItem[]
}

export type W3DSceneComponentInfo = {
  componentId: string
  componentName: string
  componentType: string
}

type NormalizeLayerVisibilitySyncOptions = {
  keepEmptyItems?: boolean
}

export const normalizeLayerValue = (value: unknown): number => {
  const nextValue = Number(value)
  if (!Number.isFinite(nextValue)) return 0
  return Math.max(0, Math.floor(nextValue))
}

export const shouldShowForDisplayLayer = (componentLayer: unknown, displayLayer: unknown): boolean => {
  const currentDisplayLayer = normalizeLayerValue(displayLayer)
  if (currentDisplayLayer === 0) return true

  const normalizedComponentLayer = normalizeLayerValue(componentLayer)
  return normalizedComponentLayer === 0 || normalizedComponentLayer === currentDisplayLayer
}

const toTrimmedString = (value: unknown): string => {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : ''
}

const isRuntimeNumericId = (value: unknown): boolean => {
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'string') return false
  const text = value.trim()
  return !!text && /^\d+$/.test(text)
}

const getComponentTypeKey = (component: any): string => {
  return toTrimmedString(
    component?.componentType ||
    component?.type ||
    component?.config?.type ||
    component?.className ||
    ''
  )
}

export const normalizeLayerVisibilitySync = (
  value: any,
  options: NormalizeLayerVisibilitySyncOptions = {}
): W3DLayerVisibilitySyncConfig => {
  const rawItems = Array.isArray(value?.items) ? value.items : []
  const items = rawItems
    .map((item: any) => {
      const componentId = toTrimmedString(item?.componentId)
      if (!componentId && !options.keepEmptyItems) return null

      const normalizedItem: W3DLayerVisibilityItem = {
        componentId,
        layer: normalizeLayerValue(item?.layer)
      }
      const componentName = toTrimmedString(item?.componentName)
      const componentType = toTrimmedString(item?.componentType)
      if (componentName) normalizedItem.componentName = componentName
      if (componentType) normalizedItem.componentType = componentType
      return normalizedItem
    })
    .filter(Boolean) as W3DLayerVisibilityItem[]

  return {
    enabled: value?.enabled === true,
    items
  }
}

export const dedupeLayerVisibilityItems = (items: W3DLayerVisibilityItem[]): W3DLayerVisibilityItem[] => {
  const map = new Map<string, W3DLayerVisibilityItem>()
  items.forEach((item) => {
    if (!item.componentId) return
    map.set(item.componentId, item)
  })
  return Array.from(map.values())
}

export const normalizeSceneComponentInfo = (component: any): W3DSceneComponentInfo | null => {
  const componentName = toTrimmedString(
    component?.componentName ||
    component?.configName ||
    component?.config?.name ||
    component?.name ||
    ''
  )

  const stableId = toTrimmedString(
    component?.componentId ||
    component?.configId ||
    component?.config?.id ||
    ''
  )
  const rawObjectId = toTrimmedString(component?.id)
  const componentId = toTrimmedString(
    stableId ||
    (!isRuntimeNumericId(rawObjectId) ? rawObjectId : '') ||
    componentName ||
    component?.name
  )
  if (!componentId) return null

  const componentType = getComponentTypeKey(component)

  return {
    componentId,
    componentName: componentName || componentId,
    componentType
  }
}

export const getSceneComponentsFromProjectData = (projectData: any): W3DSceneComponentInfo[] => {
  const components = Array.isArray(projectData?.components) ? projectData.components : []
  const map = new Map<string, W3DSceneComponentInfo>()

  components.forEach((component: any) => {
    const normalized = normalizeSceneComponentInfo(component)
    if (!normalized) return
    map.set(normalized.componentId, normalized)
  })

  return Array.from(map.values())
}
