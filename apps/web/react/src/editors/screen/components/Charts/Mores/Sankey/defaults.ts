import dataJson from './data.json';
import { energyAnalysisDefaults } from "../../../../charts/analysis/energy/defaults";

export const option = {
  ...energyAnalysisDefaults, analysisMode: 'legacy', heading: '能源分配流向', themePreset: 'industrial-dark', density: 'standard', unit: 'kWh', secondaryUnit: '元',
  dataset: { ...dataJson },
  tooltip: {
    show: true,
    trigger: 'item',
    triggerOn: 'mousemove',
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    borderColor: '#333333',
    borderWidth: 1,
    padding: 5,
    textStyle: {
      color: '#ffffff',
      fontSize: 12
    }
  },
  series: {
    type: 'sankey',
    layout: 'none',
    orient: 'horizontal',
    nodeWidth: 20,
    nodeGap: 8,
    draggable: true,
    data: dataJson.label,
    links: dataJson.links,
    levels: dataJson.levels,
    label: {
      show: true,
      position: 'right',
      fontSize: 12,
      color: '#fff'
    },
    lineStyle: {
      color: 'source',
      opacity: 0.4,
      curveness: 0.5
    },
    emphasis: {
      focus: 'adjacency'
    }
  }
};
