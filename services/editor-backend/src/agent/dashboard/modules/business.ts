import { insightPresentation } from '../dashboard-theme';
import { buildBusinessBlockNodes, type BusinessBlockKey } from '@w3d/contracts/schemas';
import { splitExactly } from '../dashboard-data';
import type { ModuleEmission, ModulePatchContext } from '../dashboard-patches';
import { insightDailyRows, insightDeviceRows } from './data';
import { monitoringEventRows } from './monitoring';

export const businessVariantMinimum: Record<string, { w: number; h: number }> = {
  emergencyWorkspace: { w: 900, h: 740 },
  energyFlow: { w: 900, h: 740 }, eventCommand: { w: 900, h: 540 }, resourceUtilization: { w: 900, h: 480 },
};

/** 示例电价 0.8 元/kWh；金额按分分配，全部模块复用这份明细。 */
export function energyRows(ctx: ModulePatchContext) {
  const rows = insightDailyRows(ctx);
  const times = [...new Set(rows.map(row => row.time))];
  const outputs = new Map<string, number>();
  times.forEach((time, index) => {
    const group = rows.filter(row => row.time === time);
    const values = splitExactly(ctx.data.daily[index].output, group.map(row => row.value));
    group.forEach((row, i) => outputs.set(row.record, values[i]));
  });
  const costs = splitExactly(Math.round(ctx.data.totals.volume * 80), rows.map(row => row.value));
  return rows.map((row, index) => ({ record: row.record, entity: row.entity, name: row.name, category: row.category, time: row.time, value: row.value, target: row.target, output: outputs.get(row.record)!, cost: costs[index] / 100 }));
}

/** 容量是显式示例快照，不从设备在线状态推算可用资源，也不制造历史时段。 */
export function resourceRows(ctx: ModulePatchContext) {
  return insightDeviceRows(ctx).map((device, index) => {
    const capacity = 8 + index % 4 * 4, used = Math.round(capacity * (index % 5) / 4);
    return { ...device, record: device.entity, name: `${device.name}资源位`, capacity, used, available: capacity - used, capacityUnit: '位', resourceStatus: used === 0 ? '空闲' : used >= capacity ? '满载' : '部分占用' };
  });
}

export function commandEventRows(ctx: ModulePatchContext) {
  return monitoringEventRows(ctx).map((event, index) => ({ ...event, severity: event.status, progress: index % 5 * 25,
    owner: `示例处置组 ${index % 3 + 1}`, resources: [`${event.name}值守资源`], ticketName: '', ticketUrl: '' }));
}

export function businessEmission(ctx: ModulePatchContext): ModuleEmission[] | null {
  const block = ({ energyFlow: 'EnergyFlowPanel', eventCommand: 'EventCommandPanel', resourceUtilization: 'ResourceUtilizationPanel' } as Record<string, BusinessBlockKey>)[ctx.module.variant || ''];
  if (!block && ctx.module.kind !== 'energyFlow') return null;
  const target = block || 'EnergyFlowPanel';
  const rows = ctx.mode !== 'sample' ? null : target === 'EnergyFlowPanel' ? energyRows(ctx) : target === 'EventCommandPanel' ? commandEventRows(ctx) : resourceRows(ctx);
  const common = { ...insightPresentation(ctx.theme, ctx.spacing), dataMode: ctx.mode, dataset: rows ? { source: rows } : null };
  const nodes = buildBusinessBlockNodes(target, ctx.body.w, ctx.body.h, ctx.mode, 'dashboard-entities', ctx.module.presentation);
  const children = nodes.filter(node => block || node.componentType === 'Sankey').map(node => ({
    keySuffix: node.key, componentType: node.componentType, name: node.name, rect: node.attr, pending: { ...node.option, ...common },
  }));
  return block ? [{ keySuffix: 'business', componentType: 'Container', name: ctx.module.title, rect: ctx.body, pending: {}, children }]
    : children.map(child => ({ ...child, rect: ctx.body }));
}
