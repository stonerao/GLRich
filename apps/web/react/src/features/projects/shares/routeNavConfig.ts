import type {
  ShareRouteNavConfig,
  ShareRouteNavPosition,
  ShareRouteNavPreset
} from '../../../api/types/share'

export const shareRouteNavPresetOptions: Array<{ label: string; value: ShareRouteNavPreset }> = [
  { label: '暗色科技', value: 'dark-tech' },
  { label: '透明玻璃', value: 'glass' },
  { label: '浅色简洁', value: 'light-clean' },
  { label: '极简浮层', value: 'minimal' }
]

export const shareRouteNavPositionOptions: Array<{ label: string; value: ShareRouteNavPosition }> = [
  { label: '左侧', value: 'left' },
  { label: '右侧', value: 'right' }
]

export const defaultShareRouteNavConfig: Required<ShareRouteNavConfig> = {
  visible: true,
  preset: 'dark-tech',
  position: 'left',
  defaultCollapsed: true,
  showProjectName: true,
  showHomeBadge: true,
  showPageIcon: true,
  width: 300,
  accentColor: '#51d6a9'
}

const presetSet = new Set<ShareRouteNavPreset>(['dark-tech', 'glass', 'light-clean', 'minimal'])
const positionSet = new Set<ShareRouteNavPosition>(['left', 'right'])

const clampPanelWidth = (value: unknown) => {
  const width = Number(value || defaultShareRouteNavConfig.width)
  if (!Number.isFinite(width)) return defaultShareRouteNavConfig.width
  return Math.min(Math.max(Math.round(width), 240), 420)
}

export const normalizeShareRouteNavConfig = (
  input?: ShareRouteNavConfig | null
): Required<ShareRouteNavConfig> => {
  const raw = input || {}
  const preset = presetSet.has(raw.preset as ShareRouteNavPreset)
    ? raw.preset as ShareRouteNavPreset
    : defaultShareRouteNavConfig.preset
  const position = positionSet.has(raw.position as ShareRouteNavPosition)
    ? raw.position as ShareRouteNavPosition
    : defaultShareRouteNavConfig.position

  return {
    visible: raw.visible !== false,
    preset,
    position,
    defaultCollapsed: raw.defaultCollapsed !== false,
    showProjectName: raw.showProjectName !== false,
    showHomeBadge: raw.showHomeBadge !== false,
    showPageIcon: raw.showPageIcon !== false,
    width: clampPanelWidth(raw.width),
    accentColor: raw.accentColor || defaultShareRouteNavConfig.accentColor
  }
}

export const cloneShareRouteNavConfig = (input?: ShareRouteNavConfig | null): ShareRouteNavConfig => ({
  ...normalizeShareRouteNavConfig(input)
})
