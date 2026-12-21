import { barDefaults } from '../../../../charts/defaults';
const base = barDefaults('BarCommon');
export const option = { ...base,
    xAxis: { ...(base.xAxis as object), show: true, type: 'category' },
    yAxis: { ...(base.yAxis as object), show: true, type: 'value' },
    tooltip: { ...(base.tooltip as object), show: true }
};
