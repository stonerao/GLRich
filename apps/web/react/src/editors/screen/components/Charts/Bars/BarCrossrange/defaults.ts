import { barDefaults } from '../../../../charts/defaults';
const base = barDefaults('BarCrossrange');
export const option = { ...base,
    xAxis: { ...(base.xAxis as object), show: true, type: 'value' },
    yAxis: { ...(base.yAxis as object), show: true, type: 'category' },
    tooltip: { ...(base.tooltip as object), show: true }
};
