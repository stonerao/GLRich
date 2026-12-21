export const option = {
  preset: 'topDark' as 'custom' | 'topDark' | 'bottomDark' | 'leftDark' | 'rightDark' | 'topBlueFade',
  direction: 'top' as 'top' | 'bottom' | 'left' | 'right',
  startColor: '#030303',
  middleColor: 'rgba(3, 3, 3, 0.45)',
  endColor: 'rgba(18, 131, 255, 0)',
  opacity: 1,
  blendMode: 'multiply' as 'normal' | 'multiply' | 'screen' | 'overlay' | 'soft-light',
  stop1: 0,
  stopMiddle: 42,
  stop2: 100
}

export const fadeMaskPresetMap = {
  topDark: {
    direction: 'top',
    startColor: '#030303',
    middleColor: 'rgba(3, 3, 3, 0.45)',
    endColor: 'rgba(18, 131, 255, 0)',
    blendMode: 'multiply',
    stop1: 0,
    stopMiddle: 42,
    stop2: 100
  },
  bottomDark: {
    direction: 'bottom',
    startColor: '#030303',
    middleColor: 'rgba(3, 3, 3, 0.42)',
    endColor: 'rgba(18, 131, 255, 0)',
    blendMode: 'multiply',
    stop1: 0,
    stopMiddle: 42,
    stop2: 100
  },
  leftDark: {
    direction: 'left',
    startColor: '#030303',
    middleColor: 'rgba(3, 3, 3, 0.4)',
    endColor: 'rgba(18, 131, 255, 0)',
    blendMode: 'multiply',
    stop1: 0,
    stopMiddle: 42,
    stop2: 100
  },
  rightDark: {
    direction: 'right',
    startColor: '#030303',
    middleColor: 'rgba(3, 3, 3, 0.4)',
    endColor: 'rgba(18, 131, 255, 0)',
    blendMode: 'multiply',
    stop1: 0,
    stopMiddle: 42,
    stop2: 100
  },
  topBlueFade: {
    direction: 'top',
    startColor: 'rgba(5, 26, 51, 0.92)',
    middleColor: 'rgba(10, 77, 145, 0.28)',
    endColor: 'rgba(18, 131, 255, 0)',
    blendMode: 'screen',
    stop1: 0,
    stopMiddle: 38,
    stop2: 100
  }
} as const

type FadeMaskPreset = (typeof fadeMaskPresetMap)[keyof typeof fadeMaskPresetMap]

export const applyFadeMaskPreset = (target: Record<string, any>, presetKey: typeof option.preset) => {
  const preset = (fadeMaskPresetMap as Partial<Record<typeof option.preset, FadeMaskPreset>>)[presetKey]
  if (!preset) return
  Object.assign(target, preset)
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"x":50,"y":50,"w":500,"h":300,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false} };
value.attr.w = 1920;
value.attr.h = 240;
applyFadeMaskPreset(value.option as Record<string, any>, value.option.preset);

 return value;
}
