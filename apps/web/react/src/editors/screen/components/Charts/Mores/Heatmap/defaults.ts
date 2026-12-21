import dataJson from './data.json';
import { analysisDefaults } from "../../../../charts/analysis/defaults";

export const option = {
  ...analysisDefaults, analysisMode: 'legacy', heading: '业务热力矩阵', themePreset: 'bi-light', density: 'standard', aggregate: 'sum', unit: '',
  showLegend: true, interactionScope: '', rowKey: '', selectionMode: 'entities', thresholdMin: null as number | null, thresholdMax: null as number | null,
  dataset: { ...dataJson },
  tooltip: {
    position: 'top'
  },
  xAxis: {
    data: dataJson.xAxis
  },
  yAxis: {
    data: dataJson.yAxis
  },
  visualMap: {
    show: true,
    min: 0,
    max: 10,
    itemWidth: 20,
    itemHeight: 140,
    calculable: true,
    orient: 'horizontal',
    inRange: {
      // 高 -> 低
      color: ['#4661c2', '#263253']
    }
  },
  series: [
    {
      name: '',
      type: 'heatmap',
      data: dataJson.seriesData,
      label: {
        show: true
      },
      emphasis: {
        itemStyle: {
          borderColor: '#333',
          borderWidth: 1,
          shadowBlur: 10,
          shadowColor: 'rgba(0, 0, 0, 0.5)'
        }
      },
      progressive: 1000,
      animation: false
    }
  ]
};
