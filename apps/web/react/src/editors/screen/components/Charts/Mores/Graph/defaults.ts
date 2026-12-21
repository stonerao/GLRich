import dataJson from './data.json';
import { analysisDefaults } from "../../../../charts/analysis/defaults";
import { graphFields } from "../../../../charts/hybrids/defaults";

export const option = {
  ...analysisDefaults, analysisMode: 'legacy', heading: '实体关系', themePreset: 'bi-light', density: 'standard', interactionScope: '',
  graphFields: { ...graphFields }, graphLayout: 'circular', graphDirection: 'both',
  dataset: { ...dataJson },
  tooltip: {},
  legend: {
    show: true,
    textStyle: {
      color: '#eee',
      fontSize: 14
    },
    data: dataJson.categories.map(function (a) {
      return a.name
    })
  },
  series: [
    {
      type: 'graph',
      layout: 'none', // none circular环形布局
      data: dataJson.nodes,
      links: dataJson.links,
      categories: dataJson.categories,
      label: {
        show: 1,
        position: 'right',
        formatter: '{b}'
      },
      labelLayout: {
        hideOverlap: true
      },
      lineStyle: {
        color: 'source', // 线条颜色
        curveness: 0.2 // 线条卷曲程度
      },
      force: {
        repulsion: 100,
        gravity: 0.1,
        edgeLength: 30,
        layoutAnimation: 1,
        friction: 0.6
      }
    }
  ]
};
