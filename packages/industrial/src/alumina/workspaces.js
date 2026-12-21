export const processes = {
    yhloverview: {
        name: '氧化铝总览',
        shortName: '全厂',
        features: [
            ['operation', '运行总览', 'regions'],
            ['flow', '生产衔接', 'flow'],
            ['alarms', '重点异常', 'alarms'],
            ['tasks', '调度事项', 'tasks']
        ]
    },
    rawmaterial: {
        name: '原料工序',
        shortName: '原料',
        features: [
            ['supply', '供料概况', 'flow'],
            ['operation', '磨矿运行', 'regions'],
            ['quality', '原料质量', 'quality'],
            ['tasks', '异常任务', 'tasks']
        ]
    },
    dissolve: {
        name: '溶出工序',
        shortName: '溶出',
        features: [
            ['operation', '装置运行', 'regions'],
            ['quality', '工艺质量', 'quality'],
            ['heating', '加热保障', 'flow'],
            ['alarms', '异常检修', 'alarms']
        ]
    },
    decompose: {
        name: '分解工序',
        shortName: '分解',
        features: [
            ['operation', '槽组运行', 'regions'],
            ['efficiency', '分解效率', 'comparison'],
            ['filter', '过滤运行', 'regions'],
            ['quality', '焙烧品质', 'quality']
        ]
    },
    redmud: {
        name: '赤泥工序',
        shortName: '赤泥',
        features: [
            ['operation', '储库概况', 'regions'],
            ['quality', '滤饼质量', 'quality'],
            ['transfer', '转运记录', 'flow'],
            ['inspection', '巡检处置', 'inspection']
        ]
    },
    storage: {
        name: '矿产堆场',
        shortName: '堆场',
        features: [
            ['inventory', '库存分布', 'inventory'],
            ['weighing', '收发计量', 'flow'],
            ['quality', '物料品质', 'quality'],
            ['tasks', '作业任务', 'tasks']
        ]
    },
    yhlcamera: {
        name: '监控大屏',
        shortName: '监控',
        features: [
            ['cameras', '区域监控', 'camera'],
            ['search', '点位列表', 'camera'],
            ['favorites', '重点收藏', 'camera'],
            ['tour', '轮巡', 'camera']
        ]
    }
};

export const stateLabels = {
    running: '运行',
    stopped: '停机',
    maintenance: '检修',
    unknown: '无数据'
};
export const handlingLabels = {
    pending: '待确认',
    acknowledged: '已确认',
    processing: '处理中',
    completed: '已完成'
};
export const taskLabels = {
    pending: '待处理',
    processing: '处理中',
    review: '待复核',
    completed: '已完成'
};
export const scenarios = [
    ['normal', '正常运行'],
    ['dissolve', '溶出异常'],
    ['rawmaterial', '原料质量偏差'],
    ['decompose', '槽组异常'],
    ['storage', '堆场库存不足'],
    ['missing', '缺失与离线'],
    ['maintenance', '停机与检修']
];
