import dataJson from './data.json';
import { energyAnalysisDefaults } from "../../../../charts/analysis/energy/defaults";

export const barSeriesItem = {
  type: 'bar',
  barWidth: 15,
  yAxisIndex: 0,
  label: {
    show: true,
    position: 'top',
    color: '#fff',
    fontSize: 12
  },
  itemStyle: {
    color: null,
    borderRadius: 2
  }
};

export const lineSeriesItem = {
  type: 'line',
  symbol: 'circle',
  smooth: false,
  yAxisIndex: 1,
  label: {
    show: true,
    position: 'top',
    color: '#fff',
    fontSize: 12
  },
  symbolSize: 5,
  itemStyle: {
    borderWidth: 1
  },
  lineStyle: {
    type: 'solid',
    width: 3,
    color: null
  }
};

export const option = {
  ...energyAnalysisDefaults, analysisMode: 'legacy', heading: '能耗与费用趋势', themePreset: 'industrial-dark', density: 'standard', unit: 'kWh', secondaryUnit: '元',
  paretoThreshold: '80', energyComparisonFields: { year: '', previous: '' }, showYear: false, showPrevious: false,
  tooltip: {
    show: true,
    trigger: 'axis',
    axisPointer: {
      show: true,
      type: 'shadow'
    }
  },
  legend: {
    data: null
  },
  xAxis: {
    show: true,
    type: 'category'
  },
  yAxis: [
    {
      show: true,
      type: 'value',
      position: 'left',
      name: '',
      nameLocation: 'end',
      nameTextStyle: {
        color: '#B9B8CE',
        fontSize: 12
      },
      axisLabel: {
        show: true,
        color: '#B9B8CE',
        fontSize: 12,
        rotate: 0
      },
      axisLine: {
        show: true,
        lineStyle: {
          color: '#B9B8CE',
          width: 1
        }
      },
      axisTick: {
        show: true,
        length: 5,
        lineStyle: {
          color: '#B9B8CE',
          width: 1
        }
      },
      splitLine: {
        show: true,
        lineStyle: {
          color: 'rgba(255,255,255,0.1)',
          width: 1,
          type: 'dashed'
        }
      }
    },
    {
      show: true,
      type: 'value',
      position: 'right',
      alignTicks: true,
      name: '',
      nameLocation: 'end',
      nameTextStyle: {
        color: '#B9B8CE',
        fontSize: 12
      },
      axisLabel: {
        show: true,
        color: '#B9B8CE',
        fontSize: 12,
        rotate: 0
      },
      axisLine: {
        show: true,
        lineStyle: {
          color: '#B9B8CE',
          width: 1
        }
      },
      axisTick: {
        show: true,
        length: 5,
        lineStyle: {
          color: '#B9B8CE',
          width: 1
        }
      },
      splitLine: {
        show: false,
        lineStyle: {
          color: 'rgba(255,255,255,0.1)',
          width: 1,
          type: 'dashed'
        }
      }
    }
  ],
  dataset: { ...dataJson },
  series: [barSeriesItem, lineSeriesItem]
};
