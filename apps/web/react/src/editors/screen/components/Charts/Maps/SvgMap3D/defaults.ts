import { applySdkPreset } from '../../../../maps/svg3d/sdkPreset';
import { record, type DataRecord } from '@w3d/screen-core';
import dataJson from './data.json';
export const option: DataRecord = { ...{
  dataset: dataJson,

  // SVG 3D 地图配置
  svgMap3D: {
    // SVG 数据源
    svgSource: '', // SVG 字符串或 URL
    svgName: '',   // SVG 名称
    regionControls: { show: false, style: 'dark' },

    // 场景样式
    sceneStyle: {
      showBackground: false,
      blockColor: ['#00196e', 'rgba(48, 197, 254, 0.9)', 'rgba(42, 180, 233, 0.12)'],
      highLightColor: '#0033df',
      borderColor: 'rgba(47, 145, 246, 0.92)',
      borderHLColor: 'rgba(42, 180, 233, 0.97)',
      borderWidth: 0.32,
      borderStyle: 2,  // 1-实线 2-虚线
      outBorderColor: ['#10e5f0', 'rgba(16, 229, 240, 0)'],
      outBorderWidth: 0.26,
      isHighlight: true,
      blockTexture: '',       // 区块纹理 (base64 或 URL)
      outBorderTexture: '',   // 外边框贴图 (base64 或 URL)
      textureHighlightMode: '1'  // 纹理高亮模式: 1-仅高亮 2-全部
    },

    // 标签设置
    tags: {
      showTags: true,
      fontColor: 'rgba(255, 255, 255, 0.66)',
      fontHover: '#ffffff',
      fontSize: 1.6,
      fontSizeMode: 'responsive',
      fontWeight: 1  // 1-正常 2-加粗
    },

    hoverMotion: { enterMs: 180, leaveMs: 240 },
    baseLayer: { enabled: false, color: '#102e58', thickness: 1.2, gap: 0.65 },
    sideWall: { mode: 'gradient', topColor: '', bottomColor: '#102e58', texture: '' },

    // 外发光效果
    outerGlow: {
      glowShow: true,
      glowColor: 'rgba(26, 172, 236, 0.59)',
      glowSize: 0.32,
      glowIntensity: 0.48,
      glowPlace: 1,
      // 光点效果
      pointShow: true,
      pointColor: 'rgba(28, 143, 241, 0.4)',
      pointSize: 3.58,
      pointDensity: 4.16,
      pointTexture: '',
      perTime: 1.62,
      isGlowBlending: false
    },

    // 控制设置
    controls: {
      enablePan: true,      // 平移
      enableZoom: true,     // 缩放
      enableRotate: true,   // 旋转
      suspend: true,        // 悬浮效果
      shadow: true,         // 阴影
      shadowColor: '#063380',
      shadowRate: 2.96,
      shadowType: '1',      // 0-全体投影 1-多层投影
      shadowLayers: '2',    // 投影层数
      blockMouseDown: 0,    // 0-无 1-单击放大 2-双击放大
      layerTagLength: 1,    // 图层标签长度
      dataMatchType: '2',   // 1-精确匹配 2-模糊匹配
      ueStyleType: '1'      // 内置样式类型
    },

    // 入场动画
    admissionDynamic: {
      type: '1',    // 0-无 1-渐入 2-缩放
      perTime: '1'  // 动画时长
    },

    // 相机参数 - 俯视角度
    setCameraParams: {
      fov: 45,
      position: [-2.9212667333031233, 403.6102941530195, 18.581202976858776],
      target: [-2.9212466499047087, 0.000024214509993089435, 18.581606194829373]
    },

    // 是否保存当前角度
    saveCameraAngle: true,

    // 值域渲染
    renderSetting: {
      range: {
        setRange: false,
        type: 1,  // 1-线性 2-分段
        min: 'auto',
        max: 'auto',
        color: ['#c3d7df', '#5cb3cc', '#8abcd1', '#66a9c9', '#2f90b9', '#1781b5'],
        bgColor: ['#c3d7df', '#5cb3cc', '#8abcd1', '#66a9c9', '#2f90b9', '#1781b5'],
        sublevel: []
      },
      condition: {
        condition: []
      }
    },

    // 图层配置
    layers: [] as Array<any>,
    // 图层默认配置模板
    layerTemplates: {
      // 标注点图层
      pointMap: {
        id: '',
        layerType: 'pointMap',
        name: '标注点图层',
        visible: true,
        size: 4,
        color: '#24d8ff',
        hoverColor: 'rgba(42, 180, 233, 0.97)',
        placement: '2',  // 1-立放 2-平放
        scalePattern: false,
        type: 0,  // 0-普通 1-高级
        dynamic: {
          isPlay: true,
          type: 1,  // 0-无 1-旋转 2-浮动
          perTime: 2,
          isRepeat: true
        },
        tags: {
          isShow: false,
          fontSize: 5,
          fontColor: '#ffff00',
          fontHoverColor: '#ff0000',
          fontWeight: 0
        },
        valueTags: {
          isShow: false,
          fontSize: 5,
          fontColor: 'rgba(255,255,255,1.0)',
          fontHoverColor: 'rgba(255,255,255,1.0)',
          fontWeight: 0,
          verOffset: 0
        },
        advanced: {
          size: 4,
          color: '#24d8ff',
          bottomColor: 'rgba(255,255,255,1)',
          hoverColor: 'rgba(42, 180, 233, 0.97)',
          bottomHoverColor: 'rgba(255,255,255,1)',
          lineShow: false,
          bottomSize: 4
        },
        renderSetting: {
          range: {
            setRange: false,
            color: ['#66ccff', '#ffcc66'],
            min: 'auto',
            max: 'auto'
          }
        },
        offset: { xRatio: 1, yRatio: 1, xOffset: 0, yOffset: 0 }
      },
      // 迁徙图层
      migrateMap: {
        id: '',
        layerType: 'migrateMap',
        name: '迁徙图层',
        visible: true,
        scalePattern: false,
        startPoint: {
          type: 0,
          size: 4,
          color: '#00fff8',
          hoverColor: 'rgba(255,255,255,1)',
          placement: 2,
          dynamic: { isPlay: true, type: 1, perTime: 2.67, isRepeat: true },
          tags: { isShow: false, fontSize: 5, fontColor: '#ffff00', fontHoverColor: '#ff0000' }
        },
        endPoint: {
          type: 0,
          size: 4,
          color: '#00cbff',
          hoverColor: 'rgba(255,255,255,1)',
          placement: 2,
          dynamic: { isPlay: true, type: 1, perTime: 2, isRepeat: true },
          tags: { isShow: false, fontSize: 5, fontColor: '#ffff00', fontHoverColor: '#ff0000' }
        },
        migLine: {
          style: 1,  // 0-虚线 1-实线
          blendStyle: 0,
          color: 'rgba(43, 194, 252, 0.7)',
          hoverColor: 'rgba(42, 180, 233, 0.97)',
          angleRatio: '0.4',
          heightRatio: '0.5',
          dynamic: {
            tailStyle: '1',
            color: 'rgba(42, 180, 233, 0.97)',
            perTime: 3.94,
            isRepeat: true
          },
          point: { size: 5, color: 'rgba(255,255,255,1)', angle: 0 }
        },
        renderSetting: {
          range: { setRange: false, color: ['#66ccff', '#ffcc66'], min: 'auto', max: 'auto' }
        },
        offset: { xRatio: 1, yRatio: 1, xOffset: 0, yOffset: 0 }
      },
      // 热力图层
      heatMap: {
        id: '',
        layerType: 'heatMap',
        name: '热力图层',
        visible: true,
        maximum: 'auto',
        minimum: 'auto',
        scopeRatio: 1.2,
        maxcolor: '#FF0000',
        mincolor: '#0000FF',
        blurRadius: 40,
        opacity: 1,
        offset: { xRatio: 1, yRatio: 1, xOffset: 0, yOffset: 0 }
      },
      // 柱状图层
      barMap: {
        id: '',
        layerType: 'barMap',
        name: '柱状图层',
        visible: true,
        barWidth: 10,
        barMaxHeight: 100,
        barColor: '#1890ff',
        barHoverColor: '#40a9ff',
        showValue: false,
        valueColor: '#ffffff',
        valueFontSize: 12,
        offset: { xRatio: 1, yRatio: 1, xOffset: 0, yOffset: 0 }
      }
    },

    // 经纬度转换
    coordTrans: {
      xyCoords: [],  // 平面坐标
      jwCoords: []   // 经纬度坐标
    },

    // 下钻配置
    drillDown: {
      type: '0',           // 下钻方式: 0-无 1-单击下钻 2-双击下钻
      autoFilter: true,    // 自动过滤
      // 维度绑定列表 - 预定义层级
      levels: [
        { name: '0级-世界', level: 0, enabled: false, dimension: '' },
        { name: '1级-国', level: 1, enabled: true, dimension: '' },
        { name: '2级-省份', level: 2, enabled: true, dimension: '' },
        { name: '3级-地市', level: 3, enabled: true, dimension: '' },
        { name: '4级-区县', level: 4, enabled: true, dimension: '' }
      ],
      // 返回路径配置
      backPath: {
        show: false,
        x: '0%',           // 横坐标
        y: '0%',           // 纵坐标
        fontSize: 12,      // 字体大小
        fontColor: '#075f87', // 字体颜色
        triggerEvent: true // 触发事件
      }
    }
  }
}, backgroundColor: 'rgba(0,0,0,0)' };
export const attr = { x: 50, y: 50, w: 800, h: 600, offsetX: 0, offsetY: 0, zIndex: -1 };
export function createDefaults() {
  const initial = structuredClone(option);
  applySdkPreset(initial);
  record(record(initial.svgMap3D).sceneStyle).surfaceImagery = 'earth';
  record(record(initial.svgMap3D).tags).fontSizeReference = { width: attr.w, height: attr.h };
  record(record(initial.svgMap3D).drillDown).type = '2';
  return { option: initial, attr: { ...attr } };
}
