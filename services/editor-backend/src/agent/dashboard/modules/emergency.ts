import { insightPresentation } from '../dashboard-theme';
import { buildBusinessBlockNodes, buildMonitoringBlockNodes, buildSpatialBlockNodes, type ComponentBlockNode } from '@w3d/contracts/schemas';
import type { ModuleEmission, ModulePatchContext, Rect } from '../dashboard-patches';
import { commandEventRows } from './business';
import { insightDeviceRows } from './data';

export function emergencyCameraRows(ctx: ModulePatchContext) {
  const entities = [...new Map(commandEventRows(ctx).map(row => [row.entity, row])).values()];
  return entities.map((row, index) => ({ entity: row.entity, assetName: row.name, category: row.category, time: ctx.period.end,
    record: `sample-emergency-camera-${index + 1}`, cameraEntity: `sample-emergency-camera-${index + 1}`, channel: `sample-emergency-channel-${index + 1}`,
    name: `${row.name}关联摄像头`, status: null, url: '', protocol: 'file', sceneFeature: '', sceneEntity: '' }));
}

/** 三个页签共享事件与实体联动作用域。 */
export function emergencyEmission(ctx: ModulePatchContext): ModuleEmission[] | null {
  if (ctx.module.variant !== 'emergencyWorkspace') return null;
  const scope = 'dashboard-entities', sample = ctx.mode === 'sample', gap = 8;
  const common = { ...insightPresentation(ctx.theme, ctx.spacing), dataMode: ctx.mode, filterScope: scope, interactionScope: scope, timeZone:ctx.period.timeZone || 'Asia/Shanghai' };
  const events = commandEventRows(ctx), devices = insightDeviceRows(ctx), cameras = emergencyCameraRows(ctx);
  const emit = (node: ComponentBlockNode, rows: unknown[], patch: Record<string, unknown> = {}): ModuleEmission => ({ keySuffix: node.key, componentType: node.componentType, name: node.name, rect: node.attr,
    pending: { ...node.option, ...common, dataset: sample ? { source: rows } : null,
      ...(node.componentType === 'TablesBasic' && node.option.analysisMode === 'detail' && node.option.detailIdentity !== 'record' ? { detailFields: [{ field: 'name', title: '实体', unit: '', visible: true }, { field: 'category', title: '区域', unit: '', visible: true }, { field: 'status', title: '来源状态', unit: '', visible: true }, { field: 'value', title: '周期量', unit: ctx.data.units.volume, visible: true }, { field: 'time', title: '观测时间', unit: '', visible: true }] } : {}), ...patch },
    ...(node.children ? { children: node.children.map(child => emit(child, rows)) } : {}) });
  function pane(key: 'events' | 'locate' | 'video', rect: Rect): ModuleEmission {
    const w = rect.w, h = rect.h;
    let children: ModuleEmission[];
    if (key === 'events') children = buildBusinessBlockNodes('EventCommandPanel', w, h, ctx.mode, scope, ctx.module.presentation).map(node => emit(node, events, { dataDomain: 'emergency-event' }));
    else if (key === 'locate') children = buildMonitoringBlockNodes('AlarmLocatePanel', w, h, ctx.mode, scope, ctx.module.presentation).map(node => {
      const child = emit(node, node.componentType === 'EventFeed' ? events : devices, node.componentType === 'EventFeed' ? { dataDomain: 'emergency-event', selectionMode: 'records', statusRules: [{ value: '高', label: '高等级', tone: 'danger' }, { value: '中', label: '中等级', tone: 'warning' }, { value: '低', label: '低等级', tone: 'normal' }] } : {});
      if (node.componentType === 'SceneToolbar') child.pending.dataset = null;
      return child;
    });
    else {
      const prototype = buildSpatialBlockNodes('CameraMonitorPanel', w, h, ctx.mode, scope, ctx.module.presentation), video = prototype.find(node => node.componentType === 'VideoWall')!;
      const videoH = h - 248;
      children = [emit({ ...video, name: '所选实体关联视频', attr: { x: 0, y: 0, w, h: videoH } }, cameras, { heading: '所选实体关联视频', dataDomain: 'emergency-camera', filterFields: { entity: 'entity', category: 'category', time: 'time', label: 'assetName' }, sampleMediaPreset: sample ? 'earth' : 'none', linkScene: true }),
        { keySuffix: 'camera-records', componentType: 'TablesBasic', name: '关联摄像头清单', rect: { x: 0, y: videoH + gap, w, h: 240 }, pending: { ...common, dataDomain: 'emergency-camera', analysisMode: 'records', heading: '关联摄像头清单', dataset: sample ? { source: cameras } : null, selectionMode: 'entities', rowKey: 'channel', fields: { entity: 'entity', time: 'time' }, filterFields: { entity: 'entity', category: 'category', time: 'time', label: 'assetName' },
          recordColumns: [{ field: 'name', title: '摄像头', visible: true }, { field: 'cameraEntity', title: '摄像头引用', visible: true }, { field: 'assetName', title: '关联实体', visible: true }, { field: 'time', title: '观测时间', visible: true }] } }];
    }
    return { keySuffix: key, componentType: 'Container', name: ({ events: '事件进度与资源', locate: '实体详情与定位', video: '摄像头与视频' } as Record<string, string>)[key], containerSlot: key, rect, pending: {}, children };
  }
  const tabs = [{ key: 'events', label: '事件与资源' }, { key: 'locate', label: '详情与定位' }, { key: 'video', label: '关联视频' }] as const;
  const tabsOption = { ...common, heading: '应急指挥工作台', tabs, activeTab: ctx.module.presentation === 'analysis' ? 'locate' : 'events' };
  const rect = { x: 0, y: 0, w: ctx.body.w - 24, h: ctx.body.h - 68 };
  return [{
    keySuffix: 'workspace', componentType: 'TabsContainer', name: ctx.module.title,
    rect: ctx.body, pending: tabsOption,
    children: tabs.map(({ key }) => pane(key, rect)),
  }];
}
