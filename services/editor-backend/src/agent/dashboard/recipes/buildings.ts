import type {
  DashboardRecipe,
  DashboardRecipeModule,
} from '../dashboard-recipes';

export function buildBuildingRecipes(
  dataset: DashboardRecipe['dataset'],
): Record<
  'campus-twin' | 'building-management' | 'building-workbench',
  DashboardRecipe
> {
  const header: DashboardRecipeModule[] = [
    {
      role: 'infoBar',
      kind: 'infoBar',
      title: '顶部信息栏',
      weight: 0,
      priority: 'supporting',
    },
    {
      role: 'title',
      kind: 'title',
      title: '主标题',
      weight: 0,
      priority: 'primary',
    },
  ];
  const base = {
    layout: 'digital-twin',
    visualPreset: 'industrial-blue',
    density: 'dense',
    scenePolicy: 'reuse-existing',
    sideRatio: 0.29,
    dataset,
  } as const;
  const entities = (campus: boolean): DashboardRecipeModule => ({
    role: 'entities',
    kind: 'entityTree',
    title: '设备导航',
    variant: campus ? 'campusEntities' : 'buildingEntities',
    weight: 1,
    priority: 'primary',
  });
  const detail = (campus: boolean): DashboardRecipeModule => ({
    role: 'detail',
    kind: 'records',
    title: '当前设备详情',
    variant: campus ? 'campusDetail' : 'buildingDetail',
    weight: 1,
    priority: 'primary',
  });
  const kpi: DashboardRecipeModule = {
    role: 'kpi',
    kind: 'metricRow',
    title: '设备概况',
    variant: 'filteredKpi',
    weight: 0.65,
    priority: 'primary',
    metrics: [
      { name: '设备总数', unit: '台' },
      { name: '设备在线率', unit: '%', channel: 'online' },
    ],
  };
  return {
    'campus-twin': {
      ...base,
      archetype: 'campus-twin',
      label: '园区数字孪生',
      dashboardTitle: '园区运行总览',
      description:
        '复用园区场景，真实图层、视角与图例，设备导航、同实体详情和概况；资源缺失明确待接入。',
      modules: [
        ...header,
        {
          role: 'layers',
          kind: 'sceneLayers',
          title: '园区业务图层',
          weight: 1.1,
          priority: 'primary',
        },
        entities(true),
        {
          role: 'views',
          kind: 'sceneViews',
          title: '保存视角',
          weight: 0.8,
          priority: 'primary',
        },
        detail(true),
        {
          role: 'legend',
          kind: 'sceneLegend',
          title: '场景图例',
          weight: 0.7,
          priority: 'primary',
        },
        kpi,
      ],
    },
    'building-management': {
      ...base,
      archetype: 'building-management',
      label: '楼宇设备孪生',
      dashboardTitle: '楼宇设备管理',
      description:
        '已有结构化楼层控制、可信平面、设备树与详情、场景图例共享同一宿主；不按名称推测楼层映射。',
      modules: [
        ...header,
        {
          role: 'floors',
          kind: 'sceneFloors',
          title: '楼栋楼层',
          weight: 1.1,
          priority: 'primary',
        },
        {
          role: 'plan',
          kind: 'floorPlan',
          title: '楼层设备平面',
          weight: 1.4,
          priority: 'primary',
        },
        entities(false),
        detail(false),
        {
          role: 'legend',
          kind: 'sceneLegend',
          title: '场景图例',
          weight: 0.7,
          priority: 'primary',
        },
      ],
    },
    'building-workbench': {
      ...base,
      layout: 'standard',
      scenePolicy: 'none',
      archetype: 'building-workbench',
      label: '二维楼宇设备工作台',
      dashboardTitle: '楼宇设备管理',
      description:
        '二维楼层平面、设备导航与详情，明确三维时才采用场景底座，不把地点词当三维诉求。',
      modules: [
        ...header,
        { ...kpi, span: 4, weight: 0.2 },
        entities(false),
        {
          role: 'plan',
          kind: 'floorPlan',
          title: '楼层设备平面',
          span: 2,
          weight: 1,
          priority: 'primary',
        },
        detail(false),
      ],
    },
  };
}
