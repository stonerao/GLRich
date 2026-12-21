// 内置样式预设
export interface BuiltInStyle {
  name: string
  sceneStyle: {
    blockColor: string[]
    highLightColor: string
    borderColor: string
    borderHLColor: string
    borderWidth: number
    borderStyle: number
    isHighlight?: boolean
    outBorderColor: string[]
    outBorderWidth: number
  }
  tags: {
    showTags: boolean
    fontColor: string
    fontHover: string
    fontSize: number
    fontWeight: number
  }
  controls: {
    shadow: boolean
    shadowColor: string
    shadowRate: number
    shadowLayers: string
    shadowType: string
  }
}

export const builtInStyles: BuiltInStyle[] = [
  {
    name: '样式1（多层...）',
    sceneStyle: {
      blockColor: ['#00196e', 'rgba(48, 197, 254, 0.9)', 'rgba(42, 180, 233, 0.12)'],
      highLightColor: '#0033df',
      borderColor: 'rgba(47, 145, 246, 0.92)',
      borderHLColor: 'rgba(42, 180, 233, 0.97)',
      borderWidth: 0.32,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#10e5f0', 'rgba(16, 229, 240, 0)'],
      outBorderWidth: 0.26
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(255, 255, 255, 0.66)',
      fontHover: '#ffffff',
      fontSize: 1.6,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#063380',
      shadowRate: 2.96,
      shadowLayers: '2',
      shadowType: '1'
    }
  },
  {
    name: '样式2（全体...）',
    sceneStyle: {
      blockColor: ['rgba(37, 125, 249, 0.8)', 'rgba(0, 63, 155, 0.51)', 'rgba(42, 180, 233, 0.12)'],
      highLightColor: '#33b6ff',
      borderColor: 'rgba(56, 215, 255, 0.88)',
      borderHLColor: '#33e0ff',
      borderWidth: 0.59,
      borderStyle: 1,
      isHighlight: true,
      outBorderColor: ['#0ea4f7', '#0d4778'],
      outBorderWidth: 1.13
    },
    tags: {
      showTags: true,
      fontColor: '#ffffff',
      fontHover: '#ffffff',
      fontSize: 1.6,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#00112d',
      shadowRate: 10,
      shadowLayers: '2',
      shadowType: '0'
    }
  },
  {
    name: '样式3（多层...）',
    sceneStyle: {
      blockColor: ['rgba(3, 182, 223, 0.8)', 'rgba(42, 180, 233, 0.15)', 'rgba(42, 180, 233, 0.12)'],
      highLightColor: 'rgba(65, 255, 250, 0.91)',
      borderColor: 'rgba(209, 251, 255, 0.81)',
      borderHLColor: 'rgba(65, 255, 250, 0.93)',
      borderWidth: 0.54,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['rgba(209, 251, 255, 0.81)', 'rgba(40, 195, 255, 0.3)', 'rgba(40, 195, 255, 0.11)'],
      outBorderWidth: 1.4
    },
    tags: {
      showTags: true,
      fontColor: '#ffffff',
      fontHover: '#ffffff',
      fontSize: 1.6,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#063380',
      shadowRate: 10,
      shadowLayers: '3',
      shadowType: '1'
    }
  },
  {
    name: '样式4（全体...）',
    sceneStyle: {
      blockColor: ['rgba(0, 17, 40, 0.85)', 'rgba(0, 48, 119, 0.9)', 'rgba(42, 180, 233, 0.12)'],
      highLightColor: 'rgba(42, 180, 233, 0.5)',
      borderColor: 'rgba(56, 189, 255, 0.12)',
      borderHLColor: '#2ab4e9',
      borderWidth: 0.92,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['rgba(42, 155, 233, 0.46)', 'rgba(0, 104, 175, 0.77)'],
      outBorderWidth: 0.75
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(172, 236, 255, 0.88)',
      fontHover: 'rgba(30, 210, 248, 0.77)',
      fontSize: 1.7,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: 'rgba(12, 70, 171, 0.9)',
      shadowRate: 7.91,
      shadowLayers: '2',
      shadowType: '0'
    }
  },
  {
    name: '样式5（多层...）',
    sceneStyle: {
      blockColor: ['#1a0a4e', 'rgba(138, 97, 254, 0.8)', 'rgba(100, 80, 200, 0.12)'],
      highLightColor: '#8a61fe',
      borderColor: 'rgba(138, 97, 254, 0.8)',
      borderHLColor: '#a080ff',
      borderWidth: 0.4,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#8a61fe', 'rgba(138, 97, 254, 0.3)'],
      outBorderWidth: 0.5
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(200, 180, 255, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#1a0a4e',
      shadowRate: 4,
      shadowLayers: '2',
      shadowType: '1'
    }
  },
  {
    name: '样式6（多层...）',
    sceneStyle: {
      blockColor: ['#0a3d2e', 'rgba(48, 254, 180, 0.7)', 'rgba(42, 233, 180, 0.12)'],
      highLightColor: '#30feb4',
      borderColor: 'rgba(48, 254, 180, 0.8)',
      borderHLColor: '#50ffc0',
      borderWidth: 0.35,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#30feb4', 'rgba(48, 254, 180, 0.3)'],
      outBorderWidth: 0.4
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(180, 255, 220, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#0a3d2e',
      shadowRate: 3.5,
      shadowLayers: '2',
      shadowType: '1'
    }
  },
  {
    name: '样式7（多层...）',
    sceneStyle: {
      blockColor: ['#4a1a0a', 'rgba(254, 138, 48, 0.8)', 'rgba(233, 100, 42, 0.12)'],
      highLightColor: '#fe8a30',
      borderColor: 'rgba(254, 138, 48, 0.8)',
      borderHLColor: '#ffa050',
      borderWidth: 0.4,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#fe8a30', 'rgba(254, 138, 48, 0.3)'],
      outBorderWidth: 0.5
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(255, 200, 150, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#4a1a0a',
      shadowRate: 4,
      shadowLayers: '2',
      shadowType: '1'
    }
  },
  {
    name: '样式8（多层...）',
    sceneStyle: {
      blockColor: ['#3d3a0a', 'rgba(254, 220, 48, 0.8)', 'rgba(233, 200, 42, 0.12)'],
      highLightColor: '#fedc30',
      borderColor: 'rgba(254, 220, 48, 0.8)',
      borderHLColor: '#ffe850',
      borderWidth: 0.35,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#fedc30', 'rgba(254, 220, 48, 0.3)'],
      outBorderWidth: 0.4
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(255, 240, 180, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#3d3a0a',
      shadowRate: 3.5,
      shadowLayers: '2',
      shadowType: '1'
    }
  },
  {
    name: '样式9（多层...）',
    sceneStyle: {
      blockColor: ['#4a0a3d', 'rgba(254, 48, 180, 0.7)', 'rgba(233, 42, 150, 0.12)'],
      highLightColor: '#fe30b4',
      borderColor: 'rgba(254, 48, 180, 0.8)',
      borderHLColor: '#ff50c0',
      borderWidth: 0.4,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#fe30b4', 'rgba(254, 48, 180, 0.3)'],
      outBorderWidth: 0.5
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(255, 180, 220, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#4a0a3d',
      shadowRate: 4,
      shadowLayers: '2',
      shadowType: '1'
    }
  },
  {
    name: '样式10（全体...）',
    sceneStyle: {
      blockColor: ['#2a2a2a', 'rgba(180, 180, 180, 0.8)', 'rgba(150, 150, 150, 0.12)'],
      highLightColor: '#ffffff',
      borderColor: 'rgba(200, 200, 200, 0.8)',
      borderHLColor: '#ffffff',
      borderWidth: 0.3,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#cccccc', 'rgba(200, 200, 200, 0.3)'],
      outBorderWidth: 0.35
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(220, 220, 220, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#1a1a1a',
      shadowRate: 3,
      shadowLayers: '2',
      shadowType: '0'
    }
  },
  {
    name: '样式11（多层...）',
    sceneStyle: {
      blockColor: ['#0a2d3d', 'rgba(48, 200, 254, 0.7)', 'rgba(42, 180, 233, 0.12)'],
      highLightColor: '#30c8fe',
      borderColor: 'rgba(48, 200, 254, 0.8)',
      borderHLColor: '#50d8ff',
      borderWidth: 0.35,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#30c8fe', 'rgba(48, 200, 254, 0.3)'],
      outBorderWidth: 0.4
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(180, 240, 255, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#0a2d3d',
      shadowRate: 3.5,
      shadowLayers: '2',
      shadowType: '1'
    }
  },
  {
    name: '样式12（多层...）',
    sceneStyle: {
      blockColor: ['#0a0a2d', 'rgba(100, 48, 254, 0.8)', 'rgba(80, 42, 233, 0.12)'],
      highLightColor: '#6430fe',
      borderColor: 'rgba(100, 48, 254, 0.9)',
      borderHLColor: '#8050ff',
      borderWidth: 0.5,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#6430fe', 'rgba(100, 48, 254, 0.3)'],
      outBorderWidth: 0.6
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(200, 180, 255, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#0a0a2d',
      shadowRate: 5,
      shadowLayers: '3',
      shadowType: '1'
    }
  },
  {
    name: '样式13（全体...）',
    sceneStyle: {
      blockColor: ['#0a1e3d', 'rgba(48, 150, 254, 0.75)', 'rgba(42, 130, 233, 0.12)'],
      highLightColor: '#3096fe',
      borderColor: 'rgba(48, 150, 254, 0.85)',
      borderHLColor: '#50a8ff',
      borderWidth: 0.4,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#3096fe', 'rgba(48, 150, 254, 0.3)'],
      outBorderWidth: 0.5
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(180, 220, 255, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#0a1e3d',
      shadowRate: 4,
      shadowLayers: '2',
      shadowType: '0'
    }
  },
  {
    name: '样式14（多层...）',
    sceneStyle: {
      blockColor: ['#0a3d4a', 'rgba(48, 220, 254, 0.75)', 'rgba(42, 200, 233, 0.12)'],
      highLightColor: '#30dcfe',
      borderColor: 'rgba(48, 220, 254, 0.85)',
      borderHLColor: '#50e8ff',
      borderWidth: 0.35,
      borderStyle: 2,
      isHighlight: true,
      outBorderColor: ['#30dcfe', 'rgba(48, 220, 254, 0.3)'],
      outBorderWidth: 0.4
    },
    tags: {
      showTags: true,
      fontColor: 'rgba(180, 250, 255, 0.9)',
      fontHover: '#ffffff',
      fontSize: 1.5,
      fontWeight: 1
    },
    controls: {
      shadow: true,
      shadowColor: '#0a3d4a',
      shadowRate: 3.5,
      shadowLayers: '2',
      shadowType: '1'
    }
  }
]

// 获取内置样式选项
export const getBuiltInStyleOptions = () => {
  return builtInStyles.map((style, index) => ({
    label: style.name,
    value: index.toString()
  }))
}

// 根据索引获取内置样式
export const getBuiltInStyleByIndex = (index: number): BuiltInStyle | null => {
  return builtInStyles[index] || null
}
