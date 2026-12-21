import {
  applyScreenSectionCardFramePreset,
  applyScreenSectionCardPreset,
  screenSectionCardFramePresetMap,
  screenSectionCardPresetMap
} from '../../../../editors/screen/components/Basics/Layout/ScreenSectionCard/defaults'

/**
 * 大屏区块卡片的具名主题展开。
 *
 * ## 为什么必须在前端做
 *
 * 后端只声明"用哪套具名主题"（`themePreset` / `framePreset`），不下发具体颜色。
 * 如果把颜色表复制到后端，组件改配色时就会出现"后端说深蓝、画面还是旧色"
 * 的分叉。所以颜色表的唯一事实源是组件自己（`screenSectionCardPresetMap`），
 * 由这里在合并补丁**之前**展开成真实字段。
 *
 * ## 为什么必须在合并补丁之前
 *
 * 补丁里的 `titleFontSize` / `headerHeight` / `showCorners` 是**覆盖项**，
 * 合并顺序反了就会被预设表覆盖回去 —— 表现为"字号配置写了没生效"。
 * 顺序：组件默认 option -> 具名预设展开 -> 草稿补丁覆盖。
 */
export function resolveSectionCardPreset(
  option: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  const themeKey = patch.themePreset
  if (typeof themeKey === 'string' && Object.hasOwn(screenSectionCardPresetMap, themeKey)) {
    applyScreenSectionCardPreset(option, themeKey as keyof typeof screenSectionCardPresetMap)
    // 预设表本身不含 themePreset 字段，而组件用它拼 class（`theme-xxx`）——
    // 不显式写回就会出现"颜色对了、但主题类名还是旧值"
    option.themePreset = themeKey
  }
  const frameKey = patch.framePreset
  if (typeof frameKey === 'string' && Object.hasOwn(screenSectionCardFramePresetMap, frameKey)) {
    applyScreenSectionCardFramePreset(option, frameKey as keyof typeof screenSectionCardFramePresetMap)
    if (typeof themeKey === 'string' && Object.hasOwn(screenSectionCardPresetMap, themeKey)) {
      const theme = screenSectionCardPresetMap[themeKey as keyof typeof screenSectionCardPresetMap]
      // 边框控制结构/透明度策略，主题控制颜色；不把 minimalLine 恢复成发光厚卡片。
      Object.entries(theme).forEach(([key, value]) => {
        if (/Color$|Background$|Shadow$/.test(key) && key !== 'bodyBackground') option[key] = value
      })
      option.frameLineColor = theme.lineColor
      if (frameKey !== 'minimalLine') option.bodyBackground = theme.bodyBackground
      if (themeKey === 'businessLight' && frameKey !== 'minimalLine') Object.assign(option, theme)
    }
  }
  return option
}
