import { splitExactly } from '../dashboard-data';
import type { ModulePatchContext } from '../dashboard-patches';
import { reportingDayTicks } from '../dashboard-period';

export const insightFilterFields = { entity: 'entity', label: 'name', category: 'category', status: 'status', time: 'time', start: 'start', end: 'end' };

export function insightDeviceRows(ctx: ModulePatchContext) {
  return ctx.data.devices.map((device, index) => {
    const peers = ctx.data.devices.filter(item => item.region === device.region);
    const rank = peers.indexOf(device);
    const total = ctx.data.regions.find(item => item.name === device.region)!.value;
    return {
      entity: `sample-device-${index + 1}`, name: device.name, category: device.region,
      column: device.state, status: device.state,
      value: Math.floor(total / peers.length) + (rank < total % peers.length ? 1 : 0),
      time: ctx.period.end, start: ctx.period.start, end: ctx.period.end,
    };
  });
}

/** 行列边际都守恒：逐日合计等于趋势，逐设备合计等于区域构成。 */
export function insightDailyRows(ctx: ModulePatchContext) {
  const ticks = reportingDayTicks(ctx.period, ctx.data.daily.length);
  const devices = insightDeviceRows(ctx);
  const remaining = devices.map(item => item.value);
  const byDay = ctx.data.daily.map(day => {
    const shares = splitExactly(day.volume, remaining);
    shares.forEach((value, index) => { remaining[index] -= value; });
    return shares;
  });
  const rows = devices.flatMap((device, index) => {
    const targets = splitExactly(Math.ceil(device.value * 1.1), byDay.map(day => day[index]));
    return byDay.map((day, dayIndex) => {
      const time = new Date(ticks[dayIndex]);
      return { ...device, record: `${device.entity}:${time.toISOString()}`, value: day[index], target: targets[dayIndex], time: time.toISOString() };
    });
  });
  // 示例基期使用同等长度的对齐窗口，所有模块复用同一组守恒明细。
  const weights = rows.map(row => row.value);
  const previousYear = splitExactly(Math.round(ctx.data.totals.volume / 1.08), weights);
  const previousPeriod = splitExactly(Math.round(ctx.data.totals.volume / 1.03), weights);
  return rows.map((row, index) => ({ ...row, previousYear: previousYear[index], previousPeriod: previousPeriod[index] }));
}
