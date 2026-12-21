import { insightPresentation } from '../dashboard-theme';
import type { ModuleEmission, ModulePatchContext } from '../dashboard-patches';
import { insightDeviceRows, insightFilterFields } from './data';

export function buildingEmission(
  ctx: ModulePatchContext,
): ModuleEmission[] | null {
  const kind = ctx.module.kind,
    variant = ctx.module.variant || '';
  if (
    !['sceneFloors', 'sceneLegend', 'floorPlan'].includes(kind) &&
    !/^(?:building|campus)(?:Entities|Detail)$/.test(variant)
  )
    return null;
  const domain = variant.startsWith('campus')
    ? 'campus-equipment'
    : 'building-equipment';
  const common = {
    heading: ctx.module.title,
    ...insightPresentation(ctx.theme, ctx.spacing),
  };
  const rows = insightDeviceRows(ctx);
  const emit = (
    componentType: string,
    option: Record<string, unknown>,
  ): ModuleEmission[] => [
    {
      keySuffix: 'building',
      componentType,
      name: ctx.module.title,
      rect: ctx.body,
      pending: option,
    },
  ];
  if (kind === 'sceneFloors' || kind === 'sceneLegend')
    return emit(
      kind === 'sceneFloors' ? 'BuildingFloorSelector' : 'SceneLegend',
      { ...common, sceneRef: '' },
    );
  const bound = {
    ...common,
    dataMode: ctx.mode,
    selectionMode: 'entities',
    interactionScope: 'dashboard-entities',
    filterScope: 'dashboard-entities',
    filterFields: insightFilterFields,
    timeZone:ctx.period.timeZone || 'Asia/Shanghai',
    statusRules: [
      { value: '运行', label: '运行', tone: 'normal' },
      { value: '待机', label: '待机', tone: 'normal' },
      { value: '关注', label: '关注', tone: 'warning' },
    ],
  };
  if (kind === 'floorPlan') {
    const columns = Math.max(
        1,
        Math.ceil(Math.sqrt((Math.ceil(rows.length / 2) * 1000) / 600)),
      ),
      count = Math.max(1, Math.ceil(Math.ceil(rows.length / 2) / columns));
    return emit('FloorPlanView', {
      ...bound,
      linkScene: ctx.layout === 'digital-twin',
      coordinateMode: 'plan',
      sceneRef: '',
      featureRef: '',
      autoFocus: false,
      fields: {
        entity: 'entity',
        parent: 'parent',
        name: 'name',
        status: 'status',
        time: 'time',
        floor: 'floor',
        x: 'x',
        y: 'y',
        region: 'region',
        position: 'position',
        sceneEntity: 'sceneEntity',
        sceneFeature: 'sceneFeature',
      },
      floors:
        ctx.mode === 'sample'
          ? [0, 1].map((index) => ({
              id: `sample-${index + 1}`,
              name: `示例 ${index + 1} 层`,
              imageUrl: '',
              resourceId: '',
              width: 1000,
              height: 600,
              calibration: null,
            }))
          : [],
      activeFloor: ctx.mode === 'sample' ? 'sample-1' : '',
      dataset:
        ctx.mode === 'sample'
          ? {
              source: rows.map((row, index) => ({
                ...row,
                floor: `sample-${(index % 2) + 1}`,
                x: (((Math.floor(index / 2) % columns) + 0.5) * 1000) / columns,
                y:
                  ((Math.floor(Math.floor(index / 2) / columns) + 0.5) * 600) /
                  count,
                sceneEntity: '',
                sceneFeature: '',
              })),
            }
          : null,
    });
  }
  if (kind === 'entityTree')
    return emit('EntityTree', {
      ...bound,
      dataDomain: domain,
      linkScene: ctx.layout === 'digital-twin',
      sceneRef: '',
      followSelection: true,
      selectionFields: {
        entity: 'entity',
        feature: 'sceneFeature',
        sceneEntity: 'sceneEntity',
      },
      fields: {
        entity: 'entity',
        parent: 'parent',
        name: 'name',
        status: 'status',
        time: 'time',
      },
      dataset: ctx.mode === 'sample' ? { source: rows } : null,
    });
  return emit('TablesBasic', {
    ...bound,
    dataDomain: domain,
    analysisMode: 'detail',
    detailIdentity: 'entity',
    requireEntitySelection: true,
    rowKey: 'entity',
    fields: { entity: 'entity', time: 'time' },
    dataset: ctx.mode === 'sample' ? { source: rows } : null,
    detailFields: [
      { field: 'name', title: '设备', unit: '', visible: true },
      { field: 'category', title: '区域', unit: '', visible: true },
      { field: 'status', title: '来源状态', unit: '', visible: true },
      { field: 'time', title: '观测时间', unit: '', visible: true },
    ],
    resourceFields: [],
  });
}
